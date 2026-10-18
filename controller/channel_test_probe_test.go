package controller

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	modelhealth "github.com/QuantumNous/new-api/pkg/model_health"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// probeUpstream answers one path with a status and records the headers of
// the last request it saw.
type probeUpstream struct {
	server  *httptest.Server
	mu      sync.Mutex
	path    string
	headers http.Header
}

func newProbeUpstream(t *testing.T, path string, status int, body string) *probeUpstream {
	t.Helper()
	upstream := &probeUpstream{}
	upstream.server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upstream.mu.Lock()
		upstream.path = r.URL.Path
		upstream.headers = r.Header.Clone()
		upstream.mu.Unlock()
		if r.URL.Path != path {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(upstream.server.Close)
	return upstream
}

func (u *probeUpstream) seen() (string, http.Header) {
	u.mu.Lock()
	defer u.mu.Unlock()
	return u.path, u.headers
}

func TestLightweightProbeFormats(t *testing.T) {
	base := "https://upstream.example/"
	single := func(channelType int) *model.Channel {
		return &model.Channel{Type: channelType, Key: " sk-one ", BaseURL: &base}
	}

	openai, ok := buildLightweightProbe(single(constant.ChannelTypeOpenAI))
	require.True(t, ok)
	assert.Equal(t, "https://upstream.example/v1/models", openai.url)
	assert.Equal(t, "Bearer sk-one", openai.headers["Authorization"])
	assert.False(t, openai.healthOnly, "OpenAI-compatible single-key channels keep the old behaviour")

	claude, ok := buildLightweightProbe(single(constant.ChannelTypeAnthropic))
	require.True(t, ok)
	assert.Equal(t, "https://upstream.example/v1/models", claude.url)
	assert.Equal(t, "sk-one", claude.headers["x-api-key"])
	assert.Equal(t, "2023-06-01", claude.headers["anthropic-version"])
	assert.Empty(t, claude.headers["Authorization"])
	assert.True(t, claude.healthOnly)

	gemini, ok := buildLightweightProbe(single(constant.ChannelTypeGemini))
	require.True(t, ok)
	assert.Equal(t, "https://upstream.example/v1beta/models", gemini.url)
	assert.Equal(t, "sk-one", gemini.headers["x-goog-api-key"])
	assert.True(t, gemini.healthOnly)

	for _, channelType := range []int{constant.ChannelTypeNovelAI, constant.ChannelTypeAws, constant.ChannelTypeVertexAi, constant.ChannelTypeAzure} {
		_, ok := buildLightweightProbe(single(channelType))
		assert.False(t, ok, "channel type %d has no probe", channelType)
	}
	empty := ""
	official, ok := buildLightweightProbe(&model.Channel{Type: constant.ChannelTypeGemini, Key: "sk", BaseURL: &empty})
	require.True(t, ok, "an empty address means the provider's official address")
	assert.Equal(t, constant.GetChannelBaseURL(constant.ChannelTypeGemini)+"/v1beta/models", official.url)
	_, ok = buildLightweightProbe(&model.Channel{Type: constant.ChannelTypeOpenAI, Key: "sk"})
	assert.False(t, ok, "no address at all, no probe")
	_, ok = buildLightweightProbe(&model.Channel{Type: constant.ChannelTypeOpenAI, Key: "  ", BaseURL: &base})
	assert.False(t, ok, "no key, no probe")
}

func TestLightweightProbeUsesFirstEnabledKeyOfMultiKeyChannels(t *testing.T) {
	base := "https://upstream.example"
	channel := &model.Channel{
		Type:    constant.ChannelTypeOpenAI,
		Key:     "sk-a\n\nsk-b\nsk-c",
		BaseURL: &base,
		ChannelInfo: model.ChannelInfo{
			IsMultiKey:           true,
			MultiKeyStatusList:   map[int]int{0: common.ChannelStatusAutoDisabled},
			MultiKeyPollingIndex: 2,
		},
	}
	probe, ok := buildLightweightProbe(channel)
	require.True(t, ok)
	assert.Equal(t, "Bearer sk-b", probe.headers["Authorization"])
	assert.True(t, probe.healthOnly)
	assert.Equal(t, 2, channel.ChannelInfo.MultiKeyPollingIndex, "probing never moves the polling position")

	channel.ChannelInfo.MultiKeyStatusList = map[int]int{0: 3, 1: 3, 2: 3, 3: 3}
	_, ok = buildLightweightProbe(channel)
	assert.False(t, ok, "every key disabled, nothing to probe")
}

func TestClaudeAndGeminiProbesSendTheirOwnHeaders(t *testing.T) {
	setupModelListControllerTestDB(t)
	enableLightweightHealthCheck(t)

	claudeUp := newProbeUpstream(t, "/v1/models", http.StatusOK, `{"data":[{"id":"claude-sonnet-4-5","type":"model"}],"has_more":false}`)
	claude := createHealthCheckChannel(t, constant.ChannelTypeAnthropic, common.ChannelStatusEnabled, claudeUp.server.URL)
	summary := testChannelForHealthCheck(context.Background(), claude, 0, true, 60_000)
	assert.Equal(t, 1, summary.Succeeded)
	path, headers := claudeUp.seen()
	assert.Equal(t, "/v1/models", path)
	assert.Equal(t, "sk-test", headers.Get("x-api-key"))
	assert.Equal(t, "2023-06-01", headers.Get("anthropic-version"))

	geminiUp := newProbeUpstream(t, "/v1beta/models", http.StatusOK, `{"models":[{"name":"models/gemini-2.5-pro"}]}`)
	gemini := createHealthCheckChannel(t, constant.ChannelTypeGemini, common.ChannelStatusEnabled, geminiUp.server.URL)
	summary = testChannelForHealthCheck(context.Background(), gemini, 0, true, 60_000)
	assert.Equal(t, 1, summary.Succeeded)
	path, headers = geminiUp.seen()
	assert.Equal(t, "/v1beta/models", path)
	assert.Equal(t, "sk-test", headers.Get("x-goog-api-key"))
	assert.Empty(t, headers.Get("Authorization"))
}

// Health-only channels (multi-key, Claude, Gemini) record a failure for the
// status bar but are never disabled by a lightweight check.
func TestHealthOnlyFailuresNeverDisable(t *testing.T) {
	setupModelListControllerTestDB(t)
	enableLightweightHealthCheck(t)
	denied := `{"error":{"message":"invalid api key"}}`

	claudeUp := newProbeUpstream(t, "/v1/models", http.StatusUnauthorized, denied)
	claude := createHealthCheckChannel(t, constant.ChannelTypeAnthropic, common.ChannelStatusEnabled, claudeUp.server.URL)
	summary := testChannelForHealthCheck(context.Background(), claude, 0, true, 60_000)
	assert.Equal(t, 1, summary.Failed)
	assert.Equal(t, 0, summary.Disabled)
	assert.Equal(t, common.ChannelStatusEnabled, reloadChannelStatus(t, claude.Id))

	openaiUp := newProbeUpstream(t, "/v1/models", http.StatusUnauthorized, denied)
	multiKey := createHealthCheckChannel(t, constant.ChannelTypeOpenAI, common.ChannelStatusEnabled, openaiUp.server.URL)
	multiKey.Key = "sk-a\nsk-b"
	multiKey.ChannelInfo.IsMultiKey = true
	summary = testChannelForHealthCheck(context.Background(), multiKey, 0, true, 60_000)
	assert.Equal(t, 1, summary.Failed)
	assert.Equal(t, 0, summary.Disabled)
	assert.Equal(t, common.ChannelStatusEnabled, reloadChannelStatus(t, multiKey.Id))
	_, headers := openaiUp.seen()
	assert.Equal(t, "Bearer sk-a", headers.Get("Authorization"))
}

// An upstream without a model list (404/405) shows no data instead of a
// false failure; a real auth failure (401) is a failure.
func TestHealthOnlyProbeWithoutModelListIsSkipped(t *testing.T) {
	setupModelListControllerTestDB(t)
	enableLightweightHealthCheck(t)
	missing := newProbeUpstream(t, "/elsewhere", http.StatusOK, `{}`)
	gemini := createHealthCheckChannel(t, constant.ChannelTypeGemini, common.ChannelStatusEnabled, missing.server.URL)
	summary := testChannelForHealthCheck(context.Background(), gemini, 0, true, 60_000)
	assert.Equal(t, channelTestSummary{Tested: 1, Skipped: 1}, summary)
}

func TestHealthOnlyChecksFeedTheRound(t *testing.T) {
	setupModelListControllerTestDB(t)
	enableLightweightHealthCheck(t)
	ok := newProbeUpstream(t, "/v1beta/models", http.StatusOK, `{"models":[{"name":"models/gemini-2.5-pro"}]}`)
	gemini := createHealthCheckChannel(t, constant.ChannelTypeGemini, common.ChannelStatusEnabled, ok.server.URL)
	gemini.Models = "gemini-2.5-pro"

	round := modelhealth.NewRound()
	performChannelTests(context.Background(), []*model.Channel{gemini}, 0, true, 1, round, nil)
	slots := round.Slots(time.Now())
	require.Len(t, slots, 1)
	assert.Equal(t, "gemini-2.5-pro", slots[0].ModelName)
	assert.Equal(t, int64(1), slots[0].PassCount)
}
