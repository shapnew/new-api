# 🎯 零消耗/低消耗健康检查方案

## 📊 当前测试机制分析

### 现有实现
- **测试请求**：发送真实的 API 调用（chat/embedding/image 等）
- **Token 消耗**：
  - Chat: `MaxTokens: 16` (最小化但仍有消耗)
  - Embedding: `"hello world"` (约 2 tokens)
  - 每次测试约消耗 **20-50 tokens**
- **成本**：每 10 分钟 × 100 个渠道 = 每小时约 12,000 tokens

---

## 🚀 零消耗/低消耗方案

### **方案 1：仅测试 `/v1/models` 端点** ⭐ **推荐**

大部分 OpenAI 兼容的 API 都提供 `/v1/models` 端点用于列出可用模型，这个端点**完全免费且不消耗任何 token**！

#### ✅ 优点
- **零 token 消耗**
- **零成本**
- 快速响应（通常 <100ms）
- 能检测到：
  - ✅ 网络连通性
  - ✅ API Key 有效性
  - ✅ 服务可用性
  - ✅ 响应时间

#### ⚠️ 局限
- 无法检测：
  - ❌ 模型实际推理能力
  - ❌ 速率限制（rate limit）
  - ❌ 配额用尽（quota exhausted）

#### 🔧 实现方式

```go
// controller/channel-test.go 新增函数
func testChannelModelsEndpoint(channel *model.Channel) (int64, error) {
    ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
    defer cancel()
    
    tik := time.Now()
    
    // 构建 /v1/models 请求
    baseURL := channel.GetBaseURL()
    modelsURL := baseURL + "/v1/models"
    
    req, err := http.NewRequestWithContext(ctx, "GET", modelsURL, nil)
    if err != nil {
        return 0, err
    }
    
    // 设置 API Key
    req.Header.Set("Authorization", "Bearer "+channel.Key)
    req.Header.Set("Content-Type", "application/json")
    
    // 发送请求
    client := &http.Client{Timeout: 10 * time.Second}
    resp, err := client.Do(req)
    if err != nil {
        return 0, err
    }
    defer resp.Body.Close()
    
    // 计算响应时间
    tok := time.Now()
    responseTime := tok.Sub(tik).Milliseconds()
    
    // 检查状态码
    if resp.StatusCode != http.StatusOK {
        body, _ := io.ReadAll(resp.Body)
        return responseTime, fmt.Errorf("status %d: %s", resp.StatusCode, string(body))
    }
    
    // 验证响应格式
    var result struct {
        Data []struct {
            ID string `json:"id"`
        } `json:"data"`
    }
    if err := json.NewDecoder(resp.Body).Unmarshal(&result); err != nil {
        return responseTime, fmt.Errorf("invalid response format: %v", err)
    }
    
    if len(result.Data) == 0 {
        return responseTime, fmt.Errorf("no models available")
    }
    
    return responseTime, nil
}
```

#### 🎯 使用场景
- **高频检查**：每 2-5 分钟检查一次
- **大量渠道**：100+ 个渠道的场景
- **成本敏感**：需要严格控制 API 消耗

---

### **方案 2：混合策略（零消耗 + 真实调用）** ⭐⭐ **最佳平衡**

结合两种方法：
1. **高频 `/v1/models` 检查** - 检测基础可用性（每 5 分钟）
2. **低频真实调用** - 深度验证（每 1 小时）

#### ✅ 优点
- **成本降低 90%+**
- 基础状态实时更新（响应时间、连通性）
- 定期深度验证（配额、推理能力）

#### 🔧 实现逻辑

```go
// controller/system_task_handlers.go 修改
func (h *channelTestHandler) Run(ctx context.Context) error {
    currentHour := time.Now().Hour()
    isDeepTestHour := currentHour%1 == 0 // 每小时的第0分钟
    
    channels := selectChannelsForAutomaticTest(ctx, h.testMode)
    
    for _, channel := range channels {
        var err error
        var responseTime int64
        
        // 决定使用哪种测试方式
        if isDeepTestHour || channel.ResponseTime == 0 {
            // 深度测试：真实调用
            responseTime, err = testChannelWithRealRequest(channel)
        } else {
            // 快速测试：仅检查 /v1/models
            responseTime, err = testChannelModelsEndpoint(channel)
        }
        
        // 更新数据库
        updateChannelResponseTime(channel.Id, responseTime, err)
    }
    
    return nil
}
```

