package controller

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type haozPayTestKeys struct {
	merchantPriv    *rsa.PrivateKey
	merchantPrivPEM string
	merchantPubPEM  string
	platformPriv    *rsa.PrivateKey
	platformPrivPEM string
	platformPubPEM  string
}

func generateHaozPayTestKeys(t *testing.T) haozPayTestKeys {
	t.Helper()
	mPriv, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	mPKCS8, err := x509.MarshalPKCS8PrivateKey(mPriv)
	require.NoError(t, err)
	mPubDER, err := x509.MarshalPKIXPublicKey(&mPriv.PublicKey)
	require.NoError(t, err)

	pPriv, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	pPKCS8, err := x509.MarshalPKCS8PrivateKey(pPriv)
	require.NoError(t, err)
	pPubDER, err := x509.MarshalPKIXPublicKey(&pPriv.PublicKey)
	require.NoError(t, err)

	return haozPayTestKeys{
		merchantPriv:    mPriv,
		merchantPrivPEM: string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: mPKCS8})),
		merchantPubPEM:  string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: mPubDER})),
		platformPriv:    pPriv,
		platformPrivPEM: string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: pPKCS8})),
		platformPubPEM:  string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: pPubDER})),
	}
}

func setupHaozPayTestEnv(t *testing.T, gatewayURL string, keys haozPayTestKeys) {
	t.Helper()
	gin.SetMode(gin.TestMode)

	oldDB := model.DB
	oldLogDB := model.LOG_DB
	oldMaster := common.IsMasterNode
	oldMemCache := common.MemoryCacheEnabled
	oldRedis := common.RedisEnabled
	oldSQLitePath := common.SQLitePath
	oldQuotaPerUnit := common.QuotaPerUnit
	oldLogConsume := common.LogConsumeEnabled
	oldPrice := operation_setting.Price
	oldMinTopUp := operation_setting.MinTopUp
	oldServerAddress := system_setting.ServerAddress
	oldDisplayType := operation_setting.GetGeneralSetting().QuotaDisplayType

	paymentSetting := operation_setting.GetPaymentSetting()
	oldConfirmed := paymentSetting.ComplianceConfirmed
	oldTerms := paymentSetting.ComplianceTermsVersion
	oldGateway := paymentSetting.HaozPayGatewayURL
	oldMerchantNo := paymentSetting.HaozPayMerchantNo
	oldPrivKey := paymentSetting.HaozPayMerchantPrivateKey
	oldPubKey := paymentSetting.HaozPayPlatformPublicKey

	common.IsMasterNode = false
	common.MemoryCacheEnabled = false
	common.RedisEnabled = false
	common.SQLitePath = filepath.Join(t.TempDir(), "haozpay.db")
	require.NoError(t, model.InitDB())
	db := model.DB
	require.NoError(t, db.AutoMigrate(
		&model.User{},
		&model.TopUp{},
		&model.SubscriptionPlan{},
		&model.SubscriptionOrder{},
		&model.UserSubscription{},
		&model.Log{},
	))
	model.LOG_DB = db
	common.QuotaPerUnit = 500000
	common.LogConsumeEnabled = true
	operation_setting.Price = 7.3
	operation_setting.MinTopUp = 1
	system_setting.ServerAddress = "https://api.example.com"
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD

	paymentSetting.ComplianceConfirmed = true
	paymentSetting.ComplianceTermsVersion = operation_setting.CurrentComplianceTermsVersion
	paymentSetting.HaozPayGatewayURL = gatewayURL
	paymentSetting.HaozPayMerchantNo = "HZ202612010001"
	paymentSetting.HaozPayMerchantPrivateKey = keys.merchantPrivPEM
	paymentSetting.HaozPayPlatformPublicKey = keys.platformPubPEM

	t.Cleanup(func() {
		model.DB = oldDB
		model.LOG_DB = oldLogDB
		common.IsMasterNode = oldMaster
		common.MemoryCacheEnabled = oldMemCache
		common.RedisEnabled = oldRedis
		common.SQLitePath = oldSQLitePath
		common.QuotaPerUnit = oldQuotaPerUnit
		common.LogConsumeEnabled = oldLogConsume
		operation_setting.Price = oldPrice
		operation_setting.MinTopUp = oldMinTopUp
		system_setting.ServerAddress = oldServerAddress
		operation_setting.GetGeneralSetting().QuotaDisplayType = oldDisplayType

		paymentSetting.ComplianceConfirmed = oldConfirmed
		paymentSetting.ComplianceTermsVersion = oldTerms
		paymentSetting.HaozPayGatewayURL = oldGateway
		paymentSetting.HaozPayMerchantNo = oldMerchantNo
		paymentSetting.HaozPayMerchantPrivateKey = oldPrivKey
		paymentSetting.HaozPayPlatformPublicKey = oldPubKey

		if sqlDB, dbErr := db.DB(); dbErr == nil {
			_ = sqlDB.Close()
		}
	})
}

