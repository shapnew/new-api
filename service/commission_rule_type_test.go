package service

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCalculateCommissionSupportsFixedAndHybridRules(t *testing.T) {
	oldRealtime := common.CommissionRealTimeSettle
	common.CommissionRealTimeSettle = false
	t.Cleanup(func() { common.CommissionRealTimeSettle = oldRealtime })

	t.Run("fixed pays the configured level one amount", func(t *testing.T) {
		inviterID, consumerID := seedPair(t)
		require.NoError(t, model.DB.Unscoped().Where("1 = 1").Delete(&model.CommissionRule{}).Error)
		require.NoError(t, model.DB.Create(&model.CommissionRule{
			RuleName:    "fixed-test",
			RuleCode:    "fixed-test",
			RuleType:    "fixed",
			FixedAmount: 2500,
			Level1Rate:  0.9,
			IsActive:    true,
			Priority:    100,
		}).Error)

		result, err := NewCommissionService().CalculateCommission(CommissionRequest{
			UserID: consumerID, LogID: 9301, ModelName: "fixed-model", QuotaUsed: 10000,
		})
		require.NoError(t, err)
		require.Len(t, result.Details, 1)
		assert.Equal(t, inviterID, result.Details[0].InviterID)
		assert.Equal(t, 2500, result.Details[0].CommissionQuota)
	})

	t.Run("hybrid adds fixed amount to level one percentage", func(t *testing.T) {
		inviterID, consumerID := seedPair(t)
		require.NoError(t, model.DB.Unscoped().Where("1 = 1").Delete(&model.CommissionRule{}).Error)
		require.NoError(t, model.DB.Create(&model.CommissionRule{
			RuleName:    "hybrid-test",
			RuleCode:    "hybrid-test",
			RuleType:    "hybrid",
			Level1Rate:  0.1,
			FixedAmount: 2500,
			IsActive:    true,
			Priority:    100,
		}).Error)

		result, err := NewCommissionService().CalculateCommission(CommissionRequest{
			UserID: consumerID, LogID: 9302, ModelName: "hybrid-model", QuotaUsed: 10000,
		})
		require.NoError(t, err)
		require.Len(t, result.Details, 1)
		assert.Equal(t, inviterID, result.Details[0].InviterID)
		assert.Equal(t, 3500, result.Details[0].CommissionQuota)
	})

	t.Run("rejects a fixed amount above the quota column limit", func(t *testing.T) {
		_, consumerID := seedPair(t)
		require.NoError(t, model.DB.Unscoped().Where("1 = 1").Delete(&model.CommissionRule{}).Error)
		require.NoError(t, model.DB.Create(&model.CommissionRule{
			RuleName:    "overflow-test",
			RuleCode:    "overflow-test",
			RuleType:    "fixed",
			FixedAmount: common.MaxQuota + 1,
			IsActive:    true,
			Priority:    100,
		}).Error)

		_, err := NewCommissionService().CalculateCommission(CommissionRequest{
			UserID: consumerID, LogID: 9303, ModelName: "overflow-model", QuotaUsed: 10000,
		})
		assert.Error(t, err)
	})
}
