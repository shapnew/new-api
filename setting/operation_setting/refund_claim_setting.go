package operation_setting

import (
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/config"
)

const (
	RefundClaimEnabledOptionKey            = "refund_claim_setting.enabled"
	RefundClaimTabTitleOptionKey           = "refund_claim_setting.tab_title"
	RefundClaimDailyLimitOptionKey         = "refund_claim_setting.daily_limit"
	RefundClaimLookbackDaysOptionKey       = "refund_claim_setting.lookback_days"
	RefundClaimAllowEmptyReplyOptionKey    = "refund_claim_setting.allow_empty_reply"
	RefundClaimAllowSafetyBlockedOptionKey = "refund_claim_setting.allow_safety_blocked"
	RefundClaimAllowTruncatedOptionKey     = "refund_claim_setting.allow_truncated"

	DefaultRefundClaimDailyLimit   = 3
	DefaultRefundClaimLookbackDays = 3

	maxRefundClaimTabTitleRunes = 64
	maxRefundClaimDailyLimit    = 1000
	minRefundClaimLookbackDays  = 1
	maxRefundClaimLookbackDays  = 30
)

type RefundClaimSetting struct {
	Enabled            bool   `json:"enabled"`
	TabTitle           string `json:"tab_title"`
	DailyLimit         int    `json:"daily_limit"`
	LookbackDays       int    `json:"lookback_days"`
	AllowEmptyReply    bool   `json:"allow_empty_reply"`
	AllowSafetyBlocked bool   `json:"allow_safety_blocked"`
	AllowTruncated     bool   `json:"allow_truncated"`
}

var refundClaimSetting = RefundClaimSetting{
	Enabled:            false,
	TabTitle:           "",
	DailyLimit:         DefaultRefundClaimDailyLimit,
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

func ValidateRefundClaimOption(key string, value string) error {
	switch key {
	case RefundClaimTabTitleOptionKey:
		return ValidateRefundClaimTabTitle(value)
	case RefundClaimDailyLimitOptionKey:
		return ValidateRefundClaimDailyLimit(value)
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

func ValidateRefundClaimLookbackDays(value string) error {
	n, err := strconv.Atoi(strings.TrimSpace(value))
	if err != nil || n < minRefundClaimLookbackDays || n > maxRefundClaimLookbackDays {
		return common.NewMessage("Refund claim lookback window must be between 1 and 30 days")
	}
	return nil
}
