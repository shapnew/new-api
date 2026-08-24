package controller

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/require"
)

func TestStripeTopUpEventUsesCurrencyAmountUnits(t *testing.T) {
	originalDisplayType := operation_setting.GetGeneralSetting().QuotaDisplayType
	originalUnitPrice := setting.StripeUnitPrice
	originalQuotaPerUnit := common.QuotaPerUnit
	t.Cleanup(func() {
		operation_setting.GetGeneralSetting().QuotaDisplayType = originalDisplayType
		setting.StripeUnitPrice = originalUnitPrice
		common.QuotaPerUnit = originalQuotaPerUnit
	})

	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD
	setting.StripeUnitPrice = 8
	topup := &model.TopUp{Amount: 2, PaymentCurrency: "usd"}
	require.NoError(t, validateStripeTopUpEvent(topup, "1600", "usd"))
	require.ErrorContains(t, validateStripeTopUpEvent(topup, "1599", "usd"), "不匹配")
	require.ErrorContains(t, validateStripeTopUpEvent(topup, "1600", ""), "currency")
	require.ErrorContains(t, validateStripeTopUpEvent(topup, "1600", "eur"), "currency")
}

func TestStripeTopUpEventNormalizesTokensQuantity(t *testing.T) {
	originalDisplayType := operation_setting.GetGeneralSetting().QuotaDisplayType
	originalUnitPrice := setting.StripeUnitPrice
	originalQuotaPerUnit := common.QuotaPerUnit
	t.Cleanup(func() {
		operation_setting.GetGeneralSetting().QuotaDisplayType = originalDisplayType
		setting.StripeUnitPrice = originalUnitPrice
		common.QuotaPerUnit = originalQuotaPerUnit
	})

	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeTokens
	setting.StripeUnitPrice = 8
	common.QuotaPerUnit = 500000
	require.NoError(t, validateStripeTopUpEvent(&model.TopUp{Amount: 1000000, PaymentCurrency: "usd"}, "1600", "usd"))
	require.ErrorContains(t, validateStripeTopUpEvent(&model.TopUp{Amount: 500001}, "800", "usd"), "整数倍")
}
