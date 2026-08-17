package service

import (
	"strings"

	"github.com/QuantumNous/new-api/i18n"
)

// TranslateUpstreamError translates common upstream error messages to localized versions
func TranslateUpstreamError(lang, originalMessage string) string {
	msg := strings.ToLower(originalMessage)

	switch {
	case strings.Contains(msg, "unsupported image format"):
		return i18n.Translate(lang, i18n.MsgUpstreamUnsupportedImageFormat)
	case strings.Contains(msg, "invalid image data"):
		return i18n.Translate(lang, i18n.MsgUpstreamInvalidImageData)
	case strings.Contains(msg, "rejected by the safety system"):
		return i18n.Translate(lang, i18n.MsgUpstreamSafetyRejected)
	case strings.Contains(msg, "must not be blank"):
		return i18n.Translate(lang, i18n.MsgUpstreamMustNotBeBlank)
	case strings.Contains(msg, "incorrect api key"):
		return i18n.Translate(lang, i18n.MsgUpstreamInvalidApiKey)
	case strings.Contains(msg, "rate limit"):
		return i18n.Translate(lang, i18n.MsgUpstreamRateLimit)
	case strings.Contains(msg, "insufficient_quota") || strings.Contains(msg, "insufficient quota"):
		return i18n.Translate(lang, i18n.MsgUpstreamInsufficientQuota)
	case strings.Contains(msg, "model_not_found") || strings.Contains(msg, "does not exist"):
		return i18n.Translate(lang, i18n.MsgUpstreamModelNotFound)
	case strings.Contains(msg, "status_code=500") || strings.Contains(msg, "server error"):
		return i18n.Translate(lang, i18n.MsgUpstreamServerError)
	default:
		return originalMessage
	}
}
