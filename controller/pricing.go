package controller

import (
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
)

type pricingResponse struct {
	Success                bool                           `json:"success"`
	Data                   []model.Pricing                `json:"data"`
	Vendors                []model.PricingVendor          `json:"vendors"`
	GroupRatio             map[string]float64             `json:"group_ratio"`
	UsableGroup            map[string]string              `json:"usable_group"`
	SupportedEndpoint      map[string]common.EndpointInfo `json:"supported_endpoint"`
	AutoGroups             []string                       `json:"auto_groups"`
	HasUserRatioAdjustment bool                           `json:"has_user_ratio_adjustment"`
	PricingVersion         string                         `json:"pricing_version"`
}

func filterPricingByUsableGroups(pricing []model.Pricing, usableGroup map[string]string) []model.Pricing {
	if len(pricing) == 0 {
		return pricing
	}
	if len(usableGroup) == 0 {
		return []model.Pricing{}
	}

	filtered := make([]model.Pricing, 0, len(pricing))
	for _, item := range pricing {
		if common.StringsContains(item.EnableGroup, "all") {
			filtered = append(filtered, item)
			continue
		}
		for _, group := range item.EnableGroup {
			if _, ok := usableGroup[group]; ok {
				filtered = append(filtered, item)
				break
			}
		}
	}
	return filtered
}

// applyUserPricingRatios returns response-local pricing records. The cached
// model pricing is shared between users, so user-specific ratios must never be
// written back to model.GetPricing()'s result. Each model's group_ratio map is
// replaced with the user's effective ratio per group. For authenticated
// requests, structured ratio breakdown fields are populated so the frontend can
// display the user's discount source and final ratio without re-computing.
func applyUserPricingRatios(pricing []model.Pricing, groupRatio map[string]float64, setting dto.UserSetting) ([]model.Pricing, bool) {
	result := make([]model.Pricing, len(pricing))
	hasUserRatioAdjustment := false
	for index, item := range pricing {
		result[index] = item
		effectiveGroupRatios := make(map[string]float64)

		// Collect ratio breakdown from the user's best group
		var bestGroup string
		var bestGroupRatio float64
		hasBest := false

		for group, ratio := range groupRatio {
			if !common.StringsContains(item.EnableGroup, "all") && !common.StringsContains(item.EnableGroup, group) {
				continue
			}
			resolved := ratio_setting.ResolveUserRatio(setting, item.ModelName, ratio)
			effectiveGroupRatios[group] = resolved.EffectiveRatio
			if resolved.EffectiveRatio != ratio {
				hasUserRatioAdjustment = true
			}
			// Track the group with the lowest effective ratio for breakdown display
			if !hasBest || resolved.EffectiveRatio < bestGroupRatio {
				bestGroup = group
				bestGroupRatio = resolved.EffectiveRatio
				hasBest = true
				// Store per-model breakdown from the best group
				if resolved.DirectRatio != nil {
					result[index].UserDirectRatio = resolved.DirectRatio
				}
				if resolved.TierRatio != nil {
					result[index].UserTierRatio = resolved.TierRatio
					result[index].UserTierName = resolved.TierName
				}
				result[index].UserEffectiveRatio = &resolved.EffectiveRatio
			}
		}
		result[index].GroupRatio = effectiveGroupRatios
		_ = bestGroup
	}
	return result, hasUserRatioAdjustment
}

func GetPricing(c *gin.Context) {
	pricing := model.GetPricing()
	userId, exists := c.Get("id")
	usableGroup := map[string]string{}
	groupRatio := map[string]float64{}
	for s, f := range ratio_setting.GetGroupRatioCopy() {
		groupRatio[s] = f
	}
	var group string
	userSetting := dto.UserSetting{}
	if exists {
		user, err := model.GetUserCache(userId.(int))
		if err == nil {
			group = user.Group
			userSetting = user.GetSetting()
			for g := range groupRatio {
				ratio, ok := ratio_setting.GetGroupGroupRatio(group, g)
				if ok {
					groupRatio[g] = ratio
				}
			}
		}
	}

	usableGroup = service.GetUserUsableGroups(group)
	pricing = filterPricingByUsableGroups(pricing, usableGroup)
	// check groupRatio contains usableGroup
	for group := range ratio_setting.GetGroupRatioCopy() {
		if _, ok := usableGroup[group]; !ok {
			delete(groupRatio, group)
		}
	}
	pricing, hasUserRatioAdjustment := applyUserPricingRatios(pricing, groupRatio, userSetting)

	c.JSON(http.StatusOK, pricingResponse{
		Success:                true,
		Data:                   pricing,
		Vendors:                model.GetVendors(),
		GroupRatio:             groupRatio,
		UsableGroup:            usableGroup,
		SupportedEndpoint:      model.GetSupportedEndpointMap(),
		AutoGroups:             service.GetUserAutoGroup(group),
		HasUserRatioAdjustment: hasUserRatioAdjustment,
		PricingVersion:         "a42d372ccf0b5dd13ecf71203521f9d2",
	})
}

func ResetModelRatio(c *gin.Context) {
	defaultStr := ratio_setting.DefaultModelRatio2JSONString()
	err := model.UpdateOption("ModelRatio", defaultStr)
	if err != nil {
		c.JSON(200, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}
	err = ratio_setting.UpdateModelRatioByJSONString(defaultStr)
	if err != nil {
		c.JSON(200, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}
	c.JSON(200, gin.H{
		"success": true,
		"message": "重置模型倍率成功",
	})
}
