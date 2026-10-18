# NovelAI 集成 - 完整源码包说明

## 🎯 自定义功能

### 后端新增
1. **NovelAI 渠道适配器** (`relay/channel/novelai/`)
   - 8个模型支持: V3/V4/V4.5/V5 全系列
   - 自动处理 ZIP 响应并提取图像
   - V4+ 自动使用 v4_prompt 结构
   - 负提示词支持
   - OpenAI 兼容 API

2. **渠道注册** (`relay/relay_adaptor.go`)
   - NovelAI 已在路由中注册

3. **常量定义**
   - `constant/channel.go`: ChannelTypeNovelAI = 62
   - `constant/api_type.go`: APITypeNovelAI = 62

4. **类型映射** (`common/api_type.go`)
   - NovelAI 映射到 APITypeImageGenerations

### 前端已配置
1. **渠道类型** (`web/src/features/channels/constants.ts`)
   - CHANNEL_TYPE_NOVELAI = 62

2. **渠道配置** (`web/src/features/channels/lib/channel-type-config.ts`)
   - 默认 Base URL: https://image.novelai.net
   - 提示信息配置

3. **国际化** (`web/src/i18n/locales/`)
   - 中英文支持

## 📝 前端需要做的事

### ✅ 已完成（无需修改）
- 渠道类型常量定义 ✓
- 渠道配置对象 ✓
- 国际化文本 ✓

### 🎨 可选优化
1. **自定义图标**
   - 当前使用 'OpenAI' 图标
   - 可替换为 NovelAI 专属图标

2. **模型选择器**
   - 可在渠道编辑页添加 8 个模型的下拉选择

3. **参数配置界面**
   - 采样器选择
   - 负提示词输入框
   - 步数/scale 滑块

**但这些都不是必须的，基础功能已完全可用**

## 🚀 使用方式

1. **重新编译后端**
   ```bash
   go build
   ```

2. **重新构建前端**（如果有修改）
   ```bash
   cd web && npm run build
   ```

3. **启动服务**
   ```bash
   ./new-api
   ```

4. **添加渠道**
   - 管理面板 → 渠道管理 → 添加
   - 类型: NovelAI (62)
   - Base URL: https://image.novelai.net
   - 密钥: pst-your-token
   - 启用

## 📋 修改文件清单

### 后端核心文件
- `relay/channel/novelai/adaptor.go` - 主适配器（已修复响应bug）
- `relay/channel/novelai/constant.go` - 模型常量
- `relay/channel/novelai/dto.go` - 数据结构
- `relay/relay_adaptor.go` - 路由注册
- `constant/channel.go` - 渠道类型常量
- `constant/api_type.go` - API类型常量
- `common/api_type.go` - 类型映射

### 前端核心文件
- `web/src/features/channels/constants.ts` - 渠道类型
- `web/src/features/channels/lib/channel-type-config.ts` - 渠道配置
- `web/src/i18n/locales/zh.json` - 中文翻译
- `web/src/i18n/locales/en.json` - 英文翻译

### 其他修改
- `controller/channel-test.go` - 测试支持（可选）
- `controller/system_task_handlers.go` - 任务处理（可选）
- `setting/operation_setting/monitor_setting.go` - 监控设置（可选）

## ⚠️ 注意事项

1. **Token 获取**: https://novelai.net → Settings → Account → API Settings
2. **网络要求**: 中国大陆需要代理访问 novelai.net
3. **计费规则**: 每张图片 = 1 completion_token

---
**前端基础功能已完全配置，可直接使用，无需额外开发**
