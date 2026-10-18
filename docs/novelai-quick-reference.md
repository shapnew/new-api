# NovelAI 快速参考

## 支持的模型

```
V3 系列（无需 v4_prompt）:
  - nai-diffusion-3
  - nai-diffusion-furry-3

V4/V4.5/V5 系列（自动添加 v4_prompt）:
  - nai-diffusion-4-curated-preview
  - nai-diffusion-4-full
  - nai-diffusion-4-5-curated
  - nai-diffusion-4-5-full
  - nai-diffusion-5-curated
  - nai-diffusion-5-full
```

## API 调用示例

### 基础调用

```bash
curl https://your-api/v1/images/generations \
  -H "Authorization: Bearer YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "nai-diffusion-3",
    "prompt": "1girl, solo, masterpiece",
    "size": "1024x1024"
  }'
```

### 带负提示词

```json
{
  "model": "nai-diffusion-4-5-full",
  "prompt": "beautiful landscape, mountains",
  "size": "832x1216",
  "extra_fields": {
    "negative_prompt": "lowres, bad anatomy, blurry"
  }
}
```

## 常用尺寸

```
正方形: 1024×1024
竖版:   832×1216, 1024×1536
横版:   1216×832, 1536×1024
最大:   1536×2048
```

## 默认参数

```
steps: 28
scale: 5.0
sampler: k_euler
ucPreset: 0
qualityToggle: true
```

## 采样器选项

```
k_euler
k_euler_ancestral (推荐)
k_dpmpp_2s_ancestral
k_dpmpp_2m
k_dpmpp_sde
k_dpmpp_2m_sde
ddim
k_heun
```

## v4_prompt 结构（自动处理）

V4+ 模型需要以下结构（我们的实现会自动添加）：

```json
{
  "v4_prompt": {
    "caption": {
      "base_caption": "your prompt",
      "char_captions": []
    },
    "use_coords": false,
    "use_order": true
  },
  "v4_negative_prompt": {
    "caption": {
      "base_caption": "negative prompt",
      "char_captions": []
    }
  }
}
```

## 必需的请求头

```
Authorization: Bearer pst-...
Content-Type: application/json
Origin: https://novelai.net
Referer: https://novelai.net/
User-Agent: Mozilla/5.0 ...
```

## 响应格式

NovelAI 返回 ZIP 文件，包含:
- `image_0.png` (第一张图)
- `image_1.png` (第二张，如果 n>1)
- ...

我们的实现自动:
1. 解压 ZIP
2. 提取 PNG 文件
3. 转换为 base64
4. 返回 OpenAI 格式的 JSON

## 常见错误

```
HTTP 400: 参数错误
  - "model X doesn't exist" → 检查模型名
  - "resolution too high" → 降低尺寸

HTTP 500: 通常是参数值不对
  - V4+ 缺 v4_prompt → 我们自动添加
  - steps=0 或尺寸过小

HTTP 000: 网络问题
  - DNS 污染 → 使用代理
```

## 网络要求

⚠️ 中国大陆需要代理访问 novelai.net

## 获取 Token

1. 登录 https://novelai.net
2. 设置 → 账户 → 生成 Persistent API Token
3. 复制 `pst-...` 格式的 Token

## 配额检查

```bash
curl https://text.novelai.net/user/subscription \
  -H "Authorization: Bearer pst-..."
```

返回字段:
- `tier`: 订阅等级 (0=Free, 1=Tablet, 2=Scroll, 3=Opus)
- `active`: 是否有效
- `expiresAt`: 到期时间 (Unix 时间戳)
- `usage.percent`: 使用百分比

## 提示词技巧

推荐格式（Danbooru 风格）:
```
主体, 姿势, masterpiece, best quality, 细节描述

示例:
"1girl, solo, long hair, blue eyes, smile, masterpiece, best quality, detailed face, beautiful lighting"

负提示词:
"lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, blurry"
```

## 快速测试

```bash
# 设置环境变量
export NAI_TOKEN="pst-your-token"
export API_BASE="https://your-api-endpoint"

# 测试调用
curl $API_BASE/v1/images/generations \
  -H "Authorization: Bearer $YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "nai-diffusion-3",
    "prompt": "test image, simple scene",
    "size": "512x512"
  }' | jq
```

## 性能建议

- **快速生成**: steps=20, 512×512
- **平衡质量**: steps=28, 1024×1024 (默认)
- **高质量**: steps=35-50, 1024×1536+

## 模型特点

| 模型 | 特点 | 适用场景 |
|------|------|----------|
| V3 | 基于 SDXL，通用性好 | 大部分场景 |
| Furry V3 | 兽人特化 | 毛茸茸/兽人角色 |
| V4 | 改进架构 | 更好的细节 |
| V4.5 | 进一步优化 | 更高质量 |
| V5 | 最新特性 | 最新功能 |
