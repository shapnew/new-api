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

		// 使用队列型 SystemTask 持久化每笔消费返佣任务（active_key 为 NULL，支持并发入队）
		payload := CommissionRequest{
			UserID:    userId,
			LogID:     logId,
			ModelName: modelName,
			QuotaUsed: quota,
		}

		if _, err := EnqueueQueuedSystemTask(model.SystemTaskTypeCommissionProcess, payload); err != nil {
			common.SysError(fmt.Sprintf("创建返佣任务失败: log=%d err=%v", logId, err))
		}
	}
}
