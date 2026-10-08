# 🚀 服务器部署指南

## 📦 编译完成

✅ **Linux 版本已编译完成**
- 文件：`new-api-linux-amd64` (133MB)
- 架构：Linux AMD64
- CGO：禁用（无依赖，可在任何 Linux 发行版运行）
- 编译参数：`-s -w`（移除调试信息，减小体积）

---

## 🔧 本次修复内容

### ✅ 修复的问题
1. **返佣任务持久化** - 使用 SystemTask 替代 goroutine，进程崩溃不丢失
2. **数据库错误重试** - 临时错误会自动重试，不会少发返佣
3. **跨数据库兼容** - SQL 查询改为标准写法，支持 MySQL/PostgreSQL/SQLite
4. **前端错误提示** - API 失败时显示红色错误信息

### ⚠️ 未改动的内容
- ✅ 返佣规则配置（百分比、层级等）
- ✅ 邀请码逻辑  
- ✅ 用户关系链
- ✅ 限额检查逻辑
- ✅ 转账功能
- ✅ 统计查询
- ✅ 所有自定义业务逻辑

---

## 📋 部署步骤

### 1. 上传文件到服务器

**Windows 本地 → Linux 服务器**

```bash
# 方法1: 使用 scp
scp D:/new-api/new-api-linux-amd64 user@your-server:/tmp/

# 方法2: 使用 WinSCP / FileZilla 等工具上传
```

### 2. 服务器操作

```bash
# SSH 登录服务器
ssh user@your-server

# 切换到应用目录
cd /path/to/new-api

# 备份当前版本（重要！）
cp new-api new-api.backup.$(date +%Y%m%d_%H%M%S)

# 停止服务
systemctl stop new-api
# 或如果用的是 supervisor
supervisorctl stop new-api
# 或如果是直接运行
pkill new-api

# 替换二进制文件
mv /tmp/new-api-linux-amd64 ./new-api
chmod +x new-api

# 启动服务
systemctl start new-api
# 或
supervisorctl start new-api
# 或
nohup ./new-api > logs/app.log 2>&1 &
```

### 3. 验证部署

```bash
# 检查进程是否运行
ps aux | grep new-api

# 检查端口监听
netstat -tlnp | grep 3000  # 替换为你的端口

# 测试 API
curl http://localhost:3000/api/status

# 查看日志
tail -f logs/app.log
```

---

## 🔍 验证返佣修复

### 检查 SystemTask 表

```sql
-- 连接数据库
mysql -u username -p database_name

-- 查看最近的返佣任务
SELECT * FROM system_tasks 
WHERE type = 'commission_process' 
ORDER BY created_at DESC 
LIMIT 10;

-- 查看任务状态分布
SELECT status, COUNT(*) as count
FROM system_tasks 
WHERE type = 'commission_process' 
GROUP BY status;

-- 应该看到：
-- pending: 待处理的任务
-- running: 正在处理的任务  
-- succeeded: 成功完成的任务
-- failed: 失败的任务（会自动重试）
```

### 测试返佣功能

1. **模拟消费**
   - 使用有邀请人的用户账号
   - 发起一笔 API 调用（消费额度）

2. **检查返佣记录**
```sql
-- 查看最新的返佣记录
SELECT * FROM commission_logs 
ORDER BY created_at DESC 
LIMIT 5;

-- 检查邀请人余额是否增加
SELECT id, username, quota 
FROM users 
WHERE id = <邀请人ID>;
```

3. **检查前端统计**
   - 访问前端统计页面
   - API 失败时应该显示红色错误提示（而不是显示 0）

---

## 📊 监控建议

### 实时监控命令

```bash
# 监控返佣任务创建
watch -n 5 'mysql -u user -ppassword -D dbname -e "SELECT status, COUNT(*) FROM system_tasks WHERE type=\"commission_process\" GROUP BY status;"'

# 监控应用日志中的返佣相关信息
tail -f logs/app.log | grep -i "commission"

# 监控数据库连接数
mysql -u user -ppassword -e "SHOW STATUS LIKE 'Threads_connected';"
```

### 预期改进

修复后你会看到：
- ✅ `system_tasks` 表中出现 `commission_process` 类型的任务
- ✅ 即使服务重启，未完成的返佣任务会自动恢复处理
- ✅ 数据库临时错误（连接超时等）会自动重试
- ✅ 前端统计 API 失败时显示错误，不会误导为 0

---

## ⚠️ 回滚方案

如果新版本有问题，立即回滚：

```bash
# 1. 停止新版本
systemctl stop new-api

# 2. 恢复备份（使用之前备份的文件名）
cp new-api.backup.20261008_122900 new-api

# 3. 重启服务
systemctl start new-api

# 4. 验证
curl http://localhost:3000/api/status
```

---

## 📞 问题排查

### 问题1: 服务启动失败

```bash
# 查看错误日志
journalctl -u new-api -n 50

# 检查端口占用
lsof -i :3000

# 检查文件权限
ls -la new-api
```

### 问题2: 返佣任务未创建

```bash
# 检查数据库连接
mysql -u user -ppassword -e "SELECT 1;"

# 查看应用日志中的数据库错误
grep -i "database\|mysql\|sql" logs/app.log

# 验证 system_tasks 表结构
mysql -u user -ppassword -D dbname -e "DESC system_tasks;"
```

### 问题3: 返佣金额不对

```bash
# 检查配置
mysql -u user -ppassword -D dbname -e "SELECT * FROM options WHERE key LIKE 'Commission%';"

# 检查返佣日志
mysql -u user -ppassword -D dbname -e "SELECT * FROM commission_logs ORDER BY created_at DESC LIMIT 10;"
```

---

## 📝 Git 提交信息

```
fix(commission): use CreateSystemTask with correct parameters

Changes:
- Use model.CreateSystemTask(taskType, payload, state) instead of CreateSystemTask(task)
- Pass payload as map[string]interface{} instead of JSON string
- Remove manual TaskID/CreatedAt/UpdatedAt setting (handled by CreateSystemTask)
- Remove unused time import

This fixes the compilation error and aligns with the SystemTask API design.
```

---

## ✅ 部署检查清单

- [ ] 备份当前运行的二进制文件
- [ ] 备份数据库（可选但推荐）
- [ ] 停止服务
- [ ] 替换二进制文件
- [ ] 设置执行权限
- [ ] 启动服务
- [ ] 验证进程运行
- [ ] 测试 API 可访问
- [ ] 检查 system_tasks 表
- [ ] 测试返佣功能
- [ ] 监控日志 10 分钟

---

## 🎯 预期结果

部署成功后：
1. 服务正常运行，API 正常响应
2. `system_tasks` 表中出现 `commission_process` 任务
3. 用户消费后，返佣任务被创建并处理
4. 邀请人余额正确增加
5. 前端统计功能正常

---

需要帮助？检查日志：`tail -f logs/app.log | grep -E "commission|error|panic"`
