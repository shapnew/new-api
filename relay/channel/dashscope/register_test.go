package dashscope

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/QuantumNous/new-api/common"
)

func TestRegisteredRequestConverters(t *testing.T) {
	t.Run("dashscope_text with string input", func(t *testing.T) {
		body, _ := common.Marshal(map[string]any{"model": "text-embedding-v4", "input": "hello"})
		out, endpoint, err := convertText(body, "")
		require.NoError(t, err)
		assert.Equal(t, TextEmbeddingEndpoint, endpoint)
		assert.JSONEq(t, `{"model":"text-embedding-v4","input":{"texts":["hello"]}}`, string(out))
	})

	t.Run("dashscope_text rejects object input", func(t *testing.T) {
		body, _ := common.Marshal(map[string]any{"model": "m", "input": []any{map[string]any{"image": "u"}}})
		_, _, err := convertText(body, "")
		require.Error(t, err)
	})

	t.Run("dashscope_multimodal with string input", func(t *testing.T) {
		body, _ := common.Marshal(map[string]any{"model": "qwen3-vl-embedding", "input": "hello"})
		out, endpoint, err := convertMultimodal(body, "")
		require.NoError(t, err)
		assert.Equal(t, MultimodalEmbeddingEndpoint, endpoint)
		assert.JSONEq(t, `{"model":"qwen3-vl-embedding","input":{"contents":[{"text":"hello"}]},"parameters":{"enableFusion":true}}`, string(out))
	})

	t.Run("model prefix stripped", func(t *testing.T) {
		body, _ := common.Marshal(map[string]any{"model": "aliyun/text-embedding-v4", "input": "hi"})
		out, _, err := convertText(body, "")
		require.NoError(t, err)
		assert.Contains(t, string(out), `"model":"text-embedding-v4"`)
	})
}

// 计费契约：响应转换器输出必须包含合法 usage，否则该请求不扣费。
func TestConvertResponseProvidesUsage(t *testing.T) {
	dashscopeBody := `{"output":{"embeddings":[{"embedding":[0.1,0.2],"text_index":0}]},"usage":{"total_tokens":47}}`
	out, err := ConvertResponse([]byte(dashscopeBody), "text-embedding-v4")
	require.NoError(t, err)

	var resp struct {
		Usage struct {
			PromptTokens int `json:"prompt_tokens"`
			TotalTokens  int `json:"total_tokens"`
		} `json:"usage"`
	}
	require.NoError(t, common.Unmarshal(out, &resp))
	assert.Equal(t, 47, resp.Usage.TotalTokens)
	assert.Equal(t, 47, resp.Usage.PromptTokens)
}
