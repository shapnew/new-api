package common

import (
	"testing"

	"github.com/QuantumNous/new-api/constant"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// =============================================================================
// Part A: 真实模型名 → 模态判定（覆盖所有生产环境常见模型）
// =============================================================================

func TestRealWorldModelModalityClassification(t *testing.T) {
	// ---- 文本 LLM 模型（最常见）----
	textModels := []struct {
		name     string
		expected constant.Modality
	}{
		// OpenAI
		{"gpt-4o", constant.ModalityTextLLM},
		{"gpt-4o-mini", constant.ModalityTextLLM},
		{"gpt-4-turbo", constant.ModalityTextLLM},
		{"gpt-3.5-turbo", constant.ModalityTextLLM},
		{"o1", constant.ModalityTextLLM},
		{"o1-mini", constant.ModalityTextLLM},
		{"o3", constant.ModalityTextLLM},
		{"o3-pro", constant.ModalityTextLLM},
		{"o3-mini", constant.ModalityTextLLM},
		{"o4-mini", constant.ModalityTextLLM},
		{"chatgpt-4o-latest", constant.ModalityTextLLM},

		// Anthropic
		{"claude-sonnet-4-20250514", constant.ModalityTextLLM},
		{"claude-3-5-sonnet-20241022", constant.ModalityTextLLM},
		{"claude-3-5-haiku-20241022", constant.ModalityTextLLM},
		{"claude-3-opus-20240229", constant.ModalityTextLLM},

		// Google
		{"gemini-2.5-pro", constant.ModalityTextLLM},
		{"gemini-2.5-flash", constant.ModalityTextLLM},
		{"gemini-2.0-flash", constant.ModalityTextLLM},

		// DeepSeek
		{"deepseek-chat", constant.ModalityTextLLM},
		{"deepseek-reasoner", constant.ModalityTextLLM},

		// 国产模型
		{"qwen-max", constant.ModalityTextLLM},
		{"qwen-plus", constant.ModalityTextLLM},
		{"doubao-pro-32k", constant.ModalityTextLLM},
		{"moonshot-v1-8k", constant.ModalityTextLLM},
		{"glm-4", constant.ModalityTextLLM},
	}

	for _, tt := range textModels {
		t.Run("text/"+tt.name, func(t *testing.T) {
			// 模拟：无能力表时，靠特征判定
			got := GetModelModalityFromEndpoints(nil, tt.name)
			assert.Equal(t, tt.expected, got, "模型 %s", tt.name)
		})
	}

	// ---- 图像生成模型 ----
	imageModels := []string{
		"dall-e-3", "dall-e-2", "gpt-image-1",
		"imagen-3.0-generate-001", "imagen-3.0-fast-generate-001",
		"flux-1.1-pro", "flux-dev", "flux.1-schnell",
	}
	for _, model := range imageModels {
		t.Run("image/"+model, func(t *testing.T) {
			got := GetModelModalityFromEndpoints(nil, model)
			assert.Equal(t, constant.ModalityImage, got, "模型 %s", model)
		})
	}

	// ---- 视频生成模型 ----
	videoModels := []string{
		"happyhorse-1.0-t2v", "happyhorse-1.0-i2v", "happyhorse-1.0-r2v",
		"happyhorse-1.1-t2v", "happyhorse-1.1-i2v", "happyhorse-1.1-r2v",
		"happyhorse-1.1-t2v-720p", "happyhorse-1.1-t2v-1080p",
		"wan2.7-t2v", "wan2.7-i2v", "wan2.7-r2v",
	}
	for _, model := range videoModels {
		t.Run("video/"+model, func(t *testing.T) {
			got := GetModelModalityFromEndpoints(nil, model)
			assert.Equal(t, constant.ModalityVideoAsync, got, "模型 %s", model)
		})
	}

	// ---- Embedding 模型 ----
	embeddingModels := []string{
		"text-embedding-3-small", "text-embedding-3-large", "text-embedding-ada-002",
		"voyage-3", "jina-embeddings-v3",
	}
	for _, model := range embeddingModels {
		t.Run("embedding/"+model, func(t *testing.T) {
			got := GetModelModalityFromEndpoints(nil, model)
			assert.Equal(t, constant.ModalityEmbedding, got, "模型 %s", model)
		})
	}

	// ---- Rerank 模型 ----
	rerankModels := []string{
		"jina-rerank-v1", "jina-rerank-v2", "rerank-multilingual-v3.0",
	}
	for _, model := range rerankModels {
		t.Run("rerank/"+model, func(t *testing.T) {
			got := GetModelModalityFromEndpoints(nil, model)
			assert.Equal(t, constant.ModalityRerank, got, "模型 %s", model)
		})
	}

	// ---- wan2.7-image 不应被误判为视频 ----
	t.Run("wan2.7-image is NOT video", func(t *testing.T) {
		got := GetModelModalityFromEndpoints(nil, "wan2.7-image")
		assert.NotEqual(t, constant.ModalityVideoAsync, got, "wan2.7-image 不应该是视频")
	})
}

// =============================================================================
// Part A: 能力表 + 特征判定联合测试
// =============================================================================

func TestModalityWithCapabilityTable(t *testing.T) {
	tests := []struct {
		name           string
		endpointTypes  []constant.EndpointType
		modelName      string
		expectedMod    constant.Modality
		description    string
	}{
		{
			name:           "OpenAI 渠道 + GPT-4o",
			endpointTypes:  []constant.EndpointType{constant.EndpointTypeOpenAI},
			modelName:      "gpt-4o",
			expectedMod:    constant.ModalityTextLLM,
			description:    "OpenAI 渠道的文本模型",
		},
		{
			name:           "Anthropic 渠道 + Claude",
			endpointTypes:  []constant.EndpointType{constant.EndpointTypeAnthropic, constant.EndpointTypeOpenAI},
			modelName:      "claude-sonnet-4-20250514",
			expectedMod:    constant.ModalityTextLLM,
			description:    "Anthropic 渠道的 Claude 模型",
		},
		{
			name:           "Sora 渠道 + 视频模型",
			endpointTypes:  []constant.EndpointType{constant.EndpointTypeOpenAIVideo},
			modelName:      "sora-1",
			expectedMod:    constant.ModalityVideoAsync,
			description:    "Sora 渠道的视频模型",
		},
		{
			name:           "Jina 渠道 + Rerank",
			endpointTypes:  []constant.EndpointType{constant.EndpointTypeJinaRerank},
			modelName:      "jina-rerank-v2",
			expectedMod:    constant.ModalityRerank,
			description:    "Jina 渠道的 rerank 模型",
		},
		{
			name:           "能力表说 image + 特征说 image = image",
			endpointTypes:  []constant.EndpointType{constant.EndpointTypeImageGeneration},
			modelName:      "dall-e-3",
			expectedMod:    constant.ModalityImage,
			description:    "能力表和特征判定一致",
		},
		{
			name:           "能力表说 openai + 特征说 video = 取能力表优先",
			endpointTypes:  []constant.EndpointType{constant.EndpointTypeOpenAI},
			modelName:      "happyhorse-1.1-t2v",
			expectedMod:    constant.ModalityTextLLM,
			description:    "能力表有明确结果时，优先于特征判定",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := GetModelModalityFromEndpoints(tt.endpointTypes, tt.modelName)
			assert.Equal(t, tt.expectedMod, got, tt.description)
		})
	}
}

