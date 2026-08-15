package dashscope

import (
	"fmt"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

const (
	TextEmbeddingEndpoint      = "/v1/embeddings/text_embeddings"
	MultimodalEmbeddingEndpoint = "/v1/embeddings/multimodal-embeddings"
)

// dashscopeRequest is the native Dashscope embedding request format.
type dashscopeRequest struct {
	Model string         `json:"model"`
	Input dashscopeInput `json:"input"`
}

type dashscopeInput struct {
	Texts []string `json:"texts"`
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

// ConvertRequest transforms an OpenAI-format embedding request body into
// Dashscope native format and returns the Dashscope-specific endpoint path.
// The endpoint is auto-selected: multimodal content → multimodal endpoint,
// otherwise → text endpoint.
//
// OpenAI:  {"model":"text-embedding-v4", "input":"hello"}
// Dashscope: {"model":"text-embedding-v4", "input":{"texts":["hello"]}}
func ConvertRequest(body []byte) ([]byte, string, error) {
	var raw struct {
		Model string `json:"model"`
		Input any    `json:"input"`
	}
	if err := common.Unmarshal(body, &raw); err != nil {
		return nil, "", fmt.Errorf("dashscope: failed to parse request: %w", err)
	}

	var texts []string
	switch v := raw.Input.(type) {
	case string:
		texts = []string{v}
	case []any:
		for _, item := range v {
			if s, ok := item.(string); ok {
				texts = append(texts, s)
			}
		}
	default:
		return nil, "", fmt.Errorf("dashscope: unsupported input type %T", raw.Input)
	}

	endpoint := TextEmbeddingEndpoint
	if hasMediaContent(texts) || IsMultimodalModel(raw.Model) {
		endpoint = MultimodalEmbeddingEndpoint
	}

	req := dashscopeRequest{
		Model: raw.Model,
		Input: dashscopeInput{Texts: texts},
	}

	out, err := common.Marshal(req)
	if err != nil {
		return nil, "", fmt.Errorf("dashscope: failed to marshal request: %w", err)
	}
	return out, endpoint, nil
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
