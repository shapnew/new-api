# 轻量级测试开关不显示问题排查

## 问题：线上部署看不到"轻量级测试"开关

### ✅ 已确认：代码已完整实现

**前端代码**:
- `web/src/features/system-settings/request-policies/channel-health-section.tsx:361-381`
- 开关已实现，UI 已完整
- 国际化文本已配置

**UI 位置**:
- 路径：系统设置 → 请求策略 → 渠道健康检查
- 显示条件：**"定时渠道测试"开关必须先开启**
- 开关标签：**"使用轻量级测试（零 token 消耗）"**

---

## 🔍 可能的原因

### 1. 前端未重新构建（最可能）
你的线上部署可能还在用旧的前端构建，没有包含这个新功能。

**解决方法**:
```bash
cd web
npm run build
# 或
pnpm build
```

然后重启服务。

### 2. 浏览器缓存
浏览器可能缓存了旧的 JS 文件。

**解决方法**:
- 硬刷新：Ctrl+Shift+R (Windows) 或 Cmd+Shift+R (Mac)
- 或清空浏览器缓存

### 3. "定时渠道测试"开关未开启
轻量级测试开关**只在"定时渠道测试"开启时才显示**。

**检查步骤**:
1. 进入：系统设置 → 请求策略 → 渠道健康检查
2. 找到 **"Scheduled channel tests"** / **"定时渠道测试"**
3. 确保这个开关是**开启**状态
4. 然后下面才会显示 **"使用轻量级测试（零 token 消耗）"** 开关

### 4. 前端版本不匹配
如果前端是独立部署的，可能版本不一致。

**检查方法**:
```bash
# 查看前端构建日期
ls -la web/build/ | head
```

---

## 🎯 快速验证步骤

### 步骤 1: 检查源码
```bash
grep -n "use_lightweight_test" web/src/features/system-settings/request-policies/channel-health-section.tsx
```
应该看到第 361-381 行有这个字段。

### 步骤 2: 重新构建前端
```bash
cd web
npm run build
# 或使用你的构建命令
```

### 步骤 3: 重启服务
```bash
# 停止旧服务
pkill -f new-api

# 启动新服务
./new-api
```

### 步骤 4: 浏览器硬刷新
按 `Ctrl+Shift+R` 清除缓存并刷新

### 步骤 5: 检查 UI
1. 登录管理面板
2. 系统设置 → 请求策略
3. 找到 "渠道健康检查" 区域
4. **先开启 "定时渠道测试"** ⭐ 重要！
5. 然后下面应该会显示 "使用轻量级测试（零 token 消耗）"

---

## 📸 UI 预期效果

应该看到这样的界面：

```
[ ] 渠道健康检查
    [✓] 定时渠道测试
        Run background checks using the selected test mode
    
    [✓] 使用轻量级测试（零 token 消耗）        ← 这个就是新功能
        使用 /v1/models 端点测试渠道，而不是真实 API 调用。
        零 token 消耗，但无法检测配额用尽和速率限制问题。
    
    [信息框]
    轻量级测试模式
    ✓ 零 token 消耗
    ✓ 响应快速（通常 <100ms）
    ✓ 检测：连通性、API 密钥有效性、响应时间
    ✗ 无法检测：配额用尽、速率限制、实际推理能力
```

---

## 🔧 后端 API 检查

如果前端正常但功能不工作，检查后端：

```bash
# 检查后端是否支持这个字段
grep -n "use_lightweight_test" setting/operation_setting/monitor_setting.go
grep -n "UseLightweightTest" setting/operation_setting/monitor_setting.go
```

应该看到：
- 第 11 行：`UseLightweightTest bool`
- 第 30 行：默认值 `false`

---

## ✅ 完整检查清单

- [ ] 源码中确实有 `use_lightweight_test` 代码
- [ ] 前端已重新构建（`npm run build`）
- [ ] 服务已重启
- [ ] 浏览器已硬刷新（Ctrl+Shift+R）
- [ ] **"定时渠道测试"开关已开启** ⭐
- [ ] 能看到"使用轻量级测试"开关
- [ ] 开关功能正常工作

---

## 🎯 最可能的问题

**90% 的可能性是：前端没有重新构建**

解决方法：
```bash
cd web && npm run build && cd .. && pkill -f new-api && ./new-api
```

然后浏览器按 Ctrl+Shift+R 硬刷新。

---

**如果还看不到，请检查：**
1. "定时渠道测试"开关是否开启（这是前置条件）
2. 浏览器控制台是否有 JS 错误
3. 后端日志是否有错误
