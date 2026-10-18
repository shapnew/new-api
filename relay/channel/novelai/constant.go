package novelai

import "strings"

var ModelList = []string{
	"nai-diffusion-3",
	"nai-diffusion-furry-3",
	"nai-diffusion-4-curated-preview",
	"nai-diffusion-4-full",
	"nai-diffusion-4-5-curated",
	"nai-diffusion-4-5-full",
	"nai-diffusion-5-curated",
	"nai-diffusion-5-full",
}

// V4 及以上版本的模型（需要 v4_prompt）
// 包括所有 V4、V4.5 和 V5 模型
var V4Models = map[string]bool{
	"nai-diffusion-4-curated-preview": true,
	"nai-diffusion-4-full":            true,
	"nai-diffusion-4-5-curated":       true,
	"nai-diffusion-4-5-full":          true,
	"nai-diffusion-5-curated":         true,
	"nai-diffusion-5-full":            true,
}

// IsV4Model reports whether a model needs the V4-style body (v4_prompt,
// params_version 3, characterPrompts ...). Besides the known list, any
// nai-diffusion-4* / nai-diffusion-5* name qualifies, so a newly released
// V4/V5 variant does not fall back to the V3 body that NovelAI answers with a
// bare HTTP 500.
func IsV4Model(model string) bool {
	return V4Models[model] || strings.HasPrefix(model, "nai-diffusion-4") || strings.HasPrefix(model, "nai-diffusion-5")
}

// 有效的采样器列表
var ValidSamplers = []string{
	"k_euler",
	"k_euler_ancestral",
	"k_dpmpp_2s_ancestral",
	"k_dpmpp_2m",
	"k_dpmpp_sde",
	"k_dpmpp_2m_sde",
	"ddim",
	"k_heun",
}

