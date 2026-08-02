package constant

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestEndpointTypeModality(t *testing.T) {
	tests := []struct {
		name     string
		et       EndpointType
		expected Modality
	}{
		{"openai", EndpointTypeOpenAI, ModalityTextLLM},
		{"openai-response", EndpointTypeOpenAIResponse, ModalityTextLLM},
		{"openai-response-compact", EndpointTypeOpenAIResponseCompact, ModalityTextLLM},
		{"anthropic", EndpointTypeAnthropic, ModalityTextLLM},
		{"gemini", EndpointTypeGemini, ModalityTextLLM},
		{"image-generation", EndpointTypeImageGeneration, ModalityImage},
		{"openai-video", EndpointTypeOpenAIVideo, ModalityVideoAsync},
		{"embeddings", EndpointTypeEmbeddings, ModalityEmbedding},
		{"jina-rerank", EndpointTypeJinaRerank, ModalityRerank},
		{"unknown", EndpointType("unknown"), ""},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := EndpointTypeModality(tt.et)
			assert.Equal(t, tt.expected, got, "EndpointTypeModality(%q)", tt.et)
		})
	}
}

func TestSuggestedEndpoint(t *testing.T) {
	tests := []struct {
		m        Modality
		expected string
	}{
		{ModalityVideoAsync, "/v1/videos/generations"},
		{ModalityImage, "/v1/images/generations"},
		{ModalityEmbedding, "/v1/embeddings"},
		{ModalityRerank, "/v1/rerank"},
		{ModalityAudio, "/v1/audio/speech"},
		{ModalityTextLLM, "/v1/chat/completions"},
		{"", ""},
	}

	for _, tt := range tests {
		t.Run(string(tt.m), func(t *testing.T) {
			got := SuggestedEndpoint(tt.m)
			assert.Equal(t, tt.expected, got, "SuggestedEndpoint(%q)", tt.m)
		})
	}
}
