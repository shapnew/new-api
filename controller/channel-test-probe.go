package controller

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
)

// anthropicAPIVersion is the version header Anthropic requires on every call.
const anthropicAPIVersion = "2023-06-01"

// lightweightProbe is the zero-cost "list models" request for one channel.
type lightweightProbe struct {
	url     string
	headers map[string]string
	// healthOnly probes feed the model status bar but never change channel
	// status: multi-key channels (one key cannot speak for the others) and
	// the Claude and Gemini formats (added for the status bar; a probe they
	// reject must not disable a channel that serves real calls fine).
	healthOnly bool
}

// buildLightweightProbe returns the probe for a channel, or false when the
// channel has no model-list endpoint the probe knows how to call (AWS,
// Vertex, Azure, NovelAI, vendor-native formats, ...).
func buildLightweightProbe(channel *model.Channel) (lightweightProbe, bool) {
	if channel == nil {
		return lightweightProbe{}, false
	}
	key, ok := lightweightProbeKey(channel)
	if !ok {
		return lightweightProbe{}, false
	}
	base := strings.TrimSuffix(channel.GetBaseURL(), "/")
	if base == "" {
		return lightweightProbe{}, false
	}
	probe := lightweightProbe{headers: map[string]string{
		"Accept":     "application/json",
		"User-Agent": "One-API-Health-Check",
	}}
	switch {
	case lightweightTestChannelTypes[channel.Type]:
		probe.url = base + "/v1/models"
		probe.headers["Authorization"] = "Bearer " + key
	case channel.Type == constant.ChannelTypeAnthropic:
		probe.url = base + "/v1/models"
		probe.headers["x-api-key"] = key
		probe.headers["anthropic-version"] = anthropicAPIVersion
		probe.healthOnly = true
	case channel.Type == constant.ChannelTypeGemini:
		probe.url = base + "/v1beta/models"
		probe.headers["x-goog-api-key"] = key
		probe.healthOnly = true
	default:
		return lightweightProbe{}, false
	}
	if channel.ChannelInfo.IsMultiKey {
		probe.healthOnly = true
	}
	return probe, true
}

// lightweightProbeKey is the channel key, or for a multi-key channel the
// first key that is still enabled. It never moves the polling position.
func lightweightProbeKey(channel *model.Channel) (string, bool) {
	if !channel.ChannelInfo.IsMultiKey {
		key := strings.TrimSpace(channel.Key)
		return key, key != ""
	}
	statuses := channel.ChannelInfo.MultiKeyStatusList
	for index, key := range channel.GetKeys() {
		key = strings.TrimSpace(key)
		if key == "" {
			continue
		}
		if status, ok := statuses[index]; ok && status != common.ChannelStatusEnabled {
			continue
		}
		return key, true
	}
	return "", false
}

// lightweightHealthOnly reports whether a lightweight check of this channel
// only feeds the status bar.
func lightweightHealthOnly(channel *model.Channel) bool {
	probe, ok := buildLightweightProbe(channel)
	return ok && probe.healthOnly
}

// lightweightHealthOnlyCheck probes a health-only channel. It never disables
// or enables the channel. An upstream without a model list (404/405) counts
// as skipped, so it shows no data instead of a false failure.
func lightweightHealthOnlyCheck(ctx context.Context, channel *model.Channel) channelTestSummary {
	summary := channelTestSummary{}
	milliseconds, err := TestChannelLightweight(ctx, channel)
	if ctx.Err() != nil {
		return summary
	}
	summary.Tested++
	var statusErr *lightweightStatusError
	if errors.As(err, &statusErr) &&
		(statusErr.StatusCode == http.StatusNotFound || statusErr.StatusCode == http.StatusMethodNotAllowed) {
		summary.Skipped++
		return summary
	}
	if err != nil {
		summary.Failed++
	} else {
		summary.Succeeded++
	}
	channel.UpdateResponseTime(milliseconds)
	summary.ProbeMs = milliseconds
	return summary
}
