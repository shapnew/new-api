package controller

import (
	"crypto/md5"
	"fmt"
	"net/http"
	"net/url"
	"sort"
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
	sort.Strings(keys)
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
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "参数错误"})
		return
	}
	if req.Amount < getMinTopup() {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": fmt.Sprintf("充值数量不能小于 %d", getMinTopup())})
		return
	}

	id := c.GetInt("id")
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
	tradeNo := fmt.Sprintf("USR%dNO%s%d", id, common.GetRandomString(6), time.Now().Unix())

	params := map[string]string{
		"version":        "1.1",
		"appid":          operation_setting.XunhuAppId,
		"trade_order_id": tradeNo,
		"total_fee":      strconv.FormatFloat(payMoney, 'f', 2, 64),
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

	amount := req.Amount
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		dAmount := decimal.NewFromInt(int64(amount))
		dQuotaPerUnit := decimal.NewFromFloat(common.QuotaPerUnit)
		amount = dAmount.Div(dQuotaPerUnit).IntPart()
	}

	topUp := &model.TopUp{
		UserId:          id,
		Amount:          amount,
		Money:           payMoney,
		TradeNo:         tradeNo,
		PaymentMethod:   req.PaymentMethod,
		PaymentProvider: model.PaymentProviderXunhu,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}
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
	LockOrder(tradeNo)
	defer UnlockOrder(tradeNo)

	topUp := model.GetTopUpByTradeNo(tradeNo)
	if topUp == nil {
		logger.LogWarn(c.Request.Context(), fmt.Sprintf("虎皮椒回调订单不存在 trade_no=%s client_ip=%s", tradeNo, c.ClientIP()))
		c.String(http.StatusOK, "success")
		return
	}
	if topUp.PaymentProvider != model.PaymentProviderXunhu {
		logger.LogWarn(c.Request.Context(), fmt.Sprintf("虎皮椒订单支付网关不匹配 trade_no=%s order_provider=%s client_ip=%s", tradeNo, topUp.PaymentProvider, c.ClientIP()))
		c.String(http.StatusOK, "success")
		return
	}
	if topUp.Status != common.TopUpStatusPending {
		logger.LogInfo(c.Request.Context(), fmt.Sprintf("虎皮椒订单已处理 trade_no=%s status=%s client_ip=%s", tradeNo, topUp.Status, c.ClientIP()))
		c.String(http.StatusOK, "success")
		return
	}

	// 金额校验防篡改
	callbackFee, err := strconv.ParseFloat(params["total_fee"], 64)
	if err != nil || callbackFee < 0 || callbackFee != topUp.Money {
		logger.LogWarn(c.Request.Context(), fmt.Sprintf("虎皮椒回调金额不匹配 trade_no=%s callback_fee=%s order_money=%.2f client_ip=%s", tradeNo, params["total_fee"], topUp.Money, c.ClientIP()))
		c.String(http.StatusOK, "success")
		return
	}

	topUp.Status = common.TopUpStatusSuccess
	if err := topUp.Update(); err != nil {
		logger.LogError(c.Request.Context(), fmt.Sprintf("虎皮椒更新充值订单失败 trade_no=%s user_id=%d client_ip=%s error=%q", tradeNo, topUp.UserId, c.ClientIP(), err.Error()))
		c.String(http.StatusOK, "success")
		return
	}

	dAmount := decimal.NewFromInt(int64(topUp.Amount))
	dQuotaPerUnit := decimal.NewFromFloat(common.QuotaPerUnit)
	quotaToAdd := int(dAmount.Mul(dQuotaPerUnit).IntPart())
	if err := model.IncreaseUserQuota(topUp.UserId, quotaToAdd, true); err != nil {
		logger.LogError(c.Request.Context(), fmt.Sprintf("虎皮椒更新用户额度失败 trade_no=%s user_id=%d client_ip=%s quota_to_add=%d error=%q", tradeNo, topUp.UserId, c.ClientIP(), quotaToAdd, err.Error()))
		c.String(http.StatusOK, "success")
		return
	}

	logger.LogInfo(c.Request.Context(), fmt.Sprintf("虎皮椒充值成功 trade_no=%s user_id=%d client_ip=%s quota_to_add=%d money=%.2f", tradeNo, topUp.UserId, c.ClientIP(), quotaToAdd, topUp.Money))
	model.RecordTopupLog(topUp.UserId, common.NewMessage("Online top-up succeeded, amount added: {{quota}}, payment amount: {{amount}}", map[string]any{"quota": logger.FormatQuota(quotaToAdd), "amount": fmt.Sprintf("%f", topUp.Money)}), c.ClientIP(), topUp.PaymentMethod, "xunhu")
	model.TryAutoUpgradeUserGroupBestEffort(topUp.UserId, "xunhu topup")
	c.String(http.StatusOK, "success")
}
