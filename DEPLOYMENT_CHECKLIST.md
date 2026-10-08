# 🚀 返佣系统修复 - 部署清单

**构建时间:** 2026-10-08 12:29  
**Git Commit:** `5eab03c67`  
**状态:** ✅ 已编译，待部署

---

## 📦 部署包内容

### 必需文件
1. ✅ **new-api-linux-amd64** (133MB) - 编译好的 Linux 可执行文件
2. ✅ **deploy.sh** (3.8KB) - 自动化部署脚本
3. ✅ **verify_commission.sh** (4.1KB) - 数据库验证脚本
4. ✅ **README_DEPLOYMENT.md** (3.6KB) - 快速开始指南
5. ✅ **DEPLOYMENT_GUIDE.md** (5.9KB) - 详细部署文档

### 可选文件
- **package.sh** - 打包脚本（方便一次性传输）

---

## 🎯 部署前检查

### 本地检查
- [x] 代码编译成功
- [x] 文件权限正确（deploy.sh, verify_commission.sh 可执行）
- [x] 所有文档齐全
- [x] Git 提交完成

### 服务器准备
- [ ] 服务器 SSH 可访问
- [ ] 有 sudo 权限或 root 权限
- [ ] 应用目录路径确认
- [ ] 数据库连接信息确认
- [ ] 当前版本已备份

---

## ⚡ 三种部署方式

### 方式 1: 打包传输（推荐）

```bash
# 本地 Windows (Git Bash)
cd D:/new-api
./package.sh

# 会生成: new-api-deployment-20261008_123456.tar.gz
# 上传到服务器
scp new-api-deployment-*.tar.gz user@server:/tmp/

# 服务器操作
ssh user@server
cd /tmp
tar xzf new-api-deployment-*.tar.gz
chmod +x deploy.sh verify_commission.sh

# 修改 deploy.sh 配置，然后运行
vim deploy.sh  # 修改 APP_DIR, SERVICE_NAME 等
sudo ./deploy.sh
```

### 方式 2: 单文件传输

```bash
# 只传可执行文件（适合快速更新）
scp D:/new-api/new-api-linux-amd64 user@server:/tmp/

# 服务器手动部署
ssh user@server
cd /path/to/new-api
cp new-api new-api.backup.$(date +%Y%m%d_%H%M%S)
systemctl stop new-api
mv /tmp/new-api-linux-amd64 ./new-api
chmod +x new-api
systemctl start new-api
```

### 方式 3: Git 拉取（如果服务器有 Go 环境）

```bash
# 服务器操作
ssh user@server
cd /path/to/new-api

# 拉取最新代码
git pull origin main  # 或 git pull fork main

# 编译
go build -ldflags "-s -w" -o new-api

# 部署
systemctl stop new-api
systemctl start new-api
```

---

## 🔍 部署后验证

### 1. 基础验证（3 分钟内完成）

```bash
# 检查服务状态
systemctl status new-api

# 检查进程
ps aux | grep new-api

# 检查端口
netstat -tlnp | grep 3000

# 测试 API
curl http://localhost:3000/api/status
```

### 2. 返佣系统验证（5 分钟）

```bash
# 运行验证脚本
cd /tmp
vim verify_commission.sh  # 修改数据库配置
./verify_commission.sh

# 预期输出：
# ✅ system_tasks 表存在
# 🔵 待处理: X
# ✅ 成功: Y
# 最近 5 条返佣任务
```

### 3. 功能测试（10 分钟）

```bash
# 1. 使用有邀请人的用户账号
# 2. 发起一笔 API 调用（消费额度）
# 3. 检查数据库

# 查看返佣任务是否创建
mysql -u user -p -D dbname -e "
SELECT * FROM system_tasks 
WHERE type='commission_process' 
ORDER BY created_at DESC LIMIT 1;
"

# 查看返佣是否发放
mysql -u user -p -D dbname -e "
SELECT * FROM commission_logs 
ORDER BY created_at DESC LIMIT 1;
"

# 查看邀请人余额是否增加
mysql -u user -p -D dbname -e "
SELECT id, username, quota 
FROM users 
WHERE id=<邀请人ID>;
"
```

---

## 📊 预期改进

部署成功后你会看到：

### 数据库层面
- ✅ `system_tasks` 表中出现 `commission_process` 类型的任务
- ✅ 任务状态正常流转：pending → running → succeeded
- ✅ 失败的任务会自动重试

### 系统层面
- ✅ 进程崩溃后，未完成的返佣任务自动恢复
- ✅ 数据库临时错误（连接超时等）会重试，不会丢失返佣
- ✅ 日志中不再出现返佣相关的数据库错误

### 用户层面
- ✅ 返佣发放更及时、更可靠
- ✅ 前端统计 API 失败时显示错误提示（红色），而不是误导性的 0

---

## ⚠️ 回滚计划

如果部署后发现问题：

```bash
# 1. 立即停止服务
sudo systemctl stop new-api

# 2. 恢复备份（文件名在部署时会显示）
cp new-api.backup.20261008_123456 new-api

# 3. 重启服务
sudo systemctl start new-api

# 4. 验证回滚成功
curl http://localhost:3000/api/status
systemctl status new-api
```

**回滚后影响:**
- 返佣功能恢复到旧版本行为
- 新创建的 `system_tasks` 记录不影响旧版本运行
- 已发放的返佣不受影响

---

## 🐛 已知问题和解决方案

### 问题 1: 服务启动失败 - "permission denied"
**原因:** 二进制文件没有执行权限  
**解决:** `chmod +x new-api`

### 问题 2: system_tasks 表不存在
**原因:** 数据库未迁移  
**解决:** 启动应用会自动创建表，如果没有，检查数据库连接

### 问题 3: 返佣任务一直是 pending 状态
**原因:** 后台任务处理器未启动  
**解决:** 检查日志，确认 SystemTask 处理器是否正常启动

### 问题 4: 推送到 fork 失败
**原因:** 网络问题或认证问题  
**解决:** 
```bash
# 检查远程仓库
git remote -v

# 重新推送
git push fork main --force-with-lease
```

---

## 📞 获取帮助

### 日志位置
- **应用日志:** `/path/to/new-api/logs/app.log`
- **系统日志:** `journalctl -u new-api -n 100`

### 检查命令
```bash
# 实时监控日志
tail -f logs/app.log | grep -E "commission|error|panic"

# 检查数据库连接
mysql -u user -p -e "SELECT 1;"

# 检查返佣任务队列
watch -n 5 'mysql -u user -p -D dbname -e "SELECT status, COUNT(*) FROM system_tasks WHERE type=\"commission_process\" GROUP BY status;"'
```

---

## ✅ 部署完成标志

当你看到以下所有检查都通过时，说明部署成功：

- [x] 服务正常运行（systemctl status 显示 active）
- [x] API 正常响应（curl 返回 200）
- [x] system_tasks 表存在且有记录
- [x] 测试消费后，返佣任务被创建
- [x] 返佣金额正确发放到邀请人账户
- [x] 日志中无错误信息

---

**🎉 部署成功后，你的返佣系统将更加稳定可靠！**

---

## 📚 相关文档

- 快速开始: `README_DEPLOYMENT.md`
- 详细指南: `DEPLOYMENT_GUIDE.md`
- 问题修复: `PR_6539_SUMMARY.md`
- 修复清单: `COMMISSION_FIXES_APPLIED.md`
