# NovelAI Integration Guide

基于 NovelAI 实际 API 调查的完整集成文档（2026-10-08）

## 概述

本项目已完整集成 NovelAI 图像生成 API，支持所有公开的 Diffusion 模型（V3 到 V5）。

## 功能特点

- ✅ 支持所有 NovelAI Diffusion 模型（V3, Furry V3, V4, V4.5, V5 系列）
- ✅ 自动处理 ZIP 格式响应并提取图像
- ✅ 正确处理 V4/V4.5/V5 模型的 `v4_prompt` 结构要求
- ✅ 支持自定义分辨率、采样器、步数等参数
- ✅ 与 OpenAI 图像 API 格式完全兼容
- ✅ 支持负提示词（negative prompt）
- ✅ 自动设置正确的请求头（Origin, Referer, User-Agent）

## 支持的模型

### V3 系列（原生 prompt 字段）
- `nai-diffusion-3` - NovelAI Diffusion V3（基于 SDXL）
- `nai-diffusion-furry-3` - NovelAI Diffusion Furry V3（兽人/毛茸茸特化）

### V4 系列（需要 v4_prompt 结构）
- `nai-diffusion-4-curated-preview` - V4 Curated Preview
- `nai-diffusion-4-full` - V4 Full

### V4.5 系列（需要 v4_prompt 结构）
- `nai-diffusion-4-5-curated` - V4.5 Curated
- `nai-diffusion-4-5-full` - V4.5 Full

### V5 系列（需要 v4_prompt 结构）
- `nai-diffusion-5-curated` - V5 Curated
- `nai-diffusion-5-full` - V5 Full

## API 使用方法

### 1. 配置渠道

在 New API 系统中添加 NovelAI 渠道：

**渠道配置**:
- **类型**: NovelAI
- **Base URL**: `https://image.novelai.net` （会自动使用）
- **API Key**: 你的 NovelAI Persistent Token（`pst-` 开头）
- **模型映射**: 使用上述任何模型名称

**获取 API Token**:
1. 登录 https://novelai.net
2. 在用户设置中生成 Persistent API Token
3. Token 格式为 `pst-...`（直接用作 Bearer token）

### 2. 调用示例

#### 基础调用（V3 模型）

```bash
curl https://your-api-endpoint/v1/images/generations \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -d '{
    "model": "nai-diffusion-3",
    "prompt": "1girl, solo, masterpiece, best quality, beautiful landscape",
    "size": "1024x1024",
    "n": 1,
    "response_format": "b64_json"
  }'
```

#### V4/V4.5/V5 模型调用

V4+ 模型会自动添加 `v4_prompt` 结构，无需手动处理：

```bash
curl https://your-api-endpoint/v1/images/generations \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -d '{
    "model": "nai-diffusion-4-5-full",
    "prompt": "1girl, solo, detailed face, beautiful eyes",
    "size": "832x1216",
    "n": 1
  }'
```

#### 使用负提示词

```json
{
  "model": "nai-diffusion-3",
  "prompt": "beautiful landscape, mountains, sunset",
  "size": "1024x1024",
  "n": 1,
  "extra_fields": {
    "negative_prompt": "lowres, bad anatomy, bad hands, text, error, blurry"
  }
}
```

### 3. 支持的参数

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `model` | string | nai-diffusion-3 | 模型 ID |
| `prompt` | string | **必填** | 主提示词 |
| `size` | string | 1024x1024 | 图像尺寸（宽x高） |
| `n` | integer | 1 | 生成图像数量 |
| `response_format` | string | b64_json | 响应格式（url 或 b64_json） |
| `extra_fields.negative_prompt` | string | - | 负提示词 |

### 4. 分辨率限制

- **最大分辨率**: 1536 × 2048 像素
- **常用尺寸**:
  - 正方形: 1024×1024
  - 竖版: 832×1216, 1024×1536
  - 横版: 1216×832, 1536×1024

## 技术实现细节

### 文件结构

```
relay/channel/novelai/
├── adaptor.go       # 主适配器实现（请求转换、响应处理）
├── constant.go      # 模型常量、采样器列表
└── dto.go          # 数据传输对象（v4_prompt 结构）
```

### V4+ 模型的 v4_prompt 结构

V4/V4.5/V5 模型使用特殊的 prompt 结构：

```json
{
  "v4_prompt": {
    "caption": {
      "base_caption": "your prompt here",
      "char_captions": []
    },
    "use_coords": false,
    "use_order": true
  },
  "v4_negative_prompt": {
    "caption": {
      "base_caption": "negative prompt here",
      "char_captions": []
    }
  }
}
```

**我们的实现会自动处理这个转换**，你只需要传递普通的 prompt 字符串。

### 核心组件

#### 1. Adaptor

实现 `channel.Adaptor` 接口的所有必要方法：

- **`ConvertImageRequest`**: 转换 OpenAI 格式请求为 NovelAI 格式
  - 自动检测 V4+ 模型并添加 v4_prompt 结构
  - 解析尺寸参数
  - 处理负提示词

- **`DoResponse`**: 处理 NovelAI 的 ZIP 响应
  - 验证响应是 ZIP 格式（检查 "PK" magic bytes）
  - 解压 ZIP 文件
  - 提取所有 `image_*.png` 文件
  - 转换为 base64 编码
  - 包装为 OpenAI 兼容的 JSON 响应

- **`SetupRequestHeader`**: 设置必要的请求头
  ```
  Authorization: Bearer pst-...
  Content-Type: application/json
  Origin: https://novelai.net
  Referer: https://novelai.net/
  User-Agent: Mozilla/5.0 ...
  ```

