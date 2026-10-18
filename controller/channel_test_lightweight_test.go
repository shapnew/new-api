package controller

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	modelhealth "github.com/QuantumNous/new-api/pkg/model_health"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func enableLightweightHealthCheck(t *testing.T) {
	t.Helper()
	setting := operation_setting.GetMonitorSetting()
	prevLightweight := setting.UseLightweightTest
	prevDisable := common.AutomaticDisableChannelEnabled
	prevEnable := common.AutomaticEnableChannelEnabled
	prevCache := common.MemoryCacheEnabled
	setting.UseLightweightTest = true
	common.AutomaticDisableChannelEnabled = true
	common.AutomaticEnableChannelEnabled = true
	common.MemoryCacheEnabled = false
	t.Cleanup(func() {
		setting.UseLightweightTest = prevLightweight
		common.AutomaticDisableChannelEnabled = prevDisable
		common.AutomaticEnableChannelEnabled = prevEnable
		common.MemoryCacheEnabled = prevCache
	})
}

func newLightweightUpstream(t *testing.T, status int, body string) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/models" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(server.Close)
	return server
}

func createHealthCheckChannel(t *testing.T, channelType int, status int, baseURL string) *model.Channel {
	t.Helper()
	autoBan := 1
	channel := &model.Channel{
		Type:    channelType,
		Name:    "lightweight",
		Key:     "sk-test",
		Status:  status,
		BaseURL: &baseURL,
		AutoBan: &autoBan,
		Models:  "gpt-test",
		Group:   "default",
	}
	require.NoError(t, model.DB.Create(channel).Error)
	return channel
}

func reloadChannelStatus(t *testing.T, id int) int {
	t.Helper()
	var channel model.Channel
	require.NoError(t, model.DB.First(&channel, id).Error)
	return channel.Status
}

// Regression: before the fix the lightweight path dereferenced a nil
// *gin.Context when re-enabling an auto-disabled channel and panicked. A
// lightweight pass now never re-enables: /v1/models answering does not prove
// the channel works (a quota-exhausted channel usually still lists models).
func TestLightweightHealthCheckDoesNotReEnable(t *testing.T) {
	setupModelListControllerTestDB(t)
	enableLightweightHealthCheck(t)
	upstream := newLightweightUpstream(t, http.StatusOK, `{"object":"list","data":[{"id":"gpt-test"}]}`)
	channel := createHealthCheckChannel(t, constant.ChannelTypeOpenAI, common.ChannelStatusAutoDisabled, upstream.URL)

	var summary channelTestSummary
	require.NotPanics(t, func() {
		summary = testChannelForHealthCheck(context.Background(), channel, 0, true, 60_000)
	})

	assert.Equal(t, 1, summary.Succeeded)
	assert.Equal(t, 0, summary.Enabled)
	assert.Equal(t, common.ChannelStatusAutoDisabled, reloadChannelStatus(t, channel.Id))
}

// Regression: the disable branch also passed the nil context into the
// error pipeline.
func TestLightweightHealthCheckDisablesWithoutContext(t *testing.T) {
	setupModelListControllerTestDB(t)
	enableLightweightHealthCheck(t)
	upstream := newLightweightUpstream(t, http.StatusUnauthorized, `{"error":{"message":"invalid api key"}}`)
	channel := createHealthCheckChannel(t, constant.ChannelTypeOpenAI, common.ChannelStatusEnabled, upstream.URL)

	var summary channelTestSummary
	require.NotPanics(t, func() {
		summary = testChannelForHealthCheck(context.Background(), channel, 0, true, 60_000)
	})

	assert.Equal(t, 1, summary.Failed)
	assert.Equal(t, 1, summary.Disabled)
	assert.Equal(t, common.ChannelStatusAutoDisabled, reloadChannelStatus(t, channel.Id))
}

