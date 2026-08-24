package ratio_setting

import (
	"testing"

	relaydto "github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestApplyUserRatioOverride(t *testing.T) {
	original := UserRatioOverrideTiers2JSONString()
	t.Cleanup(func() {
		require.NoError(t, UpdateUserRatioOverrideTiersByJSONString(original))
	})

	require.NoError(t, UpdateUserRatioOverrideTiersByJSONString(`{
		"L1":{"models":{"gpt-*":0.9,"gpt-4o":0.85}},
		"L2":{"default":0.4}
	}`))

	tests := []struct {
		name         string
		setting      relaydto.UserSetting
		modelName    string
		groupRatio   float64
		expectedRate float64
	}{
		{
			name:         "tier applies when group has no better promotion",
			setting:      relaydto.UserSetting{RatioOverrideTier: "L1"},
			modelName:    "gpt-4o-mini",
			groupRatio:   1,
			expectedRate: 0.9,
		},
		{
			name:         "promotion wins over a weaker tier discount",
			setting:      relaydto.UserSetting{RatioOverrideTier: "L1"},
			modelName:    "gpt-4o-mini",
			groupRatio:   0.5,
			expectedRate: 0.5,
		},
		{
			name:         "tier wins when it is a better discount",
			setting:      relaydto.UserSetting{RatioOverrideTier: "L2"},
			modelName:    "gpt-4o-mini",
			groupRatio:   0.5,
			expectedRate: 0.4,
		},
		{
			name: "direct and tier use min, not multiplication",
			setting: relaydto.UserSetting{
				RatioOverrideTier: "L1",
				RatioOverride: &relaydto.RatioOverrideConfig{
					Models: map[string]float64{"gpt-4o-mini": 0.9},
				},
			},
			modelName:    "gpt-4o-mini",
			groupRatio:   0.5,
			// L1: gpt-* = 0.9, D: gpt-4o-mini = 0.9, G = 0.5
			// min(0.5, 0.9, 0.9) = 0.5, NOT 0.5*0.9=0.45
			expectedRate: 0.5,
		},
		{
			name:         "missing tier leaves group ratio unchanged",
			setting:      relaydto.UserSetting{RatioOverrideTier: "removed"},
			modelName:    "gpt-4o-mini",
			groupRatio:   0.5,
			expectedRate: 0.5,
		},
		{
			name:         "nil setting preserves group ratio",
			setting:      relaydto.UserSetting{},
			modelName:    "gpt-4o",
			groupRatio:   1.2,
			expectedRate: 1.2,
		},
		{
			name: "explicit personal ratio 1 caps group at 1",
			setting: relaydto.UserSetting{
				RatioOverride: &relaydto.RatioOverrideConfig{
					Models: map[string]float64{"gpt-4o": 1},
				},
			},
			modelName:    "gpt-4o",
			groupRatio:   1.2,
			expectedRate: 1, // min(1.2, 1) = 1
		},
		{
			name:         "free group stays free regardless of tier",
			setting:      relaydto.UserSetting{RatioOverrideTier: "L2"},
			modelName:    "gpt-4o-mini",
			groupRatio:   0,
			expectedRate: 0, // min(0, 0.4) = 0
		},
		{
			name: "direct lower than tier wins",
			setting: relaydto.UserSetting{
				RatioOverrideTier: "L1",
				RatioOverride: &relaydto.RatioOverrideConfig{
					Default: 0.3,
				},
			},
			modelName:    "gpt-4o",
			groupRatio:   1,
			expectedRate: 0.3, // min(1, 0.3, 0.85) = 0.3
		},
		{
			name: "tier lower than direct wins",
			setting: relaydto.UserSetting{
				RatioOverrideTier: "L1",
				RatioOverride: &relaydto.RatioOverrideConfig{
					Default: 0.7,
				},
			},
			modelName:    "gpt-4o-mini",
			groupRatio:   1,
			expectedRate: 0.7, // min(1, 0.7, 0.9) = 0.7
		},
		{
			name: "promotion G=0.5 direct D=0.8 tier T=0.9 yields 0.5",
			setting: relaydto.UserSetting{
				RatioOverrideTier: "L1",
				RatioOverride: &relaydto.RatioOverrideConfig{
					Models: map[string]float64{"gpt-4o-mini": 0.8},
				},
			},
			modelName:    "gpt-4o-mini",
			groupRatio:   0.5,
			expectedRate: 0.5, // min(0.5, 0.8, 0.9) = 0.5, NOT 0.5*0.8=0.4
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assert.InDelta(t, tt.expectedRate, ApplyUserRatioOverride(tt.setting, tt.modelName, tt.groupRatio), 0.000001)
		})
	}
}

func TestValidateUserRatioOverrideTiersJSONRejectsUnsafeValues(t *testing.T) {
	tests := []struct {
		name string
		raw  string
	}{
		{name: "invalid json", raw: `{`},
		{name: "invalid tier name", raw: `{"VIP level":{"default":0.9}}`},
		{name: "ratio too large", raw: `{"L1":{"models":{"gpt-*":1.01}}}`},
		{name: "wildcard not trailing", raw: `{"L1":{"models":{"gpt-*-mini":0.9}}}`},
		{name: "zero model ratio", raw: `{"L1":{"models":{"gpt-*":0}}}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			require.Error(t, ValidateUserRatioOverrideTiersJSON(tt.raw))
		})
	}
}

func TestRemovedUserRatioOverrideTiers(t *testing.T) {
	original := UserRatioOverrideTiers2JSONString()
	t.Cleanup(func() {
		require.NoError(t, UpdateUserRatioOverrideTiersByJSONString(original))
	})
	require.NoError(t, UpdateUserRatioOverrideTiersByJSONString(`{"L1":{},"L2":{}}`))

	removed, err := RemovedUserRatioOverrideTiers(`{"L2":{},"L3":{}}`)
	require.NoError(t, err)
	assert.Equal(t, []string{"L1"}, removed)
}
