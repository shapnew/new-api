package novelai

import (
	"encoding/json"
	"testing"

	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestFitNovelAISize(t *testing.T) {
	cases := []struct {
		width, height, wantWidth, wantHeight int
	}{
		{1024, 1024, 1024, 1024},
		{832, 1216, 832, 1216},
		{1360, 1024, 1344, 1024}, // floored to a multiple of 64
		{1792, 768, 1792, 768},
		{2048, 2048, 1728, 1728}, // scaled into the 1536×2048 pixel budget
		{3840, 2160, 2304, 1280},
		{1536, 2048, 1536, 2048},
		{10, 10, 64, 64},
		{0, 0, 1024, 1024},
	}
	for _, tc := range cases {
		width, height := fitNovelAISize(tc.width, tc.height)
		assert.Equal(t, tc.wantWidth, width, "%dx%d", tc.width, tc.height)
		assert.Equal(t, tc.wantHeight, height, "%dx%d", tc.width, tc.height)
		assert.Zero(t, width%64)
		assert.Zero(t, height%64)
		assert.LessOrEqual(t, width*height, 1536*2048)
	}
}

func TestConvertImageRequestFitsPlaygroundSizes(t *testing.T) {
	info := &relaycommon.RelayInfo{ChannelMeta: &relaycommon.ChannelMeta{UpstreamModelName: "nai-diffusion-4-5-full"}}
	converted, err := (&Adaptor{}).ConvertImageRequest(nil, info, dto.ImageRequest{
		Model: "nai-diffusion-4-5-full", Prompt: "1girl", Size: "2560x1440",
	})
	require.NoError(t, err)
	request := converted.(*NovelAIImageRequest)
	assert.Zero(t, request.Parameters.Width%64)
	assert.Zero(t, request.Parameters.Height%64)
	assert.LessOrEqual(t, request.Parameters.Width*request.Parameters.Height, 1536*2048)
	assert.Greater(t, request.Parameters.Width, request.Parameters.Height)
}

// The V4.5 body must carry every field of the request the operator measured
// rendering on the live API (2026-10-10); without them NovelAI answers 500.
func TestConvertImageRequestBuildsMeasuredV4Body(t *testing.T) {
	info := &relaycommon.RelayInfo{ChannelMeta: &relaycommon.ChannelMeta{UpstreamModelName: "nai-diffusion-4-5-full"}}
	converted, err := (&Adaptor{}).ConvertImageRequest(nil, info, dto.ImageRequest{
		Model: "nai-diffusion-4-5-full", Prompt: "1girl, solo", Size: "832x1216",
	})
	require.NoError(t, err)
	body, err := json.Marshal(converted)
	require.NoError(t, err)

	var decoded struct {
		Input      string         `json:"input"`
		Model      string         `json:"model"`
		Action     string         `json:"action"`
		Parameters map[string]any `json:"parameters"`
	}
	require.NoError(t, json.Unmarshal(body, &decoded))
	assert.Equal(t, "generate", decoded.Action)
	p := decoded.Parameters
	want := map[string]any{
		"params_version": 3.0, "width": 832.0, "height": 1216.0, "scale": 5.0,
		"sampler": "k_euler_ancestral", "steps": 28.0, "n_samples": 1.0, "ucPreset": 0.0,
		"qualityToggle": true, "autoSmea": false, "dynamic_thresholding": false,
		"controlnet_strength": 1.0, "legacy": false, "add_original_image": true,
		"cfg_rescale": 0.0, "noise_schedule": "karras", "legacy_v3_extend": false, "use_coords": false,
	}
	for key, value := range want {
		assert.Equal(t, value, p[key], key)
	}
	assert.Greater(t, p["seed"], 0.0)
	assert.Equal(t, []any{}, p["characterPrompts"])
	assert.NotContains(t, p, "sm")
	assert.NotContains(t, p, "sm_dyn")
	assert.Contains(t, p, "negative_prompt")
	assert.Equal(t, map[string]any{
		"caption":    map[string]any{"base_caption": "1girl, solo", "char_captions": []any{}},
		"use_coords": false, "use_order": true,
	}, p["v4_prompt"])
	assert.Equal(t, map[string]any{
		"caption":   map[string]any{"base_caption": "", "char_captions": []any{}},
		"legacy_uc": false,
	}, p["v4_negative_prompt"])
}

func TestConvertImageRequestKeepsV3Body(t *testing.T) {
	info := &relaycommon.RelayInfo{ChannelMeta: &relaycommon.ChannelMeta{UpstreamModelName: "nai-diffusion-3"}}
	converted, err := (&Adaptor{}).ConvertImageRequest(nil, info, dto.ImageRequest{Model: "nai-diffusion-3", Prompt: "1girl"})
	require.NoError(t, err)
	params := converted.(*NovelAIImageRequest).Parameters
	assert.Nil(t, params.V4Prompt)
	assert.Zero(t, params.ParamsVersion)
	assert.Empty(t, params.CharacterPrompts)
}

func TestIsV4ModelCoversNewVariants(t *testing.T) {
	assert.True(t, IsV4Model("nai-diffusion-4-5-full"))
	assert.True(t, IsV4Model("nai-diffusion-5-curated"))
	assert.True(t, IsV4Model("nai-diffusion-5-5-full"))
	assert.False(t, IsV4Model("nai-diffusion-3"))
	assert.False(t, IsV4Model("nai-diffusion-furry-3"))
}
