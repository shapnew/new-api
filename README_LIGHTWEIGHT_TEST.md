# ⚡ 轻量级渠道测试 - 快速使用指南

## 🎯 一句话说明

**零 token 消耗的渠道健康检查** - 使用 `/v1/models` 端点代替真实 API 调用，**成本降低 100%，速度提升 10-100 倍**。

---

## 🚀 立即启用（2种方法）

### 方法 1️⃣: 环境变量（30秒启用）

```bash
# 添加环境变量
export USE_LIGHTWEIGHT_CHANNEL_TEST=true
export CHANNEL_TEST_ENABLED=true
export CHANNEL_TEST_FREQUENCY=5

# 重启服务
systemctl restart new-api

# 验证（可选）
tail -f logs/new-api.log | grep "Lightweight"
```

### 方法 2️⃣: 管理后台（推荐）

1. 登录管理后台
2. **设置 → 请求策略 → 渠道健康**
3. ✅ 启用 `Scheduled channel tests`
4. ✅ 启用 `Use lightweight test (zero token cost)`
5. 设置间隔：**5 分钟**
6. 💾 **保存**

完成！🎉

---

## 📊 效果对比

**假设：100 个渠道，每 10 分钟测试**

| 项目 | 传统测试 | 轻量级测试 | 节省 |
|------|---------|-----------|------|
| Token/小时 | 18,000 | **0** | **100%** |
| Token/月 | 13,000,000 | **0** | **100%** |
| 成本/月 | $2.00 | **$0.00** | **100%** |
| 测试速度 | 500-5000ms | **50-100ms** | **10-100x** |
| 推荐间隔 | 10 分钟 | **2-5 分钟** | **2-5x** |

---

## ✅ 能检测什么？

### 轻量级测试 ✓

- 🌐 **网络连通性** - 渠道是否在线
- 🔑 **API Key 有效性** - 密钥是否正确
- ⚡ **响应时间** - 网络延迟和性能
- 🟢 **服务状态** - API 是否可用

### 轻量级测试 ✗

- ❌ **配额用尽** - 无法检测余额耗尽
- ❌ **速率限制** - 无法检测调用频率限制
- ❌ **推理能力** - 无法检测模型实际工作状态

**结论：** 日常监控**完全够用**！需要深度验证时可以关闭轻量级测试。

---

## 🎨 前端界面预览

```
┌────────────────────────────────────────┐
│ 渠道健康 (Channel Health)              │
├────────────────────────────────────────┤
│                                        │
│ ☑ 定期渠道测试                          │
│   Scheduled channel tests              │
│                                        │
│ ☑ 使用轻量级测试（零 token 消耗）        │
│   Use lightweight test (zero cost)     │
│                                        │
│ 测试间隔: [5] 分钟                      │
│ 💡 轻量级测试零成本，可设置更短间隔      │
│                                        │
│ ┌──────────────────────────────────┐  │
│ │ ℹ️  轻量级测试模式                │  │
│ │ ✓ 零 token 消耗                  │  │
│ │ ✓ 响应快速 (<100ms)              │  │
│ │ ✓ 检测：连通性、Key、响应时间     │  │
│ │ ✗ 无法检测：配额、速率限制        │  │
│ └──────────────────────────────────┘  │
│                                        │
│              [保存]                     │
└────────────────────────────────────────┘
```

---

## 🎯 推荐配置

### 大规模部署 (50+ 渠道) ⭐⭐⭐

```
☑ 定期渠道测试
☑ 使用轻量级测试
间隔: 5 分钟
模式: 检查所有渠道
```
**效果：** 零成本 + 实时监控

### 成本敏感 💰

```
☑ 定期渠道测试
☑ 使用轻量级测试
间隔: 2 分钟  ← 零成本，可以很频繁！
模式: 检查所有渠道
```
**效果：** 完全免费 + 超快响应

### 需要深度验证 🔍

