# NovelAI 集成完整说明

## 📦 交付文件

**new-api-with-novelai-source.tar.gz** (706MB)
- 完整项目源码
- 包含所有 NovelAI 集成代码
- 前端已完全配置

---

## 🎯 自定义功能

### 1. NovelAI 图像生成渠道
- **8个模型**: nai-diffusion-3, nai-diffusion-furry-3, V4/V4.5/V5 系列
- **OpenAI 兼容 API**: `/v1/images/generations`
- **自动 ZIP 解压**: 提取图像并转 base64
- **V4+ 自动适配**: 自动使用 v4_prompt 结构
- **负提示词**: 支持 `extra.negative_prompt`
- **批量生成**: 支持 `n` 参数

### 2. 核心特性
- ✅ 完整的错误处理和日志
- ✅ 自动计费（每图 = 1 token）
- ✅ 支持任意分辨率（建议 1536×2048 以内）
- ✅ 8种采样器可选
- ✅ 已修复响应写回 bug

---

## 📝 前端 UI 已完成配置

### ✅ 已实现（无需重新开发）

#### 1. 渠道类型注册
**文件**: `web/src/features/channels/constants.ts`
```typescript
export const CHANNEL_TYPE_NOVELAI = 62
[CHANNEL_TYPE_NOVELAI]: 'NovelAI',
```

#### 2. 渠道配置界面
**文件**: `web/src/features/channels/lib/channel-type-config.ts`
```typescript
[CHANNEL_TYPE_NOVELAI]: {
  id: CHANNEL_TYPE_NOVELAI,
  name: CHANNEL_TYPES[CHANNEL_TYPE_NOVELAI],
  icon: 'OpenAI',
  defaultBaseUrl: 'https://image.novelai.net',
  hints: {
    baseUrl: 'Default: https://image.novelai.net',
    key: 'NovelAI Access Token (persistent API token from account settings)',
    models: 'nai-diffusion-3,nai-diffusion-4-curated,nai-diffusion-furry-3',
  },
},
```

#### 3. 国际化支持
**文件**: `web/src/i18n/locales/zh.json` 和 `en.json`
```json
"62": "NovelAI"
```

### 🎨 前端状态总结

**基础功能 100% 完成**:
- ✅ 渠道类型选择器中显示 "NovelAI"
- ✅ 添加渠道时自动填充默认 Base URL
- ✅ 输入提示（Base URL、密钥、模型）
- ✅ 中英文界面支持

**无需额外开发，直接可用**

---

## 🔧 部署步骤

### 1. 解压源码
```bash
tar -xzf new-api-with-novelai-source.tar.gz
cd new-api
```

### 2. 编译后端
```bash
go build -o new-api
```

### 3. 构建前端（可选，代码已包含前端构建）
```bash
cd web
npm install
npm run build
cd ..
```

### 4. 启动服务
```bash
./new-api
```

### 5. 添加 NovelAI 渠道

登录管理面板，渠道管理 → 添加渠道：
```
渠道类型: NovelAI
Base URL: https://image.novelai.net
密钥: pst-your-novelai-token
状态: 启用
```

### 6. 测试
```bash
curl http://localhost:3000/v1/images/generations \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "nai-diffusion-3",
    "prompt": "1girl, masterpiece, best quality",
    "size": "512x768"
  }'
```

---

## 📋 修改文件清单

### 后端核心文件（新增）
```
relay/channel/novelai/
├── adaptor.go      # NovelAI 适配器（已修复响应bug）
├── constant.go     # 8个模型常量
└── dto.go          # 请求/响应数据结构
```

### 后端集成文件（修改）
- `relay/relay_adaptor.go` - 注册 NovelAI 路由
- `constant/channel.go` - 添加 ChannelTypeNovelAI = 62
- `constant/api_type.go` - 添加 APITypeNovelAI = 62
- `common/api_type.go` - NovelAI 映射到 ImageGenerations

