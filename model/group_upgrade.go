package model

import (
	"math"
	"slices"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/bytedance/gopkg/util/gopool"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

type GroupUpgradeProgress struct {
	Enabled            bool                                         `json:"enabled"`
	IncludeRedemption  bool                                         `json:"include_redemption"`
	UpgradeMode        string                                       `json:"upgrade_mode"`
	CurrentGroup       string                                       `json:"current_group"`
	CumulativeQuota    int64                                        `json:"cumulative_quota"`
	Eligible           bool                                         `json:"eligible"`
	Protected          bool                                         `json:"protected"`
	CanUpgrade         bool                                         `json:"can_upgrade"`
	UpgradeTargetGroup string                                       `json:"upgrade_target_group,omitempty"`
	ReachedMaxTier     bool                                         `json:"reached_max_tier"`
	Upgraded           bool                                         `json:"upgraded"`
	NextGroup          string                                       `json:"next_group,omitempty"`
	NextThresholdUSD   float64                                      `json:"next_threshold_usd,omitempty"`
	NextThresholdQuota int64                                        `json:"next_threshold_quota,omitempty"`
	RemainingQuota     int64                                        `json:"remaining_quota"`
	ProgressPercent    float64                                      `json:"progress_percent"`
	Tiers              []operation_setting.ResolvedGroupUpgradeRule `json:"tiers"`
}

type topUpProviderSum struct {
	PaymentProvider string
	PaymentMethod   string
	SumAmount       int64
	SumMoney        float64
}

func userGroupColumn() string {
	if commonGroupCol != "" {
		return commonGroupCol
	}
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		return `"group"`
	}
	return "`group`"
}

func addInt64Saturating(a, b int64) int64 {
	if b <= 0 {
		return a
	}
	if a > math.MaxInt64-b {
		return math.MaxInt64
	}
	return a + b
}

func getUserCumulativeTopUpQuota(db *gorm.DB, userId int, includeRedemption bool) (int64, error) {
	if db == nil || userId <= 0 {
		return 0, nil
	}

	quotaPerUnit := common.QuotaPerUnit
	if quotaPerUnit <= 0 {
		return 0, nil
	}
	dQuotaPerUnit := decimal.NewFromFloat(quotaPerUnit)
	maxInt64Dec := decimal.NewFromInt(math.MaxInt64)

	var totalQuota int64
	var exactCreditQuota int64
	if err := db.Model(&TopUp{}).
		Select("COALESCE(SUM(credit_quota), 0)").
		Where("user_id = ? AND status = ? AND credit_quota IS NOT NULL AND credit_quota > 0", userId, common.TopUpStatusSuccess).
		Scan(&exactCreditQuota).Error; err != nil {
		return 0, err
	}
	if exactCreditQuota > 0 {
		totalQuota = addInt64Saturating(totalQuota, exactCreditQuota)
	}

	var providerSums []topUpProviderSum
	if err := db.Model(&TopUp{}).
		Select("COALESCE(payment_provider, '') AS payment_provider, COALESCE(payment_method, '') AS payment_method, COALESCE(SUM(amount), 0) AS sum_amount, COALESCE(SUM(money), 0) AS sum_money").
		Where("user_id = ? AND status = ? AND (credit_quota IS NULL OR credit_quota <= 0)", userId, common.TopUpStatusSuccess).
		Group("COALESCE(payment_provider, ''), COALESCE(payment_method, '')").
		Scan(&providerSums).Error; err != nil {
		return 0, err
	}

	for _, row := range providerSums {
		provider := row.PaymentProvider
		if provider == "" {
			provider = row.PaymentMethod
		}
		switch provider {
		case PaymentProviderCreem:
			if row.SumAmount > 0 {
				totalQuota = addInt64Saturating(totalQuota, row.SumAmount)
			}
		case PaymentProviderStripe:
			if row.SumMoney > 0 && !math.IsNaN(row.SumMoney) && !math.IsInf(row.SumMoney, 0) {
				scaled := decimal.NewFromFloat(row.SumMoney).Mul(dQuotaPerUnit).Round(0)
				if scaled.GreaterThan(maxInt64Dec) {
					totalQuota = math.MaxInt64
				} else if scaled.IsPositive() {
					totalQuota = addInt64Saturating(totalQuota, scaled.IntPart())
				}
			}
		default:
			if row.SumAmount > 0 {
				scaled := decimal.NewFromInt(row.SumAmount).Mul(dQuotaPerUnit).Round(0)
				if scaled.GreaterThan(maxInt64Dec) {
					totalQuota = math.MaxInt64
				} else if scaled.IsPositive() {
					totalQuota = addInt64Saturating(totalQuota, scaled.IntPart())
				}
			}
		}
	}

	if includeRedemption {
		var redeemedQuota int64
		if err := db.Unscoped().Model(&Redemption{}).
			Select("COALESCE(SUM(quota), 0)").
			Where("used_user_id = ? AND status = ?", userId, common.RedemptionCodeStatusUsed).
			Scan(&redeemedQuota).Error; err != nil {
			return 0, err
		}
		if redeemedQuota > 0 {
			totalQuota = addInt64Saturating(totalQuota, redeemedQuota)
		}
	}

	return totalQuota, nil
}

