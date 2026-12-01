package controller

import (
	"bytes"
	"context"
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

const (
	haozPayOrderPath = "/pay-core/payment/order"

	haozPayStatusSuccess  = 2
	haozPayStatusFailed   = 3
	haozPayStatusCanceled = 4
)

var haozPayHTTPClient = &http.Client{
	Timeout: 30 * time.Second,
}

type haozPayEnvelopeRequest struct {
	MerchantNo string `json:"merchantNo"`
	Timestamp  int64  `json:"timestamp"`
	BizBody    string `json:"bizBody"`
	Sign       string `json:"sign"`
}

type haozPayOrderBizBody struct {
	OrderTitle        string      `json:"orderTitle"`
	OrderAmount       json.Number `json:"orderAmount"`
	UseHaozPayCashier bool        `json:"useHaozPayCashier"`
	NotifyURL         string      `json:"notifyUrl"`
	RedirectURL       string      `json:"redirectUrl,omitempty"`
}

type haozPayOrderResponse struct {
	Code    int               `json:"code"`
	Message string            `json:"message"`
	Data    *haozPayOrderData `json:"data"`
}

type haozPayOrderData struct {
	MerchantNo      string      `json:"merchantNo"`
	ChannelType     string      `json:"channelType"`
	SeqID           string      `json:"seqId"`
	PayType         int         `json:"payType"`
	OrderTitle      string      `json:"orderTitle"`
	OrderAmount     json.Number `json:"orderAmount"`
	PayInfo         string      `json:"payInfo"`
	MerchantOrderNo string      `json:"merchantOrderNo"`
}

type SubscriptionHaozPayRequest struct {
	PlanId int `json:"plan_id"`
}

// haozPayBuildSignString 严格对齐官方 SignUtils.buildSignString：
// 排除 sign 字段、空值与 null，按参数名 ASCII 升序拼接 k1=v1&k2=v2。
func haozPayBuildSignString(params map[string]string) string {
	keys := make([]string, 0, len(params))
	for k, v := range params {
		if k == "sign" || v == "" {
			continue
		}
		keys = append(keys, k)
	}
	slices.Sort(keys)

	var sb strings.Builder
	for i, k := range keys {
		if i > 0 {
			sb.WriteByte('&')
		}
		sb.WriteString(k)
		sb.WriteByte('=')
		sb.WriteString(params[k])
	}
	return sb.String()
}

// haozPaySign 严格对齐官方 SignUtils.generateSign：
// 1) 构建 ASCII 升序签名串
// 2) UTF-8 SHA-256 生成 64 位小写 hex 字符串
// 3) 使用商户 RSA 私钥做原始 PKCS#1 v1.5 私钥块加密（crypto.Hash(0)）并 Base64 编码
func haozPaySign(params map[string]string, privateKeyRaw string) (string, error) {
	privKey, err := operation_setting.ParseHaozPayRSAPrivateKey(privateKeyRaw)
	if err != nil {
		return "", fmt.Errorf("parse merchant private key: %w", err)
	}
	signStr := haozPayBuildSignString(params)
	digest := sha256.Sum256([]byte(signStr))
	sha256Hex := fmt.Sprintf("%x", digest[:])

	sigBytes, err := rsa.SignPKCS1v15(nil, privKey, crypto.Hash(0), []byte(sha256Hex))
	if err != nil {
		return "", fmt.Errorf("rsa sign: %w", err)
	}
	return base64.StdEncoding.EncodeToString(sigBytes), nil
}

// haozPayVerifyCallback 保留原始 JSON 数字字面量（如 100.00）提取参数并验证平台公钥签名。
func haozPayVerifyCallback(rawFields map[string]common.RawMessage, publicKeyRaw string) (map[string]string, bool) {
	rawSign, ok := rawFields["sign"]
	if !ok {
		return nil, false
	}
	signStrVal := strings.TrimSpace(common.JsonRawMessageToString(rawSign))
	if signStrVal == "" || signStrVal == "null" {
		return nil, false
	}
	sigBytes, err := base64.StdEncoding.DecodeString(signStrVal)
	if err != nil {
		return nil, false
	}
	pubKey, err := operation_setting.ParseHaozPayRSAPublicKey(publicKeyRaw)
	if err != nil {
		return nil, false
	}

	params := make(map[string]string, len(rawFields))
	for k, rawVal := range rawFields {
		if k == "sign" {
			continue
		}
		trimmed := strings.TrimSpace(string(rawVal))
		if trimmed == "" || trimmed == "null" {
			continue
		}
		val := common.JsonRawMessageToString(rawVal)
		if val == "" {
			continue
		}
		params[k] = val
	}

	signStr := haozPayBuildSignString(params)
	digest := sha256.Sum256([]byte(signStr))
	sha256Hex := fmt.Sprintf("%x", digest[:])
	if err := rsa.VerifyPKCS1v15(pubKey, crypto.Hash(0), []byte(sha256Hex), sigBytes); err != nil {
		return nil, false
	}
	return params, true
}

func createHaozPayOrder(
	ctx context.Context,
	orderTitle string,
	payMoney float64,
	notifyURL string,
	redirectURL string,
) (*haozPayOrderData, error) {
	paymentSetting := operation_setting.GetPaymentSetting()
	gatewayURL := strings.TrimRight(strings.TrimSpace(paymentSetting.HaozPayGatewayURL), "/")
	if gatewayURL == "" {
		gatewayURL = operation_setting.DefaultHaozPayGatewayURL
	}
	merchantNo := strings.TrimSpace(paymentSetting.HaozPayMerchantNo)
	if merchantNo == "" || strings.TrimSpace(paymentSetting.HaozPayMerchantPrivateKey) == "" {
		return nil, errors.New("haozpay credentials not configured")
	}

	amountStr := strconv.FormatFloat(payMoney, 'f', 2, 64)
	biz := haozPayOrderBizBody{
		OrderTitle:        orderTitle,
		OrderAmount:       json.Number(amountStr),
		UseHaozPayCashier: true,
		NotifyURL:         notifyURL,
		RedirectURL:       redirectURL,
	}
	bizBytes, err := common.Marshal(biz)
	if err != nil {
		return nil, fmt.Errorf("marshal bizBody: %w", err)
	}

	timestampMs := time.Now().UnixMilli()
	signParams := map[string]string{
		"merchantNo":        merchantNo,
		"timestamp":         strconv.FormatInt(timestampMs, 10),
		"orderTitle":        orderTitle,
		"orderAmount":       amountStr,
		"useHaozPayCashier": "true",
		"notifyUrl":         notifyURL,
	}
	if redirectURL != "" {
		signParams["redirectUrl"] = redirectURL
	}

	sign, err := haozPaySign(signParams, paymentSetting.HaozPayMerchantPrivateKey)
	if err != nil {
		return nil, err
	}

	envelope := haozPayEnvelopeRequest{
		MerchantNo: merchantNo,
		Timestamp:  timestampMs,
		BizBody:    string(bizBytes),
		Sign:       sign,
	}
	reqBytes, err := common.Marshal(envelope)
	if err != nil {
		return nil, fmt.Errorf("marshal envelope: %w", err)
	}

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, gatewayURL+haozPayOrderPath, bytes.NewReader(reqBytes))
	if err != nil {
		return nil, fmt.Errorf("build request: %w", err)
	}
	httpReq.Header.Set("Content-Type", "application/json; charset=UTF-8")
	httpReq.Header.Set("Accept", "application/json")

	resp, err := haozPayHTTPClient.Do(httpReq)
	if err != nil {
		return nil, fmt.Errorf("post order: %w", err)
	}
	defer resp.Body.Close()

	var orderResp haozPayOrderResponse
	if err := common.DecodeJson(resp.Body, &orderResp); err != nil {
		return nil, fmt.Errorf("decode response: %w", err)
	}
	if orderResp.Code != 0 {
		msg := strings.TrimSpace(orderResp.Message)
		if msg == "" {
			msg = fmt.Sprintf("code=%d", orderResp.Code)
		}
		return nil, fmt.Errorf("gateway error: %s", msg)
	}
	if orderResp.Data == nil ||
		strings.TrimSpace(orderResp.Data.PayInfo) == "" ||
		strings.TrimSpace(orderResp.Data.MerchantOrderNo) == "" {
		return nil, errors.New("missing payInfo or merchantOrderNo in response")
	}
	return orderResp.Data, nil
}

