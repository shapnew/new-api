package controller

import (
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	defaultRefundClaimScanLimit = 500
	defaultRefundClaimPageSize  = 20
	maxRefundClaimPageSize      = 100
)

type refundClaimEligibleItem struct {
	LogId         int      `json:"log_id"`
	RequestId     string   `json:"request_id"`
	ModelName     string   `json:"model_name"`
	Quota         int      `json:"quota"`
	PromptTokens  int      `json:"prompt_tokens"`
	CompletionTok int      `json:"completion_tokens"`
	IsStream      bool     `json:"is_stream"`
	CreatedAt     int64    `json:"created_at"`
	AnomalyType   string   `json:"anomaly_type"`
	AnomalyTypes  []string `json:"anomaly_types"`
	AnomalyDetail string   `json:"anomaly_detail"`
	ReasoningOnly bool     `json:"reasoning_only"`
	Claimed       bool     `json:"claimed"`
	ClaimedAt     int64    `json:"claimed_at,omitempty"`
}

type submitRefundClaimRequest struct {
	RequestId string `json:"request_id" binding:"required"`
}

func GetEligibleRefundClaims(c *gin.Context) {
	cfg := operation_setting.GetRefundClaimSettingSnapshot()
	if !cfg.Enabled {
		common.ApiErrorT(c, "Self-service refund claims are currently disabled")
		return
	}

	userId := c.GetInt("id")
	anomalyFilter := strings.TrimSpace(c.Query("anomaly_type"))
	requestIdQuery := strings.TrimSpace(c.Query("request_id"))

	now := time.Now()
	today := model.RefundClaimDateString(now)
	userGroup, err := model.GetUserGroupForRefundClaim(userId)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			common.ApiErrorT(c, "User not found")
			return
		}
		common.ApiError(c, err)
		return
	}
	dailyLimit, matchedGroup := cfg.ResolveDailyLimitForGroup(userGroup)

	usedToday, err := model.CountUserRefundClaimsOnDate(userId, today)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	remaining := max(dailyLimit-int(usedToday), 0)

	lookbackDays := cfg.LookbackDays
	if lookbackDays <= 0 {
		lookbackDays = operation_setting.DefaultRefundClaimLookbackDays
	}
	since := now.Unix() - int64(lookbackDays)*86400

	logs, err := model.GetRecentConsumeLogsForRefundClaim(userId, since, requestIdQuery, defaultRefundClaimScanLimit)
	if err != nil {
		common.ApiError(c, err)
		return
	}

	candidates := make([]refundClaimEligibleItem, 0)
	requestIds := make([]string, 0)
	seenRequestIds := make(map[string]struct{})
	for _, entry := range logs {
		if entry == nil || entry.RequestId == "" {
			continue
		}
		if _, dup := seenRequestIds[entry.RequestId]; dup {
			continue
		}
		detected := service.DetectRefundAnomaly(entry, &cfg, now.Unix())
		if !detected.Eligible {
			continue
		}
		if anomalyFilter != "" && !slices.Contains(detected.AnomalyTypes, anomalyFilter) {
			continue
		}
		seenRequestIds[entry.RequestId] = struct{}{}
		requestIds = append(requestIds, entry.RequestId)
		candidates = append(candidates, refundClaimEligibleItem{
			LogId:         entry.Id,
			RequestId:     entry.RequestId,
			ModelName:     entry.ModelName,
			Quota:         entry.Quota,
			PromptTokens:  entry.PromptTokens,
			CompletionTok: entry.CompletionTokens,
			IsStream:      entry.IsStream,
			CreatedAt:     entry.CreatedAt,
			AnomalyType:   detected.AnomalyType,
			AnomalyTypes:  detected.AnomalyTypes,
			AnomalyDetail: detected.AnomalyDetail,
			ReasoningOnly: detected.ReasoningOnly,
		})
	}

	claimedMap, err := model.GetUserRefundClaimsByRequestIds(userId, requestIds)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	for i := range candidates {
		if claim, ok := claimedMap[candidates[i].RequestId]; ok {
			candidates[i].Claimed = true
			candidates[i].ClaimedAt = claim.CreatedAt
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			"daily_limit":               dailyLimit,
			"default_daily_limit":       max(cfg.DailyLimit, 0),
			"user_group":                userGroup,
			"group_daily_limit_matched": matchedGroup != "",
			"used_today":                usedToday,
			"remaining_today":           remaining,
			"lookback_days":             lookbackDays,
			"enabled_types": gin.H{
				"empty_reply":    cfg.AllowEmptyReply,
				"safety_blocked": cfg.AllowSafetyBlocked,
				"truncated":      cfg.AllowTruncated,
			},
			"items": candidates,
		},
	})
}

