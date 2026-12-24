package controller

import (
	"crypto/md5"
	"errors"
	"fmt"
	"net/http"
	"net/url"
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

const xunhuPayURL = "https://api.xunhupay.com/payment/do.html"

// xunhuSign 虎皮椒签名：非空参数按 key ASCII 升序拼接 k=v&... 后追加 appsecret，MD5 32 位小写；hash 不参与
func xunhuSign(params map[string]string, appSecret string) string {
	keys := make([]string, 0, len(params))
	for k, v := range params {
		if k == "hash" || v == "" {
			continue
		}
		keys = append(keys, k)
	}
	slices.Sort(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		parts = append(parts, k+"="+params[k])
	}
	h := md5.Sum([]byte(strings.Join(parts, "&") + appSecret))
	return fmt.Sprintf("%x", h[:])
}

// RequestXunhuPay 发起虎皮椒充值下单
func RequestXunhuPay(c *gin.Context) {
	if operation_setting.XunhuAppId == "" || operation_setting.XunhuAppSecret == "" {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "当前管理员未配置虎皮椒支付"})
		return
	}

	var req EpayRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		paymentError(c, common.NewMessage("Invalid parameters"))
		return
	}
	id := c.GetInt("id")
	quantity, ok := checkedTopUpQuantity(c, id, req.Amount, minimumTopUp(operation_setting.MinTopUp))
	if !ok {
		return
	}

	group, err := model.GetUserGroup(id, true)
	if err != nil {
		paymentError(c, common.NewMessage("Failed to get the user group"))
		return
	}
	_, total := quantity.paymentTerms(operation_setting.Price, group)
	total = total.Round(2)
	if total.LessThan(decimal.New(1, -2)) {
		paymentError(c, common.NewMessage("Payment amount is too low"))
		return
	}
	payMoney := total.InexactFloat64()

	callBackAddress := service.GetCallbackAddress()
	tradeNo := fmt.Sprintf("USR%dNO%s%d", id, common.GetRandomString(6), time.Now().Unix())

	params := map[string]string{
		"version":        "1.1",
		"appid":          operation_setting.XunhuAppId,
		"trade_order_id": tradeNo,
		"total_fee":      total.StringFixed(2),
		"title":          fmt.Sprintf("TUC%d", req.Amount),
		"time":           strconv.FormatInt(time.Now().Unix(), 10),
		"notify_url":     callBackAddress + "/api/user/xunhu/notify",
		"nonce_str":      common.GetRandomString(16),
	}
	params["hash"] = xunhuSign(params, operation_setting.XunhuAppSecret)

	form := url.Values{}
	for k, v := range params {
		form.Set(k, v)
	}
	resp, err := http.PostForm(xunhuPayURL, form)
	if err != nil {
		logger.LogError(c.Request.Context(), fmt.Sprintf("虎皮椒下单请求失败 user_id=%d trade_no=%s error=%q", id, tradeNo, err.Error()))
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "拉起支付失败"})
		return
	}
	defer resp.Body.Close()

	var body struct {
		Errcode int    `json:"errcode"`
		Errmsg  string `json:"errmsg"`
		URL     string `json:"url"`
		URLQr   string `json:"url_qrcode"`
	}
	if err := common.DecodeJson(resp.Body, &body); err != nil {
		logger.LogError(c.Request.Context(), fmt.Sprintf("虎皮椒下单响应解析失败 user_id=%d trade_no=%s error=%q", id, tradeNo, err.Error()))
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "支付返回解析失败"})
		return
	}
	if body.Errcode != 0 {
		logger.LogError(c.Request.Context(), fmt.Sprintf("虎皮椒下单失败 user_id=%d trade_no=%s errcode=%d errmsg=%s", id, tradeNo, body.Errcode, body.Errmsg))
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "拉起支付失败: " + body.Errmsg})
		return
	}

	topUp := quantity.pendingOrder(id, tradeNo, model.PaymentProviderXunhu, req.PaymentMethod, payMoney)
	if err := topUp.Insert(); err != nil {
		logger.LogError(c.Request.Context(), fmt.Sprintf("虎皮椒创建充值订单失败 user_id=%d trade_no=%s payment_method=%s amount=%d error=%q", id, tradeNo, req.PaymentMethod, req.Amount, err.Error()))
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "创建订单失败"})
		return
	}

	logger.LogInfo(c.Request.Context(), fmt.Sprintf("虎皮椒充值订单创建成功 user_id=%d trade_no=%s payment_method=%s amount=%d money=%.2f", id, tradeNo, req.PaymentMethod, req.Amount, payMoney))
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": gin.H{
		"url_qrcode": body.URLQr,
		"url":        body.URL,
		"trade_no":   tradeNo,
	}})
}

