# PR #6539 具体修复代码

本文档包含所有需要修复的具体代码改动。

---

## 🔴 P0-1: 修复 goroutine 丢失返佣问题

### 文件 1: `model/system_task.go`

**添加新的任务类型常量**:

```go
const (
    SystemTaskStatusPending   SystemTaskStatus = "pending"
    SystemTaskStatusRunning   SystemTaskStatus = "running"
    SystemTaskStatusSucceeded SystemTaskStatus = "succeeded"
    SystemTaskStatusFailed    SystemTaskStatus = "failed"

    SystemTaskTypeLogCleanup           = "log_cleanup"
    SystemTaskTypeChannelTest          = "channel_test"
    SystemTaskTypeModelUpdate          = "model_update"
    SystemTaskTypeMidjourneyPoll       = "midjourney_poll"
    SystemTaskTypeAsyncTaskPoll        = "async_task_poll"
    SystemTaskTypeCommissionSettlement = "commission_settlement"
    SystemTaskTypeCommissionProcess    = "commission_process"  // 新增
)
```

### 文件 2: `service/commission_init.go`

**完整替换文件内容**:

```go
package service

import (
	"fmt"
	"time"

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
		payload := fmt.Sprintf(`{"user_id":%d,"log_id":%d,"model_name":"%s","quota_used":%d}`,
			userId, logId, modelName, quota)

		taskID := fmt.Sprintf("commission_%d", logId)
		task := &model.SystemTask{
			TaskID:    taskID,
			Type:      model.SystemTaskTypeCommissionProcess,
			Status:    model.SystemTaskStatusPending,
			Payload:   payload,
			CreatedAt: time.Now().Unix(),
			UpdatedAt: time.Now().Unix(),
		}

		// 创建任务（幂等：TaskID唯一索引）
		if err := model.CreateSystemTask(task); err != nil {
			// 已存在的任务会因为唯一索引冲突而报错，这是正常的
			if !common.IsUniqueConstraintError(err) {
				common.SysError(fmt.Sprintf("创建返佣任务失败: log=%d err=%v", logId, err))
			}
		}
	}
}
```

### 文件 3: `controller/system_task_handlers.go`

**添加新的处理器函数**:

在文件末尾添加：

```go
// handleCommissionProcessTask 处理返佣任务
func handleCommissionProcessTask(ctx context.Context, task *model.SystemTask) error {
	var req service.CommissionRequest
	if err := common.UnmarshalJsonStr(task.Payload, &req); err != nil {
		return fmt.Errorf("解析任务参数失败: %w", err)
	}

	commissionSvc := service.GetCommissionService()
	result, err := commissionSvc.ProcessCommission(req)
	if err != nil {
		return fmt.Errorf("返佣处理失败: %w", err)
	}

	// 保存结果
	resultJSON, _ := common.Marshal(result)
	task.Result = string(resultJSON)
	return nil
}
```

**在 `GetSystemTaskHandler` 函数中注册**:

找到 `GetSystemTaskHandler` 函数，添加新的case：

```go
func GetSystemTaskHandler(taskType string) SystemTaskHandler {
	switch taskType {
	case model.SystemTaskTypeLogCleanup:
		return handleLogCleanupTask
	case model.SystemTaskTypeChannelTest:
		return handleChannelTestTask
	case model.SystemTaskTypeModelUpdate:
		return handleModelUpdateTask
	case model.SystemTaskTypeMidjourneyPoll:
		return handleMidjourneyPollTask
	case model.SystemTaskTypeAsyncTaskPoll:
		return handleAsyncTaskPollTask
	case model.SystemTaskTypeCommissionSettlement:
		return handleCommissionSettlementTask
	case model.SystemTaskTypeCommissionProcess:  // 新增
		return handleCommissionProcessTask       // 新增
	default:
		return nil
	}
}
```

---

## 🔴 P0-2: 修复邀请链错误处理

### 文件: `service/commission.go`

**替换 `getInviterChain` 函数**:

```go
func (s *CommissionService) getInviterChain(userID int, maxLevel int) ([]int, error) {
	chain := make([]int, 0, maxLevel)
	visited := make(map[int]bool)
	currentID := userID

	for i := 0; i < maxLevel; i++ {
		if visited[currentID] {
			break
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
				currentID = user.InviterId
				continue // ✅ 邀请人不存在，继续上溯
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
```

**记得在文件顶部添加import**:

```go
import (
    "errors"  // 新增
    // ...其他imports
)
```

---

## 🟠 P1-3: 修复跨数据库兼容性

### 文件: `COMMISSION_SYSTEM_DESIGN.md`

