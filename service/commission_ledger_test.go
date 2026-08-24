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
