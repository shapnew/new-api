package types

import "github.com/QuantumNous/new-api/constant"

type RelayFormat string

const (
	RelayFormatOpenAI                    RelayFormat = "openai"
	RelayFormatClaude                                = "claude"
	RelayFormatGemini                                = "gemini"
	RelayFormatOpenAIResponses                       = "openai_responses"
	RelayFormatOpenAIResponsesCompaction             = "openai_responses_compaction"
	RelayFormatOpenAIAudio                           = "openai_audio"
	RelayFormatOpenAIImage                           = "openai_image"
	RelayFormatOpenAIRealtime                        = "openai_realtime"
	RelayFormatRerank                                = "rerank"
	RelayFormatEmbedding                             = "embedding"

	RelayFormatTask    = "task"
	RelayFormatMjProxy = "mj_proxy"
)

// RelayFormatModality 将入站格式映射到模态
func RelayFormatModality(f RelayFormat) constant.Modality {
	switch f {
	case RelayFormatOpenAI, RelayFormatOpenAIResponses, RelayFormatOpenAIResponsesCompaction,
		RelayFormatClaude, RelayFormatGemini:
		return constant.ModalityTextLLM
	case RelayFormatOpenAIImage:
		return constant.ModalityImage
	case RelayFormatOpenAIAudio:
		return constant.ModalityAudio
	case RelayFormatEmbedding:
		return constant.ModalityEmbedding
	case RelayFormatRerank:
		return constant.ModalityRerank
	case RelayFormatTask:
		return constant.ModalityVideoAsync
	case RelayFormatOpenAIRealtime:
		return constant.ModalityTextLLM
	}
	return ""
}
