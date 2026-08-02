package service

import (
	"testing"

	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/types"
	"github.com/stretchr/testify/assert"
)

// =============================================================================
// RelayFormat → 模态映射（真实端点路径）
// =============================================================================

func TestRelayFormatModalityMapping(t *testing.T) {
	tests := []struct {
		format   string
		expected constant.Modality
		desc     string
	}{
		// 文本族（可互相转换）
		{"openai", constant.ModalityTextLLM, "/v1/chat/completions"},
		{"openai_responses", constant.ModalityTextLLM, "/v1/responses"},
		{"openai_responses_compaction", constant.ModalityTextLLM, "/v1/responses/compact"},
		{"claude", constant.ModalityTextLLM, "/v1/messages"},
		{"gemini", constant.ModalityTextLLM, "/v1beta/models"},
		{"openai_realtime", constant.ModalityTextLLM, "/v1/realtime (WebSocket)"},

		// 非文本族
		{"openai_image", constant.ModalityImage, "/v1/images/generations"},
		{"openai_audio", constant.ModalityAudio, "/v1/audio/speech"},
		{"embedding", constant.ModalityEmbedding, "/v1/embeddings"},
		{"rerank", constant.ModalityRerank, "/v1/rerank"},
		{"task", constant.ModalityVideoAsync, "/v1/videos/generations"},
	}

	for _, tt := range tests {
		t.Run(tt.desc, func(t *testing.T) {
			got := types.RelayFormatModality(types.RelayFormat(tt.format))
			assert.Equal(t, tt.expected, got, "格式 %s → 模态", tt.format)
		})
	}
}
