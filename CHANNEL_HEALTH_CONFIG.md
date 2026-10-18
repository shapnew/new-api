# 渠道健康检查配置指南

## 方案1：通过管理后台启用（推荐）

### 配置路径
```
管理后台 → 设置 → 请求策略 → 渠道健康
```

### 关键配置项

| 配置项 | 字段名 | 推荐值 | 说明 |
|--------|--------|--------|------|
| **启用定期测试** | `auto_test_channel_enabled` | `true` | 开启后台自动检查 |
| **测试间隔** | `auto_test_channel_minutes` | `10` 分钟 | 每10分钟检查一次 |
| **测试模式** | `channel_test_mode` | `scheduled_all` | 检查所有渠道 |
| **并发数** | `channel_test_concurrency` | `4-8` | 同时测试的渠道数 |

### 测试模式详解

#### 1. scheduled_all（主动检查所有渠道）⭐ 推荐
- ✅ 检查所有启用的渠道（除手动禁用的）
- ✅ 持续更新 response_time
- ✅ 模型广场状态条实时显示
- ⚠️ 资源消耗：中等

#### 2. auto_ban_only（仅检查自动禁用启用的渠道）
- ✅ 只检查开启 "Auto Ban" 的渠道
- ✅ 节省资源
- ⚠️ 未开启 Auto Ban 的渠道不会被检查

#### 3. passive_recovery（仅恢复模式）
- ✅ 只检查被自动禁用的渠道
- ✅ 资源消耗最低
- ⚠️ 正常渠道不会被检查，状态条可能显示"未测试"

---

## 方案2：通过环境变量配置

如果你更喜欢通过环境变量控制，可以在启动时设置：

```bash
# 启用自动测试
export CHANNEL_TEST_ENABLED=true

# 测试间隔（分钟）
export CHANNEL_TEST_FREQUENCY=10

# 或者使用旧版配置（等价）
export CHANNEL_TEST_FREQUENCY=10  # 这会自动启用测试
```

### 完整环境变量列表

```bash
# 基础配置
CHANNEL_TEST_ENABLED=true           # 启用/禁用自动测试
CHANNEL_TEST_FREQUENCY=10           # 测试间隔（分钟）

# 注意：测试模式和并发数只能通过管理后台配置
# 默认值：
# - 模式: scheduled_all
# - 并发: 1
```

---

## 前端状态条显示逻辑

### 响应时间阈值

| 响应时间 | 状态 | 颜色 | 标签 |
|---------|------|------|------|
| ≤ 500ms | 优秀 | 🟢 绿色 | Excellent |
| ≤ 1000ms | 良好 | 🟢 绿色 | Good |
| ≤ 2000ms | 一般 | 🟡 黄色 | Fair |
| ≤ 5000ms | 较差 | 🔴 红色 | Poor |
| > 5000ms | 很差 | 🔴 红色 | Very Poor |
| = 0ms | 未测试 | ⚪ 灰色 | Not tested |

### 状态更新机制

1. **真实调用更新**：每次用户实际调用模型时更新
2. **定期检查更新**：启用自动测试后，按设定间隔更新
3. **手动测试更新**：在渠道管理页面点击"测试"按钮

---

## 系统架构

### 后端实现

```
controller/system_task_handlers.go
├── channelTestHandler          # 定时任务处理器
│   ├── Enabled()              # 检查是否启用
│   ├── Interval()             # 获取测试间隔
│   └── Run()                  # 执行测试逻辑
│
controller/channel-test.go
├── testChannel()              # 单个渠道测试
├── performChannelTests()      # 批量并发测试
├── selectChannelsForAutomaticTest()  # 根据模式筛选渠道
└── runChannelTestTask()       # 运行一次完整测试周期
```

### 数据库字段

```sql
-- channels表
response_time INT           -- 响应时间（毫秒），0表示未测试
test_time     BIGINT        -- 最后测试时间（Unix时间戳）
status        INT           -- 渠道状态（1=启用, 2=手动禁用, 3=自动禁用）
```

### 前端组件

