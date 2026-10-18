# 🚀 零消耗渠道健康检查 - 快速参考

## 💡 一句话总结
通过调用 `/v1/models` 端点测试渠道，**零 token 消耗**，响应时间仍然会显示在状态条上！

---

## ⚡ 快速启用（3 步）

### 方法 1：环境变量（立即可用）

```bash
# 1. 设置环境变量
export USE_LIGHTWEIGHT_CHANNEL_TEST=true
export CHANNEL_TEST_ENABLED=true
export CHANNEL_TEST_FREQUENCY=5

# 2. 重启服务
systemctl restart new-api

# 3. 验证
tail -f logs/new-api.log | grep "lightweight"
```

### 方法 2：管理后台（需要前端）

```
设置 → 请求策略 → 渠道健康
  ☑ Scheduled channel tests
  ☑ Use lightweight test (zero token cost)
  间隔: 5 分钟
  → 保存
```

---

## 📊 效果对比

| 项目 | 传统 | 轻量级 ⭐ |
|------|------|----------|
| **Token 消耗** | 20-50/次 | **0** |
| **100 渠道/小时** | 18,000 | **0** |
| **响应速度** | 500-5000ms | <100ms |
| **检测** | 完整 | 基础（够用）|

---

## ✅ 能检测什么

| 检测项 | 轻量级 | 传统 |
|--------|--------|------|
| 网络连通性 | ✅ | ✅ |
| API Key 有效 | ✅ | ✅ |
| 服务在线 | ✅ | ✅ |
| 响应时间 | ✅ | ✅ |
| 配额用尽 | ❌ | ✅ |
| 速率限制 | ❌ | ✅ |
| 推理能力 | ❌ | ✅ |

---

## 🎯 推荐配置

### 大规模部署（50+ 渠道）
```yaml
USE_LIGHTWEIGHT_CHANNEL_TEST=true
CHANNEL_TEST_FREQUENCY=5  # 零成本，可设更短
```

### 小规模部署（<20 渠道）
```yaml
USE_LIGHTWEIGHT_CHANNEL_TEST=false
CHANNEL_TEST_FREQUENCY=10
```

---

## 📁 文件位置

| 文件 | 说明 |
|------|------|
| `controller/channel-test-lightweight.go` | 轻量级测试实现 |
| `setting/operation_setting/monitor_setting.go` | 配置定义 |
| `controller/channel-test.go` | 集成逻辑 |

---

## 🔍 验证方法

### 1. 检查日志
```bash
tail -f logs/new-api.log | grep "channel_test"
```

### 2. 查看数据库
```sql
SELECT id, name, response_time, 
       FROM_UNIXTIME(test_time) as last_test
FROM channels 
ORDER BY test_time DESC 
LIMIT 10;
```

### 3. 查看前端
打开**模型广场**，查看状态条是否显示：
- 🟢 ≤500ms 优秀
- 🟢 ≤1000ms 良好  
- 🟡 ≤2000ms 一般
- 🔴 ≤5000ms 较差

---

## ⚠️ 注意事项

1. **默认关闭**：向后兼容，需手动启用
2. **API 兼容性**：99% 的 OpenAI 兼容 API 都支持
3. **无法深度验证**：不能检测配额和速率限制
4. **自动禁用**：仍然生效，基于响应时间和基础错误

---

## 🐛 故障排除

### 问题：某些渠道总是失败

**原因：** API 不支持 `/v1/models` 端点

**解决：**
```bash
# 手动测试端点
curl -H "Authorization: Bearer YOUR_KEY" \
     https://api.example.com/v1/models

# 如果返回 404，对该渠道关闭 Auto Ban
# 或者切换回传统测试
```

### 问题：没看到效果

**检查：**
```bash
# 1. 环境变量是否生效
echo $USE_LIGHTWEIGHT_CHANNEL_TEST

# 2. 定期测试是否启用
echo $CHANNEL_TEST_ENABLED

# 3. 查看最新日志
tail -100 logs/new-api.log | grep -i test
```

---

## 📚 完整文档

| 文档 | 链接 |
|------|------|
| **实现总结** | [IMPLEMENTATION_SUMMARY.md](./IMPLEMENTATION_SUMMARY.md) |
| **使用指南** | [LIGHTWEIGHT_TEST_USAGE.md](./LIGHTWEIGHT_TEST_USAGE.md) |
| **技术方案** | [ZERO_COST_HEALTH_CHECK.md](./ZERO_COST_HEALTH_CHECK.md) |
| **前端开发** | [FRONTEND_IMPLEMENTATION_GUIDE.md](./FRONTEND_IMPLEMENTATION_GUIDE.md) |

---

## 🎉 立即体验

**1 分钟快速测试：**

```bash
# 临时启用（不重启服务）
export USE_LIGHTWEIGHT_CHANNEL_TEST=true

# 手动触发一次测试
curl -X POST http://localhost:3000/api/channel/test_all \
     -H "Authorization: Bearer YOUR_ADMIN_TOKEN"

# 查看结果
# 打开模型广场，查看状态条更新
```

---

**零成本实时监控，现在就启用！** 🚀