func SubmitRefundClaim(c *gin.Context) {
	cfg := operation_setting.GetRefundClaimSettingSnapshot()
	if !cfg.Enabled {
		common.ApiErrorT(c, "Self-service refund claims are currently disabled")
		return
	}

	var req submitRefundClaimRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorT(c, "Request ID is required")
		return
	}
	requestId := strings.TrimSpace(req.RequestId)
	if requestId == "" {
		common.ApiErrorT(c, "Request ID is required")
		return
	}

	userId := c.GetInt("id")
	logEntry, err := model.GetConsumeLogByUserAndRequestId(userId, requestId)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			common.ApiErrorT(c, "Request log not found")
			return
		}
		common.ApiError(c, err)
		return
	}

	now := time.Now()
	detected := service.DetectRefundAnomaly(logEntry, &cfg, now.Unix())
	if !detected.Eligible {
		common.ApiErrorT(c, detected.RejectMessage)
		return
	}

	claim := &model.RefundClaim{
		UserId:        userId,
		Username:      c.GetString("username"),
		ClaimDate:     model.RefundClaimDateString(now),
		RequestId:     logEntry.RequestId,
		LogId:         logEntry.Id,
		ModelName:     logEntry.ModelName,
		AnomalyType:   detected.AnomalyType,
		AnomalyDetail: detected.AnomalyDetail,
		QuotaRefunded: logEntry.Quota,
		LogCreatedAt:  logEntry.CreatedAt,
		CreatedAt:     now.Unix(),
	}

	result, err := model.CreateRefundClaimAndCreditQuota(claim, cfg.ResolveDailyLimitForGroup)
	if err != nil {
		switch {
		case errors.Is(err, model.ErrRefundClaimAlreadyExists):
			common.ApiErrorT(c, "This request has already been refunded")
		case errors.Is(err, model.ErrRefundClaimDailyLimitExceeded):
			common.ApiErrorT(c, "Daily refund claim limit reached")
		case errors.Is(err, model.ErrTopUpQuotaLimitExceeded):
			common.ApiErrorT(c, "Wallet quota limit exceeded")
		case errors.Is(err, gorm.ErrRecordNotFound):
			common.ApiErrorT(c, "User not found")
		default:
			common.ApiError(c, err)
		}
		return
	}

	remaining := max(result.DailyLimit-int(result.UsedToday), 0)

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			"claim":                     claim,
			"daily_limit":               result.DailyLimit,
			"default_daily_limit":       max(cfg.DailyLimit, 0),
			"user_group":                result.UserGroup,
			"group_daily_limit_matched": result.GroupMatched,
			"used_today":                result.UsedToday,
			"remaining_today":           remaining,
		},
	})
}

func parseRefundClaimPagination(c *gin.Context) (int, int) {
	page, err := strconv.Atoi(c.DefaultQuery("p", "1"))
	if err != nil || page < 1 {
		page = 1
	}
	pageSize, err := strconv.Atoi(c.DefaultQuery("page_size", strconv.Itoa(defaultRefundClaimPageSize)))
	if err != nil || pageSize < 1 {
		pageSize = defaultRefundClaimPageSize
	}
	pageSize = min(pageSize, maxRefundClaimPageSize)
	return page, pageSize
}

func GetUserRefundClaimsHistory(c *gin.Context) {
	userId := c.GetInt("id")
	page, pageSize := parseRefundClaimPagination(c)
	items, total, err := model.GetUserRefundClaims(userId, page, pageSize)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			"items":     items,
			"total":     total,
			"page":      page,
			"page_size": pageSize,
		},
	})
}

func GetAllRefundClaims(c *gin.Context) {
	keyword := strings.TrimSpace(c.Query("keyword"))
	anomalyType := strings.TrimSpace(c.Query("anomaly_type"))
	page, pageSize := parseRefundClaimPagination(c)
	items, total, err := model.GetAllRefundClaims(keyword, anomalyType, page, pageSize)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			"items":     items,
			"total":     total,
			"page":      page,
			"page_size": pageSize,
		},
	})
}
