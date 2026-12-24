package operation_setting

import (
	"cmp"
	"math"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/config"

	"github.com/shopspring/decimal"
)

const (
	GroupUpgradeEnabledOptionKey           = "group_upgrade_setting.enabled"
	GroupUpgradeIncludeRedemptionOptionKey = "group_upgrade_setting.include_redemption"
	GroupUpgradeModeOptionKey              = "group_upgrade_setting.upgrade_mode"
	GroupUpgradeRulesOptionKey             = "group_upgrade_setting.rules"

	GroupUpgradeModeManual = "manual"
	GroupUpgradeModeAuto   = "auto"

	maxGroupUpgradeRules        = 50
	maxGroupUpgradeGroupRunes   = 64
	maxGroupUpgradeThresholdUSD = 100_000_000.0
)

type GroupUpgradeRule struct {
	Group        string  `json:"group"`
	ThresholdUSD float64 `json:"threshold_usd"`
}

type ResolvedGroupUpgradeRule struct {
	Group          string  `json:"group"`
	ThresholdUSD   float64 `json:"threshold_usd"`
	ThresholdQuota int64   `json:"threshold_quota"`
}

type GroupUpgradeDecision struct {
	Eligible        bool
	Protected       bool
	ShouldUpgrade   bool
	CurrentGroup    string
	TargetGroup     string
	CurrentRank     int
	TargetRank      int
	NextRule        *ResolvedGroupUpgradeRule
	RemainingQuota  int64
	ProgressPercent float64
	ReachedMaxTier  bool
}

type GroupUpgradeSetting struct {
	Enabled           bool   `json:"enabled"`
	IncludeRedemption bool   `json:"include_redemption"`
	UpgradeMode       string `json:"upgrade_mode"`
	Rules             string `json:"rules"`
}

var groupUpgradeSetting = GroupUpgradeSetting{
	Enabled:           false,
	IncludeRedemption: false,
	UpgradeMode:       GroupUpgradeModeManual,
	Rules:             "[]",
}

func init() {
	config.GlobalConfig.Register("group_upgrade_setting", &groupUpgradeSetting)
}

func GetGroupUpgradeSetting() *GroupUpgradeSetting {
	return &groupUpgradeSetting
}

func (s *GroupUpgradeSetting) EffectiveUpgradeMode() string {
	switch strings.ToLower(strings.TrimSpace(s.UpgradeMode)) {
	case GroupUpgradeModeAuto:
		return GroupUpgradeModeAuto
	default:
		return GroupUpgradeModeManual
	}
}

func ValidateGroupUpgradeOption(key string, value string) error {
	switch key {
	case GroupUpgradeEnabledOptionKey, GroupUpgradeIncludeRedemptionOptionKey:
		if _, err := strconv.ParseBool(strings.TrimSpace(value)); err != nil {
			return common.NewMessage("Invalid boolean option value")
		}
		return nil
	case GroupUpgradeModeOptionKey:
		switch strings.ToLower(strings.TrimSpace(value)) {
		case GroupUpgradeModeManual, GroupUpgradeModeAuto:
			return nil
		default:
			return common.NewMessage("Invalid group upgrade mode")
		}
	case GroupUpgradeRulesOptionKey:
		_, err := ParseAndValidateGroupUpgradeRules(value, common.QuotaPerUnit)
		return err
	default:
		return nil
	}
}

func ResolveGroupUpgradeThresholdQuota(thresholdUSD float64, quotaPerUnit float64) (int64, bool) {
	if math.IsNaN(thresholdUSD) || math.IsInf(thresholdUSD, 0) || thresholdUSD <= 0 || thresholdUSD > maxGroupUpgradeThresholdUSD {
		return 0, false
	}
	if math.IsNaN(quotaPerUnit) || math.IsInf(quotaPerUnit, 0) || quotaPerUnit <= 0 {
		return 0, false
	}
	scaled := decimal.NewFromFloat(thresholdUSD).Mul(decimal.NewFromFloat(quotaPerUnit)).Round(0)
	if !scaled.IsPositive() || scaled.GreaterThan(decimal.NewFromInt(math.MaxInt64)) {
		return 0, false
	}
	return scaled.IntPart(), true
}