#### 🎯 推荐配置
```yaml
快速检查（/v1/models）:
  间隔: 5 分钟
  消耗: 0 tokens
  
深度检查（真实调用）:
  间隔: 60 分钟
  消耗: ~20 tokens
  
总成本: 降低 92% (100 渠道 × 12次/小时 → 100 渠道 × 1次/小时)
```

---

### **方案 3：HEAD 请求（最轻量）**

某些 API 支持 HEAD 请求，只返回响应头，不返回 body。

#### 🔧 实现
```go
func testChannelWithHeadRequest(channel *model.Channel) (int64, error) {
    ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
    defer cancel()
    
    tik := time.Now()
    
    // 发送 HEAD 请求到 /v1/models
    req, err := http.NewRequestWithContext(ctx, "HEAD", channel.GetBaseURL()+"/v1/models", nil)
    if err != nil {
        return 0, err
    }
    
    req.Header.Set("Authorization", "Bearer "+channel.Key)
    
    client := &http.Client{Timeout: 5 * time.Second}
    resp, err := client.Do(req)
    if err != nil {
        return 0, err
    }
    defer resp.Body.Close()
    
    tok := time.Now()
    responseTime := tok.Sub(tik).Milliseconds()
    
    if resp.StatusCode == http.StatusOK || resp.StatusCode == http.StatusMethodNotAllowed {
        return responseTime, nil // HEAD 不被支持但端点存在
    }
    
    return responseTime, fmt.Errorf("status %d", resp.StatusCode)
}
```

#### ⚠️ 局限
- 很多 API 不支持 HEAD 请求（返回 405）
- 需要回退到 GET `/v1/models`

---

### **方案 4：缓存式深度测试**

只在必要时进行深度测试：
- 渠道首次添加
- 上次测试失败
- 超过 24 小时未深度测试
- 用户手动触发

其他时候使用轻量级检查。

#### 🔧 数据库字段扩展
```sql
ALTER TABLE channels ADD COLUMN last_deep_test_time BIGINT DEFAULT 0;
ALTER TABLE channels ADD COLUMN light_check_failures INT DEFAULT 0;
```

#### 🔧 逻辑
```go
func shouldPerformDeepTest(channel *model.Channel) bool {
    now := time.Now().Unix()
    
    // 条件 1：从未深度测试过
    if channel.LastDeepTestTime == 0 {
        return true
    }
    
    // 条件 2：超过 24 小时未深度测试
    if now-channel.LastDeepTestTime > 86400 {
        return true
    }
    
    // 条件 3：连续 3 次轻量级检查失败
    if channel.LightCheckFailures >= 3 {
        return true
    }
    
    // 条件 4：状态为"待恢复"
    if channel.Status == constant.ChannelStatusAutoDisabled {
        return true
    }
    
    return false
}
```

---

## 📊 成本对比

假设有 **100 个渠道**，每次测试消耗 **30 tokens**：

| 方案 | 测试间隔 | 每小时测试次数 | Token 消耗/小时 | 成本降低 |
|------|---------|--------------|--------------|---------|
| **当前方案** | 10 分钟 | 6 × 100 = 600 | 18,000 tokens | 基准 |
| **方案1：仅 models** | 5 分钟 | 12 × 100 = 1,200 | **0 tokens** | **100%** ⭐ |
| **方案2：混合策略** | 5分钟+60分钟 | 1 × 100 | 3,000 tokens | **83%** ⭐⭐ |
| **方案3：HEAD** | 5 分钟 | 12 × 100 = 1,200 | **0 tokens** | **100%** |
| **方案4：缓存式** | 动态 | ~2 × 100 | 6,000 tokens | **67%** |

---

## 🎯 推荐实施方案

### **阶段 1：快速实现（方案 1）**

