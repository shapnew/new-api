package model

import (
	"errors"
	"fmt"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// CommissionRule 返佣规则表
type CommissionRule struct {
	Id       int    `json:"id" gorm:"primaryKey;autoIncrement"`
	RuleName string `json:"rule_name" gorm:"size:64;not null"`             // 规则名称
	RuleCode string `json:"rule_code" gorm:"size:32;uniqueIndex;not null"` // 规则代码

	// 规则类型
	RuleType string `json:"rule_type" gorm:"size:20;not null"` // percentage/fixed/hybrid

	// 返佣配置
	Level1Rate  float64 `json:"level1_rate" gorm:"default:0"`  // 一级返佣比例
	Level2Rate  float64 `json:"level2_rate" gorm:"default:0"`  // 二级返佣比例
	Level3Rate  float64 `json:"level3_rate" gorm:"default:0"`  // 三级返佣比例
	FixedAmount int     `json:"fixed_amount" gorm:"default:0"` // 固定返佣金额（仅fixed类型）

	// 限制条件
	MinConsumption int `json:"min_consumption" gorm:"default:0"` // 最低消费门槛
	MaxCommission  int `json:"max_commission" gorm:"default:0"`  // 单次返佣上限（0=不限）
	DailyLimit     int `json:"daily_limit" gorm:"default:0"`     // 每日返佣上限（0=不限）
	MonthlyLimit   int `json:"monthly_limit" gorm:"default:0"`   // 每月返佣上限（0=不限）

	// 适用范围
	ApplicableModels string `json:"applicable_models" gorm:"type:text"` // 适用模型（JSON数组，空=全部）
	ExcludedModels   string `json:"excluded_models" gorm:"type:text"`   // 排除模型（JSON数组）

	// 状态
	IsActive bool `json:"is_active"`                 // 新规则默认不启用，由管理员显式启用
	Priority int  `json:"priority" gorm:"default:0"` // 优先级（数字越大优先级越高）

	// 时间
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
	DeletedAt gorm.DeletedAt `json:"-" gorm:"index"`
}

func (CommissionRule) TableName() string {
	return "commission_rules"
}

// CreateCommissionRule 创建返佣规则
func CreateCommissionRule(rule *CommissionRule) error {
	return DB.Create(rule).Error
}

// GetCommissionRuleById 根据ID获取返佣规则
func GetCommissionRuleById(id int) (*CommissionRule, error) {
	var rule CommissionRule
	err := DB.First(&rule, id).Error
	return &rule, err
}

// CommissionRuleCodeExists checks whether any rule (including disabled or
// soft-deleted rows) already occupies rule_code's unique index.
func CommissionRuleCodeExists(code string) (bool, error) {
	var count int64
	if err := DB.Unscoped().Model(&CommissionRule{}).Where("rule_code = ?", code).Count(&count).Error; err != nil {
		return false, err
	}
	return count > 0, nil
}

// GetCommissionRuleByCode 根据代码获取返佣规则
func GetCommissionRuleByCode(code string) (*CommissionRule, error) {
	var rule CommissionRule
	err := DB.Where("rule_code = ? AND is_active = ?", code, true).First(&rule).Error
	return &rule, err
}

// GetAllCommissionRules 获取所有返佣规则
func GetAllCommissionRules(activeOnly bool) ([]CommissionRule, error) {
	var rules []CommissionRule
	query := DB.Model(&CommissionRule{})
	if activeOnly {
		query = query.Where("is_active = ?", true)
	}
	err := query.Order("priority DESC, created_at ASC").Find(&rules).Error
	return rules, err
}

// UpdateCommissionRule 更新返佣规则（使用 map 避免零值覆盖）
func UpdateCommissionRule(rule *CommissionRule) error {
	updates := map[string]interface{}{
		"rule_name":         rule.RuleName,
		"rule_code":         rule.RuleCode,
		"rule_type":         rule.RuleType,
		"fixed_amount":      rule.FixedAmount,
		"level1_rate":       rule.Level1Rate,
		"level2_rate":       rule.Level2Rate,
		"level3_rate":       rule.Level3Rate,
		"min_consumption":   rule.MinConsumption,
		"max_commission":    rule.MaxCommission,
		"daily_limit":       rule.DailyLimit,
		"monthly_limit":     rule.MonthlyLimit,
		"applicable_models": rule.ApplicableModels,
		"excluded_models":   rule.ExcludedModels,
		"is_active":         rule.IsActive,
		"priority":          rule.Priority,
	}
	return DB.Model(&CommissionRule{}).Where("id = ?", rule.Id).Updates(updates).Error
}

// DeleteCommissionRule 删除返佣规则（软删除）
func DeleteCommissionRule(id int) error {
	return DB.Delete(&CommissionRule{}, id).Error
}

// ToggleCommissionRule 切换返佣规则状态
func ToggleCommissionRule(id int, isActive bool) error {
	return DB.Model(&CommissionRule{}).
		Where("id = ?", id).
		Update("is_active", isActive).Error
}

// GetApplicableRule 获取适用的返佣规则
func GetApplicableRule(modelName string, consumption int) (*CommissionRule, error) {
	var rules []CommissionRule

	// 查询所有活跃规则，按优先级排序
	err := DB.Where("is_active = ?", true).
		Order("priority DESC").
		Find(&rules).Error
	if err != nil {
		return nil, err
	}

	// 找到第一个匹配的规则
	for _, rule := range rules {
		if rule.matches(modelName, consumption) {
			return &rule, nil
		}
	}

	// 返回默认规则（如果有）
	return getDefaultRule()
}

// matches 检查规则是否匹配
func (r *CommissionRule) matches(modelName string, consumption int) bool {
	// 检查消费门槛
	if consumption < r.MinConsumption {
		return false
	}

	// 检查适用模型
	// P1-3: Use common.UnmarshalJsonStr and fail-closed on parse error
	if r.ApplicableModels != "" {
		var models []string
		if err := common.UnmarshalJsonStr(r.ApplicableModels, &models); err != nil {
			common.SysError(fmt.Sprintf("commission rule %s applicable_models parse failed: %v", r.RuleCode, err))
			return false // Fail-closed: don't apply rule on bad JSON
		}
		found := false
		for _, model := range models {
			if model == modelName {
				found = true
				break
			}
		}
		if !found {
			return false
		}
	}

	// 检查排除模型
	if r.ExcludedModels != "" {
		var models []string
		if err := common.UnmarshalJsonStr(r.ExcludedModels, &models); err != nil {
			common.SysError(fmt.Sprintf("commission rule %s excluded_models parse failed: %v", r.RuleCode, err))
			return false // Fail-closed: don't apply rule on bad JSON
		}
		for _, model := range models {
			if model == modelName {
				return false
			}
		}
	}

	return true
}

// getDefaultRule 获取默认规则
func getDefaultRule() (*CommissionRule, error) {
	var rule CommissionRule
	// P1-2: Only return active default rules
	err := DB.Where("rule_code = ? AND is_active = ?", "default", true).First(&rule).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			// 如果没有默认规则，返回一个基础规则
			return &CommissionRule{
				RuleName:   "Default",
				RuleCode:   "default",
				RuleType:   "percentage",
				Level1Rate: 0,
				Level2Rate: 0,
				Level3Rate: 0,
				IsActive:   true,
			}, nil
		}
		return nil, err
	}
	return &rule, nil
}

