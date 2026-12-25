package operation_setting

import (
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/config"
)

const (
	RefundClaimEnabledOptionKey            = "refund_claim_setting.enabled"
	RefundClaimTabTitleOptionKey           = "refund_claim_setting.tab_title"
	RefundClaimDailyLimitOptionKey         = "refund_claim_setting.daily_limit"
	RefundClaimGroupDailyLimitsOptionKey   = "refund_claim_setting.group_daily_limits"
	RefundClaimLookbackDaysOptionKey       = "refund_claim_setting.lookback_days"
	RefundClaimAllowEmptyReplyOptionKey    = "refund_claim_setting.allow_empty_reply"
	RefundClaimAllowSafetyBlockedOptionKey = "refund_claim_setting.allow_safety_blocked"
	RefundClaimAllowTruncatedOptionKey     = "refund_claim_setting.allow_truncated"

	DefaultRefundClaimDailyLimit   = 3
	DefaultRefundClaimLookbackDays = 3

	maxRefundClaimTabTitleRunes    = 64
	maxRefundClaimDailyLimit       = 1000
	maxRefundClaimGroupDailyLimits = 100
	maxRefundClaimGroupRunes       = 64
	minRefundClaimLookbackDays     = 1
	maxRefundClaimLookbackDays     = 30
)

type RefundClaimSetting struct {
	Enabled            bool   `json:"enabled"`
	TabTitle           string `json:"tab_title"`
	DailyLimit         int    `json:"daily_limit"`
	GroupDailyLimits   string `json:"group_daily_limits"`
	LookbackDays       int    `json:"lookback_days"`
	AllowEmptyReply    bool   `json:"allow_empty_reply"`
	AllowSafetyBlocked bool   `json:"allow_safety_blocked"`
	AllowTruncated     bool   `json:"allow_truncated"`
}

var refundClaimSetting = RefundClaimSetting{
	Enabled:            false,
	TabTitle:           "",
	DailyLimit:         DefaultRefundClaimDailyLimit,
	GroupDailyLimits:   "{}",
	LookbackDays:       DefaultRefundClaimLookbackDays,
	AllowEmptyReply:    true,
	AllowSafetyBlocked: true,
	AllowTruncated:     true,
}

func init() {
	config.GlobalConfig.Register("refund_claim_setting", &refundClaimSetting)
}

func GetRefundClaimSetting() *RefundClaimSetting {
	return &refundClaimSetting
}

// GetRefundClaimSettingSnapshot returns a race-free value copy of the current
// refund claim settings synchronized with OptionMap updates.
func GetRefundClaimSettingSnapshot() RefundClaimSetting {
	common.OptionMapRWMutex.RLock()
	snapshot := refundClaimSetting
	common.OptionMapRWMutex.RUnlock()
	return snapshot
}

func ValidateRefundClaimOption(key string, value string) error {
	switch key {
	case RefundClaimTabTitleOptionKey:
		return ValidateRefundClaimTabTitle(value)
	case RefundClaimDailyLimitOptionKey:
		return ValidateRefundClaimDailyLimit(value)
	case RefundClaimGroupDailyLimitsOptionKey:
		_, err := ParseAndValidateRefundClaimGroupDailyLimits(value)
		return err
	case RefundClaimLookbackDaysOptionKey:
		return ValidateRefundClaimLookbackDays(value)
	default:
		return nil
	}
}

func ValidateRefundClaimTabTitle(value string) error {
	trimmed := strings.TrimSpace(value)
	if utf8.RuneCountInString(trimmed) > maxRefundClaimTabTitleRunes {
		return common.NewMessage("Refund claim tab title is too long")
	}
	if strings.ContainsAny(trimmed, "\r\n\t") {
		return common.NewMessage("Refund claim tab title contains invalid characters")
	}
	return nil
}

func ValidateRefundClaimDailyLimit(value string) error {
	n, err := strconv.Atoi(strings.TrimSpace(value))
	if err != nil || n < 0 || n > maxRefundClaimDailyLimit {
		return common.NewMessage("Daily refund claim limit must be between 0 and 1000")
	}
	return nil
}

func ParseAndValidateRefundClaimGroupDailyLimits(raw string) (map[string]int, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return map[string]int{}, nil
	}

	var rawMap map[string]common.RawMessage
	if err := common.UnmarshalJsonStr(trimmed, &rawMap); err != nil || rawMap == nil {
		return nil, common.NewMessage("Group daily refund claim limits must be a valid JSON object")
	}
	if len(rawMap) > maxRefundClaimGroupDailyLimits {
		return nil, common.NewMessage("Too many group daily refund claim limit rules (maximum 100)")
	}

	result := make(map[string]int, len(rawMap))
	for rawGroup, rawLimit := range rawMap {
		group := strings.TrimSpace(rawGroup)
		if group == "" {
			return nil, common.NewMessage("Group name cannot be empty")
		}
		if utf8.RuneCountInString(group) > maxRefundClaimGroupRunes || len(group) > maxRefundClaimGroupRunes {
			return nil, common.NewMessage("Group name is too long")
		}
		if strings.IndexFunc(group, func(r rune) bool {
			return unicode.IsSpace(r) || unicode.IsControl(r)
		}) >= 0 {
			return nil, common.NewMessage("Group name contains invalid characters")
		}
		if _, exists := result[group]; exists {
			return nil, common.NewMessage("Duplicate group in daily refund claim limits")
		}

		limitStr := strings.TrimSpace(string(rawLimit))
		limit, err := strconv.Atoi(limitStr)
		if err != nil || limit < 0 || limit > maxRefundClaimDailyLimit {
			return nil, common.NewMessage("Daily refund claim limit must be between 0 and 1000")
		}
		result[group] = limit
	}
	return result, nil
}

// ResolveDailyLimitForGroup resolves the effective daily refund claim limit for
// a user's group. When a group-specific override exists it takes precedence
// (including an explicit 0); otherwise the global DailyLimit is returned.
func (s *RefundClaimSetting) ResolveDailyLimitForGroup(group string) (int, string) {
	if s == nil {
		return DefaultRefundClaimDailyLimit, ""
	}
	defaultLimit := max(s.DailyLimit, 0)
	normalizedGroup := strings.TrimSpace(group)
	if normalizedGroup == "" {
		normalizedGroup = "default"
	}

	limits, err := ParseAndValidateRefundClaimGroupDailyLimits(s.GroupDailyLimits)
	if err != nil {
		return defaultLimit, ""
	}
	if overrideLimit, ok := limits[normalizedGroup]; ok {
		return overrideLimit, normalizedGroup
	}
	return defaultLimit, ""
}

func ValidateRefundClaimLookbackDays(value string) error {
	n, err := strconv.Atoi(strings.TrimSpace(value))
	if err != nil || n < minRefundClaimLookbackDays || n > maxRefundClaimLookbackDays {
		return common.NewMessage("Refund claim lookback window must be between 1 and 30 days")
	}
	return nil
}