// TryAutoUpgradeUserGroup evaluates the user's cumulative top-up quota against
// configured auto-upgrade rules and upgrades the user's group atomically when
// upgrade_mode is "auto". When upgrade_mode is "manual", users claim upgrades
// via ClaimUserGroupUpgrade.
func TryAutoUpgradeUserGroup(userId int) (upgraded bool, fromGroup string, toGroup string, cumulativeQuota int64, err error) {
	cfg := operation_setting.GetGroupUpgradeSetting()
	if !cfg.Enabled || cfg.EffectiveUpgradeMode() != operation_setting.GroupUpgradeModeAuto || userId <= 0 {
		return false, "", "", 0, nil
	}
	return executeUserGroupUpgrade(userId, false)
}

func executeUserGroupUpgrade(userId int, manualClaim bool) (upgraded bool, fromGroup string, toGroup string, cumulativeQuota int64, err error) {
	cfg := operation_setting.GetGroupUpgradeSetting()
	if !cfg.Enabled || userId <= 0 {
		return false, "", "", 0, nil
	}
	rules := operation_setting.GetResolvedGroupUpgradeRules(common.QuotaPerUnit)
	if len(rules) == 0 {
		return false, "", "", 0, nil
	}

	groupCol := userGroupColumn()
	err = DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).
			Select("id", "status", groupCol).
			Where("id = ?", userId).
			First(&user).Error; err != nil {
			return err
		}
		if user.Status != common.UserStatusEnabled {
			return nil
		}

		totalQuota, err := getUserCumulativeTopUpQuota(tx, userId, cfg.IncludeRedemption)
		if err != nil {
			return err
		}
		cumulativeQuota = totalQuota

		decision := operation_setting.EvaluateGroupUpgrade(user.Group, totalQuota, rules)
		if !decision.ShouldUpgrade {
			return nil
		}

		updateQuery := tx.Model(&User{})
		if user.Group == "" {
			updateQuery = updateQuery.Where("id = ? AND ("+groupCol+" = '' OR "+groupCol+" IS NULL)", userId)
		} else {
			updateQuery = updateQuery.Where("id = ? AND "+groupCol+" = ?", userId, user.Group)
		}
		result := updateQuery.Update("group", decision.TargetGroup)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return nil
		}

		upgraded = true
		fromGroup = decision.CurrentGroup
		toGroup = decision.TargetGroup
		return nil
	})
	if err != nil {
		return false, "", "", 0, err
	}

	if upgraded {
		if cacheErr := PublishUserAuthCache(userId); cacheErr != nil {
			common.SysError(common.LogText("failed to refresh user auth cache after group upgrade user_id=%d: %s", userId, cacheErr.Error()))
		}
		formattedQuota := logger.FormatQuota(int(min(cumulativeQuota, int64(math.MaxInt))))
		RecordLog(
			userId,
			LogTypeSystem,
			common.NewMessage(
				"Auto-upgraded user group from {{from_group}} to {{to_group}} (cumulative top-up: {{quota}})",
				map[string]any{
					"from_group": fromGroup,
					"to_group":   toGroup,
					"quota":      formattedQuota,
				},
			),
		)
		triggerMode := "auto"
		if manualClaim {
			triggerMode = "manual_claim"
		}
		common.SysLog(common.LogText("upgraded user group (%s) user_id=%d from=%s to=%s cumulative_quota=%d", triggerMode, userId, fromGroup, toGroup, cumulativeQuota))
	}

	return upgraded, fromGroup, toGroup, cumulativeQuota, nil
}

// TryAutoUpgradeUserGroupBestEffort invokes TryAutoUpgradeUserGroup without
// propagating errors to payment or redemption settlement callers.
func TryAutoUpgradeUserGroupBestEffort(userId int, source string) {
	if userId <= 0 {
		return
	}
	if _, _, _, _, err := TryAutoUpgradeUserGroup(userId); err != nil {
		common.SysError(common.LogText("auto group upgrade failed after %s user_id=%d: %s", source, userId, err.Error()))
	}
}

