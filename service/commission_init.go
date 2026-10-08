package service

import (
	"fmt"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
)

// 全局唯一实例（guard 的内存态依赖单例）
var commissionSvc = NewCommissionService()

// GetCommissionService 获取全局返佣服务实例
func GetCommissionService() *CommissionService {
	return commissionSvc
}

// InitCommission 注册消费→返佣挂钩,在 main.go 启动时调用一次
func InitCommission() {
	model.OnConsumeLogRecorded = func(logId int64, userId int, modelName string, quota int) {
		if !common.CommissionEnabled || quota <= 0 {
			return
		}

		// ✅ 使用SystemTask代替goroutine，持久化任务
		payload := map[string]interface{}{
			"user_id":    userId,
			"log_id":     logId,
			"model_name": modelName,
			"quota_used": quota,
		}

		// 创建任务（幂等：TaskID唯一索引，由CreateSystemTask自动生成）
		if _, err := model.CreateSystemTask(model.SystemTaskTypeCommissionProcess, payload, nil); err != nil {
			// 已存在的任务会因为唯一索引冲突而报错，这是正常的
			if !common.IsUniqueConstraintError(err) {
				common.SysError(fmt.Sprintf("创建返佣任务失败: log=%d err=%v", logId, err))
			}
		}
	}
}
