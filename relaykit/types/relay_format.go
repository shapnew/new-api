package types

type RelayFormat string

const (
	RelayFormatOpenAI                    RelayFormat = "openai"
	RelayFormatClaude                                = "claude"
	RelayFormatGemini                                = "gemini"
	RelayFormatOpenAIResponses                       = "openai_responses"
	RelayFormatOpenAIResponsesCompaction             = "openai_responses_compaction"
	RelayFormatOpenAIAlphaSearch                     = "openai_alpha_search"
	RelayFormatDeepSeekTools                         = "deepseek_tools"
	RelayFormatOpenAIAudio                           = "openai_audio"
	RelayFormatOpenAIImage                           = "openai_image"
	RelayFormatOpenAIRealtime                        = "openai_realtime"
	RelayFormatRerank                                = "rerank"
	RelayFormatEmbedding                             = "embedding"

	// RelayFormatNovelAIImage is the NovelAI native /ai/generate-image
	// contract: the client body is forwarded upstream unchanged and the
	// upstream ZIP archive is streamed back unchanged. It is deliberately
	// separate from RelayFormatOpenAIImage, whose adaptor converts the request
	// into NovelAI shape and rebuilds the response as OpenAI-format JSON.
	RelayFormatNovelAIImage = "novelai_image"

	RelayFormatTask    = "task"
	RelayFormatMjProxy = "mj_proxy"
)
