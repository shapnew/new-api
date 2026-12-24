package service

import (
	"context"
	"errors"
	"fmt"
	"math"
	"sort"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const commissionSettlementBatchSize = 500

// CommissionSettlementResult describes one automatic or manual settlement
// pass. The state change and the inviter credit are committed atomically per
// batch, so rerunning the pass cannot pay the same log twice.
type CommissionSettlementResult struct {
	SettledCount int `json:"settled_count"`
}

// SettlePendingCommissions settles pending commission logs and credits the
// inviter in the same transaction. userIDs may be empty to process all users.
func SettlePendingCommissions(ctx context.Context, userIDs []int, batchSize int) (CommissionSettlementResult, error) {
	if batchSize <= 0 {
		batchSize = commissionSettlementBatchSize
	}
	result := CommissionSettlementResult{}
	lastID := int64(0)

	for {
		query := model.DB.WithContext(ctx).Model(&model.CommissionLog{}).
			Where("status = ? AND id > ?", "pending", lastID).
			Order("id ASC").Limit(batchSize)
		if len(userIDs) > 0 {
			query = query.Where("inviter_id IN ?", userIDs)
		}
		var logs []model.CommissionLog
		if err := query.Find(&logs).Error; err != nil {
			return result, err
		}
		if len(logs) == 0 {
			return result, nil
		}

		affectedInviters := make(map[int]struct{})
		batchSettled := 0
		err := model.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
			for _, log := range logs {
				if log.CommissionQuota <= 0 {
					return fmt.Errorf("commission log %d has invalid quota %d", log.Id, log.CommissionQuota)
				}
				inviter, err := model.LockUserForUpdate(tx, log.InviterID)
				if err != nil {
					return fmt.Errorf("lock inviter %d: %w", log.InviterID, err)
				}
				if int64(inviter.AffQuota) > int64(common.MaxQuota)-int64(log.CommissionQuota) ||
					int64(inviter.AffHistoryQuota) > int64(common.MaxQuota)-int64(log.CommissionQuota) {
					return fmt.Errorf("commission log %d would overflow inviter quota", log.Id)
				}

				settledAt := time.Now()
				updated := tx.Model(&model.CommissionLog{}).
					Where("id = ? AND status = ?", log.Id, "pending").
					Updates(map[string]interface{}{"status": "settled", "settled_at": settledAt})
				if updated.Error != nil {
					return updated.Error
				}
				if updated.RowsAffected == 0 {
					continue
				}
				if err := tx.Model(&model.User{}).Where("id = ?", log.InviterID).Updates(map[string]interface{}{
					"aff_quota":   gorm.Expr("aff_quota + ?", log.CommissionQuota),
					"aff_history": gorm.Expr("aff_history + ?", log.CommissionQuota),
				}).Error; err != nil {
					return err
				}
				affectedInviters[log.InviterID] = struct{}{}
				batchSettled++
			}
			return nil
		})
		if err != nil {
			return result, err
		}
		for inviterID := range affectedInviters {
			_ = model.InvalidateUserCache(inviterID)
		}
		result.SettledCount += batchSettled
		lastID = logs[len(logs)-1].Id
	}
}

// CommissionService 返佣服务
type CommissionService struct {
	guard *CommissionGuard
}

// NewCommissionService 创建返佣服务实例
func NewCommissionService() *CommissionService {
	return &CommissionService{
		guard: NewCommissionGuard(),
	}
}

// Guard 获取防刷守卫实例（B4: 暴露给controller使用）
func (s *CommissionService) Guard() *CommissionGuard {
	return s.guard
}

// CommissionRequest 返佣请求
type CommissionRequest struct {
	UserID    int    `json:"user_id"`    // 消费用户ID
	LogID     int64  `json:"log_id"`     // 消费日志ID
	OrderID   string `json:"order_id"`   // 订单ID
	ModelName string `json:"model_name"` // 使用的模型
	QuotaUsed int    `json:"quota_used"` // 消费金额
}

// CommissionResult 返佣结果
type CommissionResult struct {
	TotalCommission int                `json:"total_commission"`
	Details         []CommissionDetail `json:"details"`
}

// CommissionDetail 单笔返佣详情
type CommissionDetail struct {
	InviterID       int     `json:"inviter_id"`
	Level           int     `json:"level"`
	CommissionRate  float64 `json:"commission_rate"`
	CommissionQuota int     `json:"commission_quota"`
	Status          string  `json:"status"`
}

