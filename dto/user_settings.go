package dto

// RatioOverrideConfig 用户倍率覆盖配置
type RatioOverrideConfig struct {
	// 默认倍率乘数，对所有未单独指定的模型生效
	// 0 或不设置 = 不启用全局覆盖
	Default float64 `json:"default,omitempty"`

	// 按模型指定倍率乘数，key 为模型名（支持精确匹配）
	// 例：{"gpt-4o": 1.5, "claude-sonnet-4-20250514": 2.0}
	Models map[string]float64 `json:"models,omitempty"`
}

// GetUserModelRatioOverride 获取用户对指定模型的倍率覆盖
// 优先精确匹配 models map，fallback 到 default
// 返回 0 表示不覆盖
func GetUserModelRatioOverride(config *RatioOverrideConfig, modelName string) float64 {
	if config == nil {
		return 0
	}
	// 优先查 models map
	if config.Models != nil {
		if ratio, ok := config.Models[modelName]; ok && ratio > 0 {
			return ratio
		}
	}
	// fallback 到 default
	if config.Default > 0 {
		return config.Default
	}
	return 0
}

type UserSetting struct {
	NotifyType                       string                `json:"notify_type,omitempty"`                          // QuotaWarningType 额度预警类型
	QuotaWarningThreshold            float64               `json:"quota_warning_threshold,omitempty"`              // QuotaWarningThreshold 额度预警阈值
	WebhookUrl                       string                `json:"webhook_url,omitempty"`                          // WebhookUrl webhook地址
	WebhookSecret                    string                `json:"webhook_secret,omitempty"`                       // WebhookSecret webhook密钥
	NotificationEmail                string                `json:"notification_email,omitempty"`                   // NotificationEmail 通知邮箱地址
	BarkUrl                          string                `json:"bark_url,omitempty"`                             // BarkUrl Bark推送URL
	GotifyUrl                        string                `json:"gotify_url,omitempty"`                           // GotifyUrl Gotify服务器地址
	GotifyToken                      string                `json:"gotify_token,omitempty"`                         // GotifyToken Gotify应用令牌
	GotifyPriority                   int                   `json:"gotify_priority"`                                // GotifyPriority Gotify消息优先级
	UpstreamModelUpdateNotifyEnabled bool                  `json:"upstream_model_update_notify_enabled,omitempty"` // 是否接收上游模型更新定时检测通知（仅管理员）
	AcceptUnsetRatioModel            bool                  `json:"accept_unset_model_ratio_model,omitempty"`       // AcceptUnsetRatioModel 是否接受未设置价格的模型
	RecordIpLog                      bool                  `json:"record_ip_log,omitempty"`                        // 是否记录请求和错误日志IP
	SidebarModules                   string                `json:"sidebar_modules,omitempty"`                      // SidebarModules 左侧边栏模块配置
	BillingPreference                string                `json:"billing_preference,omitempty"`                   // BillingPreference 扣费策略（订阅/钱包）
	Language                         string                `json:"language,omitempty"`                             // Language 用户语言偏好 (zh, en)
	RatioOverride                    *RatioOverrideConfig  `json:"ratio_override,omitempty"`                       // RatioOverride 用户倍率覆盖配置
}

var (
	NotifyTypeEmail   = "email"   // Email 邮件
	NotifyTypeWebhook = "webhook" // Webhook
	NotifyTypeBark    = "bark"    // Bark 推送
	NotifyTypeGotify  = "gotify"  // Gotify 推送
)
