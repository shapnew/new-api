package model

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/shopspring/decimal"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupGroupUpgradeTestState(t *testing.T, enabled bool, includeRedemption bool, upgradeMode string, rulesJSON string) {
	t.Helper()
	require.NoError(t, DB.AutoMigrate(&User{}, &TopUp{}, &Redemption{}))
	if LOG_DB != nil {
		require.NoError(t, LOG_DB.AutoMigrate(&Log{}))
	}

	oldQuotaPerUnit := common.QuotaPerUnit
	oldSetting := *operation_setting.GetGroupUpgradeSetting()
	oldRedisEnabled := common.RedisEnabled

	common.QuotaPerUnit = 500000
	common.RedisEnabled = false
	cfg := operation_setting.GetGroupUpgradeSetting()
	cfg.Enabled = enabled
	cfg.IncludeRedemption = includeRedemption
	cfg.UpgradeMode = upgradeMode
	cfg.Rules = rulesJSON

	t.Cleanup(func() {
		common.QuotaPerUnit = oldQuotaPerUnit
		common.RedisEnabled = oldRedisEnabled
		*operation_setting.GetGroupUpgradeSetting() = oldSetting
		_ = DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&TopUp{}).Error
		_ = DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&Redemption{}).Error
		if LOG_DB != nil {
			_ = LOG_DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Where("type = ?", LogTypeSystem).Delete(&Log{}).Error
		}
	})
}

func TestValidateGroupUpgradeOption(t *testing.T) {
	oldQuotaPerUnit := common.QuotaPerUnit
	common.QuotaPerUnit = 500000
	t.Cleanup(func() { common.QuotaPerUnit = oldQuotaPerUnit })

	var tooMany strings.Builder
	tooMany.WriteString("[")
	for i := range 51 {
		if i > 0 {
			tooMany.WriteString(",")
		}
		fmt.Fprintf(&tooMany, `{"group":"tier%d","threshold_usd":%d}`, i+1, (i+1)*10)
	}
	tooMany.WriteString("]")

	tests := []struct {
		name    string
		key     string
		value   string
		wantErr bool
	}{
		{
			name:  "valid enabled true",
			key:   operation_setting.GroupUpgradeEnabledOptionKey,
			value: "true",
		},
		{
			name:  "valid upgrade mode manual",
			key:   operation_setting.GroupUpgradeModeOptionKey,
			value: operation_setting.GroupUpgradeModeManual,
		},
		{
			name:  "valid upgrade mode auto",
			key:   operation_setting.GroupUpgradeModeOptionKey,
			value: operation_setting.GroupUpgradeModeAuto,
		},
		{
			name:    "invalid upgrade mode",
			key:     operation_setting.GroupUpgradeModeOptionKey,
			value:   "instant",
			wantErr: true,
		},
		{
			name:    "invalid boolean",
			key:     operation_setting.GroupUpgradeIncludeRedemptionOptionKey,
			value:   "not-a-bool",
			wantErr: true,
		},
		{
			name:  "valid empty rules",
			key:   operation_setting.GroupUpgradeRulesOptionKey,
			value: "[]",
		},
		{
			name:  "valid multi-tier rules unsorted",
			key:   operation_setting.GroupUpgradeRulesOptionKey,
			value: `[{"group":"svip","threshold_usd":500},{"group":"vip","threshold_usd":100}]`,
		},
		{
			name:    "invalid json",
			key:     operation_setting.GroupUpgradeRulesOptionKey,
			value:   `{bad json`,
			wantErr: true,
		},
		{
			name:    "empty group",
			key:     operation_setting.GroupUpgradeRulesOptionKey,
			value:   `[{"group":" ","threshold_usd":10}]`,
			wantErr: true,
		},
		{
			name:    "default target group rejected",
			key:     operation_setting.GroupUpgradeRulesOptionKey,
			value:   `[{"group":"default","threshold_usd":10}]`,
			wantErr: true,
		},
		{
			name:    "auto target group rejected",
			key:     operation_setting.GroupUpgradeRulesOptionKey,
			value:   `[{"group":"auto","threshold_usd":10}]`,
			wantErr: true,
		},
		{
			name:    "group with whitespace rejected",
			key:     operation_setting.GroupUpgradeRulesOptionKey,
			value:   `[{"group":"vip tier","threshold_usd":10}]`,
			wantErr: true,
		},
		{
			name:    "duplicate group rejected",
			key:     operation_setting.GroupUpgradeRulesOptionKey,
			value:   `[{"group":"vip","threshold_usd":10},{"group":"vip","threshold_usd":20}]`,
			wantErr: true,
		},
		{
			name:    "duplicate threshold rejected",
			key:     operation_setting.GroupUpgradeRulesOptionKey,
			value:   `[{"group":"vip","threshold_usd":50},{"group":"svip","threshold_usd":50}]`,
			wantErr: true,
		},
		{
			name:    "zero threshold rejected",
			key:     operation_setting.GroupUpgradeRulesOptionKey,
			value:   `[{"group":"vip","threshold_usd":0}]`,
			wantErr: true,
		},
		{
			name:    "negative threshold rejected",
			key:     operation_setting.GroupUpgradeRulesOptionKey,
			value:   `[{"group":"vip","threshold_usd":-5}]`,
			wantErr: true,
		},
		{
			name:    "over 50 rules rejected",
			key:     operation_setting.GroupUpgradeRulesOptionKey,
			value:   tooMany.String(),
			wantErr: true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := validateOptionValue(tc.key, tc.value)
			if tc.wantErr {
				assert.Error(t, err)
			} else {
				assert.NoError(t, err)
			}
		})
	}
}

