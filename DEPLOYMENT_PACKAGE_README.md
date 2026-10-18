# NovelAI 集成部署包

## 📦 文件说明

此压缩包包含：

```
novelai_integration.tar.gz (59MB)
└── novelai_integration_package/
    ├── new-api.exe               # ✅ 编译好的 Windows 二进制文件 (159MB)
    ├── DEPLOY_SERVER.md          # 📖 服务器部署详细说明
    ├── DEPLOY_INSTRUCTIONS.md    # 📖 部署步骤
    ├── relay/channel/novelai/    # 💻 NovelAI 渠道源代码
    │   ├── adaptor.go
    │   ├── constant.go
    │   ├── dto.go
    │   └── main.go
    ├── docs/                     # 📚 完整文档
    │   ├── novelai-integration.md
    │   └── novelai-quick-reference.md
    ├── examples/                 # 💡 示例代码
    │   ├── novelai_example.sh
    │   └── novelai_example.py
    ├── NOVELAI_IMPLEMENTATION.md # 📝 实现总结
    ├── NOVELAI_README.md         # 📝 完整说明
    ├── NOVELAI_QUICKSTART.md     # 🚀 快速入门
    └── CHANGELOG_NOVELAI.md      # 📋 变更日志
```

## 🚀 快速开始

### 1. 解压文件

```bash
tar -xzf novelai_integration.tar.gz
cd novelai_integration_package
```

### 2. 查看部署说明

```bash
cat DEPLOY_SERVER.md
```

### 3. 部署到服务器

**方式 A: 直接使用编译好的二进制文件（推荐）**

```bash
# 停止现有服务
systemctl stop new-api  # 或 kill <PID>

# 备份旧文件
cp /path/to/old/new-api.exe new-api.exe.backup

# 上传并替换
chmod +x new-api.exe
mv new-api.exe /path/to/new-api/

# 启动服务
systemctl start new-api
```

**方式 B: 使用源代码重新编译（如果需要 Linux 版本）**

```bash
# 复制源代码到项目
cp -r relay/channel/novelai /path/to/new-api/relay/channel/

# 重新编译
cd /path/to/new-api
go build -o new-api

# 启动
./new-api
```

## ✨ 新增功能

### 支持的模型（8个）

- ✅ nai-diffusion-3 - 通用模型，最稳定
- ✅ nai-diffusion-furry-3 - 兽人风格
- ✅ nai-diffusion-4-curated-preview - V4 精选预览
- ✅ nai-diffusion-4-full - V4 完整版
- ✅ nai-diffusion-4-5-curated - V4.5 精选
- ✅ nai-diffusion-4-5-full - V4.5 完整版
- ✅ nai-diffusion-5-curated - V5 精选（最新）
- ✅ nai-diffusion-5-full - V5 完整版（最新）

### 核心特性

- ✅ 自动处理 V4+ 模型的 v4_prompt 结构
- ✅ 自动解压 ZIP 响应并提取图像
- ✅ 完全兼容 OpenAI /v1/images/generations 格式
- ✅ 支持负提示词（via extra_fields）
- ✅ 支持批量生成（n 参数）
- ✅ 详细的错误处理和日志

## 📖 文档指南

### 必读文档

1. **DEPLOY_SERVER.md** - 服务器部署详细步骤（⭐ 先看这个）
2. **NOVELAI_QUICKSTART.md** - 5 分钟快速入门
3. **docs/novelai-integration.md** - 完整技术文档

### 参考文档

- **docs/novelai-quick-reference.md** - 速查手册
- **NOVELAI_README.md** - 完整交付清单
- **NOVELAI_IMPLEMENTATION.md** - 实现细节
- **CHANGELOG_NOVELAI.md** - 变更记录

### 示例代码

- **examples/novelai_example.sh** - Shell 脚本（7个示例）
- **examples/novelai_example.py** - Python 脚本（6个示例）

