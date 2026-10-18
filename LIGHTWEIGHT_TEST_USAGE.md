# 🎯 轻量级渠道健康检查使用指南

## 概述

新增了**零 token 消耗**的轻量级渠道健康检查功能！通过检查 `/v1/models` 端点来验证渠道可用性，而不是发送真实的 API 调用。

---

## ✨ 功能特点

### 传统测试方式
- ✅ 发送真实 API 调用（chat/embedding/image 等）
- ✅ 能检测所有问题（配额、速率限制、推理能力）
- ❌ 每次测试消耗 **20-50 tokens**
- ❌ 成本高（100 渠道 × 每小时 6 次 = 18,000 tokens/小时）

### 轻量级测试方式 ⭐ **新功能**
- ✅ 仅调用 `/v1/models` 端点
- ✅ **零 token 消耗**
- ✅ 能检测：网络连通性、API Key 有效性、服务可用性、响应时间
- ✅ 快速（通常 <100ms）
- ⚠️ 无法检测：配额用尽、速率限制、实际推理能力

---

## 🚀 启用方法

### **方法 1：通过管理后台（推荐）**

1. **登录管理后台**

2. **进入设置页面**：
   ```
   设置 → 请求策略 (Request Policies) → 渠道健康 (Channel Health)
   ```

3. **启用轻量级测试**：
   - ✅ 开启 **"Scheduled channel tests"** （定期渠道测试）
   - ✅ 开启 **"Use lightweight test (zero token cost)"** （使用轻量级测试）
   - 设置 **测试间隔**：`5` 分钟（推荐，因为零成本）
   - 选择 **测试模式**：`Actively check all channels`

4. **保存配置**

### **方法 2：通过环境变量**

在启动命令中添加：

```bash
# 启用轻量级测试
USE_LIGHTWEIGHT_CHANNEL_TEST=true

# 完整启动命令示例
export CHANNEL_TEST_ENABLED=true
export CHANNEL_TEST_FREQUENCY=5
export USE_LIGHTWEIGHT_CHANNEL_TEST=true
./new-api
```

或在 Docker 中：

```yaml
# docker-compose.yml
services:
  new-api:
    environment:
      - CHANNEL_TEST_ENABLED=true
      - CHANNEL_TEST_FREQUENCY=5
      - USE_LIGHTWEIGHT_CHANNEL_TEST=true
```

---

## 📊 成本对比

假设有 **100 个渠道**：

| 测试方式 | 测试间隔 | Token 消耗/小时 | 成本节省 | 推荐场景 |
|---------|---------|----------------|---------|---------|
| **传统测试** | 10 分钟 | 18,000 tokens | - | 需要深度验证 |
| **轻量级测试** | 5 分钟 | **0 tokens** | **100%** ⭐ | 日常监控 |
| **轻量级测试** | 2 分钟 | **0 tokens** | **100%** ⭐ | 实时监控 |

---

## 🎯 使用建议

### **场景 1：大量渠道，成本敏感**

**推荐配置：纯轻量级测试**

```yaml
测试方式: 轻量级测试
测试间隔: 5 分钟
测试模式: Actively check all channels
成本: 0 tokens
```

**适用于：**
- 渠道数量 > 50
- 需要严格控制成本
- 主要关注渠道可用性和响应时间

### **场景 2：小规模部署，需要准确性**

**推荐配置：传统测试**

```yaml
测试方式: 传统测试（关闭轻量级）
测试间隔: 10 分钟
测试模式: Actively check all channels
成本: 约 1,800 tokens/小时（20 个渠道）
```

**适用于：**
- 渠道数量 < 20
- 需要检测配额和速率限制
- 成本不是主要考虑因素

### **场景 3：实时监控**

**推荐配置：高频轻量级测试**

```yaml
测试方式: 轻量级测试
测试间隔: 2 分钟
测试模式: Actively check all channels
成本: 0 tokens
```

**适用于：**
- 需要快速发现故障
- 高可用性要求
- 零成本实时监控

---

## 🔍 工作原理

### 轻量级测试流程

```
1. 构建请求
   ↓
   GET {base_url}/v1/models
   Authorization: Bearer {api_key}

2. 检查响应
   ↓
   - 状态码 200？
   - JSON 格式正确？
   - 包含 models 数据？
   
3. 记录结果
   ↓
   - 响应时间 → response_time 字段
   - 测试时间 → test_time 字段
   - 成功/失败 → 影响渠道状态

4. 前端显示
   ↓
   根据 response_time 显示状态条
   🟢 ≤500ms   优秀
   🟢 ≤1000ms  良好
   🟡 ≤2000ms  一般
   🔴 ≤5000ms  较差
   ⚪ =0ms     未测试
```

### 兼容的 API 提供商

大部分 OpenAI 兼容的 API 都支持 `/v1/models` 端点：

✅ **完全兼容：**
- OpenAI
- Azure OpenAI
- Claude (Anthropic)
- 通义千问
- 文心一言
- 智谱 AI
- Minimax
- 月之暗面 (Moonshot)
- DeepSeek
- 零一万物
- 百川智能
- 大部分 OpenAI 代理服务

⚠️ **可能不兼容：**
- 某些自定义 API（没有实现 `/v1/models`）
- 仅支持特定端点的 API

---

## 🛠️ 技术细节

### 代码实现