// CalculateCommission 计算返佣（不执行，仅计算）
func (s *CommissionService) CalculateCommission(req CommissionRequest) (*CommissionResult, error) {
	if req.UserID <= 0 || req.QuotaUsed <= 0 {
		return nil, errors.New("invalid commission request")
	}
	// E1: 使用可配置的最大返佣层级
	inviterChain, err := s.getInviterChain(req.UserID, common.CommissionMaxLevel)
	if err != nil {
		return nil, err
	}

	if len(inviterChain) == 0 {
		return &CommissionResult{}, nil
	}

	// 2. 获取适用的返佣规则
	rule, err := model.GetApplicableRule(req.ModelName, req.QuotaUsed)
	if err != nil {
		return nil, err
	}
	if rule.FixedAmount < 0 || rule.FixedAmount > common.MaxQuota {
		return nil, fmt.Errorf("commission rule fixed amount is outside quota bounds")
	}

	result := &CommissionResult{}

	// 3. 计算各级返佣
	for level, inviterID := range inviterChain {
		if inviterID == 0 {
			break
		}

		// 防刷检查
		if err := s.guard.PreCheck(req.UserID, inviterID); err != nil {
			common.SysLog(fmt.Sprintf("返佣防刷检查失败: user=%d, inviter=%d, err=%v", req.UserID, inviterID, err))
			continue
		}

		var rate float64
		switch level {
		case 0:
			rate = rule.Level1Rate
		case 1:
			rate = rule.Level2Rate
		case 2:
			rate = rule.Level3Rate
		}

		// Calculate commission based on rule type
		var commissionQuota int
		switch rule.RuleType {
		case "fixed":
			// Fixed: only level 1 gets FixedAmount; levels 2/3 get 0
			if level == 0 {
				commissionQuota = rule.FixedAmount
			}
		case "hybrid":
			// Hybrid: percentage + fixed for level 1; percentage only for levels 2/3
			percentagePart := common.QuotaRound(float64(req.QuotaUsed) * rate)
			if level == 0 {
				if int64(percentagePart)+int64(rule.FixedAmount) > int64(common.MaxQuota) {
					return nil, fmt.Errorf("commission for model %s exceeds quota limit", req.ModelName)
				}
				commissionQuota = percentagePart + rule.FixedAmount
			} else {
				commissionQuota = percentagePart
			}
		default:
			// percentage (default)
			commissionQuota = common.QuotaRound(float64(req.QuotaUsed) * rate)
		}

		if commissionQuota <= 0 {
			continue
		}

		// 检查单次上限
		if rule.MaxCommission > 0 && commissionQuota > rule.MaxCommission {
			commissionQuota = rule.MaxCommission
		}

		// 检查每日限额（使用 Tx 版本，time.Time 范围）
		withinDaily, err := s.checkDailyLimitTx(model.DB, inviterID, commissionQuota, rule.DailyLimit)
		if err != nil {
			return nil, err
		}
		if !withinDaily {
			common.SysLog(fmt.Sprintf("返佣每日限额: inviter=%d, commission=%d, limit=%d", inviterID, commissionQuota, rule.DailyLimit))
			continue
		}

		// 检查每月限额（使用 Tx 版本，time.Time 范围）
		withinMonthly, err := s.checkMonthlyLimitTx(model.DB, inviterID, commissionQuota, rule.MonthlyLimit)
		if err != nil {
			return nil, err
		}
		if !withinMonthly {
			common.SysLog(fmt.Sprintf("返佣每月限额: inviter=%d, commission=%d, limit=%d", inviterID, commissionQuota, rule.MonthlyLimit))
			continue
		}

		detail := CommissionDetail{
			InviterID:       inviterID,
			Level:           level + 1,
			CommissionRate:  rate,
			CommissionQuota: commissionQuota,
			Status:          "pending",
		}
		result.Details = append(result.Details, detail)
		result.TotalCommission += commissionQuota
	}

	return result, nil
}

