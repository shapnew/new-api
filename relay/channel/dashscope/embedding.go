package dashscope

import (
	"fmt"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

const (
	TextEmbeddingEndpoint       = "/v1/embeddings/text_embeddings"
	MultimodalEmbeddingEndpoint = "/v1/embeddings/multimodal_embeddings"
)

// dashscopeTextRequest is the native Dashscope text embedding request format.
// {"model":"text-embedding-v4", "input":{"texts":["hello"]}}
type dashscopeTextRequest struct {
	Model string         `json:"model"`
	Input dashscopeInput `json:"input"`
}

type dashscopeInput struct {
	Texts []string `json:"texts"`
}

// dashscopeMultimodalRequest is the native Dashscope multimodal embedding request format.
// {"model":"qwen3-vl-embedding", "input":{"contents":[{"text":"..."}, {"image":"url"}]}}
type dashscopeMultimodalRequest struct {
	Model string                   `json:"model"`
	Input dashscopeMultimodalInput `json:"input"`
}

type dashscopeMultimodalInput struct {
	Contents []any `json:"contents"`
}

// dashscopeResponse is the native Dashscope embedding response format.
// Text:    output.embeddings[i].text_index
// Multimodal: output.embeddings[i].index
type dashscopeResponse struct {
	Output struct {
		Embeddings []dashscopeEmbedding `json:"embeddings"`
	} `json:"output"`
	Usage struct {
		TotalTokens int `json:"total_tokens"`
	} `json:"usage"`
}

type dashscopeEmbedding struct {
	Embedding  []float64 `json:"embedding"`
	TextIndex  int       `json:"text_index"`
	Index      int       `json:"index"`
}

// GetIndex returns the correct index regardless of whether the response
// used "text_index" (text endpoint) or "index" (multimodal endpoint).
func (e dashscopeEmbedding) GetIndex() int {
	if e.Index != 0 || e.TextIndex == 0 {
		return e.Index
	}
	return e.TextIndex
}

// openaiEmbeddingResponse mirrors the OpenAI embedding response for conversion.
type openaiEmbeddingResponse struct {
	Object string                `json:"object"`
	Data   []openaiEmbeddingItem `json:"data"`
	Model  string                `json:"model"`
	Usage  openaiUsage           `json:"usage"`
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

// IsMultimodalModel checks if a model name indicates a multimodal embedding model.
func IsMultimodalModel(model string) bool {
	lower := strings.ToLower(model)
	return strings.Contains(lower, "multimodal") ||
		strings.Contains(lower, "vl") ||
		strings.Contains(lower, "vision")
}

// hasMediaContent checks if any input string looks like a media URL.
func hasMediaContent(texts []string) bool {
	for _, t := range texts {
		lower := strings.ToLower(t)
		if strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") {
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
func stripModelPrefix(model string) string {
	if idx := strings.Index(model, "/"); idx >= 0 {
		return model[idx+1:]
	}
	return model
}

// ConvertRequest transforms an OpenAI-format embedding request body into
// Dashscope native format and returns the Dashscope-specific endpoint path.
//
// Text endpoint (/v1/embeddings/text_embeddings):
//
//	OpenAI:    {"model":"text-embedding-v4", "input":"hello"}
//	Dashscope: {"model":"text-embedding-v4", "input":{"texts":["hello"]}}
//
// Multimodal endpoint (/v1/embeddings/multimodal-embeddings):
//
//	OpenAI:    {"model":"qwen3-vl", "input":[{"text":"hello"}, {"image":"url"}]}
//	Dashscope: {"model":"qwen3-vl", "input":{"contents":[{"text":"hello"}, {"image":"url"}]}}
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
		// Pure text string → text endpoint, texts format
		req := dashscopeTextRequest{
			Model: model,
			Input: dashscopeInput{Texts: []string{input}},
		}
		out, err := common.Marshal(req)
		if err != nil {
			return nil, "", fmt.Errorf("dashscope: failed to marshal request: %w", err)
		}
		return out, TextEmbeddingEndpoint, nil

	case []any:
		// Classify input: objects with text/image/video keys → multimodal, else text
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
			// Multimodal: contents format, multimodal endpoint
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

		// Pure text array → text endpoint, texts format
		req := dashscopeTextRequest{
			Model: model,
			Input: dashscopeInput{Texts: texts},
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
// Dashscope text:     {"output":{"embeddings":[{"embedding":[...],"text_index":0}]}, "usage":{"total_tokens":47}}
// Dashscope multimodal: {"output":{"embeddings":[{"embedding":[...],"index":0}]}, "usage":{"total_tokens":1558}}
// OpenAI:             {"object":"list","data":[{"object":"embedding","embedding":[...],"index":0}], "usage":{"prompt_tokens":47,"total_tokens":47}}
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
			Index:     e.GetIndex(),
		})
	}

	oaResp := openaiEmbeddingResponse{
		Object: "list",
		Data:   data,
		Model:  model,
		Usage: openaiUsage{
			PromptTokens: dsResp.Usage.TotalTokens,
			TotalTokens:  dsResp.Usage.TotalTokens,
		},
	}

	out, err := common.Marshal(oaResp)
	if err != nil {
		return nil, fmt.Errorf("dashscope: failed to marshal response: %w", err)
	}
	return out, nil
}