```
☑ 定期渠道测试
☐ 使用轻量级测试  ← 关闭
间隔: 10 分钟
模式: 检查所有渠道
```
**效果：** 完整验证（包括配额和速率限制）

---

## 🔍 验证是否生效

### 1. 检查日志

```bash
tail -f logs/new-api.log | grep -i "lightweight"

# 应该看到：
# [INFO] Lightweight test for channel 123: GET /v1/models
# [INFO] Channel 123 response time: 85ms
```

### 2. 查看前端

- 打开**模型广场**
- 查看渠道的 **Response** 列
- 应该显示响应时间（如：🟢 85ms）

### 3. 确认零消耗

```bash
# 如果启用轻量级测试，应该看不到 chat/completions 调用
grep "chat/completions" logs/new-api.log | grep "test" | wc -l
# 输出应该是 0
```

---

## 🔄 切换测试方式

### 切换到传统测试

**方法 1：环境变量**
```bash
export USE_LIGHTWEIGHT_CHANNEL_TEST=false
systemctl restart new-api
```

**方法 2：管理后台**
- 关闭 `Use lightweight test` 开关
- 保存

### 切换回轻量级测试

**方法 1：环境变量**
```bash
export USE_LIGHTWEIGHT_CHANNEL_TEST=true
systemctl restart new-api
```

**方法 2：管理后台**
- 启用 `Use lightweight test` 开关
- 保存

---

## 🐛 故障排除

### 问题：开关不显示

**解决：**
```bash
# 清除浏览器缓存
Ctrl+Shift+R (Windows/Linux)
Cmd+Shift+R (Mac)

# 检查前端版本
ls -la web/dist/
```

### 问题：轻量级测试不工作

**解决：**
```bash
# 1. 检查配置
mysql -u root -p new_api -e \
  "SELECT option_value FROM options WHERE option_key = 'monitor_setting'"

# 2. 检查环境变量
systemctl show new-api | grep USE_LIGHTWEIGHT

# 3. 手动触发测试
curl -X POST http://localhost:3000/api/channel/test_all \
  -H "Authorization: Bearer YOUR_TOKEN"
```

### 问题：响应时间不更新

**解决：**
```bash
# 1. 确认定时测试已启用
# 2. 检查日志是否有测试记录
tail -f logs/new-api.log | grep "test"

# 3. 检查数据库
mysql -u root -p new_api -e \
  "SELECT id, name, response_time, tested_time FROM channels LIMIT 5"
```

---

## 📚 详细文档

| 文档 | 用途 |
|------|------|
| [FEATURE_SUMMARY.md](./FEATURE_SUMMARY.md) | 📖 完整功能说明 |
| [QUICK_REFERENCE.md](./QUICK_REFERENCE.md) | ⚡ 快速参考卡片 |
| [DEPLOYMENT_CHECKLIST.md](./DEPLOYMENT_CHECKLIST.md) | ✅ 部署检查清单 |
| [LIGHTWEIGHT_TEST_USAGE.md](./LIGHTWEIGHT_TEST_USAGE.md) | 📘 详细使用指南 |

---

## 💡 提示

1. **零成本 = 可以更频繁测试**
   - 传统测试：10 分钟（因为有成本）
   - 轻量级测试：2-5 分钟（零成本！）

2. **99% 的场景轻量级就够了**
   - 日常监控：轻量级测试
   - 需要深度验证：临时关闭轻量级

3. **可以随时切换**
   - 轻量级 ↔ 传统测试
   - 一个开关即可

4. **所有现有功能保持不变**
   - 向后兼容
   - 默认关闭
   - 不影响现有部署

---

## ✨ 享受零成本监控！

**有问题？查看详细文档或检查日志！** 🎊

---

**快速链接：**
- 📖 [完整功能说明](./FEATURE_SUMMARY.md)
- ⚡ [快速参考](./QUICK_REFERENCE.md)
- ✅ [部署清单](./DEPLOYMENT_CHECKLIST.md)