// RequestHaozPay 发起皓臻支付钱包余额充值下单
func RequestHaozPay(c *gin.Context) {
	if !isHaozPayTopUpEnabled() {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "当前管理员未配置皓臻支付"})
		return
	}

	var req EpayRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "参数错误"})
		return
	}
	minTopup := getMinTopup()
	if req.Amount < minTopup {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": fmt.Sprintf("充值数量不能小于 %d", minTopup)})
		return
	}

	id := c.GetInt("id")
	if rejectInvalidTopUpQuota(c, id, req.Amount) {
		return
	}

	group, err := model.GetUserGroup(id, true)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "获取用户分组失败"})
		return
	}
	payMoney := getPayMoney(req.Amount, group)
	if payMoney < 0.01 {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "充值金额过低"})
		return
	}

	callBackAddress := service.GetCallbackAddress()
	notifyURL := callBackAddress + "/api/user/haozpay/notify"
	redirectURL := paymentReturnPath("/wallet")

	orderData, err := createHaozPayOrder(
		c.Request.Context(),
		fmt.Sprintf("TUC%d", req.Amount),
		payMoney,
		notifyURL,
		redirectURL,
	)
	if err != nil {
		logger.LogError(c.Request.Context(), fmt.Sprintf("皓臻支付下单失败 user_id=%d amount=%d money=%.2f error=%q", id, req.Amount, payMoney, err.Error()))
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "拉起支付失败"})
		return
	}

	amount := req.Amount
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		dAmount := decimal.NewFromInt(amount)
		dQuotaPerUnit := decimal.NewFromFloat(common.QuotaPerUnit)
		amount = dAmount.Div(dQuotaPerUnit).IntPart()
	}

	paymentMethod := strings.TrimSpace(req.PaymentMethod)
	if paymentMethod == "" {
		paymentMethod = model.PaymentMethodHaozPay
	}

	tradeNo := strings.TrimSpace(orderData.MerchantOrderNo)
	topUp := &model.TopUp{
		UserId:          id,
		Amount:          amount,
		Money:           payMoney,
		TradeNo:         tradeNo,
		PaymentMethod:   paymentMethod,
		PaymentProvider: model.PaymentProviderHaozPay,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}
	if err := topUp.Insert(); err != nil {
		logger.LogError(c.Request.Context(), fmt.Sprintf("皓臻支付创建充值订单失败 user_id=%d trade_no=%s amount=%d error=%q", id, tradeNo, req.Amount, err.Error()))
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "创建订单失败"})
		return
	}

	logger.LogInfo(c.Request.Context(), fmt.Sprintf("皓臻支付充值订单创建成功 user_id=%d trade_no=%s seq_id=%s amount=%d money=%.2f", id, tradeNo, orderData.SeqID, req.Amount, payMoney))
	c.JSON(http.StatusOK, gin.H{
		"message": "success",
		"data": gin.H{
			"pay_link": orderData.PayInfo,
			"trade_no": tradeNo,
		},
	})
}

