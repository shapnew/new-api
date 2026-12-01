package ratio_setting

import (
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	relaydto "github.com/QuantumNous/new-api/relaykit/dto"
)

const (
	UserRatioOverrideTiersOptionKey = "UserRatioOverrideTiers"
	maxUserRatioOverrideTiers       = 100
	maxTierModelRules               = 500
	maxUserDiscountRatio            = 1
)

var userRatioOverrideTiers = struct {
	sync.RWMutex
	values map[string]relaydto.RatioOverrideConfig
}{values: map[string]relaydto.RatioOverrideConfig{}}

func validateRatioOverrideConfig(config relaydto.RatioOverrideConfig) error {
	if math.IsNaN(config.Default) || math.IsInf(config.Default, 0) || config.Default < 0 || config.Default > maxUserDiscountRatio {
		return errors.New("default discount ratio must be between 0 and 1")
	}
	if len(config.Models) > maxTierModelRules {
		return fmt.Errorf("a ratio override tier cannot contain more than %d model rules", maxTierModelRules)
	}
	for pattern, ratio := range config.Models {
		if pattern == "" || strings.TrimSpace(pattern) != pattern {
			return errors.New("model pattern cannot be empty or contain surrounding whitespace")
		}
		if len(pattern) > 256 {
			return errors.New("model pattern is too long")
		}
		if strings.Count(pattern, "*") > 1 || (strings.Contains(pattern, "*") && !strings.HasSuffix(pattern, "*")) {
			return fmt.Errorf("model pattern %s may only use one trailing wildcard", pattern)
		}
		if math.IsNaN(ratio) || math.IsInf(ratio, 0) || ratio <= 0 || ratio > maxUserDiscountRatio {
			return fmt.Errorf("discount ratio for model pattern %s must be greater than 0 and at most 1", pattern)
		}
	}
	return nil
}

func parseUserRatioOverrideTiers(jsonStr string) (map[string]relaydto.RatioOverrideConfig, error) {
	if strings.TrimSpace(jsonStr) == "" {
		return map[string]relaydto.RatioOverrideConfig{}, nil
	}
	var tiers map[string]relaydto.RatioOverrideConfig
	if err := common.UnmarshalJsonStr(jsonStr, &tiers); err != nil {
		return nil, fmt.Errorf("invalid user ratio override tiers: %w", err)
	}
	if tiers == nil {
		tiers = map[string]relaydto.RatioOverrideConfig{}
	}
	if len(tiers) > maxUserRatioOverrideTiers {
		return nil, fmt.Errorf("cannot configure more than %d ratio override tiers", maxUserRatioOverrideTiers)
	}
	for name, config := range tiers {
		if name == "" || len(name) > 32 || strings.TrimSpace(name) != name {
			return nil, errors.New("tier name must be 1-32 characters without surrounding whitespace")
		}
		for _, char := range name {
			if (char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z') || (char >= '0' && char <= '9') || char == '-' || char == '_' {
				continue
			}
			return nil, fmt.Errorf("tier name %s may only contain letters, numbers, hyphens, and underscores", name)
		}
		if err := validateRatioOverrideConfig(config); err != nil {
			return nil, fmt.Errorf("invalid tier %s: %w", name, err)
		}
	}
	return tiers, nil
}

func ValidateUserRatioOverrideTiersJSON(jsonStr string) error {
	_, err := parseUserRatioOverrideTiers(jsonStr)
	return err
}

// RemovedUserRatioOverrideTiers returns configured tiers that would disappear
// after applying jsonStr. Callers can prevent silently detaching assigned users.
func RemovedUserRatioOverrideTiers(jsonStr string) ([]string, error) {
	next, err := parseUserRatioOverrideTiers(jsonStr)
	if err != nil {
		return nil, err
	}
	current := GetUserRatioOverrideTiers()
	removed := make([]string, 0)
	for name := range current {
		if _, ok := next[name]; !ok {
			removed = append(removed, name)
		}
	}
	sort.Strings(removed)
	return removed, nil
}

func UpdateUserRatioOverrideTiersByJSONString(jsonStr string) error {
	tiers, err := parseUserRatioOverrideTiers(jsonStr)
	if err != nil {
		return err
	}
	userRatioOverrideTiers.Lock()
	userRatioOverrideTiers.values = tiers
	userRatioOverrideTiers.Unlock()
	return nil
}

