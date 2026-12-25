package model

import (
	"errors"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var (
	ErrRefundClaimAlreadyExists      = errors.New("refund claim already exists for this request")
	ErrRefundClaimDailyLimitExceeded = errors.New("daily refund claim limit reached")
)

type RefundClaim struct {
	Id            int    `json:"id" gorm:"primaryKey"`
	UserId        int    `json:"user_id" gorm:"not null;index:idx_refund_claims_user_date,priority:1"`
	Username      string `json:"username" gorm:"type:varchar(64);default:''"`
	ClaimDate     string `json:"claim_date" gorm:"type:varchar(10);not null;index:idx_refund_claims_user_date,priority:2"`
	RequestId     string `json:"request_id" gorm:"type:varchar(64);not null;uniqueIndex:idx_refund_claims_request_id"`
	LogId         int    `json:"log_id" gorm:"default:0"`
	ModelName     string `json:"model_name" gorm:"type:varchar(255);default:''"`
	AnomalyType   string `json:"anomaly_type" gorm:"type:varchar(32);not null"`
	AnomalyDetail string `json:"anomaly_detail" gorm:"type:varchar(255);default:''"`
	QuotaRefunded int    `json:"quota_refunded" gorm:"not null"`
	LogCreatedAt  int64  `json:"log_created_at" gorm:"bigint"`
	CreatedAt     int64  `json:"created_at" gorm:"bigint;index"`
}

func (RefundClaim) TableName() string {
	return "refund_claims"
}

func RefundClaimDateString(t time.Time) string {
	return t.Format("2006-01-02")
}

func CountUserRefundClaimsOnDate(userId int, claimDate string) (int64, error) {
	var count int64
	err := DB.Model(&RefundClaim{}).
		Where("user_id = ? AND claim_date = ?", userId, claimDate).
		Count(&count).Error
	return count, err
}

func GetUserRefundClaimsByRequestIds(userId int, requestIds []string) (map[string]*RefundClaim, error) {
	result := make(map[string]*RefundClaim)
	if len(requestIds) == 0 {
		return result, nil
	}
	var claims []*RefundClaim
	err := DB.Where("user_id = ? AND request_id IN ?", userId, requestIds).Find(&claims).Error
	if err != nil {
		return nil, err
	}
	for _, claim := range claims {
		result[claim.RequestId] = claim
	}
	return result, nil
}

func GetUserRefundClaims(userId int, page int, pageSize int) ([]*RefundClaim, int64, error) {
	var total int64
	tx := DB.Model(&RefundClaim{}).Where("user_id = ?", userId)
	if err := tx.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var claims []*RefundClaim
	err := tx.Order("id desc").Limit(pageSize).Offset((page - 1) * pageSize).Find(&claims).Error
	return claims, total, err
}

func GetAllRefundClaims(keyword string, anomalyType string, page int, pageSize int) ([]*RefundClaim, int64, error) {
	tx := DB.Model(&RefundClaim{})
	if trimmedType := strings.TrimSpace(anomalyType); trimmedType != "" {
		tx = tx.Where("anomaly_type = ?", trimmedType)
	}
	if trimmed := strings.TrimSpace(keyword); trimmed != "" {
		likePattern := "%" + trimmed + "%"
		tx = tx.Where("request_id = ? OR username LIKE ? OR model_name LIKE ?", trimmed, likePattern, likePattern)
	}
	var total int64
	if err := tx.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var claims []*RefundClaim
	err := tx.Order("id desc").Limit(pageSize).Offset((page - 1) * pageSize).Find(&claims).Error
	return claims, total, err
}

func GetRecentConsumeLogsForRefundClaim(userId int, since int64, requestId string, limit int) ([]*Log, error) {
	tx := LOG_DB.Model(&Log{}).
		Where("user_id = ? AND type = ? AND quota > 0 AND created_at >= ?", userId, LogTypeConsume, since)
	if trimmed := strings.TrimSpace(requestId); trimmed != "" {
		tx = tx.Where("request_id = ?", trimmed)
	}
	order := "id desc"
	if common.UsingLogDatabase(common.DatabaseTypeClickHouse) {
		order = clickHouseLogOrder("")
	}
	var logs []*Log
	err := tx.Order(order).Limit(limit).Find(&logs).Error
	return logs, err
}

func GetConsumeLogByUserAndRequestId(userId int, requestId string) (*Log, error) {
	trimmed := strings.TrimSpace(requestId)
	if trimmed == "" {
		return nil, gorm.ErrRecordNotFound
	}
	order := "id desc"
	if common.UsingLogDatabase(common.DatabaseTypeClickHouse) {
		order = clickHouseLogOrder("")
	}
	var logEntry Log
	err := LOG_DB.Model(&Log{}).
		Where("user_id = ? AND request_id = ? AND type = ?", userId, trimmed, LogTypeConsume).
		Order(order).
		First(&logEntry).Error
	if err != nil {
		return nil, err
	}
	return &logEntry, nil
}

func GetUserGroupForRefundClaim(userId int) (string, error) {
	var user User
	if err := DB.Select("id", userGroupColumn()).Where("id = ?", userId).First(&user).Error; err != nil {
		return "", err
	}
	group := strings.TrimSpace(user.Group)
	if group == "" {
		group = "default"
	}
	return group, nil
}

type RefundClaimCreateResult struct {
	DailyLimit   int
	UserGroup    string
	GroupMatched bool
	UsedToday    int64
}

// CreateRefundClaimAndCreditQuota atomically enforces per-request uniqueness and
// per-user group-aware daily claim limits while crediting refunded quota back to the wallet.
func CreateRefundClaimAndCreditQuota(
	claim *RefundClaim,
	resolveDailyLimit func(group string) (int, string),
) (RefundClaimCreateResult, error) {
	if claim == nil || claim.UserId <= 0 || strings.TrimSpace(claim.RequestId) == "" || claim.QuotaRefunded <= 0 || resolveDailyLimit == nil {
		return RefundClaimCreateResult{}, errors.New("invalid refund claim")
	}
	if claim.ClaimDate == "" {
		claim.ClaimDate = RefundClaimDateString(time.Now())
	}
	if claim.CreatedAt == 0 {
		claim.CreatedAt = common.GetTimestamp()
	}

	var result RefundClaimCreateResult

	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).Select("id", "username", userGroupColumn()).Where("id = ?", claim.UserId).First(&user).Error; err != nil {
			return err
		}
		if claim.Username == "" {
			claim.Username = user.Username
		}

		resolvedUserGroup := strings.TrimSpace(user.Group)
		if resolvedUserGroup == "" {
			resolvedUserGroup = "default"
		}
		effectiveDailyLimit, matchedGroup := resolveDailyLimit(resolvedUserGroup)
		if effectiveDailyLimit <= 0 {
			return ErrRefundClaimDailyLimitExceeded
		}

		var existing int64
		if err := tx.Model(&RefundClaim{}).Where("request_id = ?", claim.RequestId).Count(&existing).Error; err != nil {
			return err
		}
		if existing > 0 {
			return ErrRefundClaimAlreadyExists
		}

		var todayCount int64
		if err := tx.Model(&RefundClaim{}).
			Where("user_id = ? AND claim_date = ?", claim.UserId, claim.ClaimDate).
			Count(&todayCount).Error; err != nil {
			return err
		}
		if todayCount >= int64(effectiveDailyLimit) {
			return ErrRefundClaimDailyLimitExceeded
		}

		res := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(claim)
		if res.Error != nil {
			if common.IsUniqueConstraintError(res.Error) {
				return ErrRefundClaimAlreadyExists
			}
			return res.Error
		}
		if res.RowsAffected == 0 || claim.Id == 0 {
			return ErrRefundClaimAlreadyExists
		}

		if err := creditTopUpQuota(tx, claim.UserId, claim.QuotaRefunded, nil); err != nil {
			return err
		}

		result = RefundClaimCreateResult{
			DailyLimit:   effectiveDailyLimit,
			UserGroup:    resolvedUserGroup,
			GroupMatched: matchedGroup != "",
			UsedToday:    todayCount + 1,
		}
		return nil
	})
	if err != nil {
		return RefundClaimCreateResult{}, err
	}

	syncCreditUserQuotaCache(claim.UserId, claim.QuotaRefunded, "refund claim")
	UpdateUserUsedQuota(claim.UserId, -claim.QuotaRefunded)
	RecordRefundClaimLog(claim)
	return result, nil
}

func RecordRefundClaimLog(claim *RefundClaim) {
	if claim == nil {
		return
	}
	username := claim.Username
	if username == "" {
		username, _ = GetUsernameById(claim.UserId, false)
	}
	other := NewLogOther()
	other.SetPublic("original_request_id", claim.RequestId)
	other.SetPublic("anomaly_type", claim.AnomalyType)
	if claim.AnomalyDetail != "" {
		other.SetPublic("anomaly_detail", claim.AnomalyDetail)
	}
	msg := common.NewMessage(
		"Self-service refund claim approved for request {{request_id}}, refunded: {{quota}}",
		map[string]any{
			"request_id": claim.RequestId,
			"quota":      logger.FormatQuota(claim.QuotaRefunded),
		},
	)
	logEntry := &Log{
		UserId:    claim.UserId,
		Username:  username,
		CreatedAt: common.GetTimestamp(),
		Type:      LogTypeRefund,
		ModelName: claim.ModelName,
		Quota:     claim.QuotaRefunded,
		Content:   other.setContent([]*common.Message{msg}),
		Other:     other.JSONString(),
	}
	if err := createLog(logEntry); err != nil {
		common.SysError(common.LogText("failed to record refund claim log: %s", err.Error()))
	}
}
