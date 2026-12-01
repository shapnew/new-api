package common

import (
	"testing"

	"github.com/QuantumNous/new-api/constant"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestIsVideoModel(t *testing.T) {
	tests := []struct {
		name     string
		model    string
		expected bool
	}{
		// HappyHorse 模型
		{"happyhorse t2v 1.0", "happyhorse-1.0-t2v", true},
		{"happyhorse i2v 1.1", "happyhorse-1.1-i2v", true},
		{"happyhorse r2v", "happyhorse-1.0-r2v", true},
		{"happyhorse with resolution", "happyhorse-1.1-t2v-720p", true},
		{"grok imagine video", "grok-imagine-video", true},
		{"Veo generation", "veo-3.1-generate-preview", true},
		{"Sora", "sora-2", true},

		// Wan2.7 模型
		{"wan2.7 t2v", "wan2.7-t2v", true},
		{"wan2.7 i2v", "wan2.7-i2v", true},
		{"wan2.7 r2v", "wan2.7-r2v", true},
		{"wan2.7 image", "wan2.7-image", false},         // image 不含 t2v/i2v/r2v
		{"wan2.7 image-pro", "wan2.7-image-pro", false}, // image-pro 不含 t2v/i2v/r2v

		// 非视频模型
		{"gpt-4o", "gpt-4o", false},
		{"claude-sonnet-4-20250514", "claude-sonnet-4-20250514", false},
		{"dall-e-3", "dall-e-3", false},
		{"text-embedding-3-small", "text-embedding-3-small", false},
		{"empty", "", false},

		// 大小写不敏感
		{"happyhorse uppercase", "HappyHorse-1.0-T2V", true},
		{"wan2.7 mixed case", "WAN2.7-I2V", true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := IsVideoModel(tt.model)
			assert.Equal(t, tt.expected, got, "IsVideoModel(%q)", tt.model)
		})
	}
}

func TestIsImageGenerationModelRealWorldNames(t *testing.T) {
	models := []string{
		"gpt-image-2",
		"gemini-3.1-flash-image-preview",
		"image-2",
		"wan2.7-image-pro",
		"dall-e-3",
		"flux-1.1-pro",
	}

	for _, model := range models {
		assert.True(t, IsImageGenerationModel(model), "IsImageGenerationModel(%q)", model)
	}
	assert.False(t, IsImageGenerationModel("gpt-5.4"))
}

func TestGetEndpointTypesByChannelTypeInfersNonChatModels(t *testing.T) {
	tests := []struct {
		name       string
		model      string
		endpoint   constant.EndpointType
		defaultURL string
	}{
		{
			name:       "image model",
			model:      "gpt-image-2",
			endpoint:   constant.EndpointTypeImageGeneration,
			defaultURL: "/v1/images/generations",
		},
		{
			name:       "video model",
			model:      "happyhorse-1.1-t2v-720p",
			endpoint:   constant.EndpointTypeOpenAIVideo,
			defaultURL: "/v1/videos/generations",
		},
		{
			name:       "named video model",
			model:      "grok-imagine-video",
			endpoint:   constant.EndpointTypeOpenAIVideo,
			defaultURL: "/v1/videos/generations",
		},
		{
			name:       "embedding model",
			model:      "text-embedding-v4",
			endpoint:   constant.EndpointTypeEmbeddings,
			defaultURL: "/v1/embeddings",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			endpoints := GetEndpointTypesByChannelType(constant.ChannelTypeOpenAI, tt.model)
			assert.Contains(t, endpoints, tt.endpoint)
			info, ok := GetDefaultEndpointInfo(tt.endpoint)
			require.True(t, ok)
			assert.Equal(t, tt.defaultURL, info.Path)
		})
	}
}