// ProcessCommission 执行返佣（实时结算）
func (s *CommissionService) ProcessCommission(req CommissionRequest) (*CommissionResult, error) {
	// 计算返佣
	result, err := s.CalculateCommission(req)
	if err != nil {
		return nil, err
	}

	if len(result.Details) == 0 {
		return result, nil
	}

	// 事务前获取规则（fail-closed：获取失败直接报错）
	rule, err := model.GetApplicableRule(req.ModelName, req.QuotaUsed)
	if err != nil {
		return nil, fmt.Errorf("获取返佣规则失败: %w", err)
	}

	// 按 InviterID 升序排序（避免交叉链并发死锁）
	sort.Slice(result.Details, func(i, j int) bool {
		return result.Details[i].InviterID < result.Details[j].InviterID
	})

	// 开始事务
	affectedInviterIds := make(map[int]struct{})
	err = model.DB.Transaction(func(tx *gorm.DB) error {
		for i, detail := range result.Details {
			// 1. 行锁串行化同一邀请人（按 InviterID 升序处理避免死锁）
			if _, err := model.LockUserForUpdate(tx, detail.InviterID); err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					common.SysLog(fmt.Sprintf("邀请人不存在，跳过返佣: inviter=%d", detail.InviterID))
					continue
				}
				return fmt.Errorf("行锁邀请人失败: inviter=%d: %w", detail.InviterID, err)
			}

			// 2. 事务内复核限额（使用 tx 而非 model.DB，使用事务前获取的规则）
			withinDaily, err := s.checkDailyLimitTx(tx, detail.InviterID, detail.CommissionQuota, rule.DailyLimit)
			if err != nil {
				return err
			}
			if !withinDaily {
				common.SysLog(fmt.Sprintf("返佣每日限额(事务内): inviter=%d, commission=%d, limit=%d", detail.InviterID, detail.CommissionQuota, rule.DailyLimit))
				continue
			}
			withinMonthly, err := s.checkMonthlyLimitTx(tx, detail.InviterID, detail.CommissionQuota, rule.MonthlyLimit)
			if err != nil {
				return err
			}
			if !withinMonthly {
				common.SysLog(fmt.Sprintf("返佣每月限额(事务内): inviter=%d, commission=%d, limit=%d", detail.InviterID, detail.CommissionQuota, rule.MonthlyLimit))
				continue
			}

			// 3. 创建返佣记录（幂等：使用 SourceKey 去重）
			sourceKey := fmt.Sprintf("log:%d", req.LogID)
			if req.OrderID != "" {
				sourceKey = fmt.Sprintf("order:%s", req.OrderID)
			}

			// 根据配置决定状态：实时结算或待结算
			status := "pending"
			var settledAt *time.Time
			if common.CommissionRealTimeSettle {
				status = "settled"
				now := time.Now()
				settledAt = &now
			}

			log := &model.CommissionLog{
				UserID:           req.UserID,
				InviterID:        detail.InviterID,
				Level:            detail.Level,
				SourceKey:        sourceKey,
				OrderId:          req.OrderID,
				LogId:            req.LogID,
				ModelName:        req.ModelName,
				ConsumptionQuota: req.QuotaUsed,
				CommissionRate:   detail.CommissionRate,
				CommissionQuota:  detail.CommissionQuota,
				Status:           status,
				SettledAt:        settledAt,
			}

			// 使用 OnConflict DoNothing；同时检查 log.Id == 0 防止 MySQL clientFoundRows=true 误判
			res := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(log)
			if res.Error != nil {
				return res.Error
			}
			if res.RowsAffected == 0 || log.Id == 0 {
				// 已存在（重复触发），跳过该级，绝不加钱
				result.Details[i].Status = "skipped"
				continue
			}

			// 4. 实时结算时才加钱（pending 记录不加钱，等待结算）
			if common.CommissionRealTimeSettle {
				if err := tx.Model(&model.User{}).
					Where("id = ?", detail.InviterID).
					Updates(map[string]interface{}{
						"aff_quota":   gorm.Expr("aff_quota + ?", detail.CommissionQuota),
						"aff_history": gorm.Expr("aff_history + ?", detail.CommissionQuota),
					}).Error; err != nil {
					return err
				}

				// 记录需要失效缓存的用户ID
				affectedInviterIds[detail.InviterID] = struct{}{}
			}

			// 更新详情状态
			result.Details[i].Status = status

			common.SysLog(fmt.Sprintf("返佣%s: consumer=%d, inviter=%d, level=%d, rate=%.2f%%, quota=%d",
				status, req.UserID, detail.InviterID, detail.Level, detail.CommissionRate*100, detail.CommissionQuota))
		}

		return nil
	})

	if err != nil {
		return nil, err
	}

	// 事务成功后，失效受影响用户的缓存
	for inviterId := range affectedInviterIds {
		_ = model.InvalidateUserCache(inviterId)
	}

	return result, nil
}

