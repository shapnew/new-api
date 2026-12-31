package operation_setting

import (
	"math"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/config"
	"github.com/shopspring/decimal"
)

const (
	CheckinEnabledOptionKey           = "checkin_setting.enabled"
	CheckinMinQuotaOptionKey          = "checkin_setting.min_quota"
	CheckinMaxQuotaOptionKey          = "checkin_setting.max_quota"
	CheckinMinTopUpUSDOptionKey       = "checkin_setting.min_topup_usd"
	CheckinIncludeRedemptionOptionKey = "checkin_setting.include_redemption"

	DefaultCheckinMinTopUpUSD = 5.0
	maxCheckinMinTopUpUSD     = 100_000_000.0
	maxCheckinRewardQuota     = math.MaxInt32
)

// CheckinSetting 签到功能配置
type CheckinSetting struct {
	Enabled           bool    `json:"enabled"`            // 是否启用签到功能
	MinQuota          int     `json:"min_quota"`          // 签到最小额度奖励
	MaxQuota          int     `json:"max_quota"`          // 签到最大额度奖励
	MinTopUpUSD       float64 `json:"min_topup_usd"`      // 签到最低累计充值门槛（系统 USD 单位，0 表示不限制）
	IncludeRedemption bool    `json:"include_redemption"` // 签到充值门槛是否计入兑换码充值
}

// 默认配置
var checkinSetting = CheckinSetting{
	Enabled:           false,                     // 默认关闭
	MinQuota:          1000,                      // 默认最小额度 1000 (约 0.002 USD)
	MaxQuota:          10000,                     // 默认最大额度 10000 (约 0.02 USD)
	MinTopUpUSD:       DefaultCheckinMinTopUpUSD, // 默认需累计充值 5 单位额度才能签到
	IncludeRedemption: false,                     // 默认仅统计在线充值与管理员补单
}

func init() {
	// 注册到全局配置管理器
	config.GlobalConfig.Register("checkin_setting", &checkinSetting)
}

// GetCheckinSetting 获取签到配置
func GetCheckinSetting() *CheckinSetting {
	return &checkinSetting
}

// GetCheckinSettingSnapshot returns a race-free value copy of the current
// check-in settings synchronized with OptionMap updates.
func GetCheckinSettingSnapshot() CheckinSetting {
	common.OptionMapRWMutex.RLock()
	snapshot := checkinSetting
	common.OptionMapRWMutex.RUnlock()
	return snapshot
}

// IsCheckinEnabled 是否启用签到功能
func IsCheckinEnabled() bool {
	return GetCheckinSettingSnapshot().Enabled
}

// GetCheckinQuotaRange 获取签到额度范围
func GetCheckinQuotaRange() (min, max int) {
	snapshot := GetCheckinSettingSnapshot()
	return snapshot.MinQuota, snapshot.MaxQuota
}

func ValidateCheckinOption(key string, value string) error {
	trimmed := strings.TrimSpace(value)
	switch key {
	case CheckinEnabledOptionKey, CheckinIncludeRedemptionOptionKey:
		if _, err := strconv.ParseBool(trimmed); err != nil {
			return common.NewMessage("Invalid boolean option value")
		}
		return nil
	case CheckinMinQuotaOptionKey, CheckinMaxQuotaOptionKey:
		n, err := strconv.Atoi(trimmed)
		if err != nil || n < 0 || n > maxCheckinRewardQuota {
			return common.NewMessage("Check-in quota must be a non-negative integer")
		}
		return nil
	case CheckinMinTopUpUSDOptionKey:
		v, err := strconv.ParseFloat(trimmed, 64)
		if err != nil || math.IsNaN(v) || math.IsInf(v, 0) || v < 0 || v > maxCheckinMinTopUpUSD {
			return common.NewMessage("Check-in minimum top-up threshold must be a non-negative number")
		}
		return nil
	default:
		return nil
	}
}

// ResolveCheckinMinTopUpQuota converts a configured USD threshold into raw
// quota units using exact decimal arithmetic. Values <= 0 mean no requirement.
func ResolveCheckinMinTopUpQuota(minTopUpUSD float64, quotaPerUnit float64) int64 {
	if math.IsNaN(minTopUpUSD) || math.IsInf(minTopUpUSD, 0) || minTopUpUSD <= 0 {
		return 0
	}
	if math.IsNaN(quotaPerUnit) || math.IsInf(quotaPerUnit, 0) || quotaPerUnit <= 0 {
		return 0
	}
	if minTopUpUSD > maxCheckinMinTopUpUSD {
		minTopUpUSD = maxCheckinMinTopUpUSD
	}
	scaled := decimal.NewFromFloat(minTopUpUSD).Mul(decimal.NewFromFloat(quotaPerUnit)).Round(0)
	if !scaled.IsPositive() {
		return 0
	}
	if scaled.GreaterThan(decimal.NewFromInt(math.MaxInt64)) {
		return math.MaxInt64
	}
	return scaled.IntPart()
}