func buildSignedHaozPayCallbackJSON(t *testing.T, platformPrivPEM string, merchantNo string, orderNo string, orderAmountLiteral string, payStatus int) string {
	t.Helper()
	signParams := map[string]string{
		"orderNo":     orderNo,
		"merchantNo":  merchantNo,
		"orderAmount": orderAmountLiteral,
		"payAmount":   orderAmountLiteral,
		"payType":     "0",
		"payChannel":  "A",
		"payStatus":   fmt.Sprintf("%d", payStatus),
		"timestamp":   "1701148496000",
	}
	sign, err := haozPaySign(signParams, platformPrivPEM)
	require.NoError(t, err)
	return fmt.Sprintf(
		`{"orderNo":%q,"merchantNo":%q,"orderAmount":%s,"payAmount":%s,"payType":"0","payChannel":"A","payStatus":%d,"timestamp":1701148496000,"sign":%q}`,
		orderNo,
		merchantNo,
		orderAmountLiteral,
		orderAmountLiteral,
		payStatus,
		sign,
	)
}

func TestHaozPayOptionValidationAndSecretRedaction(t *testing.T) {
	keys := generateHaozPayTestKeys(t)

	require.NoError(t, operation_setting.ValidateHaozPayOption(operation_setting.HaozPayGatewayURLOptionKey, "https://gate.haozpay.com"))
	require.Error(t, operation_setting.ValidateHaozPayOption(operation_setting.HaozPayGatewayURLOptionKey, "ftp://gate.haozpay.com"))

	require.NoError(t, operation_setting.ValidateHaozPayOption(operation_setting.HaozPayMerchantPrivateKeyOptionKey, keys.merchantPrivPEM))
	require.Error(t, operation_setting.ValidateHaozPayOption(operation_setting.HaozPayMerchantPrivateKeyOptionKey, "not-a-valid-key"))

	require.NoError(t, operation_setting.ValidateHaozPayOption(operation_setting.HaozPayPlatformPublicKeyOptionKey, keys.platformPubPEM))
	require.Error(t, operation_setting.ValidateHaozPayOption(operation_setting.HaozPayPlatformPublicKeyOptionKey, "not-a-valid-pub-key"))

	// Ensure private key option is redacted by GetOptions while platform public key remains visible.
	common.OptionMapRWMutex.Lock()
	oldMap := common.OptionMap
	common.OptionMap = map[string]string{
		operation_setting.HaozPayMerchantPrivateKeyOptionKey: keys.merchantPrivPEM,
		operation_setting.HaozPayPlatformPublicKeyOptionKey:  keys.platformPubPEM,
		operation_setting.HaozPayMerchantNoOptionKey:         "HZ123",
	}
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		common.OptionMap = oldMap
		common.OptionMapRWMutex.Unlock()
	})

	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	ctx.Request = httptest.NewRequest(http.MethodGet, "/api/option/", nil)
	GetOptions(ctx)
	require.Equal(t, http.StatusOK, recorder.Code)
	assert.NotContains(t, recorder.Body.String(), operation_setting.HaozPayMerchantPrivateKeyOptionKey)
	assert.Contains(t, recorder.Body.String(), operation_setting.HaozPayPlatformPublicKeyOptionKey)
}