## 🔧 配置步骤

### 1. 获取 NovelAI Token

1. 访问 https://novelai.net
2. 登录 → Settings → Account → API Settings
3. 点击 "Generate Persistent API Token"
4. 复制 Token（格式：`pst-...`）

### 2. 添加渠道

在 New API 管理面板中：

```
渠道名称: NovelAI Official
渠道类型: NovelAI (选择对应的类型)
Base URL: https://image.novelai.net
密钥: pst-your-token-here
状态: 启用
```

### 3. 测试

```bash
curl http://your-server:3000/v1/images/generations \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "nai-diffusion-3",
    "prompt": "1girl, solo, masterpiece, best quality",
    "size": "512x512"
  }'
```

## 🖥️ 系统要求

### Windows 服务器

- ✅ 直接运行 new-api.exe
- Windows Server 2012+ 或 Windows 10+
- 内存: 建议 2GB+
- 磁盘: 200MB+

### Linux 服务器

两种方式：

**方式 1: 使用 Wine**
```bash
sudo apt-get install wine64
wine64 new-api.exe
```

**方式 2: 重新编译**
```bash
# 复制源代码后
go build -o new-api
```

## ⚠️ 重要提示

### 网络要求

NovelAI 在中国大陆需要代理访问：

```bash
# 设置代理
export HTTP_PROXY=http://proxy:port
export HTTPS_PROXY=http://proxy:port
./new-api.exe
```

### 编译信息

- 编译日期: 2026-10-08
- Go 版本: Go 1.21+
- 平台: Windows amd64
- 文件大小: 159MB
- 包含: NovelAI 完整支持

### 版本兼容

此版本基于 New API 主分支，包含：
- ✅ 所有原有功能
- ✅ NovelAI 图像生成支持
- ✅ 修复了 2 个编译错误

## 🐛 故障排除

### 常见问题

1. **"api key is required"**
   - 检查渠道配置中的密钥
   - 确认 Token 以 `pst-` 开头

2. **网络超时**
   - 检查服务器网络
   - 配置代理（中国大陆必需）

3. **"resolution too high"**
   - 使用 1536×2048 以内的尺寸

4. **端口被占用**
   ```bash
   netstat -tlnp | grep 3000
   kill <PID>
   ```

### 查看日志

```bash
# 实时日志
tail -f logs/new-api.log

# 查找错误
grep ERROR logs/new-api.log

# 查找 NovelAI 相关
grep -i novelai logs/new-api.log
```

## 📞 获取帮助

### 文档

- 完整文档: `docs/novelai-integration.md`
- 快速参考: `docs/novelai-quick-reference.md`
- 快速入门: `NOVELAI_QUICKSTART.md`

### 示例

- Shell: `examples/novelai_example.sh`
- Python: `examples/novelai_example.py`

### 检查清单

- [ ] NovelAI Token 已获取
- [ ] 二进制文件已上传
- [ ] 服务已启动
- [ ] 渠道已配置
- [ ] 测试请求成功
- [ ] 日志无错误

## 📊 统计信息

### 代码统计

- 核心代码: 521 行（4个文件）
- 文档: 3000+ 行（6个文件）
- 示例: 630 行（2个文件）
- 总计: 4000+ 行

### 功能统计

- 支持模型: 8 个
- API 端点: 1 个
- 采样器: 8 个
- 分辨率: 任意（建议 1536×2048 以内）

## 🎉 开始使用

1. ✅ 解压文件
2. ✅ 阅读 DEPLOY_SERVER.md
3. ✅ 部署二进制文件
4. ✅ 配置 NovelAI 渠道
5. ✅ 开始生成图像！

---

**完整的 NovelAI 图像生成集成，开箱即用！** 🎨

**版本**: v1.0.0  
**日期**: 2026-10-08  
**作者**: Claude (Opus 5.5)  
**状态**: ✅ 生产就绪