// SubscriptionRequestHaozPay 发起皓臻支付套餐订阅下单
func SubscriptionRequestHaozPay(c *gin.Context) {
	if !requirePaymentCompliance(c) {
		return
	}
	if !isHaozPayTopUpEnabled() {
		common.ApiErrorMsg(c, "当前管理员未配置皓臻支付")
		return
	}

	var req SubscriptionHaozPayRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.PlanId <= 0 {
		common.ApiErrorMsg(c, "参数错误")
		return
	}

	plan, err := model.GetSubscriptionPlanById(req.PlanId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if !plan.Enabled {
		common.ApiErrorMsg(c, "套餐未启用")
		return
	}
	if plan.PriceAmount < 0.01 {
		common.ApiErrorMsg(c, "套餐金额过低")
		return
	}

	userId := c.GetInt("id")
	if plan.MaxPurchasePerUser > 0 {
		count, err := model.CountUserSubscriptionsByPlan(userId, plan.Id)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		if count >= int64(plan.MaxPurchasePerUser) {
			common.ApiErrorMsg(c, "已达到该套餐购买上限")
			return
		}
	}

	callBackAddress := service.GetCallbackAddress()
	notifyURL := callBackAddress + "/api/subscription/haozpay/notify"
	redirectURL := paymentReturnPath("/wallet")

	orderData, err := createHaozPayOrder(
		c.Request.Context(),
		fmt.Sprintf("SUB:%s", plan.Title),
		plan.PriceAmount,
		notifyURL,
		redirectURL,
	)
	if err != nil {
		logger.LogError(c.Request.Context(), fmt.Sprintf("皓臻支付订阅下单失败 user_id=%d plan_id=%d money=%.2f error=%q", userId, plan.Id, plan.PriceAmount, err.Error()))
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "拉起支付失败"})
		return
	}

	tradeNo := strings.TrimSpace(orderData.MerchantOrderNo)
	order := &model.SubscriptionOrder{
		UserId:          userId,
		PlanId:          plan.Id,
		Money:           plan.PriceAmount,
		TradeNo:         tradeNo,
		PaymentMethod:   model.PaymentMethodHaozPay,
		PaymentProvider: model.PaymentProviderHaozPay,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}
	if err := order.Insert(); err != nil {
		logger.LogError(c.Request.Context(), fmt.Sprintf("皓臻支付创建订阅订单失败 user_id=%d plan_id=%d trade_no=%s error=%q", userId, plan.Id, tradeNo, err.Error()))
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "创建订单失败"})
		return
	}

	logger.LogInfo(c.Request.Context(), fmt.Sprintf("皓臻支付订阅订单创建成功 user_id=%d plan_id=%d trade_no=%s seq_id=%s money=%.2f", userId, plan.Id, tradeNo, orderData.SeqID, plan.PriceAmount))
	c.JSON(http.StatusOK, gin.H{
		"message": "success",
		"data": gin.H{
			"pay_link": orderData.PayInfo,
			"trade_no": tradeNo,
		},
	})
}

