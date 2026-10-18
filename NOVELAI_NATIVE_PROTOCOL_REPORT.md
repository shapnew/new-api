# NovelAI 原生协议兼容 —— 改动报告

**日期**: 2026-10-10
**基线提交**: `792eba7679079c6c792b95761f66a664fba2c7bd`
**目的**: 让第三方 NovelAI 客户端（手机 App / 网页版）把 base URL 指向本网关后可直接使用，同时不破坏现有 OpenAI 格式入口与计费体系。

---

## 一、问题背景

第三方 NovelAI 客户端按 **NovelAI 官方协议**直连，即：

```
POST {base}/ai/generate-image    → 期望返回 ZIP
GET  {base}/ai/user/subscription → 期望返回订阅 JSON
```

而网关此前只提供 OpenAI 格式的 `/v1/images/generations`。客户端打到 `/ai/generate-image` 时，路由不存在，被前端 SPA 兜底返回 `index.html`（HTTP 200 + HTML），客户端解析失败，报「回應非 ZIP」之类错误。

生产日志显示 9/25–10/9 有 210+ 次此类请求，来源为 10+ 个第三方站点和多款手机 App。

---

## 二、改动总览

**新增 5 个文件（676 行），修改 11 个文件（+104 −2 行）。**

### 新增文件

| 文件 | 行数 | 作用 |
|---|---|---|
| `relaykit/dto/novelai_image.go` | 299 | NAI 原生请求解析、参数校验、计费量映射、订阅响应结构 |
| `relay/novelai_image_handler.go` | 146 | 原生协议透传 handler（请求原始字节 → 上游，ZIP 原样回传） |
| `relaykit/dto/novelai_image_test.go` | 142 | 单元测试（默认值、越界拒绝、计费映射、字节保真） |
| `router/novelai-router.go` | 58 | 原生路由注册与中间件链 |
| `controller/novelai.go` | 31 | 原生入口 controller 与合成订阅响应 |

### 修改文件

| 文件 | 变更 | 说明 |
|---|---|---|
| `common/model.go` | +3 | **关键修复**：`ImageGenerationModels` 加入 `prefix:nai-diffusion-` |
| `constant/modality.go` | +1/−1 | `novelai_image` 格式映射到 `ModalityImage` |
| `relaykit/types/relay_format.go` | +7 | 新增 `RelayFormatNovelAIImage` 常量 |
| `relaykit/dto/openai_image.go` | +6 | `ImageBillingParameters` 增加 `Steps`/`Width`/`Height` |
| `constant/context_key.go` | +5 | 新增 `ContextKeyNovelAIImagePayload` |
| `relay/helper/valid_request.go` | +33 | 新增 `GetAndValidateNovelAIImageRequest` |
| `relay/common/relay_info.go` | +13 | 新增 `GenRelayInfoNovelAIImage` |
| `controller/relay.go` | +11 | 分发到原生 handler；NAI 风格错误响应 |
| `middleware/utils.go` | +19 | `/ai/*` 路径的鉴权错误改回 NAI 格式 |
| `router/web-router.go` | +6/−1 | SPA 兜底排除 `/ai/` 前缀 |
| `router/main.go` | +1 | 注册 `SetNovelAINativeRouter` |
| `relay/channel/novelai/adaptor.go` | 改 | `GetRequestURL` 改用渠道 base_url（原硬编码） |

---

## 三、关键设计决策

### 1. 透传与现有 adaptor 方向相反，必须绕开

现有 OpenAI 格式路径是**双向转换**：

```
OpenAI JSON → ConvertImageRequest → NAI JSON → 上游
上游 ZIP → DoResponse → 解压 → base64 → OpenAI JSON
```

原生协议要求**零改写**：

```
NAI JSON → 原样 → 上游
上游 ZIP → 原样 → 客户端
```

两者方向相反，不能复用同一条代码路径。因此新增 `relay/novelai_image_handler.go` 作为 `ImageHelper` 的兄弟函数，完全绕过 `ConvertImageRequest` 与 `DoResponse`。

### 2. 计费链路复用，不重写

原生请求体字段名与 OpenAI 格式完全不同（`input`/`parameters.steps` vs `prompt`/`size`），但计费不能重写一套。做法是：

`GetAndValidateNovelAIImageRequest` 把 NAI 请求**投影**成框架认识的 `dto.ImageRequest`：