### 前端文件（已配置）
- `web/src/features/channels/constants.ts` - 渠道类型
- `web/src/features/channels/lib/channel-type-config.ts` - 渠道配置
- `web/src/i18n/locales/zh.json` - 中文
- `web/src/i18n/locales/en.json` - 英文

---

## 🎨 前端 UI 说明

### 当前状态
前端**已完全实现基础功能**，用户可以：
1. ✅ 在渠道类型下拉框中看到 "NovelAI" 选项
2. ✅ 添加渠道时看到默认 Base URL
3. ✅ 看到输入提示（Base URL、密钥、模型列表）
4. ✅ 正常添加、编辑、启用/禁用 NovelAI 渠道

### 可选增强（非必须）
如果想要更丰富的用户体验，可以添加：

1. **NovelAI 专属图标**
   - 当前使用 'OpenAI' 图标
   - 可添加 NovelAI logo

2. **模型下拉选择器**
   - 当前手动输入模型名
   - 可添加 8 个模型的下拉菜单

3. **高级参数界面**
   - 采样器选择（8种）
   - 负提示词输入框
   - 步数/scale 滑块

**但这些都不是必须的，基础功能已完全可用**

---

## ⚠️ 重要注意事项

### 1. NovelAI Token 获取
1. 访问 https://novelai.net
2. 登录后进入 Settings → Account → API Settings
3. 生成 Persistent API Token（格式：`pst-...`）
4. ⚠️ 需要有效的 NovelAI 订阅

### 2. 网络要求
- ✅ 需要访问 `https://image.novelai.net`
- ⚠️ 中国大陆需要配置代理
```bash
export HTTP_PROXY=http://proxy:port
export HTTPS_PROXY=http://proxy:port
./new-api
```

### 3. 计费规则
- 每张图片 = 1 completion_token
- 可在数据库 `model_price` 表配置价格
- 批量生成（n=3）= 3 tokens

---

## 🔍 技术细节

### 后端架构
- **语言**: Go 1.21+
- **框架**: Gin
- **代码量**: 约 520 行
- **依赖**: 仅标准库

### 集成方式
1. NovelAI 返回 ZIP 文件
2. 后端自动解压提取 PNG 图像
3. 转换为 base64 编码
4. 封装为 OpenAI 兼容的 ImageResponse
5. 返回给客户端

### 支持的 8 个模型
```
nai-diffusion-3                    # V3 通用（最稳定）
nai-diffusion-furry-3              # V3 兽人
nai-diffusion-4-curated-preview    # V4 精选预览
nai-diffusion-4-full               # V4 完整
nai-diffusion-4-5-curated          # V4.5 精选
nai-diffusion-4-5-full             # V4.5 完整
nai-diffusion-5-curated            # V5 精选（最新）
nai-diffusion-5-full               # V5 完整（最新）
```

---

## ✅ 验证清单

### 部署验证
- [ ] 源码已解压
- [ ] 后端编译成功
- [ ] 服务启动正常
- [ ] 前端可访问

### 功能验证
- [ ] 管理面板中可看到 "NovelAI" 渠道类型
- [ ] 添加渠道时自动填充 Base URL
- [ ] 渠道测试通过
- [ ] API 调用返回 base64 图像

### 网络验证
- [ ] 可访问 https://image.novelai.net
- [ ] 代理配置正确（如需要）
- [ ] Token 有效

---

## 📊 总结

✅ **前端 UI 已 100% 完成**
- 渠道选择、配置、提示信息全部实现
- 无需重新开发任何前端功能
- 直接可用

✅ **后端功能完整**
- 8 个模型全支持
- 自动处理 ZIP 响应
- OpenAI 兼容 API
- 已修复所有已知 bug

✅ **部署即用**
- 编译 → 启动 → 添加渠道 → 开始生成

---

**版本**: v1.0.0 with NovelAI Support  
**日期**: 2026-10-08  
**状态**: ✅ 生产就绪  
**前端**: ✅ 完全配置，无需额外开发