// RefundCommission 退款扣回返佣
func (s *CommissionService) RefundCommission(logID int64) error {
	// 1. 查找相关返佣记录
	logs, err := model.GetCommissionLogByLogId(logID)
	if err != nil {
		return err
	}

	if len(logs) == 0 {
		return nil // 没有返佣记录，无需扣回
	}

	// 2. 开始事务
	affectedInviterIds := make(map[int]struct{})
	err = model.DB.Transaction(func(tx *gorm.DB) error {
		for _, log := range logs {
			if log.Status == "pending" {
				if err := tx.Model(&model.CommissionLog{}).Where("id = ? AND status = ?", log.Id, "pending").Update("status", "cancelled").Error; err != nil {
					return err
				}
				continue
			}
			if log.Status != "settled" {
				continue
			}

			inviter, err := model.LockUserForUpdate(tx, log.InviterID)
			if err != nil {
				return err
			}
			commission := int64(log.CommissionQuota)
			if commission <= 0 || int64(inviter.AffHistoryQuota) < commission {
				return fmt.Errorf("commission log %d has insufficient affiliate history", log.Id)
			}
			available := int64(inviter.AffQuota)
			if available > commission {
				available = commission
			}
			transferred := commission - available
			if int64(inviter.Quota) < transferred {
				return fmt.Errorf("commission log %d cannot be refunded: transferred balance is insufficient", log.Id)
			}

			res := tx.Model(&model.CommissionLog{}).Where("id = ? AND status = ?", log.Id, "settled").Update("status", "refunded")
			if res.Error != nil {
				return res.Error
			}
			if res.RowsAffected == 0 {
				continue
			}
			if err := tx.Model(&model.User{}).Where("id = ?", log.InviterID).Updates(map[string]interface{}{
				"quota":       inviter.Quota - int(transferred),
				"aff_quota":   inviter.AffQuota - int(available),
				"aff_history": inviter.AffHistoryQuota - log.CommissionQuota,
			}).Error; err != nil {
				return err
			}

			// 记录需要失效缓存的用户ID
			affectedInviterIds[log.InviterID] = struct{}{}

			common.SysLog(fmt.Sprintf("返佣扣回: log_id=%d, inviter=%d, quota=%d, transferred=%d",
				log.Id, log.InviterID, log.CommissionQuota, transferred))
		}

		return nil
	})

	if err != nil {
		return err
	}

	// 事务成功后，失效受影响用户的缓存
	for inviterId := range affectedInviterIds {
		_ = model.InvalidateUserCache(inviterId)
	}

	return nil
}

// getInviterChain 获取邀请链
func (s *CommissionService) getInviterChain(userID int, maxLevel int) ([]int, error) {
	chain := make([]int, 0, maxLevel)
	visited := make(map[int]bool)
	currentID := userID

	for i := 0; i < maxLevel; i++ {
		if visited[currentID] {
			break // 检测到循环
		}
		visited[currentID] = true

		var user model.User
		if err := model.DB.Select("inviter_id").First(&user, currentID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				break // ✅ 用户不存在，正常结束
			}
			return nil, fmt.Errorf("查询用户 %d 邀请人失败: %w", currentID, err) // ✅ 数据库错误向上传播
		}

		if user.InviterId == 0 {
			break
		}

		// 检查邀请人是否存在且有效
		var inviter model.User
		if err := model.DB.Select("id, status").First(&inviter, user.InviterId).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				currentID = user.InviterId // ✅ 邀请人不存在，继续上溯
				continue
			}
			return nil, fmt.Errorf("查询邀请人 %d 失败: %w", user.InviterId, err) // ✅ 数据库错误向上传播
		}

		if inviter.Status != common.UserStatusEnabled {
			currentID = user.InviterId // 邀请人已禁用，跳过该级但继续上溯
			continue
		}

		chain = append(chain, user.InviterId)
		currentID = user.InviterId
	}

	return chain, nil
}

