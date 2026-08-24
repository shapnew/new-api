# 新版前端升级报告

## 一、项目背景

用户使用的是基于 v1.0.0-rc.11 的旧版 Docker 部署，前端为自定义版本。本次升级目标：

1. 合并上游 v1.0.0-rc.24+ 的新功能和安全修复
2. 保留用户自定义的主页、推广中心、返佣系统等功能
3. 新增游乐场图片/视频生成模式切换
4. 修复 auth/refresh 登录刷新机制

## 二、主要改动

### 2.1 后端（Go）

| 改动 | 文件 | 说明 |
|------|------|------|
| auth/refresh 接口 | `router/api-router.go`, `controller/auth_session.go` | 新增 `/api/user/auth/refresh` 和 `/api/user/auth/logout`，支持 session cookie 刷新 |
| Session 管理重构 | `model/user.go`, `common/constants.go` | 替换旧的 session 方式，支持分布式 session |
| RelayInfo 重构 | `relay/common/relay_info.go` | 新增 OriginalGroupRatio 等字段 |
| 用户模型分类 | `model/model.go` | 新增 supported_endpoint_types 字段 |
| Commission 模块 | `model/commission.go`, `controller/commission.go` | 返佣系统（来自用户本地分支） |
| EndpointMap | `relay/endpointmap/` | 模型端点映射表功能 |

### 2.2 前端

| 改动 | 文件 | 说明 |
|------|------|------|
| 游乐场模式切换 | `playground/index.tsx`, `mode-switcher.tsx` | 新增 Chat/图片/视频 三模式标签 |
| 图片生成面板 | `playground/components/image-gen-panel.tsx` | 图片生成 UI（结构已就绪） |
| 视频生成面板 | `playground/components/video-gen-panel.tsx` | 视频生成 UI（模板中文化） |
| 文件上传 | `playground/components/input/playground-input-tools.tsx` | 支持上传图片和文本文件 |
| 推广中心 | `features/commission/` | 返佣管理、规则、日志、转账 |
| 系统设置-端点映射 | `system-settings/models/model-endpoint-rules-card.tsx` | 模型端点规则配置 |
| 系统设置-推广设置 | `system-settings/commission/` | 返佣开关、层级、防刷配置 |
| i18n 翻译 | `i18n/locales/*.json` | 7 种语言翻译（5274-5359 条） |

### 2.3 接口对齐

| 改动 | 说明 |
|------|------|
| Epay 回调路径 | `/console/topup` → `/wallet`（适配新版前端路由） |
| Commission API | `/api/user/commission/*` 路由已注册，中间件检查 CommissionEnabled |
| CommissionEnabled 映射 | `use-system-config.ts` 新增 `commission_enabled` 字段映射 |

## 三、未完成项

| 项目 | 状态 | 说明 |
|------|------|------|
| 游乐场图片生成面板 | ⚠️ 简化版 | 完整的 ImageGenPanel 组件有 500 运行时错误，当前使用简化占位 |
| 游乐场视频生成面板 | ⚠️ 简化版 | 完整的 VideoGenPanel 组件有 500 运行时错误，当前使用简化占位 |
| 主页自定义主题 | ⚠️ 待配置 | 需要在系统设置中配置 home_page_content |
| 模型过滤 | ✅ 已实现 | 按模型名匹配：图片(image/dall/flux/seedream)，视频(video/wan/kling/seedance/sora) |

## 四、部署方式

### 前后端分离（推荐）

```bash
# 后端
tar -xzf new-api-linux-deploy.tar.gz
chmod +x new-api-linux-amd64
./new-api-linux-amd64

# 前端（nginx）
tar -xzf frontend-dist.tar.gz -C /var/www/html/
```

### nginx 配置示例

```nginx
server {
    listen 80;
    location / {
        root /var/www/html;
        try_files $uri $uri/ /index.html;
    }
    location /api/ {
        proxy_pass http://127.0.0.1:3001;
    }
    location /pg/ {
        proxy_pass http://127.0.0.1:3001;
    }
}
```

## 五、验证清单

- [x] 登录/登出/auth/refresh 认证流程
- [x] 19 个前端路由全部返回 200
- [x] 7 种语言翻译完整
- [x] 推广中心侧边栏+设置页
- [x] 系统设置端点映射页
- [x] 文件上传功能
- [x] 游乐场 Chat/图片/视频 三模式标签
- [x] 视频模板中文（镜头/风格）
- [x] 模型过滤（按名称匹配）
- [x] 推广中心中文翻译（36 条）

## 六、交付文件

| 文件 | 大小 | 用途 |
|------|------|------|
| `frontend-dist.tar.gz` | 16MB | 前端静态文件 |
| `new-api-linux-amd64` | 134MB | Linux 二进制（内嵌前端） |