func TestSplitModelResolution(t *testing.T) {
	tests := []struct {
		name         string
		model        string
		expectedBase string
		expectedRes  string
	}{
		// HappyHorse 模型 + 分辨率后缀
		{"happyhorse-1.0-t2v-720p", "happyhorse-1.0-t2v-720p", "happyhorse-1.0-t2v", "720P"},
		{"happyhorse-1.0-t2v-1080p", "happyhorse-1.0-t2v-1080p", "happyhorse-1.0-t2v", "1080P"},
		{"happyhorse-1.1-i2v-720p", "happyhorse-1.1-i2v-720p", "happyhorse-1.1-i2v", "720P"},
		{"happyhorse-1.1-r2v-1080p", "happyhorse-1.1-r2v-1080p", "happyhorse-1.1-r2v", "1080P"},

		// Wan2.7 模型 + 分辨率后缀
		{"wan2.7-t2v-720p", "wan2.7-t2v-720p", "wan2.7-t2v", "720P"},
		{"wan2.7-i2v-1080p", "wan2.7-i2v-1080p", "wan2.7-i2v", "1080P"},

		// 不带后缀的模型名
		{"happyhorse-1.0-t2v", "happyhorse-1.0-t2v", "happyhorse-1.0-t2v", ""},
		{"happyhorse-1.1-i2v", "happyhorse-1.1-i2v", "happyhorse-1.1-i2v", ""},
		{"wan2.7-t2v", "wan2.7-t2v", "wan2.7-t2v", ""},
		{"wan2.7-image", "wan2.7-image", "wan2.7-image", ""},

		// 非视频模型
		{"gpt-4o", "gpt-4o", "gpt-4o", ""},
		{"claude-sonnet-4-20250514", "claude-sonnet-4-20250514", "claude-sonnet-4-20250514", ""},
		{"dall-e-3", "dall-e-3", "dall-e-3", ""},

		// 大小写处理
		{"lowercase suffix", "happyhorse-1.1-t2v-720p", "happyhorse-1.1-t2v", "720P"},
		{"uppercase suffix", "happyhorse-1.1-t2v-720P", "happyhorse-1.1-t2v", "720P"},
		{"mixed case suffix", "happyhorse-1.1-t2v-720P", "happyhorse-1.1-t2v", "720P"},

		// 边界情况
		{"empty string", "", "", ""},
		{"just 720p no dash", "720p", "720p", ""}, // 无 - 前缀不解析
		{"dash only", "-", "-", ""},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			base, res := SplitModelResolution(tt.model)
			require.Equal(t, tt.expectedBase, base, "base for %q", tt.model)
			require.Equal(t, tt.expectedRes, res, "resolution for %q", tt.model)
		})
	}
}

func TestGetModelModalityFromEndpoints(t *testing.T) {
	tests := []struct {
		name             string
		endpointTypes    []constant.EndpointType
		modelName        string
		expectedModality constant.Modality
	}{
		// 能力表判定
		{
			"openai endpoint → text-llm",
			[]constant.EndpointType{constant.EndpointTypeOpenAI},
			"gpt-4o", constant.ModalityTextLLM,
		},
		{
			"anthropic endpoint → text-llm",
			[]constant.EndpointType{constant.EndpointTypeAnthropic},
			"claude-sonnet-4-20250514", constant.ModalityTextLLM,
		},
		{
			"image-generation endpoint → image",
			[]constant.EndpointType{constant.EndpointTypeImageGeneration},
			"dall-e-3", constant.ModalityImage,
		},
		{
			"openai-video endpoint → video-async",
			[]constant.EndpointType{constant.EndpointTypeOpenAIVideo},
			"sora-1", constant.ModalityVideoAsync,
		},
		{
			"embeddings endpoint → embedding",
			[]constant.EndpointType{constant.EndpointTypeEmbeddings},
			"text-embedding-3-small", constant.ModalityEmbedding,
		},
		{
			"jina-rerank endpoint → rerank",
			[]constant.EndpointType{constant.EndpointTypeJinaRerank},
			"jina-rerank-v1", constant.ModalityRerank,
		},
		{
			"image-generation prepended before openai → image",
			[]constant.EndpointType{constant.EndpointTypeImageGeneration, constant.EndpointTypeOpenAI},
			"gpt-image-1", constant.ModalityImage,
		},

		// 特征判定回退
		{
			"empty endpoints + image model → image",
			nil, "dall-e-3", constant.ModalityImage,
		},
		{
			"empty endpoints + video model → video-async",
			nil, "happyhorse-1.1-t2v", constant.ModalityVideoAsync,
		},
		{
			"empty endpoints + unknown model → text-llm (default)",
			nil, "some-random-model", constant.ModalityTextLLM,
		},
		{
			"empty endpoints + empty model → text-llm (default)",
			nil, "", constant.ModalityTextLLM,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := GetModelModalityFromEndpoints(tt.endpointTypes, tt.modelName)
			assert.Equal(t, tt.expectedModality, got)
		})
	}
}