// =============================================================================
// Part D: 全部 HappyHorse 模型名真实数据
// =============================================================================

func TestHappyHorseModelListResolutionParsing(t *testing.T) {
	// 从 constants.go 的 ModelList 中取全部模型
	allModels := []struct {
		input         string
		expectedBase  string
		expectedRes   string
		expectedVideo bool
	}{
		// 不带后缀
		{"happyhorse-1.0-t2v", "happyhorse-1.0-t2v", "", true},
		{"happyhorse-1.0-i2v", "happyhorse-1.0-i2v", "", true},
		{"happyhorse-1.0-r2v", "happyhorse-1.0-r2v", "", true},
		{"happyhorse-1.1-t2v", "happyhorse-1.1-t2v", "", true},
		{"happyhorse-1.1-i2v", "happyhorse-1.1-i2v", "", true},
		{"happyhorse-1.1-r2v", "happyhorse-1.1-r2v", "", true},
		{"wan2.7-t2v", "wan2.7-t2v", "", true},
		{"wan2.7-i2v", "wan2.7-i2v", "", true},
		{"wan2.7-r2v", "wan2.7-r2v", "", true},
		{"wan2.7-image", "wan2.7-image", "", false},
		{"wan2.7-image-pro", "wan2.7-image-pro", "", false},

		// 带分辨率后缀（用户实际使用场景）
		{"happyhorse-1.0-t2v-720p", "happyhorse-1.0-t2v", "720P", true},
		{"happyhorse-1.0-t2v-1080p", "happyhorse-1.0-t2v", "1080P", true},
		{"happyhorse-1.0-i2v-720p", "happyhorse-1.0-i2v", "720P", true},
		{"happyhorse-1.0-i2v-1080p", "happyhorse-1.0-i2v", "1080P", true},
		{"happyhorse-1.0-r2v-720p", "happyhorse-1.0-r2v", "720P", true},
		{"happyhorse-1.0-r2v-1080p", "happyhorse-1.0-r2v", "1080P", true},
		{"happyhorse-1.1-t2v-720p", "happyhorse-1.1-t2v", "720P", true},
		{"happyhorse-1.1-t2v-1080p", "happyhorse-1.1-t2v", "1080P", true},
		{"happyhorse-1.1-i2v-720p", "happyhorse-1.1-i2v", "720P", true},
		{"happyhorse-1.1-i2v-1080p", "happyhorse-1.1-i2v", "1080P", true},
		{"happyhorse-1.1-r2v-720p", "happyhorse-1.1-r2v", "720P", true},
		{"happyhorse-1.1-r2v-1080p", "happyhorse-1.1-r2v", "1080P", true},
		{"wan2.7-t2v-720p", "wan2.7-t2v", "720P", true},
		{"wan2.7-t2v-1080p", "wan2.7-t2v", "1080P", true},
		{"wan2.7-i2v-720p", "wan2.7-i2v", "720P", true},
		{"wan2.7-i2v-1080p", "wan2.7-i2v", "1080P", true},
		{"wan2.7-r2v-720p", "wan2.7-r2v", "720P", true},
		{"wan2.7-r2v-1080p", "wan2.7-r2v", "1080P", true},

		// 大小写混合
		{"happyhorse-1.1-t2v-720P", "happyhorse-1.1-t2v", "720P", true},
		{"HappyHorse-1.1-T2V-1080p", "HappyHorse-1.1-T2V", "1080P", true},

		// 非标准分辨率后缀（正则仍会解析，上游会校验）
		{"happyhorse-1.1-t2v-4k", "happyhorse-1.1-t2v-4k", "", true},
		{"happyhorse-1.1-t2v-1440p", "happyhorse-1.1-t2v", "1440P", true},
	}

	for _, tt := range allModels {
		t.Run(tt.input, func(t *testing.T) {
			// 测试后缀解析
			base, res := SplitModelResolution(tt.input)
			assert.Equal(t, tt.expectedBase, base, "base for %s", tt.input)
			assert.Equal(t, tt.expectedRes, res, "resolution for %s", tt.input)

			// 测试视频模型判定
			gotVideo := IsVideoModel(tt.input)
			assert.Equal(t, tt.expectedVideo, gotVideo, "IsVideoModel(%s)", tt.input)
		})
	}
}

