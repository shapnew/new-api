package common

import (
	"strings"

	"github.com/QuantumNous/new-api/constant"
)

// IsChatNativeImageModel reports whether an image model draws through chat:
// Gemini's native image models ("Nano Banana": gemini-*-image*, *nano-banana*)
// answer a chat (or Gemini generateContent) request with the picture in the
// reply. A vendor prefix such as "google/" is ignored.
func IsChatNativeImageModel(modelName string) bool {
	lower := strings.ToLower(strings.TrimSpace(modelName))
	if index := strings.LastIndex(lower, "/"); index >= 0 {
		lower = lower[index+1:]
	}
	if strings.Contains(lower, "nano-banana") {
		return true
	}
	return strings.HasPrefix(lower, "gemini-") && strings.Contains(lower, "-image")
}

// chatNativeImageFormats are the relay formats that reach a chat-native image
// model without any conversion of meaning: OpenAI chat and Gemini
// generateContent. The image entry keeps working as before.
var chatNativeImageFormats = map[string]bool{
	"openai": true,
	"gemini": true,
}

// ModelAcceptsRelayFormat reports whether a request in relayFormat may reach
// a model of modelModality (red line 2: a cross-modality mismatch is an error,
// never a forced conversion). Text models and same-modality requests pass;
// so does a chat or generateContent request to a model that natively draws
// through chat.
func ModelAcceptsRelayFormat(modelModality constant.Modality, relayFormat string, modelName string) bool {
	if modelModality == "" || modelModality == constant.ModalityTextLLM {
		return true
	}
	if modelModality == constant.RelayFormatModality(relayFormat) {
		return true
	}
	return modelModality == constant.ModalityImage && chatNativeImageFormats[relayFormat] && IsChatNativeImageModel(modelName)
}
