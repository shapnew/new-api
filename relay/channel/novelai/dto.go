package novelai

import "encoding/json"

// V4PromptCaption 表示 v4_prompt 中的 caption 结构
type V4PromptCaption struct {
	BaseCaption  string   `json:"base_caption"`
	CharCaptions []string `json:"char_captions"`
}

// V4Prompt 表示 v4_prompt 结构（用于 V4/V4.5/V5 模型）
type V4Prompt struct {
	Caption   V4PromptCaption `json:"caption"`
	UseCoords bool            `json:"use_coords"`
	UseOrder  bool            `json:"use_order"`
}

// V4NegativePrompt 表示 v4_negative_prompt 结构
type V4NegativePrompt struct {
	Caption  V4PromptCaption `json:"caption"`
	LegacyUC *bool           `json:"legacy_uc,omitempty"`
}

// NovelAIImageParameters 包含图像生成的参数
type NovelAIImageParameters struct {
	ParamsVersion       int               `json:"params_version,omitempty"`
	Width               int               `json:"width"`
	Height              int               `json:"height"`
	Scale               float64           `json:"scale"`
	Sampler             string            `json:"sampler"`
	Steps               int               `json:"steps"`
	Seed                int64             `json:"seed,omitempty"`
	NSamples            int               `json:"n_samples"`
	UCPreset            int               `json:"ucPreset"`
	QualityToggle       bool              `json:"qualityToggle"`
	SM                  bool              `json:"sm,omitempty"`
	SMDyn               bool              `json:"sm_dyn,omitempty"`
	AutoSmea            *bool             `json:"autoSmea,omitempty"`
	DynamicThresholding bool              `json:"dynamic_thresholding"`
	ControlnetStrength  float64           `json:"controlnet_strength,omitempty"`
	Legacy              *bool             `json:"legacy,omitempty"`
	LegacyV3Extend      *bool             `json:"legacy_v3_extend,omitempty"`
	AddOriginalImage    bool              `json:"add_original_image"`
	CfgRescale          *float64          `json:"cfg_rescale,omitempty"`
	NoiseSchedule       string            `json:"noise_schedule,omitempty"`
	UseCoords           *bool             `json:"use_coords,omitempty"`
	NegativePrompt      string            `json:"negative_prompt"`
	V4Prompt            *V4Prompt         `json:"v4_prompt,omitempty"`
	V4NegativePrompt    *V4NegativePrompt `json:"v4_negative_prompt,omitempty"`
	CharacterPrompts    json.RawMessage   `json:"characterPrompts,omitempty"`
	// Image-to-image (action "img2img"): the reference as bare base64 (no
	// data: prefix), at exactly width×height, plus how far to move from it.
	Image    string   `json:"image,omitempty"`
	Strength float64  `json:"strength,omitempty"`
	Noise    *float64 `json:"noise,omitempty"`
}

// NovelAIImageRequest 表示完整的图像生成请求
type NovelAIImageRequest struct {
	Input      string                 `json:"input"`
	Model      string                 `json:"model"`
	Action     string                 `json:"action,omitempty"`
	Parameters NovelAIImageParameters `json:"parameters"`
}
