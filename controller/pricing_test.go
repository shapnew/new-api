package controller

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestApplyUserPricingRatiosUsesEffectiveRateWithoutMutatingCachedPricing(t *testing.T) {
	originalTiers := ratio_setting.UserRatioOverrideTiers2JSONString()
	t.Cleanup(func() {
		require.NoError(t, ratio_setting.UpdateUserRatioOverrideTiersByJSONString(originalTiers))
	})
	require.NoError(t, ratio_setting.UpdateUserRatioOverrideTiersByJSONString(`{
		"L1":{"models":{"gpt-*":0.9}},
		"L2":{"models":{"gpt-*":0.4}}
	}`))

	pricing := []model.Pricing{
		{ModelName: "gpt-4o", EnableGroup: []string{"default", "promo"}},
		{ModelName: "claude-sonnet", EnableGroup: []string{"default", "promo"}},
	}
	groupRatios := map[string]float64{"default": 1, "promo": 0.5}

	result, adjusted := applyUserPricingRatios(pricing, groupRatios, dto.UserSetting{
		RatioOverrideTier: "L1",
	})

	require.True(t, adjusted)
	assert.Equal(t, map[string]float64{"default": 0.9, "promo": 0.5}, result[0].GroupRatio)
	assert.Equal(t, map[string]float64{"default": 1, "promo": 0.5}, result[1].GroupRatio)
	assert.Nil(t, pricing[0].GroupRatio)

	result, adjusted = applyUserPricingRatios(pricing, groupRatios, dto.UserSetting{
		RatioOverrideTier: "L2",
		RatioOverride: &dto.RatioOverrideConfig{
			Models: map[string]float64{"gpt-4o": 0.9},
		},
	})

	require.True(t, adjusted)
	// L2 default=0.4 applies to gpt-4o (no specific model rule in L2):
	// min(0.9, 0.4) = 0.4 for default group, min(0.5, 0.4) = 0.4 for promo
	assert.Equal(t, map[string]float64{"default": 0.4, "promo": 0.4}, result[0].GroupRatio)
}

func TestPricingResponseExposesEffectiveRatesButNotDiscountRules(t *testing.T) {
	response, err := common.Marshal(pricingResponse{
		Success:                true,
		Data:                   []model.Pricing{{ModelName: "gpt-4o", GroupRatio: map[string]float64{"default": 0.9}}},
		GroupRatio:             map[string]float64{"default": 1},
		HasUserRatioAdjustment: true,
	})

	require.NoError(t, err)
	assert.Contains(t, string(response), `"has_user_ratio_adjustment":true`)
	assert.Contains(t, string(response), `"group_ratio":{"default":0.9}`)
	assert.NotContains(t, string(response), "ratio_override")
}
