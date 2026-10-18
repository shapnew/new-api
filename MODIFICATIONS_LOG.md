# 修改记录

## NovelAI 图像生成集成

### 后端新增文件
- `relay/channel/novelai/adaptor.go` - NovelAI 适配器（含响应写回修复）
- `relay/channel/novelai/constant.go` - 8个模型常量
- `relay/channel/novelai/dto.go` - 数据结构定义
- `controller/channel-test-lightweight.go` - 轻量级测试实现

### 后端修改文件
- `relay/relay_adaptor.go` - 注册 NovelAI 路由（3处）
- `constant/channel.go` - 添加 ChannelTypeNovelAI = 62
- `constant/api_type.go` - 添加 APITypeNovelAI = 62
- `common/api_type.go` - NovelAI 映射到 ImageGenerations
- `controller/channel-test.go` - 支持轻量级测试模式
- `controller/system_task_handlers.go` - 任务处理支持
- `setting/operation_setting/monitor_setting.go` - 添加 UseLightweightTest 字段

### 前端修改文件
- `web/src/features/channels/constants.ts` - 添加 CHANNEL_TYPE_NOVELAI = 62
- `web/src/features/channels/lib/channel-type-config.ts` - NovelAI 渠道配置
- `web/src/features/system-settings/request-policies/channel-health-section.tsx` - 轻量级测试开关 UI
- `web/src/i18n/locales/zh.json` - 中文国际化（NovelAI + 轻量级测试）
- `web/src/i18n/locales/en.json` - 英文国际化（NovelAI + 轻量级测试）

## 功能特性

### NovelAI 渠道
- ✅ 8个模型支持：V3/V4/V4.5/V5 全系列
- ✅ OpenAI 兼容 API：`/v1/images/generations`
- ✅ 自动 ZIP 解压并提取图像
- ✅ V4+ 自动使用 v4_prompt 结构
- ✅ 负提示词支持（`extra.negative_prompt`）
- ✅ 批量生成支持（`n` 参数）
- ✅ 响应写回客户端（已修复 bug）

### 轻量级测试模式
- ✅ 零 token 消耗
- ✅ 使用 /v1/models 端点测试
- ✅ 前端完整 UI（开关 + 说明）
- ✅ 中英文国际化支持
- ✅ 后端字段支持（`use_lightweight_test`）

## Git 状态
- **HEAD**: `792eba7679079c6c792b95761f66a664fba2c7bd`
- **最近提交**: chore: add packaging script and deployment checklist
- **未提交修改**: 14 个已修改文件
- **未跟踪文件**: NovelAI 源码、文档等
