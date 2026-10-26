package common

import (
	"testing"

	"github.com/QuantumNous/new-api/constant"
)

func TestIsChatNativeImageModel(t *testing.T) {
	yes := []string{"gemini-2.5-flash-image", "gemini-3-pro-image-preview", "Gemini-3.1-Flash-Image", "nano-banana", "nano-banana-pro", "google/gemini-2.5-flash-image", " nano-banana-2 ", "gemini-nano-banana-2.1"}
	no := []string{"gpt-image-1", "imagen-4.0-generate-001", "gemini-2.5-pro", "dall-e-3", "qwen-image", "flux-1", "nai-diffusion-4-5-full", "banana", "my-gemini-3-pro-image"}
	for _, name := range yes {
		if !IsChatNativeImageModel(name) {
			t.Errorf("%q should draw through chat", name)
		}
	}
	for _, name := range no {
		if IsChatNativeImageModel(name) {
			t.Errorf("%q should not draw through chat", name)
		}
	}
}

func TestModelAcceptsRelayFormat(t *testing.T) {
	cases := []struct {
		modality constant.Modality
		format   string
		model    string
		want     bool
	}{
		// unchanged behavior
		{constant.ModalityTextLLM, "openai", "gpt-4.1", true},
		{constant.ModalityTextLLM, "openai_image", "gpt-4.1", true},
		{"", "openai", "unknown", true},
		{constant.ModalityImage, "openai_image", "gpt-image-1", true},
		{constant.ModalityImage, "openai", "gpt-image-1", false},
		{constant.ModalityImage, "gemini", "imagen-4.0-generate-001", false},
		{constant.ModalityVideoAsync, "openai", "veo-3.0-generate-001", false},
		{constant.ModalityEmbedding, "openai", "text-embedding-3-small", false},
		// chat-native image models also take chat and generateContent
		{constant.ModalityImage, "openai_image", "gemini-3-pro-image-preview", true},
		{constant.ModalityImage, "openai", "gemini-3-pro-image-preview", true},
		{constant.ModalityImage, "gemini", "gemini-2.5-flash-image", true},
		{constant.ModalityImage, "openai", "nano-banana-pro", true},
		// ...but not formats that would need a conversion
		{constant.ModalityImage, "claude", "gemini-3-pro-image-preview", false},
		{constant.ModalityImage, "openai_responses", "gemini-3-pro-image-preview", false},
		{constant.ModalityImage, "openai_realtime", "gemini-3-pro-image-preview", false},
		{constant.ModalityImage, "embedding", "gemini-3-pro-image-preview", false},
	}
	for _, tc := range cases {
		if got := ModelAcceptsRelayFormat(tc.modality, tc.format, tc.model); got != tc.want {
			t.Errorf("%s via %s (%s): got %v, want %v", tc.model, tc.format, tc.modality, got, tc.want)
		}
	}
}