**查找并替换 GREATEST 函数的使用**:

第350-351行，替换为：

```go
// ❌ MySQL特有
"quota":     gorm.Expr("GREATEST(0, quota - ?)", log.CommissionQuota),
"aff_quota": gorm.Expr("GREATEST(0, aff_quota - ?)", log.CommissionQuota),

// ✅ 跨数据库兼容
"quota":     gorm.Expr("CASE WHEN quota > ? THEN quota - ? ELSE 0 END", log.CommissionQuota, log.CommissionQuota),
"aff_quota": gorm.Expr("CASE WHEN aff_quota > ? THEN aff_quota - ? ELSE 0 END", log.CommissionQuota, log.CommissionQuota),
```

---

## 🟠 P1-4: 修复前端统计错误处理

### 文件: `web/src/features/commission/components/commission-stats-panel.tsx`

**替换第21-27行**:

```typescript
// ❌ 当前代码
const fetchStats = useCallback(async () => {
  setLoading(true)
  try {
    const res = await getCommissionStats(period)
    if (res.success && res.data) setStats(res.data)
  } catch { /* handled */ } finally { setLoading(false) }
}, [period])

// ✅ 修复后
const [error, setError] = useState<string | null>(null)

const fetchStats = useCallback(async () => {
  setLoading(true)
  setError(null)
  try {
    const res = await getCommissionStats(period)
    if (res.success && res.data) {
      setStats(res.data)
    } else {
      setError(res.message || t('Failed to load statistics'))
    }
  } catch (err) {
    setError(t('Failed to load statistics'))
  } finally {
    setLoading(false)
  }
}, [period, t])
```

**在渲染部分添加错误状态**:

```typescript
// 在第51行之后，loading检查之后添加
{loading ? (
  <div className='space-y-3'>{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className='h-16 rounded-lg' />)}</div>
) : error ? (
  // ✅ 新增错误状态显示
  <div className='bg-destructive/10 border-destructive/30 flex items-center justify-center rounded-lg border p-4'>
    <span className='text-destructive text-xs'>{error}</span>
  </div>
) : (
  <div className='space-y-2'>
    {/* 原有的统计显示代码 */}
  </div>
)}
```

---

## 📝 需要手动检查的项目

### 1. HappyHorse计费问题

需要找到HappyHorse相关代码并检查：

```bash
# 搜索HappyHorse相关文件
find . -name "*happyhorse*" -o -name "*happy_horse*" | grep -v ".git"

# 或搜索代码中的引用
grep -r "happyhorse\|happy_horse" --include="*.go" --exclude-dir=".git"
```

**检查点**:
- 发送给上游的 `duration` 和 `resolution` 参数
- 计费时使用的参数
- 确保两者一致

### 2. 配置项命名统一

需要检查并统一所有文档中的配置项名称：

```bash
# 搜索所有提到返佣配置的地方
grep -r "commission.*enabled\|CommissionEnabled" --include="*.md" --include="*.go"
```

**统一为**:
- 代码中: `common.CommissionEnabled` (Go变量)
- 配置文件: `CommissionEnabled` (JSON key)
- 文档中: 与实际代码保持一致

### 3. 测试清单

更新PR描述，明确标注测试状态：

```markdown
## 测试清单

- [ ] 单元测试：邀请链查询
- [ ] 单元测试：限额检查
- [ ] 集成测试：完整返佣流程
- [ ] 压力测试：并发返佣
- [ ] 数据库兼容性：MySQL/SQLite/PostgreSQL
- [ ] 故障恢复：进程崩溃后任务恢复

**当前状态**: Beta - 核心功能已实现，测试进行中
```

---

## 🔧 验证步骤

### 1. 编译检查

```bash
go build -o new-api .
```

### 2. 运行测试

```bash
go test ./service -v -run Commission
```

### 3. 数据库迁移

确保新增的 SystemTask 类型常量不需要迁移（它只是常量）

### 4. 前端构建

```bash
cd web
npm run build
```

---

## 📊 预期改进

| 问题 | 修复前 | 修复后 |
|------|--------|--------|
| 进程崩溃丢失返佣 | ❌ 永久丢失 | ✅ 重启后自动恢复 |
| 数据库临时错误 | ❌ 返佣丢失 | ✅ 自动重试 |
| 邀请链查询失败 | ❌ 少发返佣 | ✅ 事务回滚，保证完整性 |
| SQLite兼容性 | ❌ GREATEST函数报错 | ✅ 使用CASE WHEN |
| 前端错误 | ❌ 显示0或旧数据 | ✅ 显示错误提示 |

