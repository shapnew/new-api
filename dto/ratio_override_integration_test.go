package dto

import (
	"testing"

	relaydto "github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/stretchr/testify/assert"
)

func TestRatioOverrideIntegration(t *testing.T) {
	t.Run("simulate billing scenario with per-model override", func(t *testing.T) {
		// 假设分组倍率为 1.5
		groupRatio := 1.5

		config := &relaydto.RatioOverrideConfig{
			Default: 1.0,
			Models: map[string]float64{
				"gpt-4o":                   1.5,
				"claude-sonnet-4-20250514": 2.0,
				"deepseek-chat":            0.8,
			},
		}

		tests := []struct {
			modelName        string
			expectedOverride float64
			expectedFinal    float64 // groupRatio * override
		}{
			{
				modelName:        "gpt-4o",
				expectedOverride: 1.5,
				expectedFinal:    1.5 * 1.5, // 2.25
			},
			{
				modelName:        "claude-sonnet-4-20250514",
				expectedOverride: 2.0,
				expectedFinal:    1.5 * 2.0, // 3.0
			},
			{
				modelName:        "deepseek-chat",
				expectedOverride: 0.8,
				expectedFinal:    1.5 * 0.8, // 1.2
			},
			{
				modelName:        "gpt-3.5-turbo", // not in models map
				expectedOverride: 1.0,             // falls back to default
				expectedFinal:    1.5 * 1.0,       // 1.5
			},
			{
				modelName:        "unknown-model", // not in models map
				expectedOverride: 1.0,             // falls back to default
				expectedFinal:    1.5 * 1.0,       // 1.5
			},
		}

		for _, tt := range tests {
			t.Run(tt.modelName, func(t *testing.T) {
				override := relaydto.GetUserModelRatioOverride(config, tt.modelName)
				assert.Equal(t, tt.expectedOverride, override, "override ratio mismatch for model %s", tt.modelName)

				finalRatio := groupRatio * override
				assert.InDelta(t, tt.expectedFinal, finalRatio, 0.0001, "final ratio mismatch for model %s", tt.modelName)
			})
		}
	})

	t.Run("simulate billing scenario with only default", func(t *testing.T) {
		groupRatio := 2.0

		config := &relaydto.RatioOverrideConfig{
			Default: 0.5, // 降低到一半
		}

		override := relaydto.GetUserModelRatioOverride(config, "any-model")
		assert.Equal(t, 0.5, override)

		finalRatio := groupRatio * override
		assert.InDelta(t, 1.0, finalRatio, 0.0001, "final ratio should be 1.0 (2.0 * 0.5)")
	})

	t.Run("simulate billing scenario with no override", func(t *testing.T) {
		// Config is nil (no override)
		override := relaydto.GetUserModelRatioOverride(nil, "gpt-4o")
		assert.Equal(t, float64(0), override, "nil config should return 0")

		// When override is 0, group ratio should remain unchanged
		groupRatio := 1.5
		finalRatio := groupRatio
		if override > 0 {
			finalRatio = groupRatio * override
		}
		assert.Equal(t, 1.5, finalRatio, "group ratio should remain unchanged when override is 0")
	})

	t.Run("simulate discount scenario", func(t *testing.T) {
		// 用户特定折扣：某些模型打折
		config := &relaydto.RatioOverrideConfig{
			Models: map[string]float64{
				"gpt-4o":          0.8, // 20% 折扣
				"deepseek-chat":   0.5, // 50% 折扣
				"expensive-model": 0.1, // 90% 折扣
			},
		}

		tests := []struct {
			modelName     string
			expectedRatio float64
		}{
			{"gpt-4o", 0.8},
			{"deepseek-chat", 0.5},
			{"expensive-model", 0.1},
			{"normal-model", 0}, // no override
		}

		for _, tt := range tests {
			t.Run(tt.modelName, func(t *testing.T) {
				override := relaydto.GetUserModelRatioOverride(config, tt.modelName)
				assert.Equal(t, tt.expectedRatio, override, "discount ratio mismatch for model %s", tt.modelName)
			})
		}
	})

	t.Run("simulate premium scenario", func(t *testing.T) {
		// 用户需要使用高级模型，倍率更高
		groupRatio := 1.0

		config := &relaydto.RatioOverrideConfig{
			Default: 1.5,
			Models: map[string]float64{
				"gpt-4o":                   2.0,
				"claude-sonnet-4-20250514": 2.5,
				"claude-opus-4-20250514":   3.0,
			},
		}

		tests := []struct {
			modelName     string
			expectedRatio float64
		}{
			{"gpt-4o", 2.0},
			{"claude-sonnet-4-20250514", 2.5},
			{"claude-opus-4-20250514", 3.0},
			{"gpt-3.5-turbo", 1.5}, // falls back to default
			{"unknown", 1.5},       // falls back to default
		}

		for _, tt := range tests {
			t.Run(tt.modelName, func(t *testing.T) {
				override := relaydto.GetUserModelRatioOverride(config, tt.modelName)
				assert.Equal(t, tt.expectedRatio, override, "premium ratio mismatch for model %s", tt.modelName)

				finalRatio := groupRatio * override
				assert.InDelta(t, tt.expectedRatio, finalRatio, 0.0001)
			})
		}
	})
}