func TestEvaluateGroupUpgradePolicy(t *testing.T) {
	rules, err := operation_setting.ParseAndValidateGroupUpgradeRules(
		`[{"group":"svip","threshold_usd":200},{"group":"vip","threshold_usd":50}]`,
		500000,
	)
	require.NoError(t, err)
	require.Len(t, rules, 2)
	assert.Equal(t, "vip", rules[0].Group)
	assert.Equal(t, int64(25_000_000), rules[0].ThresholdQuota)
	assert.Equal(t, "svip", rules[1].Group)
	assert.Equal(t, int64(100_000_000), rules[1].ThresholdQuota)

	tests := []struct {
		name            string
		currentGroup    string
		cumulativeQuota int64
		wantEligible    bool
		wantProtected   bool
		wantUpgrade     bool
		wantTarget      string
		wantNextGroup   string
		wantRemaining   int64
		wantMaxTier     bool
	}{
		{
			name:            "default below first tier",
			currentGroup:    "default",
			cumulativeQuota: 10_000_000,
			wantEligible:    true,
			wantNextGroup:   "vip",
			wantRemaining:   15_000_000,
		},
		{
			name:            "default hits vip exactly",
			currentGroup:    "default",
			cumulativeQuota: 25_000_000,
			wantEligible:    true,
			wantUpgrade:     true,
			wantTarget:      "vip",
			wantNextGroup:   "svip",
			wantRemaining:   75_000_000,
		},
		{
			name:            "default jumps straight to svip",
			currentGroup:    "default",
			cumulativeQuota: 120_000_000,
			wantEligible:    true,
			wantUpgrade:     true,
			wantTarget:      "svip",
			wantMaxTier:     true,
		},
		{
			name:            "upgrade-only never downgrades vip when threshold raised",
			currentGroup:    "vip",
			cumulativeQuota: 10_000_000,
			wantEligible:    true,
			wantUpgrade:     false,
			wantNextGroup:   "svip",
			wantRemaining:   90_000_000,
		},
		{
			name:            "protected special group is skipped",
			currentGroup:    "partner",
			cumulativeQuota: 500_000_000,
			wantEligible:    false,
			wantProtected:   true,
			wantUpgrade:     false,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			decision := operation_setting.EvaluateGroupUpgrade(tc.currentGroup, tc.cumulativeQuota, rules)
			assert.Equal(t, tc.wantEligible, decision.Eligible)
			assert.Equal(t, tc.wantProtected, decision.Protected)
			assert.Equal(t, tc.wantUpgrade, decision.ShouldUpgrade)
			assert.Equal(t, tc.wantTarget, decision.TargetGroup)
			assert.Equal(t, tc.wantMaxTier, decision.ReachedMaxTier)
			assert.Equal(t, tc.wantRemaining, decision.RemainingQuota)
			if tc.wantNextGroup == "" {
				assert.Nil(t, decision.NextRule)
			} else {
				require.NotNil(t, decision.NextRule)
				assert.Equal(t, tc.wantNextGroup, decision.NextRule.Group)
			}
		})
	}
}