1. 新增 `/v1/models` 端点测试函数
2. 添加配置开关：`USE_MODELS_ENDPOINT_ONLY`
3. 在系统设置中添加选项："仅使用模型列表端点测试"

### **阶段 2：完整方案（方案 2）**

1. 实现混合策略
2. 添加配置：
   - `LIGHT_CHECK_INTERVAL`（轻量级检查间隔）
   - `DEEP_CHECK_INTERVAL`（深度检查间隔）
3. 前端显示两种状态：
   - 最近轻量级检查时间
   - 最近深度检查时间

---

## 🛠️ 具体实现代码

### 1. 新增配置常量

```go
// common/constants.go
const (
    HealthCheckModeReal   = "real"    // 真实调用
    HealthCheckModeModels = "models"  // 仅 /v1/models
    HealthCheckModeHybrid = "hybrid"  // 混合模式
)
```

### 2. 添加数据库字段

```sql
-- migrations/xxx_add_health_check_fields.sql
ALTER TABLE channels ADD COLUMN health_check_mode VARCHAR(20) DEFAULT 'real';
ALTER TABLE channels ADD COLUMN last_light_check_time BIGINT DEFAULT 0;
ALTER TABLE channels ADD COLUMN last_deep_check_time BIGINT DEFAULT 0;
ALTER TABLE channels ADD COLUMN light_check_failures INT DEFAULT 0;
```

### 3. 修改测试处理器

```go
// controller/channel-test.go

// 新增：轻量级测试函数
func testChannelLightweight(ctx context.Context, channel *model.Channel) (int64, error) {
    tik := time.Now()
    
    baseURL := channel.GetBaseURL()
    if baseURL == "" {
        return 0, fmt.Errorf("empty base URL")
    }
    
    // 尝试 GET /v1/models
    modelsURL := strings.TrimSuffix(baseURL, "/") + "/v1/models"
    
    req, err := http.NewRequestWithContext(ctx, http.MethodGet, modelsURL, nil)
    if err != nil {
        return 0, fmt.Errorf("create request failed: %w", err)
    }
    
    // 设置认证头
    if channel.Key != "" {
        req.Header.Set("Authorization", "Bearer "+channel.Key)
    }
    req.Header.Set("Content-Type", "application/json")
    
    client := &http.Client{
        Timeout: 10 * time.Second,
        Transport: &http.Transport{
            TLSHandshakeTimeout:   5 * time.Second,
            ResponseHeaderTimeout: 5 * time.Second,
        },
    }
    
    resp, err := client.Do(req)
    if err != nil {
        return 0, fmt.Errorf("request failed: %w", err)
    }
    defer resp.Body.Close()
    
    tok := time.Now()
    responseTime := tok.Sub(tik).Milliseconds()
    
    // 检查状态码
    if resp.StatusCode != http.StatusOK {
        body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
        return responseTime, fmt.Errorf("status %d: %s", resp.StatusCode, string(body))
    }
    
    // 简单验证 JSON 格式
    var result map[string]interface{}
    if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
        return responseTime, fmt.Errorf("invalid JSON: %w", err)
    }
    
    // 检查是否包含 data 或 models 字段
    if _, hasData := result["data"]; !hasData {
        if _, hasModels := result["models"]; !hasModels {
            return responseTime, fmt.Errorf("missing models field")
        }
    }
    
    return responseTime, nil
}

// 修改：主测试函数，支持模式选择
func performChannelTest(ctx context.Context, channel *model.Channel, mode string) error {
    var responseTime int64
    var err error
    
    switch mode {
    case constant.HealthCheckModeModels:
        // 仅轻量级测试
        responseTime, err = testChannelLightweight(ctx, channel)
        
    case constant.HealthCheckModeHybrid:
        // 混合模式：决定使用哪种测试
        if shouldPerformDeepTest(channel) {
            // 深度测试
            result := testChannel(ctx, channel, "", "", false)
            responseTime = result.milliseconds
            err = result.localErr
            
            if err == nil {
                // 更新深度测试时间
                model.UpdateChannelDeepCheckTime(channel.Id, time.Now().Unix())
                // 重置失败计数
                model.ResetChannelLightCheckFailures(channel.Id)
            }
        } else {
            // 轻量级测试
            responseTime, err = testChannelLightweight(ctx, channel)
            
            if err != nil {
                // 增加失败计数
                model.IncrementChannelLightCheckFailures(channel.Id)
            } else {
                // 重置失败计数
                model.ResetChannelLightCheckFailures(channel.Id)
            }
        }
        
    default: // HealthCheckModeReal
        // 真实调用测试（原有逻辑）
        result := testChannel(ctx, channel, "", "", false)
        responseTime = result.milliseconds
        err = result.localErr
    }
    
    // 更新响应时间和测试时间
    now := time.Now().Unix()
    if err != nil {
        model.UpdateChannel(channel.Id, map[string]interface{}{
            "response_time": 0,
            "test_time":     now,
        })
        return err
    }
    
    model.UpdateChannel(channel.Id, map[string]interface{}{
        "response_time": responseTime,
        "test_time":     now,
    })
    
    return nil
}

// 新增：判断是否需要深度测试
func shouldPerformDeepTest(channel *model.Channel) bool {
    now := time.Now().Unix()
    
    // 1. 从未深度测试过
    if channel.LastDeepCheckTime == 0 {
        return true
    }
    
    // 2. 超过 1 小时未深度测试
    if now-channel.LastDeepCheckTime > 3600 {
        return true
    }
    
    // 3. 连续 3 次轻量级检查失败
    if channel.LightCheckFailures >= 3 {
        return true
    }
    
    // 4. 渠道被自动禁用（尝试恢复）
    if channel.Status == constant.ChannelStatusAutoDisabled {
        return true
    }
    
    return false
}
```