// GetDefaultCommissionRules 获取默认的返佣规则列表
func GetDefaultCommissionRules() []CommissionRule {
	return []CommissionRule{
		{
			RuleName:       "标准返佣规则",
			RuleCode:       "standard",
			RuleType:       "percentage",
			Level1Rate:     0.10, // 10%
			Level2Rate:     0.05, // 5%
			Level3Rate:     0.02, // 2%
			MinConsumption: 1000,
			MaxCommission:  50000,
			DailyLimit:     100000,
			MonthlyLimit:   1000000,
			IsActive:       false, // 安全默认：管理员显式启用
			Priority:       100,
		},
		{
			RuleName:       "高级返佣规则",
			RuleCode:       "premium",
			RuleType:       "percentage",
			Level1Rate:     0.15, // 15%
			Level2Rate:     0.08, // 8%
			Level3Rate:     0.03, // 3%
			MinConsumption: 5000,
			MaxCommission:  100000,
			DailyLimit:     200000,
			MonthlyLimit:   2000000,
			IsActive:       false, // 安全默认：管理员显式启用
			Priority:       200,
		},
		{
			RuleName:         "GPT-4专属规则",
			RuleCode:         "gpt4_special",
			RuleType:         "percentage",
			Level1Rate:       0.20, // 20%
			Level2Rate:       0.10, // 10%
			Level3Rate:       0.05, // 5%
			MinConsumption:   0,
			MaxCommission:    200000,
			DailyLimit:       500000,
			MonthlyLimit:     5000000,
			ApplicableModels: `["gpt-4", "gpt-4-turbo", "gpt-4o"]`,
			IsActive:         false, // 安全默认：管理员显式启用
			Priority:         300,
		},
	}
}

// SeedCommissionRules 初始化默认返佣规则（仅在表从未初始化过时插入）
func SeedCommissionRules() {
	var count int64
	if err := DB.Unscoped().Model(&CommissionRule{}).Count(&count).Error; err != nil {
		common.SysError("seed commission: count failed: " + err.Error())
		return
	}
	if count > 0 {
		return
	}
	for _, r := range GetDefaultCommissionRules() {
		rule := r
		// 使用 Select("*") 强制写入所有字段包括零值（如 IsActive=false），
		// 并使用 OnConflict DoNothing 防止多节点并发启动时触发 rule_code 唯一索引冲突。
		if err := DB.Clauses(clause.OnConflict{DoNothing: true}).Select("*").Create(&rule).Error; err != nil {
			common.SysError("seed commission rule failed: " + err.Error())
		}
	}
}
