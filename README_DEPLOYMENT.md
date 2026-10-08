# 🎯 返佣系统修复 - 快速开始

## 📦 文件清单

### 1. 可执行文件
- **`new-api-linux-amd64`** (133MB) - Linux AMD64 编译版本，可直接在服务器运行

### 2. 部署文档
- **`DEPLOYMENT_GUIDE.md`** - 详细部署指南（包含回滚方案）
- **`deploy.sh`** - 自动化部署脚本
- **`verify_commission.sh`** - 数据库验证脚本

### 3. 技术文档
- **`PR_6539_SUMMARY.md`** - 修复问题总结
- **`COMMISSION_FIXES_APPLIED.md`** - 已应用的修复清单

---

## ⚡ 快速部署（3 步）

### 第 1 步：上传文件

```bash
# 从 Windows 上传到 Linux 服务器
scp new-api-linux-amd64 user@server:/tmp/
scp deploy.sh user@server:/tmp/
scp verify_commission.sh user@server:/tmp/
```

### 第 2 步：运行部署脚本

```bash
# SSH 登录服务器
ssh user@server

# 修改脚本中的配置
vim /tmp/deploy.sh
# 修改这几行：
#   APP_DIR="/path/to/new-api"        # 改为你的实际路径
#   SERVICE_NAME="new-api"            # 改为你的服务名
#   USE_SYSTEMD=true                  # 如果不用 systemd 改为 false

# 运行部署
chmod +x /tmp/deploy.sh
sudo /tmp/deploy.sh
```

### 第 3 步：验证返佣系统

```bash
# 修改数据库配置
vim /tmp/verify_commission.sh
# 修改这几行：
#   DB_HOST="localhost"
#   DB_NAME="new_api"
#   DB_USER="root"
#   DB_PASS="your_password"

# 运行验证
chmod +x /tmp/verify_commission.sh
/tmp/verify_commission.sh
```

---

## 🔍 本次修复内容

### ✅ 修复的问题
1. **任务持久化** - 返佣任务不再因进程崩溃而丢失
2. **错误重试** - 数据库临时错误会自动重试
3. **跨数据库兼容** - 支持 MySQL/PostgreSQL/SQLite
4. **前端错误提示** - API 失败时显示红色错误

### 🛡️ 保持不变
- ✅ 所有返佣规则配置
- ✅ 邀请码逻辑
- ✅ 用户关系链
- ✅ 限额检查
- ✅ 转账功能
- ✅ 统计查询
- ✅ **所有自定义业务逻辑**

---

## 📊 验证检查清单

部署后检查这些：

```bash
# 1. 服务是否运行
systemctl status new-api

# 2. API 是否响应
curl http://localhost:3000/api/status

# 3. 数据库中是否有返佣任务
mysql -u user -p -D dbname -e "SELECT COUNT(*) FROM system_tasks WHERE type='commission_process';"

# 4. 监控日志
tail -f /path/to/logs/app.log | grep commission
```

---

## ⚠️ 出问题了？立即回滚

```bash
# 停止服务
sudo systemctl stop new-api

# 恢复备份（文件名会显示在部署脚本输出中）
cp new-api.backup.20261008_123456 new-api

# 重启服务
sudo systemctl start new-api
```

---

## 🆘 常见问题

### Q1: 部署后服务启动失败
**A:** 检查日志 `journalctl -u new-api -n 50` 或 `tail -f logs/app.log`

### Q2: 返佣任务未创建
**A:** 
1. 检查数据库连接是否正常
2. 运行 `verify_commission.sh` 查看详情
3. 检查 `system_tasks` 表是否存在

### Q3: 返佣金额不对
**A:** 
```sql
-- 检查配置
SELECT * FROM options WHERE `key` LIKE 'Commission%';

-- 检查返佣记录
SELECT * FROM commission_logs ORDER BY created_at DESC LIMIT 10;
```

---

## 📞 需要帮助？

1. 查看 **`DEPLOYMENT_GUIDE.md`** 获取详细步骤
2. 运行 **`verify_commission.sh`** 诊断问题
3. 检查应用日志：`tail -f logs/app.log | grep -i error`

---

## 🎉 部署成功后

你会看到：
- ✅ `system_tasks` 表中出现 `commission_process` 任务
- ✅ 用户消费后，返佣自动发放
- ✅ 邀请人余额正确增加
- ✅ 即使服务重启，未完成的任务会继续处理

---

**Git Commit:** `a5383d559`  
**编译时间:** 2026-10-08  
**文件大小:** 133MB  
**架构:** Linux AMD64