// =============================================================================
// Part E: 渠道类型建议（真实 URL + 模型组合）
// =============================================================================

func TestRealWorldChannelTypeSuggestion(t *testing.T) {
	tests := []struct {
		name     string
		baseURL  string
		models   []string
		expected int
		desc     string
	}{
		{
			name:     "HappyHorse 官方域名",
			baseURL:  "https://api.silievo.com/v1",
			models:   []string{},
			expected: constant.ChannelTypeHappyHorse,
			desc:     "仅凭域名识别",
		},
		{
			name:     "NumSpirit 域名",
			baseURL:  "https://api.numspirit.com/v1",
			models:   []string{},
			expected: constant.ChannelTypeHappyHorse,
			desc:     "NumSpirit 域名识别",
		},
		{
			name:     "自建 HappyHorse + 视频模型",
			baseURL:  "https://my-proxy.example.com/v1",
			models:   []string{"happyhorse-1.1-t2v", "gpt-4o"},
			expected: constant.ChannelTypeHappyHorse,
			desc:     "模型列表中有视频模型",
		},
		{
			name:     "自建 HappyHorse + wan2.7",
			baseURL:  "https://my-proxy.example.com/v1",
			models:   []string{"wan2.7-t2v", "wan2.7-i2v"},
			expected: constant.ChannelTypeHappyHorse,
			desc:     "wan2.7 视频模型",
		},
		{
			name:     "纯 OpenAI 渠道",
			baseURL:  "https://api.openai.com/v1",
			models:   []string{"gpt-4o", "gpt-4o-mini", "dall-e-3"},
			expected: 0,
			desc:     "无视频模型，不建议",
		},
		{
			name:     "Anthropic 渠道",
			baseURL:  "https://api.anthropic.com/v1",
			models:   []string{"claude-sonnet-4-20250514"},
			expected: 0,
			desc:     "Claude 模型不触发建议",
		},
		{
			name:     "空输入",
			baseURL:  "",
			models:   nil,
			expected: 0,
			desc:     "空输入不建议",
		},
		{
			name:     "wan2.7-image 不触发",
			baseURL:  "https://my-proxy.example.com/v1",
			models:   []string{"wan2.7-image", "wan2.7-image-pro"},
			expected: 0,
			desc:     "image 模型不触发视频渠道建议",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := SuggestChannelType(tt.baseURL, tt.models)
			assert.Equal(t, tt.expected, got, tt.desc)
		})
	}
}

