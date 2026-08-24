package relay_convert

import (
	"bytes"
	"fmt"
	"io"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/relayconvert"
	"github.com/QuantumNous/new-api/relaykit/types"
)

// ConvertRequestFormat 在 text-llm 族内转换请求格式
// 返回转换后的 body reader，若无需转换则返回 nil
func ConvertRequestFormat(body []byte, from, to types.RelayFormat) (io.Reader, error) {
	if from == to {
		return nil, nil // 无需转换
	}

	// chat ↔ responses
	if from == types.RelayFormatOpenAI && to == types.RelayFormatOpenAIResponses {
		return chatToResponses(body)
	}
	if from == types.RelayFormatOpenAIResponses && to == types.RelayFormatOpenAI {
		return responsesToChat(body)
	}

	// chat ↔ responses_compact (同 responses)
	if from == types.RelayFormatOpenAI && to == types.RelayFormatOpenAIResponsesCompaction {
		return chatToResponses(body)
	}
	if from == types.RelayFormatOpenAIResponsesCompaction && to == types.RelayFormatOpenAI {
		return responsesToChat(body)
	}

	// responses ↔ responses_compact (无需转换，格式相同)
	if (from == types.RelayFormatOpenAIResponses && to == types.RelayFormatOpenAIResponsesCompaction) ||
		(from == types.RelayFormatOpenAIResponsesCompaction && to == types.RelayFormatOpenAIResponses) {
		return nil, nil
	}

	// claude ↔ openai (声明接口，暂返回错误)
	if from == types.RelayFormatClaude || to == types.RelayFormatClaude {
		return nil, fmt.Errorf("claude format conversion not yet supported; use /v1/chat/completions or /v1/responses endpoint instead")
	}

	// gemini ↔ openai (TODO: 后续实现)
	if from == types.RelayFormatGemini || to == types.RelayFormatGemini {
		return nil, fmt.Errorf("gemini format conversion not yet supported")
	}

	return nil, fmt.Errorf("no converter available for %s → %s", from, to)
}

func chatToResponses(body []byte) (io.Reader, error) {
	var req dto.GeneralOpenAIRequest
	if err := common.Unmarshal(body, &req); err != nil {
		return nil, fmt.Errorf("unmarshal chat request: %w", err)
	}
	resp, err := relayconvert.ChatCompletionsRequestToResponsesRequest(&req)
	if err != nil {
		return nil, fmt.Errorf("convert chat→responses: %w", err)
	}
	data, err := common.Marshal(resp)
	if err != nil {
		return nil, fmt.Errorf("marshal responses request: %w", err)
	}
	return bytes.NewReader(data), nil
}

func responsesToChat(body []byte) (io.Reader, error) {
	var req dto.OpenAIResponsesRequest
	if err := common.Unmarshal(body, &req); err != nil {
		return nil, fmt.Errorf("unmarshal responses request: %w", err)
	}
	chatReq := responsesToChatRequest(&req)
	data, err := common.Marshal(chatReq)
	if err != nil {
		return nil, fmt.Errorf("marshal chat request: %w", err)
	}
	return bytes.NewReader(data), nil
}

// responsesToChatRequest 将 Responses 格式请求转换为 Chat Completions 格式
func responsesToChatRequest(req *dto.OpenAIResponsesRequest) *dto.GeneralOpenAIRequest {
	chatReq := &dto.GeneralOpenAIRequest{
		Model: req.Model,
	}

	// instructions → system message
	if len(req.Instructions) > 0 {
		var instructions string
		_ = common.Unmarshal(req.Instructions, &instructions)
		if instructions != "" {
			chatReq.Messages = append(chatReq.Messages, dto.Message{
				Role:    "system",
				Content: instructions,
			})
		}
	}

	// input → messages
	// P1-7: Handle both string and array content types
	if len(req.Input) > 0 {
		var inputItems []any
		_ = common.Unmarshal(req.Input, &inputItems)
		for _, item := range inputItems {
			if m, ok := item.(map[string]any); ok {
				role, _ := m["role"].(string)
				if role == "" {
					continue
				}

				var content string
				switch cv := m["content"].(type) {
				case string:
					content = cv
				case []any:
					// P1-7: Extract text from content blocks array
					var sb strings.Builder
					for _, blk := range cv {
						if bm, ok := blk.(map[string]any); ok {
							if txt, ok := bm["text"].(string); ok {
								sb.WriteString(txt)
							}
						}
					}
					content = sb.String()
				}

				if content != "" {
					chatReq.Messages = append(chatReq.Messages, dto.Message{
						Role:    role,
						Content: content,
					})
				}
			}
		}
	}

	if req.MaxOutputTokens != nil && *req.MaxOutputTokens > 0 {
		chatReq.MaxTokens = req.MaxOutputTokens
	}

	return chatReq
}