// Providers without a model list the probe can call (NovelAI, AWS, Vertex,
// ...) are skipped instead of being judged by a probe that cannot succeed.
// Multi-key, Claude and Gemini channels are probed health-only (see
// channel_test_probe_test.go).
func TestLightweightHealthCheckSkipsUnsupportedChannels(t *testing.T) {
	setupModelListControllerTestDB(t)
	enableLightweightHealthCheck(t)
	upstream := newLightweightUpstream(t, http.StatusUnauthorized, `{"error":{"message":"invalid api key"}}`)

	novelai := createHealthCheckChannel(t, constant.ChannelTypeNovelAI, common.ChannelStatusEnabled, upstream.URL)
	summary := testChannelForHealthCheck(context.Background(), novelai, 0, true, 60_000)
	assert.Equal(t, 1, summary.Skipped)
	assert.Equal(t, 0, summary.Disabled)
	assert.Equal(t, common.ChannelStatusEnabled, reloadChannelStatus(t, novelai.Id))

	aws := createHealthCheckChannel(t, constant.ChannelTypeAws, common.ChannelStatusEnabled, upstream.URL)
	summary = testChannelForHealthCheck(context.Background(), aws, 0, true, 60_000)
	assert.Equal(t, 1, summary.Skipped)
	assert.Equal(t, common.ChannelStatusEnabled, reloadChannelStatus(t, aws.Id))
}

// A scheduled round feeds the model status bar: a model passes when any
// enabled channel serving it passes; auto-disabled and skipped channels add
// nothing.
func TestScheduledRoundFeedsModelHealth(t *testing.T) {
	setupModelListControllerTestDB(t)
	enableLightweightHealthCheck(t)
	ok := newLightweightUpstream(t, http.StatusOK, `{"object":"list","data":[{"id":"gpt-test"}]}`)
	bad := newLightweightUpstream(t, http.StatusUnauthorized, `{"error":{"message":"invalid api key"}}`)

	good := createHealthCheckChannel(t, constant.ChannelTypeOpenAI, common.ChannelStatusEnabled, ok.URL)
	good.Models = "gpt-test,shared"
	failing := createHealthCheckChannel(t, constant.ChannelTypeOpenAI, common.ChannelStatusEnabled, bad.URL)
	failing.Models = "shared,only-bad"
	recovering := createHealthCheckChannel(t, constant.ChannelTypeOpenAI, common.ChannelStatusAutoDisabled, ok.URL)
	recovering.Models = "disabled-only"
	skipped := createHealthCheckChannel(t, constant.ChannelTypeNovelAI, common.ChannelStatusEnabled, ok.URL)
	skipped.Models = "nai-model"

	round := modelhealth.NewRound()
	summary := performChannelTests(context.Background(), []*model.Channel{good, failing, recovering, skipped}, 0, true, 1, round, nil)
	assert.Equal(t, 4, summary.Tested)

	results := map[string]bool{}
	for _, slot := range round.Slots(time.Now()) {
		assert.Equal(t, int64(1), slot.CheckCount)
		results[slot.ModelName] = slot.PassCount == 1
	}
	assert.Equal(t, map[string]bool{
		"gpt-test": true,
		"shared":   true,
		"only-bad": false,
	}, results)
}

// The real test cannot exercise NovelAI (it sends a chat request), so a
// failed NovelAI test never paints its models red.
func TestHealthRoundIgnoresNovelAIChannels(t *testing.T) {
	round := modelhealth.NewRound()
	nai := &model.Channel{Type: constant.ChannelTypeNovelAI, Models: "nai-diffusion-4-5-full"}
	addHealthRoundResult(round, nai, channelTestSummary{Tested: 1, Failed: 1})
	assert.Empty(t, round.Slots(time.Now()))

	openai := &model.Channel{Type: constant.ChannelTypeOpenAI, Models: "gpt-test"}
	addHealthRoundResult(round, openai, channelTestSummary{Tested: 1, Skipped: 1})
	assert.Empty(t, round.Slots(time.Now()))
	addHealthRoundResult(round, openai, channelTestSummary{Tested: 1, Succeeded: 1, ProbeMs: 120})
	slots := round.Slots(time.Now())
	require.Len(t, slots, 1)
	assert.Equal(t, int64(120), slots[0].PassProbeMs)
}