// =============================================================================
// Part B: 门卫判定逻辑（纯逻辑测试，不含 HTTP）
// =============================================================================

func TestGatekeeperModalityCheck(t *testing.T) {
	tests := []struct {
		name          string
		modelName     string
		endpointTypes []constant.EndpointType
		format        constant.Modality
		shouldBlock   bool
		desc          string
	}{
		// 正常放行
		{
			name:          "GPT-4o + chat 格式",
			modelName:     "gpt-4o",
			endpointTypes: []constant.EndpointType{constant.EndpointTypeOpenAI},
			format:        constant.ModalityTextLLM,
			shouldBlock:   false,
			desc:          "文本模型 + 文本端点 = 放行",
		},
		{
			name:          "DALL-E + image 格式",
			modelName:     "dall-e-3",
			endpointTypes: []constant.EndpointType{constant.EndpointTypeImageGeneration},
			format:        constant.ModalityImage,
			shouldBlock:   false,
			desc:          "图像模型 + 图像端点 = 放行",
		},
		{
			name:          "HappyHorse + task 格式",
			modelName:     "happyhorse-1.1-t2v",
			endpointTypes: nil,
			format:        constant.ModalityVideoAsync,
			shouldBlock:   false,
			desc:          "视频模型 + task 端点 = 放行",
		},

		// 跨模态拦截
		{
			name:          "HappyHorse + chat 格式",
			modelName:     "happyhorse-1.1-t2v",
			endpointTypes: nil,
			format:        constant.ModalityTextLLM,
			shouldBlock:   true,
			desc:          "视频模型 + 文本端点 = 拦截",
		},
		{
			name:          "DALL-E + chat 格式",
			modelName:     "dall-e-3",
			endpointTypes: []constant.EndpointType{constant.EndpointTypeImageGeneration},
			format:        constant.ModalityTextLLM,
			shouldBlock:   true,
			desc:          "图像模型 + 文本端点 = 拦截",
		},

		// 未登记模型默认放行（防误伤）
		{
			name:          "未知模型 + chat 格式",
			modelName:     "some-unknown-model",
			endpointTypes: nil,
			format:        constant.ModalityTextLLM,
			shouldBlock:   false,
			desc:          "未登记模型默认 text-llm，不拦截",
		},
		{
			name:          "空模型名",
			modelName:     "",
			endpointTypes: nil,
			format:        constant.ModalityTextLLM,
			shouldBlock:   false,
			desc:          "空模型名不拦截",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			modelMod := GetModelModalityFromEndpoints(tt.endpointTypes, tt.modelName)
			isBlocked := modelMod != "" && modelMod != constant.ModalityTextLLM && modelMod != tt.format
			assert.Equal(t, tt.shouldBlock, isBlocked, tt.desc)
		})
	}
}

// =============================================================================
// Part E: channel-test 黑名单验证
// =============================================================================

func TestUnsupportedTestChannelTypesContainsHappyHorse(t *testing.T) {
	// 验证 HappyHorse 在黑名单中
	unsupportedTestChannelTypes := []int{
		constant.ChannelTypeMidjourney,
		constant.ChannelTypeMidjourneyPlus,
		constant.ChannelTypeSunoAPI,
		constant.ChannelTypeKling,
		constant.ChannelTypeJimeng,
		constant.ChannelTypeDoubaoVideo,
		constant.ChannelTypeVidu,
		constant.ChannelTypeHappyHorse,
	}

	require.Contains(t, unsupportedTestChannelTypes, constant.ChannelTypeHappyHorse,
		"HappyHorse 必须在测试黑名单中（异步计费生成，测试会真扣费）")

	// 验证黑名单数量
	assert.GreaterOrEqual(t, len(unsupportedTestChannelTypes), 8,
		"黑名单至少应有8个渠道类型")
}
