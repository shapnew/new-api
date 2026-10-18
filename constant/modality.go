package constant

// Modality 模态类型（操作类别），用于路由判定
type Modality string

const (
	ModalityTextLLM    Modality = "text-llm"    // 对话/补全类
	ModalityImage      Modality = "image"       // 图像生成
	ModalityVideoAsync Modality = "video-async" // 异步视频生成
	ModalityAudio      Modality = "audio"       // 音频（TTS/ASR）
	ModalityEmbedding  Modality = "embedding"   // 向量嵌入
	ModalityRerank     Modality = "rerank"      // 重排序
)

// EndpointTypeModality 将端点类型映射到模态
func EndpointTypeModality(et EndpointType) Modality {
	switch et {
	case EndpointTypeOpenAI, EndpointTypeOpenAIResponse, EndpointTypeOpenAIResponseCompact,
		EndpointTypeAnthropic, EndpointTypeGemini:
		return ModalityTextLLM
	case EndpointTypeImageGeneration:
		return ModalityImage
	case EndpointTypeOpenAIVideo:
		return ModalityVideoAsync
	case EndpointTypeEmbeddings:
		return ModalityEmbedding
	case EndpointTypeJinaRerank:
		return ModalityRerank
	}
	return ""
}

// SuggestedEndpoint 根据模态返回建议的端点路径
func SuggestedEndpoint(m Modality) string {
	switch m {
	case ModalityVideoAsync:
		return "/v1/videos/generations"
	case ModalityImage:
		return "/v1/images/generations"
	case ModalityEmbedding:
		return "/v1/embeddings"
	case ModalityRerank:
		return "/v1/rerank"
	case ModalityAudio:
		return "/v1/audio/speech"
	case ModalityTextLLM:
		return "/v1/chat/completions"
	}
	return ""
}

// RelayFormatModality 将入站格式映射到模态
func RelayFormatModality(f string) Modality {
	switch f {
	case "openai", "openai_responses", "openai_responses_compaction",
		"claude", "gemini":
		return ModalityTextLLM
	case "openai_image", "novelai_image":
		return ModalityImage
	case "openai_audio":
		return ModalityAudio
	case "embedding":
		return ModalityEmbedding
	case "rerank":
		return ModalityRerank
	case "task":
		return ModalityVideoAsync
	case "openai_realtime":
		return ModalityTextLLM
	}
	return ""
}

// ModalityLabel 模态的中文标签（用于错误消息）
func ModalityLabel(m Modality) string {
	switch m {
	case ModalityTextLLM:
		return "文本对话"
	case ModalityImage:
		return "图像生成"
	case ModalityVideoAsync:
		return "视频生成"
	case ModalityAudio:
		return "音频"
	case ModalityEmbedding:
		return "向量嵌入"
	case ModalityRerank:
		return "重排序"
	}
	return string(m)
}
