package dto

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	relaydto "github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGetUserModelRatioOverride(t *testing.T) {
	tests := []struct {
		name      string
		config    *relaydto.RatioOverrideConfig
		modelName string
		expected  float64
	}{
		{
			name:      "nil config returns 0",
			config:    nil,
			modelName: "gpt-4o",
			expected:  0,
		},
		{
			name:      "empty config returns 0",
			config:    &relaydto.RatioOverrideConfig{},
			modelName: "gpt-4o",
			expected:  0,
		},
		{
			name: "exact model match",
			config: &relaydto.RatioOverrideConfig{
				Models: map[string]float64{
					"gpt-4o":                   1.5,
					"claude-sonnet-4-20250514": 2.0,
				},
			},
			modelName: "gpt-4o",
			expected:  1.5,
		},
		{
			name: "exact model match - second model",
			config: &relaydto.RatioOverrideConfig{
				Models: map[string]float64{
					"gpt-4o":                   1.5,
					"claude-sonnet-4-20250514": 2.0,
				},
			},
			modelName: "claude-sonnet-4-20250514",
			expected:  2.0,
		},
		{
			name: "model not in map, no default - returns 0",
			config: &relaydto.RatioOverrideConfig{
				Models: map[string]float64{
					"gpt-4o": 1.5,
				},
			},
			modelName: "gpt-3.5-turbo",
			expected:  0,
		},
		{
			name: "model not in map, use default",
			config: &relaydto.RatioOverrideConfig{
				Default: 1.2,
				Models: map[string]float64{
					"gpt-4o": 1.5,
				},
			},
			modelName: "gpt-3.5-turbo",
			expected:  1.2,
		},
		{
			name: "model in map takes precedence over default",
			config: &relaydto.RatioOverrideConfig{
				Default: 1.2,
				Models: map[string]float64{
					"gpt-4o": 1.5,
				},
			},
			modelName: "gpt-4o",
			expected:  1.5,
		},
		{
			name: "zero model ratio is ignored, falls back to default",
			config: &relaydto.RatioOverrideConfig{
				Default: 1.2,
				Models: map[string]float64{
					"gpt-4o": 0,
				},
			},
			modelName: "gpt-4o",
			expected:  1.2,
		},
		{
			name: "negative model ratio is ignored, falls back to default",
			config: &relaydto.RatioOverrideConfig{
				Default: 1.2,
				Models: map[string]float64{
					"gpt-4o": -1.5,
				},
			},
			modelName: "gpt-4o",
			expected:  1.2,
		},
		{
			name: "zero default returns 0",
			config: &relaydto.RatioOverrideConfig{
				Default: 0,
			},
			modelName: "gpt-4o",
			expected:  0,
		},
		{
			name: "negative default returns 0",
			config: &relaydto.RatioOverrideConfig{
				Default: -1.0,
			},
			modelName: "gpt-4o",
			expected:  0,
		},
		{
			name: "only default set, model not in map",
			config: &relaydto.RatioOverrideConfig{
				Default: 1.5,
			},
			modelName: "any-model",
			expected:  1.5,
		},
		{
			name: "case sensitive model name",
			config: &relaydto.RatioOverrideConfig{
				Models: map[string]float64{
					"GPT-4o": 1.5,
				},
			},
			modelName: "gpt-4o",
			expected:  0, // case sensitive, won't match
		},
		{
			name: "prefix wildcard matches model family",
			config: &relaydto.RatioOverrideConfig{
				Models: map[string]float64{"gpt-*": 0.9},
			},
			modelName: "gpt-4o-mini",
			expected:  0.9,
		},
		{
			name: "exact match wins over wildcard",
			config: &relaydto.RatioOverrideConfig{
				Models: map[string]float64{"gpt-*": 0.9, "gpt-4o": 0.8},
			},
			modelName: "gpt-4o",
			expected:  0.8,
		},
		{
			name: "longest wildcard prefix wins",
			config: &relaydto.RatioOverrideConfig{
				Models: map[string]float64{"gpt-*": 0.9, "gpt-4o-*": 0.85},
			},
			modelName: "gpt-4o-mini",
			expected:  0.85,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			result := relaydto.GetUserModelRatioOverride(tt.config, tt.modelName)
			assert.Equal(t, tt.expected, result, "GetUserModelRatioOverride returned unexpected value")
		})
	}
}

func TestRatioOverrideConfigSerialization(t *testing.T) {
	t.Run("nil RatioOverride is omitted in JSON", func(t *testing.T) {
		setting := relaydto.UserSetting{
			Language: "zh",
		}

		jsonBytes, err := common.Marshal(setting)
		require.NoError(t, err)

		jsonStr := string(jsonBytes)
		assert.NotContains(t, jsonStr, "ratio_override", "nil RatioOverride should be omitted")
	})

	t.Run("non-nil RatioOverride is included in JSON", func(t *testing.T) {
		setting := relaydto.UserSetting{
			Language: "zh",
			RatioOverride: &relaydto.RatioOverrideConfig{
				Default: 1.0,
				Models: map[string]float64{
					"gpt-4o": 1.5,
				},
			},
		}

		jsonBytes, err := common.Marshal(setting)
		require.NoError(t, err)

		jsonStr := string(jsonBytes)
		assert.Contains(t, jsonStr, "ratio_override", "non-nil RatioOverride should be included")
		assert.Contains(t, jsonStr, "gpt-4o", "model should be in JSON")
	})

	t.Run("deserialization works correctly", func(t *testing.T) {
		jsonStr := `{"language": "en", "ratio_override": {"default": 1.2, "models": {"gpt-4o": 1.5, "claude-sonnet-4-20250514": 2.0}}}`

		var setting relaydto.UserSetting
		err := common.Unmarshal([]byte(jsonStr), &setting)
		require.NoError(t, err)

		require.NotNil(t, setting.RatioOverride)
		assert.Equal(t, 1.2, setting.RatioOverride.Default)
		assert.Equal(t, 1.5, setting.RatioOverride.Models["gpt-4o"])
		assert.Equal(t, 2.0, setting.RatioOverride.Models["claude-sonnet-4-20250514"])
	})
}
