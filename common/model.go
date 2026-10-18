package common

import (
	"regexp"
	"strings"
)

var (
	// OpenAIResponseOnlyModels is a list of models that are only available for OpenAI responses.
	OpenAIResponseOnlyModels = []string{
		"o3-pro",
		"o3-deep-research",
		"o4-mini-deep-research",
	}
	ImageGenerationModels = []string{
		"dall-e-3",
		"dall-e-2",
		"prefix:dall-e", // Deprecated upstream models; retained for compatible routes.
		"gpt-image-1",
		"gpt-image-",
		"image-",
		"-image-",
		"-image",
		"qwen-image",
		"z-image",
		"wan2.7-image-pro",
		"wan2.7-image",
		"wan2.6-image",
		"wan2.6-t2i",
		"wan2.5-t2i-preview",
		"wan2.2-t2i-flash",
		"wan2.2-t2i-plus",
		"wanx2.1-t2i-turbo",
		"wanx2.1-t2i-plus",
		"wanx2.0-t2i-turbo",
		"prefix:imagen-",
		"flux-",
		"flux.1-",
		// NovelAI image models. They share no keyword with the entries above, so
		// the prefix is what keeps them classified as image generation.
		"prefix:nai-diffusion-",
	}
	OpenAITextModels = []string{
		"gpt-",
		"o1",
		"o3",
		"o4",
		"chatgpt",
	}
	// VideoModels 视频生成模型前缀/关键词
	VideoModels = []string{
		"prefix:happyhorse-",
		"grok-imagine-video",
		"veo-",
		"sora",
		"kling",
		"hailuo",
		"seedance",
		"-video",
		"-t2v",
		"-i2v",
		"-r2v",
	}
	// EmbeddingModels 向量嵌入模型关键词
	EmbeddingModels = []string{
		"embedding",
		"embed",
		"voyage",
	}
	// RerankModels 重排序模型关键词
	RerankModels = []string{
		"rerank",
	}
)

func IsOpenAIResponseOnlyModel(modelName string) bool {
	for _, m := range OpenAIResponseOnlyModels {
		if strings.Contains(modelName, m) {
			return true
		}
	}
	return false
}

func IsImageGenerationModel(modelName string) bool {
	modelName = strings.ToLower(modelName)
	for _, m := range ImageGenerationModels {
		if prefix, ok := strings.CutPrefix(m, "prefix:"); ok {
			if strings.HasPrefix(modelName, prefix) {
				return true
			}
			continue
		}
		if strings.Contains(modelName, m) {
			return true
		}
	}
	return false
}

func IsOpenAITextModel(modelName string) bool {
	modelName = strings.ToLower(modelName)
	for _, m := range OpenAITextModels {
		if strings.Contains(modelName, m) {
			return true
		}
	}
	return false
}

// IsVideoModel 判断模型是否为视频生成模型
func IsVideoModel(modelName string) bool {
	modelName = strings.ToLower(modelName)
	for _, m := range VideoModels {
		if strings.HasPrefix(m, "prefix:") {
			if strings.HasPrefix(modelName, strings.TrimPrefix(m, "prefix:")) {
				return true
			}
		} else if strings.Contains(modelName, m) {
			return true
		}
	}
	return false
}

// IsEmbeddingModel 判断模型是否为向量嵌入模型
func IsEmbeddingModel(modelName string) bool {
	modelName = strings.ToLower(modelName)
	for _, m := range EmbeddingModels {
		if strings.Contains(modelName, m) {
			return true
		}
	}
	return false
}

// IsRerankModel 判断模型是否为重排序模型
func IsRerankModel(modelName string) bool {
	modelName = strings.ToLower(modelName)
	for _, m := range RerankModels {
		if strings.Contains(modelName, m) {
			return true
		}
	}
	return false
}

// resSuffix 匹配模型名末尾的分辨率后缀，如 -720p, -1080p
var resSuffix = regexp.MustCompile(`(?i)-(\d+p)$`)

// SplitModelResolution 解析模型名中的分辨率后缀
// 例如: "happyhorse-1.1-t2v-720p" → ("happyhorse-1.1-t2v", "720P")
// 不带后缀的模型名原样返回: "happyhorse-1.1-t2v" → ("happyhorse-1.1-t2v", "")
func SplitModelResolution(model string) (base, resolution string) {
	m := resSuffix.FindStringSubmatch(model)
	if m == nil {
		return model, ""
	}
	return strings.TrimSuffix(model, m[0]), strings.ToUpper(m[1])
}