### 4. 添加前端配置选项

```typescript
// web/src/features/system-settings/request-policies/channel-health-section.tsx

// 添加健康检查模式选择
<FormField
  control={form.control}
  name='monitor_setting.health_check_mode'
  render={({ field }) => (
    <FormItem>
      <FormLabel>{t('Health check mode')}</FormLabel>
      <Select
        value={field.value}
        onValueChange={field.onChange}
      >
        <FormControl>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
        </FormControl>
        <SelectContent>
          <SelectItem value='real'>
            {t('Real API calls (accurate but costly)')}
          </SelectItem>
          <SelectItem value='models'>
            {t('Models endpoint only (zero cost, basic check)')}
          </SelectItem>
          <SelectItem value='hybrid'>
            {t('Hybrid mode (recommended: low cost + accurate)')}
          </SelectItem>
        </SelectContent>
      </Select>
      <FormDescription>
        {field.value === 'models' && t('Only checks /v1/models endpoint. Zero token cost but may miss quota/rate limit issues.')}
        {field.value === 'hybrid' && t('Uses lightweight checks every 5 minutes, deep checks every hour. Reduces cost by 90%.')}
        {field.value === 'real' && t('Full API call testing. Most accurate but consumes tokens.')}
      </FormDescription>
    </FormItem>
  )}
/>
```

---

## 📝 总结

### ✅ 推荐方案：**混合模式（方案 2）**

| 特性 | 效果 |
|------|------|
| **成本降低** | 83-92% |
| **检测准确性** | 高（定期深度验证）|
| **响应时间** | 实时更新（每 5 分钟）|
| **实施难度** | 中等 |

### 🎯 实施步骤

1. **第一阶段**：实现 `/v1/models` 轻量级测试函数
2. **第二阶段**：添加混合模式逻辑
3. **第三阶段**：添加前端配置界面
4. **第四阶段**：数据库迁移和字段更新

### 💡 最佳配置建议

```yaml
健康检查模式: hybrid                  # 混合模式
轻量级检查间隔: 5 分钟                # 快速反馈
深度检查间隔: 60 分钟                 # 每小时一次
深度检查触发条件:
  - 连续轻量级失败: 3 次
  - 未深度测试时间: 60 分钟
  - 渠道状态: 自动禁用
```

这样既能保证**实时监控**，又能**大幅降低成本**！🎉
