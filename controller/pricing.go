package controller

import (
	"net/http"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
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
	ModelOrder             service.ModelSquareOrder       `json:"model_order"`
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
		// The pricing cache is shared by all viewers.
		groups := make([]string, 0, len(item.EnableGroup))
		for _, group := range item.EnableGroup {
			if _, ok := usableGroup[group]; ok || group == "all" {
				groups = append(groups, group)
			}
		}
		if len(groups) > 0 {
			item.EnableGroup = groups
			filtered = append(filtered, item)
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
	userGroup := common.GetContextKeyString(c, constant.ContextKeyUserGroup)
	userSetting := dto.UserSetting{}
	if s, ok := common.GetContextKeyType[dto.UserSetting](c, constant.ContextKeyUserSetting); ok {
		userSetting = s
	}
	if userId, exists := c.Get("id"); exists {
		if id, ok := userId.(int); ok {
			if user, err := model.GetUserCache(id); err == nil {
				if userGroup == "" {
					userGroup = user.Group
				}
				userSetting = user.GetSetting()
			}
		}
	}

	usableGroup := service.GetUserUsableGroups(userGroup)
	pricing := filterPricingByUsableGroups(model.GetPricing(), usableGroup)
	groupRatio := ratio_setting.GetGroupRatioCopy()
	for group := range groupRatio {
		if _, ok := usableGroup[group]; !ok {
			delete(groupRatio, group)
			continue
		}
		if userGroup != "" {
			if ratio, ok := ratio_setting.GetGroupGroupRatio(userGroup, group); ok {
				groupRatio[group] = ratio
			}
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
		AutoGroups:             service.GetUserAutoGroup(userGroup),
		ModelOrder:             service.BuildModelSquareOrder(pricing),
		HasUserRatioAdjustment: hasUserRatioAdjustment,
		PricingVersion:         "a42d372ccf0b5dd13ecf71203521f9d2",
	})
}

type modelSquareUsage struct {
	ModelName  string `json:"model_name"`
	Icon       string `json:"icon,omitempty"`
	VendorName string `json:"vendor_name,omitempty"`
	VendorIcon string `json:"vendor_icon,omitempty"`
	Requests   int64  `json:"requests"`
	Tokens     int64  `json:"tokens"`
}

// GetModelSquareUsage lists every model of the model square, whichever group
// can see it, with its usage for the order preview.
func GetModelSquareUsage(c *gin.Context) {
	days := c.DefaultQuery("days", "7")
	if err := operation_setting.ValidateModelSquareOption("model_square_setting.sort_days", days); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, err)
		return
	}
	dayCount, _ := strconv.Atoi(days)
	totals, err := service.GetModelUsageTotals(dayCount)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	usage := make(map[string]model.ModelUsageTotal, len(totals))
	for _, total := range totals {
		usage[total.ModelName] = total
	}
	pricing := model.GetPricing()
	vendors := make(map[int]model.PricingVendor)
	for _, vendor := range model.GetVendors() {
		vendors[vendor.ID] = vendor
	}
	rows := make([]modelSquareUsage, 0, len(pricing))
	for _, item := range pricing {
		vendor := vendors[item.VendorID]
		total := usage[item.ModelName]
		rows = append(rows, modelSquareUsage{
			ModelName:  item.ModelName,
			Icon:       item.Icon,
			VendorName: vendor.Name,
			VendorIcon: vendor.Icon,
			Requests:   total.Requests,
			Tokens:     total.Tokens,
		})
	}
	common.ApiSuccess(c, rows)
}

func ResetModelRatio(c *gin.Context) {
	defaultStr := ratio_setting.DefaultModelRatio2JSONString()
	err := model.UpdateOption("ModelRatio", defaultStr)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	err = ratio_setting.UpdateModelRatioByJSONString(defaultStr)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccessT(c, "Model ratios reset", nil)
}