func HaozPayNotify(c *gin.Context) {
	handleHaozPayWebhook(c, false)
}

func SubscriptionHaozPayNotify(c *gin.Context) {
	handleHaozPayWebhook(c, true)
}

func handleHaozPayWebhook(c *gin.Context, subscriptionOnly bool) {
	if !isHaozPayWebhookEnabled() {
		logger.LogWarn(c.Request.Context(), fmt.Sprintf("皓臻支付 webhook 被拒绝 reason=webhook_disabled path=%q client_ip=%s", c.Request.RequestURI, c.ClientIP()))
		c.String(http.StatusBadRequest, "fail")
		return
	}

	bodyBytes, err := io.ReadAll(c.Request.Body)
	if err != nil || len(bytes.TrimSpace(bodyBytes)) == 0 {
		logger.LogWarn(c.Request.Context(), fmt.Sprintf("皓臻支付 webhook 请求体为空或读取失败 path=%q client_ip=%s", c.Request.RequestURI, c.ClientIP()))
		c.String(http.StatusBadRequest, "fail")
		return
	}

	var rawFields map[string]common.RawMessage
	if err := common.Unmarshal(bodyBytes, &rawFields); err != nil || len(rawFields) == 0 {
		logger.LogWarn(c.Request.Context(), fmt.Sprintf("皓臻支付 webhook JSON 解析失败 path=%q client_ip=%s", c.Request.RequestURI, c.ClientIP()))
		c.String(http.StatusBadRequest, "fail")
		return
	}

	paymentSetting := operation_setting.GetPaymentSetting()
	params, ok := haozPayVerifyCallback(rawFields, paymentSetting.HaozPayPlatformPublicKey)
	if !ok {
		logger.LogWarn(c.Request.Context(), fmt.Sprintf("皓臻支付 webhook 验签失败 path=%q client_ip=%s", c.Request.RequestURI, c.ClientIP()))
		c.String(http.StatusBadRequest, "fail")
		return
	}

	expectedMerchantNo := strings.TrimSpace(paymentSetting.HaozPayMerchantNo)
	if params["merchantNo"] == "" || params["merchantNo"] != expectedMerchantNo {
		logger.LogWarn(c.Request.Context(), fmt.Sprintf("皓臻支付 webhook 商户号不匹配 path=%q callback_merchant=%q client_ip=%s", c.Request.RequestURI, params["merchantNo"], c.ClientIP()))
		c.String(http.StatusBadRequest, "fail")
		return
	}

	tradeNo := strings.TrimSpace(params["orderNo"])
	if tradeNo == "" {
		logger.LogWarn(c.Request.Context(), fmt.Sprintf("皓臻支付 webhook 缺少 orderNo path=%q client_ip=%s", c.Request.RequestURI, c.ClientIP()))
		c.String(http.StatusBadRequest, "fail")
		return
	}

	payStatus, err := strconv.Atoi(params["payStatus"])
	if err != nil {
		logger.LogWarn(c.Request.Context(), fmt.Sprintf("皓臻支付 webhook payStatus 非法 trade_no=%s pay_status=%q client_ip=%s", tradeNo, params["payStatus"], c.ClientIP()))
		c.String(http.StatusBadRequest, "fail")
		return
	}

	callbackAmount, err := decimal.NewFromString(params["orderAmount"])
	if err != nil || callbackAmount.LessThanOrEqual(decimal.Zero) {
		logger.LogWarn(c.Request.Context(), fmt.Sprintf("皓臻支付 webhook orderAmount 非法 trade_no=%s order_amount=%q client_ip=%s", tradeNo, params["orderAmount"], c.ClientIP()))
		c.String(http.StatusBadRequest, "fail")
		return
	}

	LockOrder(tradeNo)
	defer UnlockOrder(tradeNo)

	switch payStatus {
	case haozPayStatusSuccess:
		if !subscriptionOnly {
			if topUp := model.GetTopUpByTradeNo(tradeNo); topUp != nil {
				alreadyDone, err := model.RechargeHaozPay(tradeNo, callbackAmount, "", c.ClientIP())
				if err != nil {
					logger.LogError(c.Request.Context(), fmt.Sprintf("皓臻支付充值结算失败 trade_no=%s client_ip=%s error=%q", tradeNo, c.ClientIP(), err.Error()))
					if errors.Is(err, model.ErrPaymentMethodMismatch) ||
						errors.Is(err, model.ErrTopUpAmountMismatch) ||
						errors.Is(err, model.ErrTopUpStatusInvalid) {
						c.String(http.StatusBadRequest, "fail")
						return
					}
					c.String(http.StatusInternalServerError, "fail")
					return
				}
				if alreadyDone {
					logger.LogInfo(c.Request.Context(), fmt.Sprintf("皓臻支付重复充值回调幂等忽略 trade_no=%s client_ip=%s", tradeNo, c.ClientIP()))
				}
				c.String(http.StatusOK, "success")
				return
			}
		}

		subOrder := model.GetSubscriptionOrderByTradeNo(tradeNo)
		if subOrder == nil {
			logger.LogWarn(c.Request.Context(), fmt.Sprintf("皓臻支付回调订单不存在 trade_no=%s client_ip=%s", tradeNo, c.ClientIP()))
			c.String(http.StatusBadRequest, "fail")
			return
		}
		if subOrder.PaymentProvider != model.PaymentProviderHaozPay {
			logger.LogWarn(c.Request.Context(), fmt.Sprintf("皓臻支付订阅订单网关不匹配 trade_no=%s order_provider=%s client_ip=%s", tradeNo, subOrder.PaymentProvider, c.ClientIP()))
			c.String(http.StatusBadRequest, "fail")
			return
		}
		expectedSubMoney := decimal.NewFromFloat(subOrder.Money).Round(2)
		if !expectedSubMoney.Equal(callbackAmount.Round(2)) {
			logger.LogWarn(c.Request.Context(), fmt.Sprintf("皓臻支付订阅回调金额不匹配 trade_no=%s callback_amount=%s order_money=%.2f client_ip=%s", tradeNo, params["orderAmount"], subOrder.Money, c.ClientIP()))
			c.String(http.StatusBadRequest, "fail")
			return
		}
		if err := model.CompleteSubscriptionOrder(tradeNo, string(bodyBytes), model.PaymentProviderHaozPay, model.PaymentMethodHaozPay); err != nil {
			logger.LogError(c.Request.Context(), fmt.Sprintf("皓臻支付订阅结算失败 trade_no=%s client_ip=%s error=%q", tradeNo, c.ClientIP(), err.Error()))
			c.String(http.StatusInternalServerError, "fail")
			return
		}
		c.String(http.StatusOK, "success")

	case haozPayStatusFailed, haozPayStatusCanceled:
		targetStatus := common.TopUpStatusFailed
		if payStatus == haozPayStatusCanceled {
			targetStatus = common.TopUpStatusExpired
		}
		if !subscriptionOnly {
			if topUp := model.GetTopUpByTradeNo(tradeNo); topUp != nil {
				_ = model.UpdatePendingTopUpStatus(tradeNo, model.PaymentProviderHaozPay, targetStatus)
				c.String(http.StatusOK, "success")
				return
			}
		}
		if subOrder := model.GetSubscriptionOrderByTradeNo(tradeNo); subOrder != nil {
			_ = model.ExpireSubscriptionOrder(tradeNo, model.PaymentProviderHaozPay)
		}
		c.String(http.StatusOK, "success")

	default:
		logger.LogInfo(c.Request.Context(), fmt.Sprintf("皓臻支付 webhook 忽略中间或退款状态 trade_no=%s pay_status=%d client_ip=%s", tradeNo, payStatus, c.ClientIP()))
		c.String(http.StatusOK, "success")
	}
}