func TestModelSupportsFormat(t *testing.T) {
	tests := []struct {
		name          string
		endpointTypes []constant.EndpointType
		modelName     string
		format        constant.Modality
		expected      bool
	}{
		// 文本模型 + 文本端点 → 兼容
		{"text model + text-llm", []constant.EndpointType{constant.EndpointTypeOpenAI}, "gpt-4o", constant.ModalityTextLLM, true},
		{"text model + image", []constant.EndpointType{constant.EndpointTypeOpenAI}, "gpt-4o", constant.ModalityImage, false},

		// 视频模型 + task → 兼容
		{"video model + video-async", []constant.EndpointType{constant.EndpointTypeOpenAIVideo}, "sora-1", constant.ModalityVideoAsync, true},
		{"video model + text-llm", []constant.EndpointType{constant.EndpointTypeOpenAIVideo}, "sora-1", constant.ModalityTextLLM, false},

		// 图像模型 + image → 兼容
		{"image model + image", []constant.EndpointType{constant.EndpointTypeImageGeneration}, "dall-e-3", constant.ModalityImage, true},
		{"image model + text-llm", []constant.EndpointType{constant.EndpointTypeImageGeneration}, "dall-e-3", constant.ModalityTextLLM, false},

		// HappyHorse 视频模型
		{"happyhorse + video-async", nil, "happyhorse-1.1-t2v", constant.ModalityVideoAsync, true},
		{"happyhorse + text-llm", nil, "happyhorse-1.1-t2v", constant.ModalityTextLLM, false},

		// embedding
		{"embedding + embedding", []constant.EndpointType{constant.EndpointTypeEmbeddings}, "text-embedding-3-small", constant.ModalityEmbedding, true},
		{"embedding + text-llm", []constant.EndpointType{constant.EndpointTypeEmbeddings}, "text-embedding-3-small", constant.ModalityTextLLM, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := ModelSupportsFormat(tt.endpointTypes, tt.modelName, tt.format)
			assert.Equal(t, tt.expected, got)
		})
	}
}

func TestSuggestChannelType(t *testing.T) {
	tests := []struct {
		name     string
		baseURL  string
		models   []string
		expected int
	}{
		{"numspirit domain", "https://api.numspirit.com/v1", nil, constant.ChannelTypeSiliEvo},
		{"silievo domain → no suggestion", "https://api.silievo.com/v1", nil, 0},
		{"video model in list → no suggestion", "https://api.example.com/v1", []string{"wan2.7-t2v"}, 0},
		{"openai model → no suggestion", "https://api.openai.com/v1", []string{"gpt-4o"}, 0},
		{"empty → no suggestion", "", nil, 0},
		{"image model → no suggestion", "https://api.example.com/v1", []string{"dall-e-3"}, 0},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := SuggestChannelType(tt.baseURL, tt.models)
			assert.Equal(t, tt.expected, got)
		})
	}
}

// /v1/models reports the DeepSeek Search and Fetch routing names with their
// own endpoint on the channels that relay them; chat models report every
// protocol DeepSeek serves.
func TestDeepSeekToolRoutingNamesReportTheirEndpoint(t *testing.T) {
	for _, channelType := range []int{constant.ChannelTypeDeepSeek, constant.ChannelTypeNewAPI} {
		assert.Equal(t, []constant.EndpointType{constant.EndpointTypeDeepSeekToolsSearch}, common.GetEndpointTypesByChannelType(channelType, constant.DeepSeekSearchModel))
		assert.Equal(t, []constant.EndpointType{constant.EndpointTypeDeepSeekToolsFetch}, common.GetEndpointTypesByChannelType(channelType, constant.DeepSeekFetchModel))
	}
	assert.Equal(t, []constant.EndpointType{
		constant.EndpointTypeOpenAI,
		constant.EndpointTypeOpenAIResponse,
		constant.EndpointTypeAnthropic,
	}, common.GetEndpointTypesByChannelType(constant.ChannelTypeDeepSeek, "deepseek-flash"))
}