func buildUserGroupUpgradeProgress(userId int, upgraded bool) (*GroupUpgradeProgress, error) {
	cfg := operation_setting.GetGroupUpgradeSetting()
	if !cfg.Enabled || userId <= 0 {
		return nil, nil
	}
	rules := operation_setting.GetResolvedGroupUpgradeRules(common.QuotaPerUnit)
	if len(rules) == 0 {
		return nil, nil
	}

	var user User
	if err := DB.Select("id", userGroupColumn()).Where("id = ?", userId).First(&user).Error; err != nil {
		return nil, err
	}
	currentGroup := strings.TrimSpace(user.Group)
	if currentGroup == "" {
		currentGroup = "default"
	}

	totalQuota, err := getUserCumulativeTopUpQuota(DB, userId, cfg.IncludeRedemption)
	if err != nil {
		return nil, err
	}

	decision := operation_setting.EvaluateGroupUpgrade(currentGroup, totalQuota, rules)
	progress := &GroupUpgradeProgress{
		Enabled:           true,
		IncludeRedemption: cfg.IncludeRedemption,
		UpgradeMode:       cfg.EffectiveUpgradeMode(),
		CurrentGroup:      decision.CurrentGroup,
		CumulativeQuota:   totalQuota,
		Eligible:          decision.Eligible,
		Protected:         decision.Protected,
		CanUpgrade:        decision.ShouldUpgrade,
		Upgraded:          upgraded,
		Tiers:             rules,
	}

	if decision.ShouldUpgrade {
		targetRule := rules[decision.TargetRank]
		progress.UpgradeTargetGroup = targetRule.Group
		progress.NextGroup = targetRule.Group
		progress.NextThresholdUSD = targetRule.ThresholdUSD
		progress.NextThresholdQuota = targetRule.ThresholdQuota
		progress.RemainingQuota = 0
		progress.ProgressPercent = 100
		progress.ReachedMaxTier = false
		return progress, nil
	}

	progress.ReachedMaxTier = decision.ReachedMaxTier
	progress.RemainingQuota = decision.RemainingQuota
	progress.ProgressPercent = decision.ProgressPercent
	if decision.NextRule != nil {
		progress.NextGroup = decision.NextRule.Group
		progress.NextThresholdUSD = decision.NextRule.ThresholdUSD
		progress.NextThresholdQuota = decision.NextRule.ThresholdQuota
	}

	return progress, nil
}

// GetUserGroupUpgradeProgress returns the user's current automatic group upgrade
// status and tier progress for the wallet UI. In "auto" mode it also performs a
// fallback auto-upgrade if needed; in "manual" mode it leaves claiming to the
// user button and sets CanUpgrade=true when eligible.
func GetUserGroupUpgradeProgress(userId int) (*GroupUpgradeProgress, error) {
	cfg := operation_setting.GetGroupUpgradeSetting()
	if !cfg.Enabled || userId <= 0 {
		return nil, nil
	}
	if len(operation_setting.GetResolvedGroupUpgradeRules(common.QuotaPerUnit)) == 0 {
		return nil, nil
	}

	upgraded := false
	if cfg.EffectiveUpgradeMode() == operation_setting.GroupUpgradeModeAuto {
		didUpgrade, _, _, _, upgradeErr := TryAutoUpgradeUserGroup(userId)
		if upgradeErr != nil {
			common.SysError(common.LogText("auto group upgrade check failed while loading wallet progress user_id=%d: %s", userId, upgradeErr.Error()))
		} else {
			upgraded = didUpgrade
		}
	}

	return buildUserGroupUpgradeProgress(userId, upgraded)
}

// ClaimUserGroupUpgrade allows an eligible user to self-claim their unlocked
// group upgrade directly from the wallet UI in both manual and auto modes.
func ClaimUserGroupUpgrade(userId int) (*GroupUpgradeProgress, error) {
	cfg := operation_setting.GetGroupUpgradeSetting()
	if !cfg.Enabled || userId <= 0 {
		return nil, nil
	}
	if len(operation_setting.GetResolvedGroupUpgradeRules(common.QuotaPerUnit)) == 0 {
		return nil, nil
	}

	upgraded, _, _, _, err := executeUserGroupUpgrade(userId, true)
	if err != nil {
		return nil, err
	}
	return buildUserGroupUpgradeProgress(userId, upgraded)
}

var (
	groupUpgradeSyncMu      sync.Mutex
	groupUpgradeSyncRunning bool
	groupUpgradeSyncPending bool
)

