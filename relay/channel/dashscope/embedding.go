package dashscope

import (
	"fmt"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

const (
	TextEmbeddingEndpoint      = "/v1/embeddings/text_embeddings"
	MultimodalEmbeddingEndpoint = "/v1/embeddings/multimodal_embeddings"
)

// dashscopeMultimodalRequest is the native Dashscope multimodal embedding request format.
type dashscopeMultimodalRequest struct {
	Model string                    `json:"model"`
	Input dashscopeMultimodalInput  `json:"input"`
}

type dashscopeMultimodalInput struct {
	Contents []any `json:"contents"`
}

// dashscopeResponse is the native Dashscope embedding response format.
type dashscopeResponse struct {
	Output struct {
		Embeddings []dashscopeEmbedding `json:"embeddings"`
	} `json:"output"`
	Usage struct {
		TokenCount int `json:"total_tokens"`
	} `json:"usage"`
}

type dashscopeEmbedding struct {
	Embedding  []float64 `json:"embedding"`
	TextIndex  int       `json:"text_index"`
}

// openaiEmbeddingResponse mirrors the OpenAI embedding response for conversion.
type openaiEmbeddingResponse struct {
	Object string                    `json:"object"`
	Data   []openaiEmbeddingItem     `json:"data"`
	Model  string                    `json:"model"`
	Usage  openaiUsage               `json:"usage"`
}

type openaiEmbeddingItem struct {
	Object    string    `json:"object"`
	Embedding []float64 `json:"embedding"`
	Index     int       `json:"index"`
}

type openaiUsage struct {
	PromptTokens int `json:"prompt_tokens"`
	TotalTokens  int `json:"total_tokens"`
}

// IsMultimodalModel checks if a model name indicates a multimodal embedding
// model that should use the /v1/embeddings/multimodal-embeddings endpoint.
func IsMultimodalModel(model string) bool {
	lower := strings.ToLower(model)
	return strings.Contains(lower, "multimodal") ||
		strings.Contains(lower, "vl") ||
		strings.Contains(lower, "vision")
}

// hasMediaContent checks if any input string looks like a media URL
// (image/video), indicating a multimodal embedding request.
func hasMediaContent(texts []string) bool {
	for _, t := range texts {
		lower := strings.ToLower(t)
		if strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") {
			// Check for common media extensions
			for _, ext := range []string{".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".mp4", ".avi", ".mov", ".svg"} {
				if strings.Contains(lower, ext) {
					return true
				}
			}
		}
	}
	return false
}

// stripModelPrefix removes common provider prefixes like "aliyun/" from model names.
// e.g. "aliyun/qwen3-vl-embedding" → "qwen3-vl-embedding"
func stripModelPrefix(model string) string {
	if idx := strings.Index(model, "/"); idx >= 0 {
		return model[idx+1:]
	}
	return model
}

// ConvertRequest transforms an OpenAI-format embedding request body into
// Dashscope native format and returns the Dashscope-specific endpoint path.
// All inputs are converted to Dashscope's "contents" format.
//
// Text input:
//   OpenAI:    {"model":"text-embedding-v4", "input":"hello"}
//   Dashscope: {"model":"text-embedding-v4", "input":{"contents":[{"text":"hello"}]}}
//
// Multimodal input:
//   OpenAI:    {"model":"qwen3-vl", "input":[{"text":"hello"}, {"image":"url"}]}
//   Dashscope: {"model":"qwen3-vl", "input":{"contents":[{"text":"hello"}, {"image":"url"}]}}
func ConvertRequest(body []byte) ([]byte, string, error) {
	var raw struct {
		Model string `json:"model"`
		Input any    `json:"input"`
	}
	if err := common.Unmarshal(body, &raw); err != nil {
		return nil, "", fmt.Errorf("dashscope: failed to parse request: %w", err)
	}

	model := stripModelPrefix(raw.Model)
	isMultimodal := IsMultimodalModel(raw.Model)

	switch input := raw.Input.(type) {
	case string:
		// Pure text string input → wrap in contents format, text endpoint
		req := dashscopeMultimodalRequest{
			Model: model,
			Input: dashscopeMultimodalInput{Contents: []any{
				map[string]any{"text": input},
			}},
		}
		out, err := common.Marshal(req)
		if err != nil {
			return nil, "", fmt.Errorf("dashscope: failed to marshal request: %w", err)
		}
		return out, TextEmbeddingEndpoint, nil

	case []any:
		// Check if array contains objects (multimodal) or only strings (text)
		hasObjects := false
		var texts []string
		for _, item := range input {
			switch v := item.(type) {
			case string:
				texts = append(texts, v)
			case map[string]any:
				hasObjects = true
			}
		}

		if hasObjects || isMultimodal {
			// Multimodal: use contents format
			req := dashscopeMultimodalRequest{
				Model: model,
				Input: dashscopeMultimodalInput{Contents: input},
			}
			out, err := common.Marshal(req)
			if err != nil {
				return nil, "", fmt.Errorf("dashscope: failed to marshal request: %w", err)
			}
			return out, MultimodalEmbeddingEndpoint, nil
		}

		// Pure text array → text endpoint, wrap each in contents format
		var contents []any
		for _, t := range texts {
			contents = append(contents, map[string]any{"text": t})
		}
		req := dashscopeMultimodalRequest{
			Model: model,
			Input: dashscopeMultimodalInput{Contents: contents},
		}
		out, err := common.Marshal(req)
		if err != nil {
			return nil, "", fmt.Errorf("dashscope: failed to marshal request: %w", err)
		}
		return out, TextEmbeddingEndpoint, nil

	default:
		return nil, "", fmt.Errorf("dashscope: unsupported input type %T", raw.Input)
	}
}

// ConvertResponse transforms a Dashscope native embedding response into
// OpenAI-format response.
//
// Dashscope: {"output":{"embeddings":[{"embedding":[...],"text_index":0}]}, "usage":{"total_tokens":47}}
// OpenAI:    {"object":"list","data":[{"object":"embedding","embedding":[...],"index":0}], "usage":{"total_tokens":47}}
func ConvertResponse(body []byte, model string) ([]byte, error) {
	var dsResp dashscopeResponse
	if err := common.Unmarshal(body, &dsResp); err != nil {
		return nil, fmt.Errorf("dashscope: failed to parse response: %w", err)
	}

	data := make([]openaiEmbeddingItem, 0, len(dsResp.Output.Embeddings))
	for _, e := range dsResp.Output.Embeddings {
		data = append(data, openaiEmbeddingItem{
			Object:    "embedding",
			Embedding: e.Embedding,
			Index:     e.TextIndex,
		})
	}

	oaResp := openaiEmbeddingResponse{
		Object: "list",
		Data:   data,
		Model:  model,
		Usage: openaiUsage{
			PromptTokens: dsResp.Usage.TokenCount,
			TotalTokens:  dsResp.Usage.TokenCount,
		},
	}

	out, err := common.Marshal(oaResp)
	if err != nil {
		return nil, fmt.Errorf("dashscope: failed to marshal response: %w", err)
	}
	return out, nil
}