func TestHaozPaySignAndCallbackVerificationPreservesBigDecimalScale(t *testing.T) {
	keys := generateHaozPayTestKeys(t)

	body := buildSignedHaozPayCallbackJSON(t, keys.platformPrivPEM, "HZ202612010001", "HZ_ORDER_100", "100.00", haozPayStatusSuccess)
	var rawFields map[string]common.RawMessage
	require.NoError(t, common.Unmarshal([]byte(body), &rawFields))

	params, ok := haozPayVerifyCallback(rawFields, keys.platformPubPEM)
	require.True(t, ok)
	assert.Equal(t, "100.00", params["orderAmount"])
	assert.Equal(t, "HZ_ORDER_100", params["orderNo"])

	// Tampering with amount must fail verification.
	tampered := strings.Replace(body, `"orderAmount":100.00`, `"orderAmount":0.01`, 1)
	var tamperedFields map[string]common.RawMessage
	require.NoError(t, common.Unmarshal([]byte(tampered), &tamperedFields))
	_, ok = haozPayVerifyCallback(tamperedFields, keys.platformPubPEM)
	assert.False(t, ok)
}

func TestHaozPayTopUpEndToEndAndSecurityGuards(t *testing.T) {
	keys := generateHaozPayTestKeys(t)

	var capturedEnvelope haozPayEnvelopeRequest
	gateway := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, haozPayOrderPath, r.URL.Path)
		rawBody, err := io.ReadAll(r.Body)
		require.NoError(t, err)
		require.NoError(t, common.Unmarshal(rawBody, &capturedEnvelope))

		// Verify merchant signature flattened bizBody + merchantNo + timestamp using raw PKCS#1 v1.5.
		var bizRaw map[string]common.RawMessage
		require.NoError(t, common.UnmarshalJsonStr(capturedEnvelope.BizBody, &bizRaw))
		flat := map[string]string{
			"merchantNo": capturedEnvelope.MerchantNo,
			"timestamp":  fmt.Sprintf("%d", capturedEnvelope.Timestamp),
		}
		for k, v := range bizRaw {
			flat[k] = common.JsonRawMessageToString(v)
		}
		digest := sha256.Sum256([]byte(haozPayBuildSignString(flat)))
		sigBytes, decErr := base64.StdEncoding.DecodeString(capturedEnvelope.Sign)
		require.NoError(t, decErr)
		require.NoError(t, rsa.VerifyPKCS1v15(&keys.merchantPriv.PublicKey, crypto.Hash(0), []byte(fmt.Sprintf("%x", digest[:])), sigBytes))

		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"code":0,"message":"success","data":{"merchantNo":"HZ202612010001","seqId":"SEQ_001","payType":0,"orderTitle":"TUC10","orderAmount":73.00,"payInfo":"https://cashier.haozpay.com/pay/SEQ_001","merchantOrderNo":"HZ_TOPUP_001"}}`))
	}))
	defer gateway.Close()

	setupHaozPayTestEnv(t, gateway.URL, keys)

	require.NoError(t, model.DB.Create(&model.User{
		Id:       10,
		Username: "haozpay_topup_user",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Quota:    0,
	}).Error)

	// 1. GetTopUpInfo exposes HaozPay enablement and method.
	infoRec := httptest.NewRecorder()
	infoCtx, _ := gin.CreateTestContext(infoRec)
	infoCtx.Request = httptest.NewRequest(http.MethodGet, "/api/user/topup/info", nil)
	GetTopUpInfo(infoCtx)
	require.Equal(t, http.StatusOK, infoRec.Code)
	assert.Contains(t, infoRec.Body.String(), `"enable_haozpay_topup":true`)
	assert.Contains(t, infoRec.Body.String(), `"type":"haozpay"`)

	// 2. RequestHaozPay creates pending TopUp bound to merchantOrderNo.
	payRec := httptest.NewRecorder()
	payCtx, _ := gin.CreateTestContext(payRec)
	payCtx.Set("id", 10)
	payCtx.Request = httptest.NewRequest(http.MethodPost, "/api/user/haozpay/pay", strings.NewReader(`{"amount":10,"payment_method":"haozpay"}`))
	payCtx.Request.Header.Set("Content-Type", "application/json")
	RequestHaozPay(payCtx)
	require.Equal(t, http.StatusOK, payRec.Code)
	assert.Contains(t, payRec.Body.String(), `"pay_link":"https://cashier.haozpay.com/pay/SEQ_001"`)
	assert.Contains(t, payRec.Body.String(), `"trade_no":"HZ_TOPUP_001"`)

	topUp := model.GetTopUpByTradeNo("HZ_TOPUP_001")
	require.NotNil(t, topUp)
	assert.Equal(t, model.PaymentProviderHaozPay, topUp.PaymentProvider)
	assert.Equal(t, common.TopUpStatusPending, topUp.Status)
	assert.InDelta(t, 73.00, topUp.Money, 0.001)

	// 3. Valid signed callback with mismatched amount is rejected without crediting quota.
	wrongAmountBody := buildSignedHaozPayCallbackJSON(t, keys.platformPrivPEM, "HZ202612010001", "HZ_TOPUP_001", "0.01", haozPayStatusSuccess)
	badAmtRec := httptest.NewRecorder()
	badAmtCtx, _ := gin.CreateTestContext(badAmtRec)
	badAmtCtx.Request = httptest.NewRequest(http.MethodPost, "/api/user/haozpay/notify", strings.NewReader(wrongAmountBody))
	HaozPayNotify(badAmtCtx)
	assert.Equal(t, http.StatusBadRequest, badAmtRec.Code)
	assert.Equal(t, common.TopUpStatusPending, model.GetTopUpByTradeNo("HZ_TOPUP_001").Status)

	// 4. Valid signed callback with wrong merchantNo is rejected.
	wrongMerchantBody := buildSignedHaozPayCallbackJSON(t, keys.platformPrivPEM, "HZ_OTHER_MERCHANT", "HZ_TOPUP_001", "73.00", haozPayStatusSuccess)
	badMchRec := httptest.NewRecorder()
	badMchCtx, _ := gin.CreateTestContext(badMchRec)
	badMchCtx.Request = httptest.NewRequest(http.MethodPost, "/api/user/haozpay/notify", strings.NewReader(wrongMerchantBody))
	HaozPayNotify(badMchCtx)
	assert.Equal(t, http.StatusBadRequest, badMchRec.Code)

	// 5. Cross-provider order cannot be settled by HaozPay webhook.
	require.NoError(t, (&model.TopUp{
		UserId:          10,
		Amount:          10,
		Money:           73.00,
		TradeNo:         "STRIPE_ORDER_001",
		PaymentMethod:   model.PaymentMethodStripe,
		PaymentProvider: model.PaymentProviderStripe,
		Status:          common.TopUpStatusPending,
	}).Insert())
	crossBody := buildSignedHaozPayCallbackJSON(t, keys.platformPrivPEM, "HZ202612010001", "STRIPE_ORDER_001", "73.00", haozPayStatusSuccess)
	crossRec := httptest.NewRecorder()
	crossCtx, _ := gin.CreateTestContext(crossRec)
	crossCtx.Request = httptest.NewRequest(http.MethodPost, "/api/user/haozpay/notify", strings.NewReader(crossBody))
	HaozPayNotify(crossCtx)
	assert.Equal(t, http.StatusBadRequest, crossRec.Code)

	// 6. Valid callback settles order and credits exact quota; duplicate callback is idempotent.
	okBody := buildSignedHaozPayCallbackJSON(t, keys.platformPrivPEM, "HZ202612010001", "HZ_TOPUP_001", "73.00", haozPayStatusSuccess)
	for range 2 {
		notifyRec := httptest.NewRecorder()
		notifyCtx, _ := gin.CreateTestContext(notifyRec)
		notifyCtx.Request = httptest.NewRequest(http.MethodPost, "/api/user/haozpay/notify", strings.NewReader(okBody))
		HaozPayNotify(notifyCtx)
		assert.Equal(t, http.StatusOK, notifyRec.Code)
		assert.Equal(t, "success", notifyRec.Body.String())
	}

	var user model.User
	require.NoError(t, model.DB.Where("id = ?", 10).First(&user).Error)
	assert.Equal(t, 10*500000, user.Quota)
	assert.Equal(t, common.TopUpStatusSuccess, model.GetTopUpByTradeNo("HZ_TOPUP_001").Status)
}

func TestHaozPaySubscriptionEndToEndAndCancelHandling(t *testing.T) {
	keys := generateHaozPayTestKeys(t)

	orderSeq := 0
	gateway := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		orderSeq++
		orderNo := fmt.Sprintf("HZ_SUB_%03d", orderSeq)
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprintf(w, `{"code":0,"message":"success","data":{"merchantNo":"HZ202612010001","seqId":"SEQ_SUB_%d","payType":0,"orderTitle":"SUB:Pro","orderAmount":29.90,"payInfo":"https://cashier.haozpay.com/sub/%s","merchantOrderNo":%q}}`, orderSeq, orderNo, orderNo)
	}))
	defer gateway.Close()

	setupHaozPayTestEnv(t, gateway.URL, keys)

	require.NoError(t, model.DB.Create(&model.User{
		Id:       20,
		Username: "haozpay_sub_user",
		Group:    "default",
		Status:   common.UserStatusEnabled,
	}).Error)
	plan := &model.SubscriptionPlan{
		Id:            1,
		Title:         "Pro Monthly",
		PriceAmount:   29.90,
		Currency:      "CNY",
		DurationUnit:  model.SubscriptionDurationMonth,
		DurationValue: 1,
		Enabled:       true,
		TotalAmount:   5_000_000,
	}
	require.NoError(t, model.DB.Create(plan).Error)

	// 1. Create subscription order and complete via webhook.
	subRec := httptest.NewRecorder()
	subCtx, _ := gin.CreateTestContext(subRec)
	subCtx.Set("id", 20)
	subCtx.Request = httptest.NewRequest(http.MethodPost, "/api/subscription/haozpay/pay", strings.NewReader(`{"plan_id":1}`))
	subCtx.Request.Header.Set("Content-Type", "application/json")
	SubscriptionRequestHaozPay(subCtx)
	require.Equal(t, http.StatusOK, subRec.Code)
	assert.Contains(t, subRec.Body.String(), `"pay_link":"https://cashier.haozpay.com/sub/HZ_SUB_001"`)

	okSubBody := buildSignedHaozPayCallbackJSON(t, keys.platformPrivPEM, "HZ202612010001", "HZ_SUB_001", "29.90", haozPayStatusSuccess)
	notifyRec := httptest.NewRecorder()
	notifyCtx, _ := gin.CreateTestContext(notifyRec)
	notifyCtx.Request = httptest.NewRequest(http.MethodPost, "/api/subscription/haozpay/notify", strings.NewReader(okSubBody))
	SubscriptionHaozPayNotify(notifyCtx)
	require.Equal(t, http.StatusOK, notifyRec.Code)
	assert.Equal(t, "success", notifyRec.Body.String())

	var subCount int64
	require.NoError(t, model.DB.Model(&model.UserSubscription{}).Where("user_id = ? AND plan_id = ?", 20, 1).Count(&subCount).Error)
	assert.Equal(t, int64(1), subCount)
	assert.Equal(t, common.TopUpStatusSuccess, model.GetSubscriptionOrderByTradeNo("HZ_SUB_001").Status)

	// 2. Canceled payment callback expires pending subscription order cleanly.
	subRec2 := httptest.NewRecorder()
	subCtx2, _ := gin.CreateTestContext(subRec2)
	subCtx2.Set("id", 20)
	subCtx2.Request = httptest.NewRequest(http.MethodPost, "/api/subscription/haozpay/pay", strings.NewReader(`{"plan_id":1}`))
	subCtx2.Request.Header.Set("Content-Type", "application/json")
	SubscriptionRequestHaozPay(subCtx2)
	require.Equal(t, http.StatusOK, subRec2.Code)

	cancelBody := buildSignedHaozPayCallbackJSON(t, keys.platformPrivPEM, "HZ202612010001", "HZ_SUB_002", "29.90", haozPayStatusCanceled)
	cancelRec := httptest.NewRecorder()
	cancelCtx, _ := gin.CreateTestContext(cancelRec)
	cancelCtx.Request = httptest.NewRequest(http.MethodPost, "/api/subscription/haozpay/notify", strings.NewReader(cancelBody))
	SubscriptionHaozPayNotify(cancelCtx)
	require.Equal(t, http.StatusOK, cancelRec.Code)
	assert.Equal(t, common.TopUpStatusExpired, model.GetSubscriptionOrderByTradeNo("HZ_SUB_002").Status)
}