// XunhuNotify 虎皮椒异步回调：验签 → status==OD → 幂等加额度 → 返回 "success"
func XunhuNotify(c *gin.Context) {
	_ = c.Request.ParseForm()
	params := make(map[string]string)
	for k, vs := range c.Request.Form {
		if len(vs) > 0 {
			params[k] = vs[0]
		}
	}
	logger.LogInfo(c.Request.Context(), fmt.Sprintf("虎皮椒 webhook 收到请求 path=%q client_ip=%s method=%s params=%q", c.Request.RequestURI, c.ClientIP(), c.Request.Method, common.GetJsonString(params)))

	recv := params["hash"]
	delete(params, "hash")
	if recv == "" || recv != xunhuSign(params, operation_setting.XunhuAppSecret) {
		logger.LogWarn(c.Request.Context(), fmt.Sprintf("虎皮椒 webhook 验签失败 path=%q client_ip=%s", c.Request.RequestURI, c.ClientIP()))
		c.String(http.StatusOK, "invalid sign")
		return
	}

	if params["status"] != "OD" {
		logger.LogInfo(c.Request.Context(), fmt.Sprintf("虎皮椒 webhook 忽略非成功状态 trade_no=%s status=%s client_ip=%s", params["trade_order_id"], params["status"], c.ClientIP()))
		c.String(http.StatusOK, "success")
		return
	}

	tradeNo := params["trade_order_id"]
	callbackFee, err := decimal.NewFromString(params["total_fee"])
	if err != nil || callbackFee.LessThanOrEqual(decimal.Zero) {
		logger.LogWarn(c.Request.Context(), fmt.Sprintf("虎皮椒回调金额非法 trade_no=%s callback_fee=%s client_ip=%s", tradeNo, params["total_fee"], c.ClientIP()))
		c.String(http.StatusOK, "success")
		return
	}

	LockOrder(tradeNo)
	defer UnlockOrder(tradeNo)

	alreadyDone, err := model.RechargeXunhu(tradeNo, callbackFee, c.ClientIP())
	if err != nil {
		switch {
		case errors.Is(err, model.ErrTopUpNotFound):
			logger.LogWarn(c.Request.Context(), fmt.Sprintf("虎皮椒回调订单不存在 trade_no=%s client_ip=%s", tradeNo, c.ClientIP()))
		case errors.Is(err, model.ErrPaymentMethodMismatch):
			logger.LogWarn(c.Request.Context(), fmt.Sprintf("虎皮椒订单支付网关不匹配 trade_no=%s client_ip=%s", tradeNo, c.ClientIP()))
		case errors.Is(err, model.ErrTopUpStatusInvalid):
			logger.LogInfo(c.Request.Context(), fmt.Sprintf("虎皮椒订单已处理 trade_no=%s client_ip=%s", tradeNo, c.ClientIP()))
		case errors.Is(err, model.ErrTopUpAmountMismatch):
			logger.LogWarn(c.Request.Context(), fmt.Sprintf("虎皮椒回调金额不匹配 trade_no=%s callback_fee=%s client_ip=%s", tradeNo, params["total_fee"], c.ClientIP()))
		default:
			logger.LogError(c.Request.Context(), fmt.Sprintf("虎皮椒充值结算失败 trade_no=%s client_ip=%s error=%q", tradeNo, c.ClientIP(), err.Error()))
		}
		c.String(http.StatusOK, "success")
		return
	}
	if alreadyDone {
		logger.LogInfo(c.Request.Context(), fmt.Sprintf("虎皮椒重复回调幂等忽略 trade_no=%s client_ip=%s", tradeNo, c.ClientIP()))
	}
	c.String(http.StatusOK, "success")
}
