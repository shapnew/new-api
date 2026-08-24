# 硅基进化 new-api 部署说明

## 本次更新内容

### 1. 可配置模型端点映射表（endpointmap）

管理员可在后台为任意模型指定上游端点，无需改代码。默认关闭，配了才生效，关掉即回原路。

**支持的格式：**

| 格式 | 能力 | 适用场景 |
|---|---|---|
| embedding / rerank / openai_image | 端点重写 + 格式转换 | Dashscope 原生端点、特殊上游格式 |
| openai / claude / gemini / openai_responses / openai_audio / openai_realtime | 仅端点重写 | 自建中转的特殊路径 |

**配置方式：** 系统设置 → 模型与路由 → 模型端点映射

**配置示例（Dashscope 文本向量）：**
```json
{
  "enabled": true,
  "rules": [
    {
      "name": "dashscope text embedding",
      "match": "aliyun/text-embedding-v4",
      "relay_format": "embedding",
      "endpoint": "",
      "request_converter": "dashscope_text",
      "response_converter": "dashscope_embedding"
    }
  ]
}
```

### 2. 游乐场（Playground）全功能升级

**三模式切换：** Chat / Image / Video

**聊天模式：**
- 附件上传：图片（支持 vision 多模态）+ 文本文件（拼入 prompt）
- 导出：Markdown / CSV（表格）/ JSON

**图片生成模式：**
- 6 个结构化模板（人像/风景/产品/插画/标志/建筑）+ 实时组装预览
- 26 种尺寸（1K/2K/4K × 13 种宽高比）
- @N 多图引用标签（点击插入 prompt）
- 校准进度条 + 阶段文案
- 历史记录网格（下载/复用提示词/复制）

**视频生成模式：**
- 支持 wan2.7 / happyhorse / seedance 2.0
- i2v 图生视频：首帧上传（必选）+ 尾帧（可选）
- 追加式快捷词 chips（运镜/风格）
- spinner + 计时器进度显示

**通用：**
- 模型过滤：图片 tab 只显示生图模型，视频 tab 只显示 wan/happyhorse/seedance
- 分辨率联动：模型名含 1080p → 默认 1080P，含 720p → 默认 720P
- 参数元数据条：显示模型/尺寸/比例/时长/耗时

### 3. Bug 修复

- 图片 tab 500 错误修复（Path2RelayMode 未识别 /pg/images/generations）
- playgroundRelay 必须传入正确 relayFormat（之前始终用 OpenAI 格式）
- 视频任务状态轮询提取 error message 显示给用户
- localStorage 图片历史 data: URL 不存储（防止撑爆）
- 9 处裸类型断言加 ok 检查
- resp.Body 改 defer 关闭
- playground body size 限制

---

## 部署步骤

### 1. 上传二进制

```bash
# 上传到服务器
scp new-api-linux-amd64 user@server:/path/to/new-api/

# 替换旧二进制
cd /path/to/new-api
mv new-api new-api.bak  # 备份旧版
mv new-api-linux-amd64 new-api
chmod +x new-api
```

### 2. 重启服务

```bash
# 方式一：systemd
sudo systemctl restart new-api

# 方式二：手动
pkill -f new-api
./new-api &
```

### 3. 数据库迁移

新版本会自动创建 `model_probes` 表（探测记录），无需手动操作。

如果 `commission_rules` 表报错（旧版有 decimal(5,4) 问题），需要先备份再重建：

```sql
-- 1. 备份现有数据
CREATE TABLE commission_rules_backup AS SELECT * FROM commission_rules;

-- 2. 删除旧表
DROP TABLE IF EXISTS commission_rules;

-- 3. 重启服务，新版本会自动创建正确的表结构
-- 4. 验证新表创建成功后，如需恢复历史规则数据：
-- INSERT INTO commission_rules SELECT * FROM commission_rules_backup;
-- 5. 确认无误后删除备份表：DROP TABLE IF EXISTS commission_rules_backup;
```

### 4. 配置模型端点映射（可选）

登录后台 → 系统设置 → 模型与路由 → 模型端点映射：
1. 打开开关
2. 添加规则（参考上方配置示例）
3. 点击保存

### 5. 验证

```bash
# 测试聊天
curl -X POST http://your-server:3001/v1/chat/completions \
  -H "Authorization: Bearer your-token" \
  -H "Content-Type: application/json" \
  -d '{"model":"your-model","messages":[{"role":"user","content":"hi"}]}'

# 测试游乐场
# 浏览器访问 http://your-server:3001/playground
```

---

## 游乐场使用指南

### 访问
浏览器打开 `http://your-server:3001/playground`

### 聊天
1. 底部选择模型和分组
2. 输入框输入问题，点击发送
3. 附件：点击📎上传图片（支持 vision 模型）或文本文件

### 生图
1. 点击顶部"图片"标签
2. 选择生图模型（如 gpt-image-2）
3. 可选：点击"模板"快速填入提示词模板
4. 可选：点击"添加参考图"上传参考图，点击 @1 标签插入引用
5. 设置尺寸/质量/数量，点击"生成"

### 生视频
1. 点击顶部"视频"标签
2. 选择视频模型（wan2.7 / happyhorse / seedance）
3. 输入提示词，可点击快捷词芯片（运镜/风格）
4. 如果模型支持图生视频（i2v），上传首帧参考图
5. 设置时长/比例/分辨率，点击"生成视频"

### 导出
聊天模式底部工具栏：Export 按钮 → Markdown / CSV / JSON

---

## 注意事项

1. **磁盘空间：** 游乐场图片/视频生成会消耗上游 API 额度，监控磁盘和额度
2. **session 密钥：** 建议在 `.env` 中设置固定的 `SESSION_SECRET`，否则重启后所有用户需重新登录
3. **模型端点映射：** 默认关闭，不影响现有功能；开启后按规则匹配，未命中走原路
4. **seedance-2-0：** 需要上游（foxapi）配置支持此模型，否则返回 model_not_found