func ParseAndValidateGroupUpgradeRules(raw string, quotaPerUnit float64) ([]ResolvedGroupUpgradeRule, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return []ResolvedGroupUpgradeRule{}, nil
	}

	var parsed []GroupUpgradeRule
	if err := common.UnmarshalJsonStr(trimmed, &parsed); err != nil {
		return nil, common.NewMessage("Group upgrade rules must be a valid JSON array")
	}
	if len(parsed) > maxGroupUpgradeRules {
		return nil, common.NewMessage("Too many group upgrade rules (maximum 50)")
	}

	effectiveQuotaPerUnit := quotaPerUnit
	if effectiveQuotaPerUnit <= 0 {
		effectiveQuotaPerUnit = 500000
	}

	seenGroups := make(map[string]struct{}, len(parsed))
	seenThresholds := make(map[int64]struct{}, len(parsed))
	resolved := make([]ResolvedGroupUpgradeRule, 0, len(parsed))

	for _, rule := range parsed {
		group := strings.TrimSpace(rule.Group)
		if group == "" {
			return nil, common.NewMessage("Target group cannot be empty")
		}
		if utf8.RuneCountInString(group) > maxGroupUpgradeGroupRunes || len(group) > maxGroupUpgradeGroupRunes {
			return nil, common.NewMessage("Target group name is too long")
		}
		if strings.IndexFunc(group, func(r rune) bool {
			return unicode.IsSpace(r) || unicode.IsControl(r)
		}) >= 0 {
			return nil, common.NewMessage("Target group name contains invalid characters")
		}
		if group == "default" || group == "auto" {
			return nil, common.NewMessage("Target group cannot be default or auto")
		}
		if _, exists := seenGroups[group]; exists {
			return nil, common.NewMessage("Duplicate target group in upgrade rules")
		}
		seenGroups[group] = struct{}{}

		thresholdQuota, ok := ResolveGroupUpgradeThresholdQuota(rule.ThresholdUSD, effectiveQuotaPerUnit)
		if !ok {
			return nil, common.NewMessage("Upgrade threshold must be a positive number")
		}
		if _, exists := seenThresholds[thresholdQuota]; exists {
			return nil, common.NewMessage("Duplicate upgrade threshold in rules")
		}
		seenThresholds[thresholdQuota] = struct{}{}

		resolved = append(resolved, ResolvedGroupUpgradeRule{
			Group:          group,
			ThresholdUSD:   rule.ThresholdUSD,
			ThresholdQuota: thresholdQuota,
		})
	}

	slices.SortFunc(resolved, func(a, b ResolvedGroupUpgradeRule) int {
		return cmp.Compare(a.ThresholdQuota, b.ThresholdQuota)
	})
	return resolved, nil
}

// GetResolvedGroupUpgradeRules returns the current configured rules sorted
// ascending by threshold. Invalid stored JSON degrades safely to an empty slice.
func GetResolvedGroupUpgradeRules(quotaPerUnit float64) []ResolvedGroupUpgradeRule {
	if quotaPerUnit <= 0 {
		return nil
	}
	rules, err := ParseAndValidateGroupUpgradeRules(groupUpgradeSetting.Rules, quotaPerUnit)
	if err != nil {
		return nil
	}
	return rules
}

// EvaluateGroupUpgrade computes the upgrade decision and progress for a user.
// Rules must already be sorted strictly ascending by ThresholdQuota.
//
// Eligibility & protection policy:
//   - "default" (or empty group) is the base tier (rank -1).
//   - Any group listed in rules has rank equal to its sorted index.
//   - Any other group is treated as a protected special group and is never modified.
//   - Upgrades are strictly upward (targetRank > currentRank); users are never downgraded.
func EvaluateGroupUpgrade(currentGroup string, cumulativeQuota int64, rules []ResolvedGroupUpgradeRule) GroupUpgradeDecision {
	group := strings.TrimSpace(currentGroup)
	if group == "" {
		group = "default"
	}
	if cumulativeQuota < 0 {
		cumulativeQuota = 0
	}

	decision := GroupUpgradeDecision{
		CurrentGroup: group,
		CurrentRank:  -1,
		TargetRank:   -1,
	}

	if len(rules) == 0 {
		return decision
	}

	if group == "default" {
		decision.Eligible = true
		decision.CurrentRank = -1
	} else {
		for i, rule := range rules {
			if rule.Group == group {
				decision.Eligible = true
				decision.CurrentRank = i
				break
			}
		}
	}

	if !decision.Eligible {
		decision.Protected = true
		return decision
	}

	highestMatched := -1
	for i, rule := range rules {
		if cumulativeQuota >= rule.ThresholdQuota {
			highestMatched = i
		}
	}
	decision.TargetRank = highestMatched

	effectiveRank := decision.CurrentRank
	if highestMatched > decision.CurrentRank {
		decision.ShouldUpgrade = true
		decision.TargetGroup = rules[highestMatched].Group
		effectiveRank = highestMatched
	}

	if effectiveRank >= len(rules)-1 {
		decision.ReachedMaxTier = true
		decision.ProgressPercent = 100
		return decision
	}

	nextRule := rules[effectiveRank+1]
	decision.NextRule = &nextRule
	if cumulativeQuota < nextRule.ThresholdQuota {
		decision.RemainingQuota = nextRule.ThresholdQuota - cumulativeQuota
	}
	if nextRule.ThresholdQuota > 0 {
		pct := (float64(cumulativeQuota) / float64(nextRule.ThresholdQuota)) * 100
		decision.ProgressPercent = min(max(pct, 0), 100)
	}

	return decision
}