// SyncAllEligibleUsersGroupUpgrade scans paying users whose current group is in
// the upgrade ladder (below the highest tier) and upgrades anyone already
// meeting a higher threshold. Protected custom groups and disabled users are skipped.
func SyncAllEligibleUsersGroupUpgrade() (int, error) {
	if DB == nil {
		return 0, nil
	}
	cfg := operation_setting.GetGroupUpgradeSetting()
	if !cfg.Enabled || cfg.EffectiveUpgradeMode() != operation_setting.GroupUpgradeModeAuto {
		return 0, nil
	}
	rules := operation_setting.GetResolvedGroupUpgradeRules(common.QuotaPerUnit)
	if len(rules) == 0 {
		return 0, nil
	}

	upgradeableGroups := make([]string, 0, len(rules)+1)
	upgradeableGroups = append(upgradeableGroups, "", "default")
	for _, rule := range rules[:len(rules)-1] {
		upgradeableGroups = append(upgradeableGroups, rule.Group)
	}

	candidateSet := make(map[int]struct{})
	var topUpUserIDs []int
	if err := DB.Model(&TopUp{}).
		Distinct("user_id").
		Where("status = ? AND user_id > ?", common.TopUpStatusSuccess, 0).
		Pluck("user_id", &topUpUserIDs).Error; err != nil {
		return 0, err
	}
	for _, id := range topUpUserIDs {
		candidateSet[id] = struct{}{}
	}

	if cfg.IncludeRedemption {
		var redemptionUserIDs []int
		if err := DB.Unscoped().Model(&Redemption{}).
			Distinct("used_user_id").
			Where("status = ? AND used_user_id > ?", common.RedemptionCodeStatusUsed, 0).
			Pluck("used_user_id", &redemptionUserIDs).Error; err != nil {
			return 0, err
		}
		for _, id := range redemptionUserIDs {
			candidateSet[id] = struct{}{}
		}
	}

	if len(candidateSet) == 0 {
		return 0, nil
	}

	candidateIDs := make([]int, 0, len(candidateSet))
	for id := range candidateSet {
		candidateIDs = append(candidateIDs, id)
	}
	slices.Sort(candidateIDs)

	groupCol := userGroupColumn()
	eligibleCount := 0
	upgradedCount := 0
	failedCount := 0
	const batchSize = 500
	for start := 0; start < len(candidateIDs); start += batchSize {
		end := min(start+batchSize, len(candidateIDs))
		var eligibleIDs []int
		if err := DB.Model(&User{}).
			Where("id IN ? AND status = ? AND ("+groupCol+" IS NULL OR "+groupCol+" IN ?)", candidateIDs[start:end], common.UserStatusEnabled, upgradeableGroups).
			Pluck("id", &eligibleIDs).Error; err != nil {
			return upgradedCount, err
		}
		eligibleCount += len(eligibleIDs)
		for _, userId := range eligibleIDs {
			upgraded, _, _, _, err := TryAutoUpgradeUserGroup(userId)
			if err != nil {
				failedCount++
				common.SysError(common.LogText("failed to auto-upgrade user_id=%d during sync: %s", userId, err.Error()))
				continue
			}
			if upgraded {
				upgradedCount++
			}
		}
	}

	common.SysLog(common.LogText("group auto-upgrade sync completed: candidates=%d eligible=%d upgraded=%d failed=%d", len(candidateIDs), eligibleCount, upgradedCount, failedCount))
	return upgradedCount, nil
}

// TriggerAsyncGroupUpgradeSync runs SyncAllEligibleUsersGroupUpgrade in the
// background and coalesces rapid consecutive option updates into a final pass.
func TriggerAsyncGroupUpgradeSync() {
	cfg := operation_setting.GetGroupUpgradeSetting()
	if !cfg.Enabled || cfg.EffectiveUpgradeMode() != operation_setting.GroupUpgradeModeAuto || len(operation_setting.GetResolvedGroupUpgradeRules(common.QuotaPerUnit)) == 0 {
		return
	}

	groupUpgradeSyncMu.Lock()
	if groupUpgradeSyncRunning {
		groupUpgradeSyncPending = true
		groupUpgradeSyncMu.Unlock()
		return
	}
	groupUpgradeSyncRunning = true
	groupUpgradeSyncMu.Unlock()

	gopool.Go(func() {
		defer func() {
			groupUpgradeSyncMu.Lock()
			groupUpgradeSyncRunning = false
			groupUpgradeSyncMu.Unlock()
		}()
		for {
			if _, err := SyncAllEligibleUsersGroupUpgrade(); err != nil {
				common.SysError(common.LogText("failed to sync group auto-upgrades: %s", err.Error()))
			}
			groupUpgradeSyncMu.Lock()
			if !groupUpgradeSyncPending {
				groupUpgradeSyncRunning = false
				groupUpgradeSyncMu.Unlock()
				return
			}
			groupUpgradeSyncPending = false
			groupUpgradeSyncMu.Unlock()
		}
	})
}