func TestAutoUpgradeUserGroupEndToEnd(t *testing.T) {
	setupGroupUpgradeTestState(
		t,
		true,
		false,
		operation_setting.GroupUpgradeModeAuto,
		`[{"group":"vip","threshold_usd":50},{"group":"svip","threshold_usd":150}]`,
	)

	// 1. Standard user upgrades across Epay, HaozPay, Stripe, Creem, and ManualCompleteTopUp.
	user := &User{
		Username: "auto_upgrade_user",
		Password: "hashed-password-placeholder",
		Status:   common.UserStatusEnabled,
		Group:    "default",
		AffCode:  "UPG1",
		Quota:    0,
	}
	require.NoError(t, DB.Create(user).Error)
	t.Cleanup(func() { _ = DB.Unscoped().Delete(&User{}, user.Id).Error })
	initialAuthVersion := user.AuthVersion

	// Pending order must not count.
	require.NoError(t, (&TopUp{
		UserId:          user.Id,
		Amount:          100,
		Money:           700,
		TradeNo:         "UPG_PENDING_1",
		PaymentMethod:   "alipay",
		PaymentProvider: PaymentProviderEpay,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}).Insert())

	// Epay $30: still default (30 < 50).
	require.NoError(t, (&TopUp{
		UserId:          user.Id,
		Amount:          30,
		Money:           210,
		TradeNo:         "UPG_EPAY_30",
		PaymentMethod:   "alipay",
		PaymentProvider: PaymentProviderEpay,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}).Insert())
	alreadyDone, err := RechargeEpay("UPG_EPAY_30", "alipay", "127.0.0.1")
	require.NoError(t, err)
	assert.False(t, alreadyDone)

	var stored User
	require.NoError(t, DB.First(&stored, user.Id).Error)
	assert.Equal(t, "default", stored.Group)

	// HaozPay $20: cumulative $50 -> upgrades to vip without bumping AuthVersion.
	require.NoError(t, (&TopUp{
		UserId:          user.Id,
		Amount:          20,
		Money:           140,
		TradeNo:         "UPG_HAOZPAY_20",
		PaymentMethod:   "alipay",
		PaymentProvider: PaymentProviderHaozPay,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}).Insert())
	alreadyDone, err = RechargeHaozPay("UPG_HAOZPAY_20", decimal.NewFromInt(140), "alipay", "127.0.0.1")
	require.NoError(t, err)
	assert.False(t, alreadyDone)

	require.NoError(t, DB.First(&stored, user.Id).Error)
	assert.Equal(t, "vip", stored.Group)
	assert.Equal(t, initialAuthVersion, stored.AuthVersion)

	// Re-checking upgrade is idempotent and does not write duplicate logs.
	upgraded, _, _, _, err := TryAutoUpgradeUserGroup(user.Id)
	require.NoError(t, err)
	assert.False(t, upgraded)

	if LOG_DB != nil {
		var upgradeLogCount int64
		require.NoError(t, LOG_DB.Model(&Log{}).Where("user_id = ? AND type = ?", user.Id, LogTypeSystem).Count(&upgradeLogCount).Error)
		assert.Equal(t, int64(1), upgradeLogCount)
	}

	// Progress while at vip ($50 / $150 -> remaining $100).
	progress, err := GetUserGroupUpgradeProgress(user.Id)
	require.NoError(t, err)
	require.NotNil(t, progress)
	assert.Equal(t, "vip", progress.CurrentGroup)
	assert.Equal(t, int64(25_000_000), progress.CumulativeQuota)
	assert.Equal(t, "svip", progress.NextGroup)
	assert.Equal(t, int64(50_000_000), progress.RemainingQuota)
	assert.False(t, progress.ReachedMaxTier)

	// Redemption code worth $100 while include_redemption=false must NOT trigger svip.
	redemption := &Redemption{
		UserId: 1,
		Key:    "11111111111111111111111111111111",
		Name:   "upgrade-test-code",
		Status: common.RedemptionCodeStatusEnabled,
		Quota:  50_000_000, // $100
	}
	require.NoError(t, redemption.Insert())
	_, err = Redeem(redemption.Key, user.Id)
	require.NoError(t, err)

	require.NoError(t, DB.First(&stored, user.Id).Error)
	assert.Equal(t, "vip", stored.Group)

	// Soft-deleting the used redemption code + enabling include_redemption still counts it -> svip!
	require.NoError(t, DB.Delete(&Redemption{}, redemption.Id).Error)
	operation_setting.GetGroupUpgradeSetting().IncludeRedemption = true

	progress, err = GetUserGroupUpgradeProgress(user.Id)
	require.NoError(t, err)
	require.NotNil(t, progress)
	assert.True(t, progress.Upgraded)
	assert.Equal(t, "svip", progress.CurrentGroup)
	assert.Equal(t, int64(75_000_000), progress.CumulativeQuota)
	assert.True(t, progress.ReachedMaxTier)
	assert.Equal(t, float64(100), progress.ProgressPercent)

	require.NoError(t, DB.First(&stored, user.Id).Error)
	assert.Equal(t, "svip", stored.Group)
	assert.Equal(t, initialAuthVersion, stored.AuthVersion)

	// 2. Stripe ($40 via Money) + Creem ($20 raw quota = 10,000,000) + ManualCompleteTopUp ($100) for another user.
	multiUser := &User{
		Username: "multi_provider_user",
		Password: "hashed-password-placeholder",
		Status:   common.UserStatusEnabled,
		Group:    "default",
		AffCode:  "UPG2",
	}
	require.NoError(t, DB.Create(multiUser).Error)
	t.Cleanup(func() { _ = DB.Unscoped().Delete(&User{}, multiUser.Id).Error })

	require.NoError(t, (&TopUp{
		UserId:          multiUser.Id,
		Amount:          40,
		Money:           40, // Stripe credits Money * QuotaPerUnit
		TradeNo:         "UPG_STRIPE_40",
		PaymentMethod:   PaymentMethodStripe,
		PaymentProvider: PaymentProviderStripe,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}).Insert())
	require.NoError(t, Recharge("UPG_STRIPE_40", "cus_test", "127.0.0.1"))

	require.NoError(t, (&TopUp{
		UserId:          multiUser.Id,
		Amount:          10_000_000, // Creem stores raw quota ($20)
		Money:           20,
		TradeNo:         "UPG_CREEM_20",
		PaymentMethod:   PaymentMethodCreem,
		PaymentProvider: PaymentProviderCreem,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}).Insert())
	require.NoError(t, RechargeCreem("UPG_CREEM_20", "", "", "127.0.0.1"))

	stored = User{}
	require.NoError(t, DB.First(&stored, multiUser.Id).Error)
	assert.Equal(t, "vip", stored.Group) // $40 + $20 = $60 >= $50

	require.NoError(t, (&TopUp{
		UserId:          multiUser.Id,
		Amount:          100,
		Money:           700,
		TradeNo:         "UPG_MANUAL_100",
		PaymentMethod:   "alipay",
		PaymentProvider: PaymentProviderEpay,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}).Insert())
	require.NoError(t, ManualCompleteTopUp("UPG_MANUAL_100", "127.0.0.1"))

	stored = User{}
	require.NoError(t, DB.First(&stored, multiUser.Id).Error)
	assert.Equal(t, "svip", stored.Group) // $60 + $100 = $160 >= $150

	// 3. Protected special group is never overwritten.
	specialUser := &User{
		Username: "partner_special_user",
		Password: "hashed-password-placeholder",
		Status:   common.UserStatusEnabled,
		Group:    "partner",
		AffCode:  "UPG3",
	}
	require.NoError(t, DB.Create(specialUser).Error)
	t.Cleanup(func() { _ = DB.Unscoped().Delete(&User{}, specialUser.Id).Error })

	require.NoError(t, (&TopUp{
		UserId:          specialUser.Id,
		Amount:          500,
		Money:           3500,
		TradeNo:         "UPG_PARTNER_500",
		PaymentMethod:   "alipay",
		PaymentProvider: PaymentProviderEpay,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}).Insert())
	_, err = RechargeEpay("UPG_PARTNER_500", "alipay", "127.0.0.1")
	require.NoError(t, err)

	stored = User{}
	require.NoError(t, DB.First(&stored, specialUser.Id).Error)
	assert.Equal(t, "partner", stored.Group)

	specialProgress, err := GetUserGroupUpgradeProgress(specialUser.Id)
	require.NoError(t, err)
	require.NotNil(t, specialProgress)
	assert.True(t, specialProgress.Protected)
	assert.False(t, specialProgress.Eligible)
	assert.Equal(t, "partner", specialProgress.CurrentGroup)

	// 4. Disabled user is skipped.
	disabledUser := &User{
		Username: "disabled_upgrade_user",
		Password: "hashed-password-placeholder",
		Status:   common.UserStatusDisabled,
		Group:    "default",
		AffCode:  "UPG4",
	}
	require.NoError(t, DB.Create(disabledUser).Error)
	t.Cleanup(func() { _ = DB.Unscoped().Delete(&User{}, disabledUser.Id).Error })
	require.NoError(t, (&TopUp{
		UserId:          disabledUser.Id,
		Amount:          200,
		Money:           1400,
		TradeNo:         "UPG_DISABLED_200",
		PaymentMethod:   "alipay",
		PaymentProvider: PaymentProviderEpay,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusSuccess,
	}).Insert())
	upgraded, _, _, _, err = TryAutoUpgradeUserGroup(disabledUser.Id)
	require.NoError(t, err)
	assert.False(t, upgraded)
	stored = User{}
	require.NoError(t, DB.First(&stored, disabledUser.Id).Error)
	assert.Equal(t, "default", stored.Group)

	// 5. Batch sync automatically upgrades historical qualifying users without visiting wallet,
	// while still skipping protected special groups and disabled users.
	legacyUser := &User{
		Username: "legacy_sync_user",
		Password: "hashed-password-placeholder",
		Status:   common.UserStatusEnabled,
		Group:    "default",
		AffCode:  "UPG5",
	}
	require.NoError(t, DB.Create(legacyUser).Error)
	t.Cleanup(func() { _ = DB.Unscoped().Delete(&User{}, legacyUser.Id).Error })
	require.NoError(t, (&TopUp{
		UserId:          legacyUser.Id,
		Amount:          80,
		Money:           560,
		TradeNo:         "UPG_LEGACY_SYNC_80",
		PaymentMethod:   "alipay",
		PaymentProvider: PaymentProviderEpay,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusSuccess,
	}).Insert())

	syncedCount, err := SyncAllEligibleUsersGroupUpgrade()
	require.NoError(t, err)
	assert.Equal(t, 1, syncedCount)

	stored = User{}
	require.NoError(t, DB.First(&stored, legacyUser.Id).Error)
	assert.Equal(t, "vip", stored.Group)
	// Special and disabled users remain untouched.
	stored = User{}
	require.NoError(t, DB.First(&stored, specialUser.Id).Error)
	assert.Equal(t, "partner", stored.Group)
	stored = User{}
	require.NoError(t, DB.First(&stored, disabledUser.Id).Error)
	assert.Equal(t, "default", stored.Group)

	// Re-running sync is idempotent.
	syncedCount, err = SyncAllEligibleUsersGroupUpgrade()
	require.NoError(t, err)
	assert.Equal(t, 0, syncedCount)

	// 6. Manual claim mode waits for explicit user claim button, then upgrades cleanly.
	operation_setting.GetGroupUpgradeSetting().UpgradeMode = operation_setting.GroupUpgradeModeManual
	manualUser := &User{
		Username: "manual_claim_user",
		Password: "hashed-password-placeholder",
		Status:   common.UserStatusEnabled,
		Group:    "default",
		AffCode:  "UPG6",
	}
	require.NoError(t, DB.Create(manualUser).Error)
	t.Cleanup(func() { _ = DB.Unscoped().Delete(&User{}, manualUser.Id).Error })
	manualAuthVersion := manualUser.AuthVersion

	require.NoError(t, (&TopUp{
		UserId:          manualUser.Id,
		Amount:          70,
		Money:           490,
		TradeNo:         "UPG_MANUAL_MODE_70",
		PaymentMethod:   "alipay",
		PaymentProvider: PaymentProviderEpay,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}).Insert())
	_, err = RechargeEpay("UPG_MANUAL_MODE_70", "alipay", "127.0.0.1")
	require.NoError(t, err)

	// In manual mode, top-up & wallet load do NOT silently overwrite group.
	stored = User{}
	require.NoError(t, DB.First(&stored, manualUser.Id).Error)
	assert.Equal(t, "default", stored.Group)

	manualProgress, err := GetUserGroupUpgradeProgress(manualUser.Id)
	require.NoError(t, err)
	require.NotNil(t, manualProgress)
	assert.Equal(t, operation_setting.GroupUpgradeModeManual, manualProgress.UpgradeMode)
	assert.True(t, manualProgress.CanUpgrade)
	assert.Equal(t, "vip", manualProgress.UpgradeTargetGroup)
	assert.Equal(t, float64(100), manualProgress.ProgressPercent)
	assert.False(t, manualProgress.Upgraded)

	// User clicks claim button -> upgrades to vip, preserves AuthVersion, advances to next tier svip.
	claimed, err := ClaimUserGroupUpgrade(manualUser.Id)
	require.NoError(t, err)
	require.NotNil(t, claimed)
	assert.True(t, claimed.Upgraded)
	assert.False(t, claimed.CanUpgrade)
	assert.Equal(t, "vip", claimed.CurrentGroup)
	assert.Equal(t, "svip", claimed.NextGroup)

	stored = User{}
	require.NoError(t, DB.First(&stored, manualUser.Id).Error)
	assert.Equal(t, "vip", stored.Group)
	assert.Equal(t, manualAuthVersion, stored.AuthVersion)

	// 7. Exact CreditQuota snapshot orders (including fractional token purchases with Amount=0) count accurately.
	exactCreditUser := &User{
		Username: "exact_credit_upgrade_user",
		Password: "hashed-password-placeholder",
		Status:   common.UserStatusEnabled,
		Group:    "default",
		AffCode:  "UPG7",
	}
	require.NoError(t, DB.Create(exactCreditUser).Error)
	t.Cleanup(func() { _ = DB.Unscoped().Delete(&User{}, exactCreditUser.Id).Error })
	exactQuota := 30_000_000 // $60 at 500,000 quota/USD -> qualifies for vip ($50)
	fractionalUnits := 60.0
	require.NoError(t, (&TopUp{
		UserId:          exactCreditUser.Id,
		Amount:          0,
		CreditQuota:     &exactQuota,
		FractionalUnits: &fractionalUnits,
		Money:           420,
		TradeNo:         "UPG_EXACT_CREDIT_60",
		PaymentMethod:   "alipay",
		PaymentProvider: PaymentProviderEpay,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusSuccess,
	}).Insert())
	exactProgress, err := GetUserGroupUpgradeProgress(exactCreditUser.Id)
	require.NoError(t, err)
	require.NotNil(t, exactProgress)
	assert.Equal(t, int64(30_000_000), exactProgress.CumulativeQuota)
	assert.True(t, exactProgress.CanUpgrade)
	assert.Equal(t, "vip", exactProgress.UpgradeTargetGroup)

	// 8. Legacy NULL payment_provider/payment_method, zero credit_quota, and NULL user group
	// are all scanned and upgraded cleanly by SyncAllEligibleUsersGroupUpgrade.
	operation_setting.GetGroupUpgradeSetting().UpgradeMode = operation_setting.GroupUpgradeModeAuto
	nullLegacyUser := &User{
		Username: "null_legacy_upgrade_user",
		Password: "hashed-password-placeholder",
		Status:   common.UserStatusEnabled,
		Group:    "default",
		AffCode:  "UPG8",
	}
	require.NoError(t, DB.Create(nullLegacyUser).Error)
	t.Cleanup(func() { _ = DB.Unscoped().Delete(&User{}, nullLegacyUser.Id).Error })
	require.NoError(t, DB.Exec("UPDATE users SET "+userGroupColumn()+" = NULL WHERE id = ?", nullLegacyUser.Id).Error)
	zeroCredit := 0
	nullTopUp := &TopUp{
		UserId:          nullLegacyUser.Id,
		Amount:          60, // $60 at 500,000 quota/USD -> qualifies for vip ($50)
		CreditQuota:     &zeroCredit,
		Money:           420,
		TradeNo:         "UPG_NULL_LEGACY_60",
		PaymentMethod:   "",
		PaymentProvider: "",
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusSuccess,
	}
	require.NoError(t, nullTopUp.Insert())
	require.NoError(t, DB.Exec("UPDATE top_ups SET payment_provider = NULL, payment_method = NULL WHERE trade_no = ?", nullTopUp.TradeNo).Error)

	synced, err := SyncAllEligibleUsersGroupUpgrade()
	require.NoError(t, err)
	assert.GreaterOrEqual(t, synced, 1)
	stored = User{}
	require.NoError(t, DB.First(&stored, nullLegacyUser.Id).Error)
	assert.Equal(t, "vip", stored.Group)

	// 9. Disabled feature returns nil progress.
	operation_setting.GetGroupUpgradeSetting().Enabled = false
	nilProgress, err := GetUserGroupUpgradeProgress(user.Id)
	require.NoError(t, err)
	assert.Nil(t, nilProgress)
}