```typescript
// 状态条渲染逻辑
web/src/features/channels/lib/channel-utils.ts
└── getResponseTimeConfig()    // 根据 response_time 返回颜色和标签

web/src/features/channels/components/channels-columns.tsx
└── response_time 列           // 表格中的响应时间列

web/src/features/channels/constants.ts
├── RESPONSE_TIME_THRESHOLDS   // 阈值定义
└── RESPONSE_TIME_CONFIG       // 状态配置
```

---

## 推荐配置

### 生产环境（大量渠道）

```yaml
启用定期测试: true
测试间隔: 15 分钟          # 避免频繁测试
测试模式: auto_ban_only    # 只测试关键渠道
并发数: 8                  # 加快测试速度
```

### 开发/小规模环境

```yaml
启用定期测试: true
测试间隔: 5 分钟           # 快速反馈
测试模式: scheduled_all    # 测试所有渠道
并发数: 4                  # 标准并发
```

### 资源受限环境

```yaml
启用定期测试: true
测试间隔: 30 分钟          # 降低频率
测试模式: passive_recovery # 仅恢复故障渠道
并发数: 2                  # 最小并发
```

---

## 常见问题

### Q1: 状态条一直显示"未测试"？
**A:** 检查以下配置：
1. 确认 `auto_test_channel_enabled` 已启用
2. 确认测试模式为 `scheduled_all` 或 `auto_ban_only`
3. 查看系统日志确认定时任务是否运行

### Q2: 测试会消耗大量API配额吗？
**A:** 每次测试只发送一个最小请求（通常是一个简单的聊天请求），配额消耗极小。
- 10个渠道 × 每小时6次 = 60次测试/小时
- 每次测试约消耗 100-500 tokens
- 每小时总消耗：6,000-30,000 tokens

### Q3: 可以只测试特定渠道吗？
**A:** 可以通过以下方式：
1. 使用 `auto_ban_only` 模式 + 为特定渠道开启 "Auto Ban"
2. 将不需要测试的渠道设为"手动禁用"（测试会跳过）
3. 使用渠道的 `tag` 字段配合自定义筛选（需要代码修改）

### Q4: 测试失败会自动禁用渠道吗？
**A:** 取决于配置：
- 需要同时满足：
  1. 全局开启 `AutomaticDisableChannelEnabled`
  2. 渠道开启 `auto_ban` 选项
  3. 响应时间超过 `ChannelDisableThreshold`
- 否则只更新状态，不会禁用渠道

### Q5: 如何手动触发一次测试？
**A:** 两种方式：
1. **单个渠道**：渠道管理页面 → 操作 → 测试
2. **所有渠道**：渠道管理页面 → 右上角 → 测试所有渠道

---

## 监控和调试

### 查看测试日志

```bash
# 查看系统任务日志
grep "testing channel" logs/new-api.log

# 查看定时任务执行
grep "channel_test" logs/new-api.log
```

### 数据库查询

```sql
-- 查看所有渠道的响应时间
SELECT id, name, response_time, test_time, status
FROM channels
ORDER BY response_time DESC;

-- 查看最近测试时间
SELECT 
  id, 
  name, 
  response_time,
  datetime(test_time, 'unixepoch') as last_test
FROM channels
WHERE test_time > 0
ORDER BY test_time DESC
LIMIT 20;

-- 统计状态分布
SELECT 
  CASE 
    WHEN response_time = 0 THEN 'Not tested'
    WHEN response_time <= 500 THEN 'Excellent'
    WHEN response_time <= 1000 THEN 'Good'
    WHEN response_time <= 2000 THEN 'Fair'
    WHEN response_time <= 5000 THEN 'Poor'
    ELSE 'Very Poor'
  END as status,
  COUNT(*) as count
FROM channels
GROUP BY status;
```

---

## 总结

### ✅ 现有功能（无需修改）
- 后台定期健康检查系统
- 响应时间记录和显示
- 前端状态条自动渲染
- 多种测试模式
- 并发控制

### 🎯 你需要做的
1. **登录管理后台**
2. **进入：设置 → 请求策略 → 渠道健康**
3. **开启"Scheduled channel tests"**
4. **设置测试间隔为 10 分钟**
5. **选择测试模式：Actively check all channels**
6. **保存配置**

完成后，所有渠道的状态条会每10分钟自动更新！🎉
