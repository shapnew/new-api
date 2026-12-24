package service

import (
	"context"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func loadCommissionUser(t *testing.T, id int) model.User {
	t.Helper()
	var user model.User
	require.NoError(t, model.DB.First(&user, id).Error)
	return user
}

func TestCommissionLedgerSettlementDoesNotCreditWallet(t *testing.T) {
	oldRealtime := common.CommissionRealTimeSettle
	common.CommissionRealTimeSettle = false
	t.Cleanup(func() { common.CommissionRealTimeSettle = oldRealtime })

	inviter, consumer := seedPair(t)
	seedLimitRule(t, 0, 0)
	svc := NewCommissionService()
	_, err := svc.ProcessCommission(CommissionRequest{
		UserID: consumer, LogID: 9101, ModelName: "m", QuotaUsed: 10000,
	})
	require.NoError(t, err)

	before := loadCommissionUser(t, inviter)
	require.Equal(t, 0, before.Quota)
	result, err := SettlePendingCommissions(context.Background(), nil, 10)
	require.NoError(t, err)
	require.Equal(t, 1, result.SettledCount)

	after := loadCommissionUser(t, inviter)
	assert.Equal(t, 0, after.Quota)
	assert.Equal(t, 1000, after.AffQuota)
	assert.Equal(t, 1000, after.AffHistoryQuota)
}

func TestRefundCommissionDistinguishesTransferredAffiliateBalance(t *testing.T) {
	oldRealtime := common.CommissionRealTimeSettle
	oldQuotaPerUnit := common.QuotaPerUnit
	common.CommissionRealTimeSettle = true
	common.QuotaPerUnit = 100
	t.Cleanup(func() { common.CommissionRealTimeSettle = oldRealtime })
	t.Cleanup(func() { common.QuotaPerUnit = oldQuotaPerUnit })

	inviter, consumer := seedPair(t)
	seedLimitRule(t, 0, 0)
	svc := NewCommissionService()
	_, err := svc.ProcessCommission(CommissionRequest{
		UserID: consumer, LogID: 9102, ModelName: "m", QuotaUsed: 10000,
	})
	require.NoError(t, err)
	require.NoError(t, svc.TransferAffQuotaToQuota(inviter, 600))
	require.NoError(t, svc.RefundCommission(9102))

	user := loadCommissionUser(t, inviter)
	assert.Equal(t, 0, user.Quota)
	assert.Equal(t, 0, user.AffQuota)
	assert.Equal(t, 0, user.AffHistoryQuota)
	var log model.CommissionLog
	require.NoError(t, model.DB.Where("log_id = ?", 9102).First(&log).Error)
	assert.Equal(t, "refunded", log.Status)
}

func TestRefundPendingCommissionCancelsWithoutChangingBalances(t *testing.T) {
	oldRealtime := common.CommissionRealTimeSettle
	common.CommissionRealTimeSettle = false
	t.Cleanup(func() { common.CommissionRealTimeSettle = oldRealtime })

	inviter, consumer := seedPair(t)
	seedLimitRule(t, 0, 0)
	svc := NewCommissionService()
	_, err := svc.ProcessCommission(CommissionRequest{
		UserID: consumer, LogID: 9103, ModelName: "m", QuotaUsed: 10000,
	})
	require.NoError(t, err)
	require.NoError(t, svc.RefundCommission(9103))

	user := loadCommissionUser(t, inviter)
	assert.Equal(t, 0, user.Quota)
	assert.Equal(t, 0, user.AffQuota)
	assert.Equal(t, 0, user.AffHistoryQuota)
	var log model.CommissionLog
	require.NoError(t, model.DB.Where("log_id = ?", 9103).First(&log).Error)
	assert.Equal(t, "cancelled", log.Status)
}

func TestCommissionGuardHandlesNullRegisterIPAndRuleSeedIdempotency(t *testing.T) {
	inviter, consumer := seedPair(t)
	require.NoError(t, model.DB.Exec("UPDATE users SET register_ip = NULL WHERE id = ?", consumer).Error)

	guard := NewCommissionGuard()
	ip, err := guard.getUserRegisterIP(consumer)
	require.NoError(t, err)
	assert.Empty(t, ip)
	assert.NoError(t, guard.checkSameIPDevice(consumer, inviter))

	stats := guard.GetUserIPStats(consumer)
	assert.Equal(t, "", stats["register_ip"])
	assert.Equal(t, 0, stats["same_ip_count"])

	require.NoError(t, model.DB.Unscoped().Where("1 = 1").Delete(&model.CommissionRule{}).Error)
	model.SeedCommissionRules()
	exists, err := model.CommissionRuleCodeExists("standard")
	require.NoError(t, err)
	assert.True(t, exists, "disabled seeded rule_code must be detected as existing")

	// Soft-deleting every seeded rule must not cause SeedCommissionRules to
	// re-insert conflicting rule_codes on the next startup.
	require.NoError(t, model.DB.Where("1 = 1").Delete(&model.CommissionRule{}).Error)
	exists, err = model.CommissionRuleCodeExists("standard")
	require.NoError(t, err)
	assert.True(t, exists, "soft-deleted rule_code must still be detected as existing")

	model.SeedCommissionRules()
	var activeCount int64
	require.NoError(t, model.DB.Model(&model.CommissionRule{}).Count(&activeCount).Error)
	assert.Zero(t, activeCount)
}