// checkDailyLimitTx 事务内检查每日限额（使用 tx 查询，time.Time 范围）
// 注意：commission_logs.created_at 是 time.Time 类型，必须用 time.Time 参数比较
// （users.created_at 才是 Unix 秒，两者不可混淆）
func (s *CommissionService) checkDailyLimitTx(tx *gorm.DB, inviterID int, newCommission int, dailyLimit int) (bool, error) {
	if dailyLimit <= 0 {
		return true, nil // 不限制
	}

	// 计算今日已返佣总额（time.Time 范围，适配 datetime 列）
	now := time.Now()
	dayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location()) // 不要 .Unix()
	dayEnd := dayStart.Add(24 * time.Hour)                                                // 替代 dayStart + 86400

	var totalToday int64
	err := tx.Model(&model.CommissionLog{}).
		Where("inviter_id = ? AND status = ? AND created_at >= ? AND created_at < ?", inviterID, "settled", dayStart, dayEnd).
		Select("COALESCE(SUM(commission_quota), 0)").
		Scan(&totalToday).Error

	if err != nil {
		common.SysLog(fmt.Sprintf("检查每日限额失败: %v", err))
		return false, fmt.Errorf("检查每日限额失败: %w", err)
	}

	return int(totalToday)+newCommission <= dailyLimit, nil
}

// checkMonthlyLimitTx 事务内检查每月限额（使用 tx 查询，time.Time 范围）
// 注意：commission_logs.created_at 是 time.Time 类型，必须用 time.Time 参数比较
func (s *CommissionService) checkMonthlyLimitTx(tx *gorm.DB, inviterID int, newCommission int, monthlyLimit int) (bool, error) {
	if monthlyLimit <= 0 {
		return true, nil // 不限制
	}

	// 计算本月已返佣总额（time.Time 范围，适配 datetime 列）
	now := time.Now()
	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location()) // 不要 .Unix()

	var totalMonth int64
	err := tx.Model(&model.CommissionLog{}).
		Where("inviter_id = ? AND status = ? AND created_at >= ?", inviterID, "settled", monthStart).
		Select("COALESCE(SUM(commission_quota), 0)").
		Scan(&totalMonth).Error

	if err != nil {
		common.SysLog(fmt.Sprintf("检查每月限额失败: %v", err))
		return false, fmt.Errorf("检查每月限额失败: %w", err)
	}

	return int(totalMonth)+newCommission <= monthlyLimit, nil
}

// TransferAffQuotaToQuota 转移邀请额度到余额
func (s *CommissionService) TransferAffQuotaToQuota(userID int, quota int) error {
	// 检查quota是否小于最小额度
	if quota <= 0 {
		return errors.New("转移额度必须大于 0！")
	}
	if float64(quota) < common.QuotaPerUnit {
		return fmt.Errorf("转移额度最小为%s！", logger.LogQuota(int(common.QuotaPerUnit)))
	}

	// 开始数据库事务
	tx := model.DB.Begin()
	if tx.Error != nil {
		return tx.Error
	}
	defer tx.Rollback()

	// 原子更新：aff_quota >= quota 时才扣减（避免并发超扣）
	result := tx.Model(&model.User{}).
		Where("id = ? AND aff_quota >= ?", userID, quota).
		Updates(map[string]interface{}{
			"aff_quota": gorm.Expr("aff_quota - ?", quota),
			"quota":     gorm.Expr("quota + ?", quota),
		})

	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return errors.New("邀请额度不足！")
	}

	// 提交事务
	if err := tx.Commit().Error; err != nil {
		return err
	}

	// 事务成功后，失效用户缓存
	_ = model.InvalidateUserCache(userID)

	return nil
}

// CommissionAmountToQuota converts the amount entered in the billing currency
// to the database quota unit. The conversion is deliberately server-side so a
// changed QuotaPerUnit cannot make the client transfer too much or too little.
func CommissionAmountToQuota(amount float64) (int, error) {
	if math.IsNaN(amount) || math.IsInf(amount, 0) || amount <= 0 || common.QuotaPerUnit <= 0 {
		return 0, errors.New("转移金额必须大于 0")
	}
	quota, err := common.QuotaFromDecimalStrict(
		decimal.NewFromFloat(amount).Mul(decimal.NewFromFloat(common.QuotaPerUnit)),
	)
	if err != nil || quota < int(common.QuotaPerUnit) {
		return 0, errors.New("转移金额不能低于一个额度单位")
	}
	return quota, nil
}

func (s *CommissionService) TransferAffAmountToQuota(userID int, amount float64) error {
	quota, err := CommissionAmountToQuota(amount)
	if err != nil {
		return err
	}
	return s.TransferAffQuotaToQuota(userID, quota)
}
