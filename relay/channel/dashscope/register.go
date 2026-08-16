package dashscope

import (
	"fmt"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relay/endpointmap"
)

// 具名转换器：把 ConvertRequest 里已验证的文本/多模态分支拆开注册。
// 判断权交给映射表（match 规则决定走哪个），转换器本身只负责塑形 + 提供端点。

// convertText 塑形为 Dashscope 文本向量格式（input.texts）。
func convertText(body []byte, _ string) ([]byte, string, error) {
	model, input, err := parseEmbeddingInput(body)
	if err != nil {
		return nil, "", err
	}
	texts, err := coerceTexts(input)
	if err != nil {
		return nil, "", err
	}
	out, err := common.Marshal(dashscopeTextRequest{Model: model, Input: dashscopeTextInput{Texts: texts}})
	if err != nil {
		return nil, "", fmt.Errorf("dashscope: failed to marshal request: %w", err)
	}
	return out, TextEmbeddingEndpoint, nil
}

// convertMultimodal 塑形为 Dashscope 多模态向量格式（input.contents + enableFusion）。
func convertMultimodal(body []byte, _ string) ([]byte, string, error) {
	model, input, err := parseEmbeddingInput(body)
	if err != nil {
		return nil, "", err
	}
	contents, err := coerceContents(input)
	if err != nil {
		return nil, "", err
	}
	out, err := common.Marshal(dashscopeMultimodalRequest{
		Model:      model,
		Input:      dashscopeMultimodalInput{Contents: contents},
		Parameters: &dashscopeMultimodalParameter{EnableFusion: true},
	})
	if err != nil {
		return nil, "", fmt.Errorf("dashscope: failed to marshal request: %w", err)
	}
	return out, MultimodalEmbeddingEndpoint, nil
}

func init() {
	endpointmap.RegisterContentAwareRequest("dashscope_text", convertText)
	endpointmap.RegisterContentAwareRequest("dashscope_multimodal", convertMultimodal)
	endpointmap.RegisterResponse("dashscope_embedding", ConvertResponse)
}

func parseEmbeddingInput(body []byte) (model string, input any, err error) {
	var raw struct {
		Model string `json:"model"`
		Input any    `json:"input"`
	}
	if err := common.Unmarshal(body, &raw); err != nil {
		return "", nil, fmt.Errorf("dashscope: failed to parse request: %w", err)
	}
	return stripModelPrefix(raw.Model), raw.Input, nil
}

func coerceTexts(input any) ([]string, error) {
	switch v := input.(type) {
	case string:
		return []string{v}, nil
	case []any:
		texts := make([]string, 0, len(v))
		for _, item := range v {
			s, ok := item.(string)
			if !ok {
				return nil, fmt.Errorf("dashscope: text embedding expects string inputs, got %T", item)
			}
			texts = append(texts, s)
		}
		return texts, nil
	default:
		return nil, fmt.Errorf("dashscope: unsupported input type %T", input)
	}
}

func coerceContents(input any) ([]any, error) {
	switch v := input.(type) {
	case string:
		return []any{map[string]any{"text": v}}, nil
	case []any:
		return v, nil
	default:
		return nil, fmt.Errorf("dashscope: unsupported input type %T", input)
	}
}
