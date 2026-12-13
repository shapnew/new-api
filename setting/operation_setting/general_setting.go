package operation_setting

import (
	"encoding/base64"
	"net/url"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/config"
)

// 额度展示类型
const (
	QuotaDisplayTypeUSD    = "USD"
	QuotaDisplayTypeCNY    = "CNY"
	QuotaDisplayTypeTokens = "TOKENS"
	QuotaDisplayTypeCustom = "CUSTOM"

	QQSupportGroupEnabledOptionKey = "general_setting.qq_support_group_enabled"
	QQSupportGroupNumberOptionKey  = "general_setting.qq_support_group_number"
	QQSupportGroupQRCodeOptionKey  = "general_setting.qq_support_group_qr_code"

	DefaultQQSupportGroupNumber = "1104376762"
	DefaultQQSupportGroupQRCode = "/qq-support-group.png"

	RechargeStoreEnabledOptionKey     = "general_setting.recharge_store_enabled"
	RechargeStoreTitleOptionKey       = "general_setting.recharge_store_title"
	RechargeStoreURLOptionKey         = "general_setting.recharge_store_url"
	RechargeStoreDisplayModeOptionKey = "general_setting.recharge_store_display_mode"

	DefaultRechargeStoreURL = "https://aicharge.vip?from=31291"

	RechargeStoreDisplayModeEmbed    = "embed"
	RechargeStoreDisplayModeExternal = "external"

	maxQQSupportGroupNumberLen = 64
	maxQQSupportGroupQRCodeLen = 256 * 1024

	maxRechargeStoreTitleRunes = 64
	maxRechargeStoreURLLen     = 2048
)

type GeneralSetting struct {
	DocsLink            string `json:"docs_link"`
	PingIntervalEnabled bool   `json:"ping_interval_enabled"`
	PingIntervalSeconds int    `json:"ping_interval_seconds"`
	// 当前站点额度展示类型：USD / CNY / TOKENS
	QuotaDisplayType string `json:"quota_display_type"`
	// 自定义货币符号，用于 CUSTOM 展示类型
	CustomCurrencySymbol string `json:"custom_currency_symbol"`
	// 自定义货币与美元汇率（1 USD = X Custom）
	CustomCurrencyExchangeRate float64 `json:"custom_currency_exchange_rate"`
	// 售后 QQ 群悬浮卡片配置
	QQSupportGroupEnabled bool   `json:"qq_support_group_enabled"`
	QQSupportGroupNumber  string `json:"qq_support_group_number"`
	QQSupportGroupQRCode  string `json:"qq_support_group_qr_code"`
	// 会员充值侧边栏配置
	RechargeStoreEnabled     bool   `json:"recharge_store_enabled"`
	RechargeStoreTitle       string `json:"recharge_store_title"`
	RechargeStoreURL         string `json:"recharge_store_url"`
	RechargeStoreDisplayMode string `json:"recharge_store_display_mode"`
}

// 默认配置
var generalSetting = GeneralSetting{
	DocsLink:                   "https://docs.newapi.pro",
	PingIntervalEnabled:        false,
	PingIntervalSeconds:        60,
	QuotaDisplayType:           QuotaDisplayTypeUSD,
	CustomCurrencySymbol:       "¤",
	CustomCurrencyExchangeRate: 1.0,
	QQSupportGroupEnabled:      true,
	QQSupportGroupNumber:       DefaultQQSupportGroupNumber,
	QQSupportGroupQRCode:       DefaultQQSupportGroupQRCode,
	RechargeStoreEnabled:       false,
	RechargeStoreTitle:         "",
	RechargeStoreURL:           DefaultRechargeStoreURL,
	RechargeStoreDisplayMode:   RechargeStoreDisplayModeEmbed,
}

func init() {
	// 注册到全局配置管理器
	config.GlobalConfig.Register("general_setting", &generalSetting)
}

func GetGeneralSetting() *GeneralSetting {
	return &generalSetting
}

// IsCurrencyDisplay 是否以货币形式展示（美元或人民币）
func IsCurrencyDisplay() bool {
	return generalSetting.QuotaDisplayType != QuotaDisplayTypeTokens
}