func UserRatioOverrideTiers2JSONString() string {
	data, err := common.Marshal(GetUserRatioOverrideTiers())
	if err != nil {
		common.SysError("failed to marshal user ratio override tiers: " + err.Error())
		return "{}"
	}
	return string(data)
}

func GetUserRatioOverrideTiers() map[string]relaydto.RatioOverrideConfig {
	userRatioOverrideTiers.RLock()
	defer userRatioOverrideTiers.RUnlock()
	tiers := make(map[string]relaydto.RatioOverrideConfig, len(userRatioOverrideTiers.values))
	for name, config := range userRatioOverrideTiers.values {
		models := make(map[string]float64, len(config.Models))
		for pattern, ratio := range config.Models {
			models[pattern] = ratio
		}
		config.Models = models
		tiers[name] = config
	}
	return tiers
}

func HasUserRatioOverrideTier(name string) bool {
	if name == "" {
		return true
	}
	userRatioOverrideTiers.RLock()
	defer userRatioOverrideTiers.RUnlock()
	_, ok := userRatioOverrideTiers.values[name]
	return ok
}

func GetUserRatioOverrideTier(name string) *relaydto.RatioOverrideConfig {
	if name == "" {
		return nil
	}
	userRatioOverrideTiers.RLock()
	config, ok := userRatioOverrideTiers.values[name]
	userRatioOverrideTiers.RUnlock()
	if !ok {
		return nil
	}
	models := make(map[string]float64, len(config.Models))
	for pattern, ratio := range config.Models {
		models[pattern] = ratio
	}
	config.Models = models
	return &config
}

// ApplyUserRatioOverride resolves the effective user-side ratio by collecting all
// configured candidates (group ratio G, direct personal ratio D, tier ratio T)
// and returning the minimum. No candidates are multiplied together.
//
// E = min(G, D, T)  where D and T exist only when explicitly configured.
// Free groups (G=0) always stay at 0 because min(0, ...) == 0.
func ApplyUserRatioOverride(setting relaydto.UserSetting, modelName string, groupRatio float64) float64 {
	candidates := []float64{groupRatio}

	customRatio := relaydto.GetUserModelRatioOverride(setting.RatioOverride, modelName)
	if customRatio > 0 {
		candidates = append(candidates, customRatio)
	}

	tier := GetUserRatioOverrideTier(setting.RatioOverrideTier)
	tierRatio := relaydto.GetUserModelRatioOverride(tier, modelName)
	if tierRatio > 0 {
		candidates = append(candidates, tierRatio)
	}

	min := candidates[0]
	for _, c := range candidates[1:] {
		if c < min {
			min = c
		}
	}
	return min
}

// UserRatioOverrideResult holds structured information about which ratio
// candidates were resolved and which one won. Used by pricing API and
// debugging without duplicating the resolution logic.
type UserRatioOverrideResult struct {
	GroupRatio     float64
	DirectRatio    *float64 // nil when no personal override matched
	TierRatio      *float64 // nil when no tier override matched
	EffectiveRatio float64
	DirectPattern  string // matched model pattern for D (empty if none)
	TierPattern    string // matched model pattern for T (empty if none)
	TierName       string // assigned tier name (empty if none)
}

// ResolveUserRatio computes structured ratio resolution for a model. It does
// not mutate any shared state and is safe for concurrent use.
func ResolveUserRatio(setting relaydto.UserSetting, modelName string, groupRatio float64) UserRatioOverrideResult {
	result := UserRatioOverrideResult{
		GroupRatio:     groupRatio,
		EffectiveRatio: groupRatio,
	}

	customRatio := relaydto.GetUserModelRatioOverride(setting.RatioOverride, modelName)
	if customRatio > 0 {
		result.DirectRatio = &customRatio
	}

	tierName := setting.RatioOverrideTier
	tier := GetUserRatioOverrideTier(tierName)
	var tierRatioVal float64
	if tier != nil {
		tierRatioVal = relaydto.GetUserModelRatioOverride(tier, modelName)
	}
	if tierRatioVal > 0 {
		result.TierRatio = &tierRatioVal
		result.TierName = tierName
	}

	candidates := []float64{groupRatio}
	if result.DirectRatio != nil {
		candidates = append(candidates, *result.DirectRatio)
	}
	if result.TierRatio != nil {
		candidates = append(candidates, *result.TierRatio)
	}

	min := candidates[0]
	for _, c := range candidates[1:] {
		if c < min {
			min = c
		}
	}
	result.EffectiveRatio = min
	return result
}
