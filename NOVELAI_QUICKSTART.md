# NovelAI 快速入门指南

5 分钟让 NovelAI 图像生成跑起来！

## Step 1: 获取 NovelAI Token

1. 访问 https://novelai.net 并登录
2. 点击右上角头像 → Settings
3. 进入 Account 标签页
4. 找到 "API Settings" 部分
5. 点击 "Generate Persistent API Token"
6. 复制生成的 Token（格式：`pst-xxxxxxxx...`）

💡 **提示**: 这个 Token 只显示一次，请妥善保存！

## Step 2: 配置 New API 渠道

### 在管理界面添加渠道

1. 登录 New API 管理面板
2. 导航到 "渠道" → "添加渠道"
3. 填写配置：

```yaml
渠道名称: NovelAI Official
渠道类型: NovelAI
Base URL: https://image.novelai.net
密钥: pst-xxxxxxxx...  (刚才复制的 Token)
状态: 已启用
优先级: 0
```

4. 点击 "提交" 保存

### 或使用命令行

```bash
# 假设你有管理 API
curl -X POST https://your-api/admin/channels \
  -H "Authorization: Bearer YOUR_ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "NovelAI Official",
    "type": "novelai",
    "base_url": "https://image.novelai.net",
    "key": "pst-your-token-here",
    "status": "enabled"
  }'
```

## Step 3: 测试调用

### 使用 curl

```bash
curl https://your-api/v1/images/generations \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "nai-diffusion-3",
    "prompt": "1girl, solo, masterpiece, best quality",
    "size": "512x512"
  }' | jq -r '.data[0].b64_json' | base64 -d > test.png
```

### 使用 Python

```python
import requests
import base64

response = requests.post(
    "https://your-api/v1/images/generations",
    headers={
        "Authorization": "Bearer YOUR_API_KEY",
        "Content-Type": "application/json"
    },
    json={
        "model": "nai-diffusion-3",
        "prompt": "1girl, solo, masterpiece, best quality",
        "size": "512x512"
    }
)

image_data = base64.b64decode(response.json()["data"][0]["b64_json"])
with open("test.png", "wb") as f:
    f.write(image_data)

print("✅ 图像已保存为 test.png")
```

### 使用示例脚本

```bash
# Shell 版本
cd examples
./novelai_example.sh

# Python 版本
python3 novelai_example.py
```

## 常用模型

### 推荐模型

```
nai-diffusion-3           # 通用场景，最稳定
nai-diffusion-4-5-full    # 更高质量
nai-diffusion-5-full      # 最新特性（需要配额）
```

### 特殊场景

```
nai-diffusion-furry-3     # 兽人/毛茸茸角色
```

## 常用尺寸

```
快速测试:  512x512
标准:      1024x1024
竖版:      832x1216
横版:      1216x832
```

## 提示词模板

### 人物

```
1girl, solo, beautiful, detailed face, masterpiece, best quality
```

### 风景

```
beautiful landscape, mountains, sunset, masterpiece, highly detailed
```

### 带负提示词

```json
{
  "prompt": "1girl, solo, masterpiece",
  "extra_fields": {
    "negative_prompt": "lowres, bad anatomy, blurry"
  }
}
```

## 故障排除

### 问题: 网络超时

**原因**: NovelAI 在中国大陆需要代理

**解决**:
- 部署在海外服务器（推荐）
- 或配置透明代理

### 问题: "api key is required"

**原因**: 渠道未配置或 Token 错误

**解决**:
1. 检查渠道配置中的密钥字段
2. 确认 Token 以 `pst-` 开头
3. 验证 Token 有效性：
   ```bash
   curl https://text.novelai.net/user/subscription \
     -H "Authorization: Bearer pst-..."
   ```

### 问题: "resolution too high"

**原因**: 尺寸超过限制

**解决**: 使用 1536×2048 以内的尺寸

### 问题: HTTP 500 错误

**可能原因**: 参数错误

**解决**: 
- 检查模型名称拼写
- 确认尺寸合法
- 查看 New API 日志

## 下一步

### 📚 阅读完整文档

- [完整集成文档](docs/novelai-integration.md) - 详细技术说明
- [快速参考](docs/novelai-quick-reference.md) - 速查手册

### 💻 查看示例代码

- [Shell 脚本](examples/novelai_example.sh) - 7 个示例
- [Python 脚本](examples/novelai_example.py) - 6 个示例

### 🔧 高级配置

- 自定义采样器
- 调整步数和 CFG Scale
- 批量生成

## 获取帮助

### 检查清单

- [ ] NovelAI Token 有效且正确配置
- [ ] 渠道状态为"已启用"
- [ ] 网络可以访问 image.novelai.net
- [ ] 提示词非空
- [ ] 尺寸在限制范围内
- [ ] API Key 有效

### 查看日志

```bash
# New API 日志
tail -f logs/new-api.log

# 查找错误
grep ERROR logs/new-api.log
```

### 测试连通性

```bash
# 测试 NovelAI API
curl -I https://image.novelai.net

# 测试 Token
curl https://text.novelai.net/user/subscription \
  -H "Authorization: Bearer pst-..."
```

## 性能提示

### 快速测试

```
尺寸: 512×512
步数: 20
模型: nai-diffusion-3
```

### 高质量

```
尺寸: 1024×1536
步数: 35
模型: nai-diffusion-4-5-full
```

### 批量生成

```json
{
  "n": 4,
  "size": "512x512"
}
```

## 费用说明

NovelAI 使用订阅制：

- **Paper** (Free): 有限配额
- **Tablet** ($10/月): 中等配额
- **Scroll** ($15/月): 高配额
- **Opus** ($25/月): 无限配额（V5 除外）

查询当前配额：
```bash
curl https://text.novelai.net/user/subscription \
  -H "Authorization: Bearer pst-..."
```

## 总结

就这么简单！三步完成：

1. ✅ 获取 NovelAI Token
2. ✅ 配置 New API 渠道
3. ✅ 发送测试请求

现在你可以开始生成精美的 AI 图像了！🎨

---

**需要更多帮助？**

- 📖 查看[完整文档](docs/novelai-integration.md)
- 💻 运行[示例脚本](examples/)
- 🐛 查看[故障排除](docs/novelai-integration.md#故障排除)

**祝使用愉快！** 🚀