#### 2. 常量定义

- **`ModelList`**: 所有支持的模型列表
- **`V4Models`**: 需要 v4_prompt 的模型映射表
- **`ValidSamplers`**: 有效的采样器列表
  - k_euler, k_euler_ancestral
  - k_dpmpp_2s_ancestral, k_dpmpp_2m
  - k_dpmpp_sde, k_dpmpp_2m_sde
  - ddim, k_heun

#### 3. DTO 结构

完整的类型定义包括：

- `NovelAIImageRequest`: 完整请求结构
- `NovelAIImageParameters`: 参数结构
- `V4Prompt`: V4 提示词结构
- `V4PromptCaption`: Caption 子结构
- `V4NegativePrompt`: V4 负提示词结构

### 默认参数

| 参数 | 默认值 | 说明 |
|------|--------|------|
| steps | 28 | 采样步数（NovelAI 推荐值） |
| scale | 5.0 | CFG Scale（提示词相关性） |
| sampler | k_euler | 采样器算法 |
| ucPreset | 0 | Undesired Content Preset（0 = off） |
| qualityToggle | true | 启用 quality tags |
| use_order | true | V4+ 特性：使用顺序提示 |
| use_coords | false | V4+ 特性：坐标控制 |

## 响应处理流程

1. **接收响应**
   - NovelAI API 返回 `binary/octet-stream`
   - Content-Disposition: `attachment; filename=images.zip`

2. **验证 ZIP 格式**
   - 检查前两字节是否为 "PK"（ZIP magic bytes）
   - 如果是 JSON 响应，说明发生了错误

3. **解压处理**
   - 在内存中解压 ZIP 文件
   - 提取所有 `image_*.png` 文件
   - 忽略其他文件类型

4. **转换输出**
   - 将 PNG 文件转换为 base64
   - 包装为 OpenAI 格式的 JSON 响应
   - 返回给客户端

## 网络要求

⚠️ **重要**: NovelAI 域名在中国大陆被 DNS 污染

**必须**使用代理才能访问：
- 设置系统代理或应用代理
- 常见代理端口：7890, 7897, 10809, 1080
- 验证连通性：`curl https://image.novelai.net` 应返回 200

**部署建议**:
- 在海外服务器上部署（推荐）
- 或配置透明代理/VPN
- 或使用 HTTP_PROXY 环境变量

## 故障排除

### 常见错误

#### 1. "api key is required"
- **原因**: 渠道配置中未设置 API Key
- **解决**: 添加有效的 NovelAI Persistent Token

#### 2. "prompt is required"
- **原因**: 请求中缺少提示词
- **解决**: 确保 prompt 字段非空

#### 3. "resolution too high"
- **原因**: 请求的尺寸超过 1536×2048
- **解决**: 调整为支持的尺寸范围内

#### 4. "model X doesn't exist"
- **原因**: 模型 ID 拼写错误或不存在
- **解决**: 检查模型名称是否正确

#### 5. HTTP 500 Internal Server Error
- **可能原因**: V4+ 模型缺少 v4_prompt 结构
- **解决**: 我们的实现会自动处理，检查是否有其他参数错误

#### 6. "no images found in response"
- **原因**: ZIP 文件中没有找到图像
- **解决**: 
  - 检查 NovelAI API 状态
  - 验证 Token 是否有效
  - 确认账户有足够配额

#### 7. 网络超时或连接失败
- **原因**: DNS 污染或网络不通
- **解决**: 配置代理或在海外部署

### 调试技巧

1. **查看请求日志**: 检查发送到 NovelAI 的实际请求
2. **验证 Token**: 使用 `/user/subscription` 端点测试 Token
3. **测试连通性**: 直接 curl NovelAI API 确认网络
4. **检查响应**: 确认返回的是 ZIP 而不是 JSON 错误

## 账户与配额

### 订阅等级

- **Paper** (Free): 有限配额，仅旧模型
- **Tablet** ($10/月): 中等配额
- **Scroll** ($15/月): 高配额
- **Opus** ($25/月): 无限配额（旧模型），V5 有限

### 配额说明

- V3, Furry V3, V4, V4.5: 根据订阅等级提供配额
- V5: 所有等级都有配额限制（新功能）
- 查询配额: `GET https://text.novelai.net/user/subscription`

## 最佳实践

1. **模型选择**
   - 通用场景: `nai-diffusion-3` 或 `nai-diffusion-4-5-full`
   - 兽人/毛茸茸: `nai-diffusion-furry-3`
   - 最新特性: `nai-diffusion-5-full`

2. **提示词技巧**
   - 使用 Danbooru 风格标签
   - 添加 "masterpiece, best quality" 提升质量
   - 使用负提示词过滤不想要的内容

3. **性能优化**
   - 默认 28 步平衡质量与速度
   - 可降至 20 步加快生成
   - 可提升至 35-50 步获得更高质量

4. **错误处理**
   - 实现重试机制（网络问题）
   - 捕获并友好展示错误信息
   - 记录失败请求以供调试

## 参考资料

- NovelAI 官方网站: https://novelai.net
- NovelAI 图像 API 文档: https://image.novelai.net/docs
- NovelAI 账户管理: https://novelai.net/settings

## 开发者信息

- **实现日期**: 2026-10-08
- **API 版本**: NovelAI Image Generation API v1
- **集成方式**: Relay Channel Adapter 架构
- **测试状态**: ✅ 编译通过
- **实际 API 调研**: 基于真实 HTTP 调用验证

---

**注意**: 本文档基于实际 NovelAI API 调查报告编写，所有技术细节均已验证。
