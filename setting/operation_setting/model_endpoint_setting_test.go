package operation_setting

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestParseModelEndpointConfigValidation(t *testing.T) {
	t.Run("valid", func(t *testing.T) {
		cfg, err := ParseModelEndpointConfig(`{"enabled":true,"rules":[{"name":"n","match":"prefix:qwen3-vl","relay_format":"embedding","endpoint":"/v1/embeddings/multimodal_embeddings","request_converter":"dashscope_multimodal","response_converter":"dashscope_embedding"}]}`)
		require.NoError(t, err)
		require.True(t, cfg.Enabled)
		require.Len(t, cfg.Rules, 1)
		assert.Equal(t, "prefix:qwen3-vl", cfg.Rules[0].Match)
	})

	t.Run("openai_image allowed", func(t *testing.T) {
		_, err := ParseModelEndpointConfig(`{"rules":[{"name":"image endpoint","match":"image-2","relay_format":"openai_image","endpoint":"/v1/images/generations"}]}`)
		require.NoError(t, err)
	})

	t.Run("invalid json", func(t *testing.T) {
		_, err := ParseModelEndpointConfig(`{not json`)
		require.Error(t, err)
	})

	t.Run("empty match", func(t *testing.T) {
		_, err := ParseModelEndpointConfig(`{"rules":[{"match":"","relay_format":"embedding","endpoint":"/v1/x"}]}`)
		require.Error(t, err)
	})

	t.Run("relay_format not allowed", func(t *testing.T) {
		_, err := ParseModelEndpointConfig(`{"rules":[{"match":"m","relay_format":"chat_completions","endpoint":"/v1/x"}]}`)
		require.Error(t, err)
	})

	t.Run("endpoint without slash", func(t *testing.T) {
		_, err := ParseModelEndpointConfig(`{"rules":[{"match":"m","relay_format":"embedding","endpoint":"v1/x"}]}`)
		require.Error(t, err)
	})

	t.Run("empty endpoint without converter", func(t *testing.T) {
		_, err := ParseModelEndpointConfig(`{"rules":[{"match":"m","relay_format":"embedding","endpoint":""}]}`)
		require.Error(t, err)
	})

	t.Run("openai endpoint-only: endpoint required", func(t *testing.T) {
		_, err := ParseModelEndpointConfig(`{"rules":[{"match":"m","relay_format":"openai"}]}`)
		require.Error(t, err)
	})

	t.Run("openai endpoint-only: converter forbidden", func(t *testing.T) {
		_, err := ParseModelEndpointConfig(`{"rules":[{"match":"m","relay_format":"openai","endpoint":"/v1/chat/completions","request_converter":"passthrough"}]}`)
		require.Error(t, err)
	})

	t.Run("openai endpoint-only: valid", func(t *testing.T) {
		_, err := ParseModelEndpointConfig(`{"rules":[{"match":"m","relay_format":"openai","endpoint":"/v1/chat/completions"}]}`)
		require.NoError(t, err)
	})
}

func TestModelEndpointRulesRoundTripAndReset(t *testing.T) {
	t.Cleanup(func() { SetModelEndpointConfig(&ModelEndpointConfig{Enabled: false, Rules: []EndpointRule{}}) })

	require.NoError(t, UpdateModelEndpointRulesByJsonString(`{"enabled":true,"rules":[{"match":"m","relay_format":"embedding","endpoint":"/v1/x"}]}`))
	assert.True(t, GetModelEndpointRules().Enabled)
	assert.Contains(t, ModelEndpointRules2JsonString(), "/v1/x")

	require.Error(t, UpdateModelEndpointRulesByJsonString(`{"rules":[{"match":"","relay_format":"embedding","endpoint":"/v1/x"}]}`))
	// 校验失败时不应改写当前配置
	assert.True(t, GetModelEndpointRules().Enabled)
}