```go
request := &ImageRequest{
    Model:  p.Model,
    Prompt: p.Input,
    N:      &nSamples,
    Size:   fmt.Sprintf("%dx%d", p.params.Width, p.params.Height),
    BillingParameters: &ImageBillingParameters{
        N: &nSamples, Steps: &steps, Width: &w, Height: &h,
    },
}
```

同时把**原始 payload 存进 context**，handler 透传时取用。这样预扣、数量预留、结算、退款全链路与 OpenAI 格式入口完全共享。

### 3. 参数越界一律拒绝，不做 clamp

`steps`、`width`、`height`、`n_samples` 都是用户可控的计费乘数，按项目规范必须设上界。这里选择**拒绝而非钳制**：

> 因为透传的是客户端原始 JSON。如果在内存里把 `steps` 从 500 钳到 100 计费，转发出去的仍是 500 —— 会出现「按小值计费、按大值消耗成本」。

上界值全部来自对线上 API 的实测：

| 参数 | 上界 | 实测依据 |
|---|---|---|
| `steps` | 50 | 1–50 出图正常；51 起返回 HTTP 500 |
| `n_samples` | 18 | 19 返回 400「Maximum number of images ... is 18」 |
| 单边尺寸 | 4096 | — |
| 总像素 | 1536×2048 | 官方声明上限；实测是像素预算而非边长限制（2048×1024 可过） |
| 尺寸对齐 | 64 的倍数 | 实测 848×1216 返回裸 500；1448×1448 同样 500 |
| 最小尺寸 | 64 | 32×32 返回 500 |

分辨率与张数的**组合限制**（如 832×1216 最多 4 张、512×512 最多 16 张）留给上游校验：上游返回 400，网关转成失败并全额退款。

### 4. 结算时机：先回传 ZIP，再结算

上游返回 200 表示图片已生成、成本已产生。因此结算在**流式回传之后**执行，客户端中途断开不会导致漏扣：

```go
streamNovelAIImageResponse(c, httpResp)   // 已提交响应，中途断开只记日志
settleNovelAIImageBilling(c, info, payload)
return nil
```

### 5. 不泄露上游账户真实额度

`/ai/user/subscription` 是**纯本地合成响应**，不发起任何上游请求。只复刻了官方响应的**字段结构**（客户端解析需要），所有数值均为写死常量：

| 字段 | 你账户真实值 | 合成响应 |
|---|---|---|
| `expiresAt` | 1794114576 | 查询时刻 + 30 天（滚动） |
| `usage.percent` | 100（已耗尽） | 0（未动用） |
| `trainingStepsLeft.fixedTrainingStepsLeft` | 9752 | 10000 |

真实到期时间、剩余训练步数、额度消耗百分比**均未出现**在响应中。真实 `pst-` token 只存在于渠道 key，仅用于生图出站请求。

---

## 四、修复的关键 Bug

### 跨模态拦截（会导致功能完全不可用）

`nai-diffusion-*` 模型不在 `common/model.go` 的 `ImageGenerationModels` 清单中，导致：

1. `GetEndpointTypesByChannelType(65, "nai-diffusion-3")` → `[OpenAI]`
2. `GetModelModalityFromEndpoints` → `ModalityTextLLM`
3. 而新路由格式 `novelai_image` → `ModalityImage`
4. `controller/relay.go:154` 的跨模态检查判定不匹配 → **400 拒绝，请求到不了上游**

修复：在 `ImageGenerationModels` 加入 `"prefix:nai-diffusion-"`。修复后验证：

```
nai-diffusion-3         endpoints=[image-generation openai] modality=image
nai-diffusion-4-5-full  endpoints=[image-generation openai] modality=image
nai-diffusion-5-full    endpoints=[image-generation openai] modality=image
nai-diffusion-furry-3   endpoints=[image-generation openai] modality=image
```

---

## 五、路由设计

```go
POST /ai/generate-image          + /ai/generate-image/*rest
POST /v1/ai/generate-image       + /v1/ai/generate-image/*rest
GET  /ai/user/subscription
GET  /v1/ai/user/subscription
```

**为什么用 `/*rest` 后缀通配**：实测发现客户端 base URL 拼接混乱，出现过 `/ai/generate-image/ai/user/subscription` 这类路径。但裸 `/ai/*path` 通配会与 `/ai/generate-image` 字面量冲突（gin 直接 panic），所以只能在两个字面量路径下各挂一个后缀通配。

**为什么不用 NoRoute**：直接注册为普通路由更简单，优先级天然高于 SPA 兜底，且能挂独立的中间件链。

中间件链（镜像标准 relay 链）：