// IsCNYDisplay 是否以人民币展示
func IsCNYDisplay() bool {
	return generalSetting.QuotaDisplayType == QuotaDisplayTypeCNY
}

// GetQuotaDisplayType 返回额度展示类型
func GetQuotaDisplayType() string {
	return generalSetting.QuotaDisplayType
}

// GetCurrencySymbol 返回当前展示类型对应符号
func GetCurrencySymbol() string {
	switch generalSetting.QuotaDisplayType {
	case QuotaDisplayTypeUSD:
		return "$"
	case QuotaDisplayTypeCNY:
		return "¥"
	case QuotaDisplayTypeCustom:
		if generalSetting.CustomCurrencySymbol != "" {
			return generalSetting.CustomCurrencySymbol
		}
		return "¤"
	default:
		return ""
	}
}

// GetUsdToCurrencyRate 返回 1 USD = X <currency> 的 X（TOKENS 不适用）
func GetUsdToCurrencyRate(usdToCny float64) float64 {
	switch generalSetting.QuotaDisplayType {
	case QuotaDisplayTypeUSD:
		return 1
	case QuotaDisplayTypeCNY:
		return usdToCny
	case QuotaDisplayTypeCustom:
		if generalSetting.CustomCurrencyExchangeRate > 0 {
			return generalSetting.CustomCurrencyExchangeRate
		}
		return 1
	default:
		return 1
	}
}

func ValidateQQSupportGroupNumber(value string) error {
	trimmed := strings.TrimSpace(value)
	if len(trimmed) > maxQQSupportGroupNumberLen {
		return common.NewMessage("QQ group number is too long")
	}
	if strings.ContainsAny(trimmed, "\r\n\t") {
		return common.NewMessage("QQ group number contains invalid characters")
	}
	return nil
}

func ValidateQQSupportGroupQRCode(value string) error {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return nil
	}
	if len(trimmed) > maxQQSupportGroupQRCodeLen {
		return common.NewMessage("QR code image data is too large; please use a URL or upload a smaller image")
	}
	if strings.HasPrefix(trimmed, "/") && !strings.HasPrefix(trimmed, "//") {
		if strings.ContainsAny(trimmed, "\r\n\t \"'<>") {
			return common.NewMessage("Invalid QR code image URL or format")
		}
		return nil
	}
	lower := strings.ToLower(trimmed)
	for _, prefix := range []string{
		"data:image/png;base64,",
		"data:image/jpeg;base64,",
		"data:image/webp;base64,",
		"data:image/gif;base64,",
	} {
		if strings.HasPrefix(lower, prefix) {
			encoded := trimmed[len(prefix):]
			decoded, err := base64.StdEncoding.DecodeString(encoded)
			if err != nil || len(decoded) == 0 {
				return common.NewMessage("Invalid QR code image URL or format")
			}
			return nil
		}
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return common.NewMessage("Invalid QR code image URL or format")
	}
	return nil
}

func ValidateRechargeStoreTitle(value string) error {
	trimmed := strings.TrimSpace(value)
	if utf8.RuneCountInString(trimmed) > maxRechargeStoreTitleRunes {
		return common.NewMessage("Recharge store title is too long")
	}
	if strings.ContainsAny(trimmed, "\r\n\t") {
		return common.NewMessage("Recharge store title contains invalid characters")
	}
	return nil
}

func ValidateRechargeStoreURL(value string) error {
	trimmed := strings.Trim(value, " ")
	if trimmed == "" {
		return nil
	}
	if len(trimmed) > maxRechargeStoreURLLen {
		return common.NewMessage("Recharge store URL is too long")
	}
	if strings.IndexFunc(trimmed, unicode.IsSpace) >= 0 {
		return common.NewMessage("Enter a valid HTTP(S) URL for the recharge store")
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Hostname() == "" || parsed.User != nil {
		return common.NewMessage("Enter a valid HTTP(S) URL for the recharge store")
	}
	return nil
}

func ValidateRechargeStoreDisplayMode(value string) error {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" || trimmed == RechargeStoreDisplayModeEmbed || trimmed == RechargeStoreDisplayModeExternal {
		return nil
	}
	return common.NewMessage("Invalid recharge store open mode")
}