#### 1. 配置结构
```go
// setting/operation_setting/monitor_setting.go
type MonitorSetting struct {
    AutoTestChannelEnabled bool    `json:"auto_test_channel_enabled"`
    AutoTestChannelMinutes float64 `json:"auto_test_channel_minutes"`
    ChannelTestMode        string  `json:"channel_test_mode"`
    ChannelTestConcurrency int     `json:"channel_test_concurrency"`
    UseLightweightTest     bool    `json:"use_lightweight_test"` // 新增
}
```

#### 2. 轻量级测试函数
```go
// controller/channel-test-lightweight.go
func TestChannelLightweight(ctx context.Context, channel *model.Channel) (int64, error) {
    // 发送 GET /v1/models 请求
    // 返回响应时间（毫秒）和错误
}
```

#### 3. 健康检查逻辑
```go
// controller/channel-test.go
func testChannelForHealthCheck(...) channelTestSummary {
    if operation_setting.GetMonitorSetting().UseLightweightTest {
        // 使用轻量级测试
        milliseconds, testErr = TestChannelLightweight(ctx, channel)
    } else {
        // 使用传统测试
        result = testChannel(ctx, channel, ...)
    }
}
```

### 环境变量

| 变量名 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `USE_LIGHTWEIGHT_CHANNEL_TEST` | bool | `false` | 启用轻量级测试 |
| `CHANNEL_TEST_ENABLED` | bool | `false` | 启用定期测试 |
| `CHANNEL_TEST_FREQUENCY` | int | `10` | 测试间隔（分钟）|

---

## 📈 监控和验证

### 1. 检查状态条

在前端**模型广场**或**渠道列表**查看：

- 🟢 **绿色** - 响应时间良好（≤1000ms）
- 🟡 **黄色** - 响应时间一般（≤2000ms）
- 🔴 **红色** - 响应时间较差（≤5000ms）
- ⚪ **灰色** - 未测试

### 2. 查看测试日志

```bash
# 查看系统任务执行日志
tail -f logs/new-api.log | grep "channel_test"
```

### 3. 数据库验证

```sql
-- 查看最近测试的渠道
SELECT 
    id, 
    name, 
    response_time, 
    FROM_UNIXTIME(test_time) as last_test_time,
    status
FROM channels
WHERE test_time > UNIX_TIMESTAMP(NOW() - INTERVAL 1 HOUR)
ORDER BY test_time DESC;
```

---

## ❓ 常见问题

### Q1: 轻量级测试会漏检哪些问题？

**A:** 轻量级测试无法检测：
- ❌ 配额用尽（quota exhausted）
- ❌ 速率限制（rate limit）
- ❌ 实际推理能力故障

但能检测：
- ✅ 网络连通性
- ✅ API Key 有效性
- ✅ 服务是否在线
- ✅ 响应时间

### Q2: 什么时候应该用传统测试？

**A:** 以下场景建议使用传统测试：
- 渠道数量较少（<20）
- 需要检测配额状态
- 成本不是主要考虑因素
- 需要验证实际推理能力

### Q3: 可以混合使用吗？

**A:** 目前不支持自动混合模式，但你可以：
1. 日常使用轻量级测试（每 5 分钟）
2. 定期手动触发传统测试（每天一次）

### Q4: 轻量级测试失败怎么办？

**A:** 轻量级测试失败时：
- 渠道的 `response_time` 会设置为 `0`
- 如果启用了 Auto Ban，会自动禁用渠道
- 建议手动使用传统测试验证

### Q5: 所有 API 都支持 `/v1/models` 吗？

**A:** 大部分 OpenAI 兼容的 API 都支持，但少数自定义 API 可能不支持。如果某个渠道的轻量级测试总是失败，请：
1. 手动访问 `{base_url}/v1/models` 确认端点是否存在
2. 如果不存在，对该渠道关闭 Auto Ban
3. 或者切换回传统测试方式

### Q6: 响应时间准确吗？

**A:** 
- 轻量级测试测量的是 `/v1/models` 端点的响应时间
- 通常比实际推理请求快 10-100 倍
- 但足以反映：
  - 网络延迟
  - 服务响应速度
  - 相对性能差异

### Q7: 可以调整测试间隔吗？

**A:** 可以！轻量级测试零成本，建议：
- **实时监控**：2 分钟
- **常规监控**：5 分钟（推荐）
- **低频监控**：10 分钟

---

## 🔄 未来改进计划

### 混合模式（计划中）

```yaml
轻量级测试: 每 5 分钟
  ↓ 检测基础可用性
  
深度测试: 每 60 分钟 或 连续失败 3 次
  ↓ 验证配额和推理能力
  
成本节省: 92%
```

实现后可以做到：
- ✅ 实时监控（轻量级）
- ✅ 定期深度验证（传统测试）
- ✅ 最佳成本效益比

---

## 📝 总结

### ✅ 推荐做法

**大规模部署（50+ 渠道）：**
```yaml
use_lightweight_test: true
test_interval: 5 分钟
test_mode: scheduled_all
成本: 0 tokens ⭐
```

**小规模部署（<20 渠道）：**
```yaml
use_lightweight_test: false
test_interval: 10 分钟
test_mode: scheduled_all
成本: 约 3,600 tokens/小时
```

### 🎯 立即启用

1. 登录管理后台
2. 设置 → 请求策略 → 渠道健康
3. ✅ 开启 "Use lightweight test"
4. 设置间隔为 5 分钟
5. 保存并享受零成本监控！

---

## 📚 相关文档

- [完整技术方案](./ZERO_COST_HEALTH_CHECK.md)
- [渠道配置指南](./CHANNEL_HEALTH_CONFIG.md)

---

**现在就启用轻量级测试，让你的渠道健康检查零成本运行！** 🚀