```
RouteTag("relay") → SystemPerformanceCheck → TokenAuth
  → ModelRequestRateLimit → Distribute → controller.NovelAIImage
```

**CORS 无需处理**：`router/relay-router.go:16` 已全局 `router.Use(middleware.CORS())`，`AllowAllOrigins=true`、`AllowHeaders=["*"]`。OPTIONS 预检由该中间件拦截并返回 204，不会落到 SPA。

---

## 六、验证情况

### 已完成

| 项目 | 结果 |
|---|---|
| 主模块编译 | ✅ `go build ./...` 通过 |
| relaykit 独立编译 | ✅ `GOWORK=off go build ./...` 通过 |
| `go vet` | ✅ 无告警 |
| relaykit 全量测试 | ✅ 通过 |
| relay/helper + router 测试 | ✅ 通过 |
| 新增单元测试 | ✅ 13 个用例全部通过 |
| 上游连通性 | ✅ 经本机代理实测 `image.novelai.net` 200 |
| 上游出图 | ✅ 832×1216 V4.5 出图成功，ZIP 内含 `image_0.png` |
| 参数边界实测 | ✅ steps/n_samples/尺寸对齐/像素上限 全部实测确认 |
| 本机冒烟（路由注册） | ✅ 401 返回 NAI 风格 JSON、未知 `/ai/*` 返回 JSON 404、普通路径仍走 SPA |

### 未完成（需在服务器验证）

真实端到端出图未在本机跑通，原因是本机必须经代理访问 NovelAI，而**你要求避免用国内 IP 访问以防账号风险**。因此完整链路（客户端 → 网关 → 上游 → ZIP 回传 → 扣费）需在服务器上验证。

---

## 七、部署说明

### 交付物

- **`D:\new-api-linux-amd64`** (157 MB)
  - sha256: `b0b0fb007cfe9a90d4698152b9f8c159ecb72c8fc7b13d5a789fe31c8aaae1c7`
  - go1.25.1，静态链接
- **`D:\new-api-latest-src.tar.gz`** (9.5 MB, 2785 文件)
  - sha256: `68d6178f3bc5b2f2e8ec779f3ce6fb151b368b6cd127c1a6b539458838c6e931`
- **`D:\new-api-version.txt`** — 版本指纹

前端源码本轮**未改动**（`web/dist` 无需重新构建）。

### 部署前必做

1. **配置模型价格**。自用模式关闭且未配置价格时，请求会直接 400「模型价格未配置」。两种方式：
   - 后台开启「自用模式」，或
   - 在「系统设置 → 分组与模型定价」为 `nai-diffusion-*` 配置价格

   若要用**按步数/尺寸差异化计价**，用表达式计费（`tiered_expr`），表达式可直接读原生参数：
   ```
   param("parameters.steps")
   param("parameters.width")
   param("parameters.height")
   ```

2. 渠道 93 无需改动，新路由与 OpenAI 格式入口走同一套渠道选择。

### 服务器验证顺序建议

```bash
# 1. 订阅端点（只需 API token）
curl https://your-domain/ai/user/subscription \
  -H "Authorization: Bearer sk-YOUR-KEY"

# 2. 小图出图（512×512、28 步、1 张）
curl -X POST https://your-domain/ai/generate-image \
  -H "Authorization: Bearer sk-YOUR-KEY" \
  -H "Content-Type: application/json" \
  -d '{"input":"1girl","model":"nai-diffusion-3","parameters":{"width":512,"height":512,"steps":28,"n_samples":1}}' \
  -o out.bin
head -c 2 out.bin   # 应为 PK

# 3. 回归：确认 OpenAI 格式入口未受影响
curl -X POST https://your-domain/v1/images/generations \
  -H "Authorization: Bearer sk-YOUR-KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"nai-diffusion-3","prompt":"1girl","size":"512x512"}'
```

---

## 八、已知事项

1. **分辨率 × 张数的组合上限未在本地强制**。上游限制随分辨率变化（832×1216 最多 4 张、512×512 最多 16 张），本地只校验单一维度上限。超组合限制的请求由上游返回 400，网关转为失败并全额退款。

2. **`n_samples > 1` 时计费按请求张数**，不解析 ZIP 重新计数。上游返回的 ZIP 张数与请求一致（已实测确认），因此无需解压核对。

3. **本轮改动未提交 git**。工作区共 68 项未提交变更（含本次改动与更早的 NovelAI/轻量级测试集成）。

---

**报告结束**
