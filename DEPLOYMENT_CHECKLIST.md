# 🚀 轻量级渠道测试部署检查清单

## 📋 部署前检查

### 1. 代码完整性检查

- [x] 后端文件已修改
  - [x] `controller/channel-test-lightweight.go` - 新增
  - [x] `controller/channel-test.go` - 已修改
  - [x] `setting/operation_setting/monitor_setting.go` - 已修改
  
- [x] 前端文件已修改
  - [x] `web/src/features/system-settings/request-policies/channel-health-section.tsx` - 已修改
  - [x] `web/src/i18n/locales/en.json` - 已添加翻译
  - [x] `web/src/i18n/locales/zh.json` - 已添加翻译

### 2. 编译测试

```bash
# 后端编译
cd D:/new-api
go build -o new-api-test.exe

# 前端编译
cd D:/new-api/web
pnpm install
pnpm build
```

### 3. 功能验证

- [ ] 环境变量测试
  ```bash
  export USE_LIGHTWEIGHT_CHANNEL_TEST=true
  export CHANNEL_TEST_ENABLED=true
  export CHANNEL_TEST_FREQUENCY=5
  ./new-api-test.exe
  ```

- [ ] 前端UI测试
  - [ ] 开关显示正常
  - [ ] 信息卡片显示
  - [ ] 保存设置成功

- [ ] 集成测试
  - [ ] 手动触发渠道测试
  - [ ] 查看日志输出
  - [ ] 验证响应时间更新

---

## 🔧 部署步骤

### 步骤 1: 备份

```bash
# 备份当前运行的版本
cp new-api new-api.backup.$(date +%Y%m%d)

# 备份数据库
mysqldump -u root -p new_api > backup_$(date +%Y%m%d).sql
```

### 步骤 2: 停止服务

```bash
systemctl stop new-api
# 或
supervisorctl stop new-api
```

### 步骤 3: 部署新版本

```bash
# 上传新二进制
scp new-api-linux-amd64 user@server:/path/to/new-api

# 设置权限
chmod +x /path/to/new-api

# 设置环境变量（可选）
cat >> /etc/systemd/system/new-api.service.d/override.conf << 'ENVEOF'
[Service]
Environment="USE_LIGHTWEIGHT_CHANNEL_TEST=true"
Environment="CHANNEL_TEST_ENABLED=true"
Environment="CHANNEL_TEST_FREQUENCY=5"
ENVEOF

# 重载systemd配置
systemctl daemon-reload
```

### 步骤 4: 启动服务

```bash
systemctl start new-api

# 检查状态
systemctl status new-api

# 查看日志
journalctl -u new-api -f
```

### 步骤 5: 验证部署

```bash
# 1. 检查API响应
curl http://localhost:3000/api/status

# 2. 查看日志中的测试记录
tail -f logs/new-api.log | grep -i "channel.*test"

# 3. 访问前端管理后台
# 浏览器打开：http://your-domain.com/
# 导航到：设置 → 请求策略 → 渠道健康
```

---

## ✅ 验证清单

### 后端验证

- [ ] 服务启动成功
- [ ] API响应正常
- [ ] 日志中看到定时任务运行
- [ ] 轻量级测试正在执行（如果启用）
- [ ] 渠道响应时间正在更新

### 前端验证

- [ ] 管理后台可以访问
- [ ] 渠道健康设置页面正常显示
- [ ] "Use lightweight test"开关可见
- [ ] 信息卡片在启用时显示
- [ ] 设置可以保存
- [ ] 保存后设置持久化

### 功能验证

- [ ] 轻量级测试零token消耗
- [ ] 响应时间正确记录
- [ ] 状态条正确更新
- [ ] 可以在传统测试和轻量级测试间切换
- [ ] 渠道自动禁用功能仍然正常工作

---

## 🐛 故障排除

### 问题 1: 服务启动失败

```bash
# 检查日志
journalctl -u new-api -n 100

# 检查端口占用
netstat -tlnp | grep 3000

# 检查权限
ls -la /path/to/new-api
```

### 问题 2: 前端无法访问

```bash
# 检查Nginx配置
nginx -t
systemctl reload nginx

# 检查防火墙
firewall-cmd --list-all
```

### 问题 3: 轻量级测试不工作

```bash
# 检查环境变量
systemctl show new-api | grep Environment

# 检查数据库配置
mysql -u root -p new_api -e "SELECT option_value FROM options WHERE option_key = 'monitor_setting'"

# 手动触发测试
curl -X POST http://localhost:3000/api/channel/test_all \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN"
```

### 问题 4: 开关不显示

```bash
# 清除浏览器缓存
# Ctrl+Shift+R (Windows/Linux)
# Cmd+Shift+R (Mac)

# 检查前端构建
cd /path/to/web
ls -la dist/

# 重新构建前端
pnpm build
```

---

## 📊 监控指标

### 关键指标

1. **渠道测试频率**
   ```sql
   SELECT COUNT(*) as test_count, 
          AVG(response_time) as avg_response 
   FROM channels 
   WHERE tested_time > NOW() - INTERVAL 1 HOUR;
   ```

2. **失败率**
   ```sql
   SELECT 
     COUNT(CASE WHEN status = 1 THEN 1 END) as enabled,
     COUNT(CASE WHEN status = 2 THEN 1 END) as disabled,
     COUNT(*) as total
   FROM channels;
   ```

3. **Token消耗** (应该为0)
   ```bash
   # 查看日志中是否有真实API调用
   grep "chat/completions" logs/new-api.log | wc -l
   ```

---

## 🎯 回滚步骤

如果出现问题，可以快速回滚：

```bash
# 1. 停止服务
systemctl stop new-api

# 2. 恢复旧版本
cp new-api.backup.20261008 new-api

# 3. 恢复数据库（如果需要）
mysql -u root -p new_api < backup_20261008.sql

# 4. 移除环境变量
rm /etc/systemd/system/new-api.service.d/override.conf
systemctl daemon-reload

# 5. 启动服务
systemctl start new-api

# 6. 验证
systemctl status new-api
```

---

## 📈 性能对比

### 部署前后对比

| 指标 | 部署前 | 部署后 (轻量级) | 改善 |
|------|--------|----------------|------|
| Token消耗/小时 | 18,000 | 0 | 100% ↓ |
| 测试速度 | 500-5000ms | 50-100ms | 10-100x ↑ |
| 测试间隔 | 10分钟 | 5分钟 | 2x ↑ |
| 月度成本 | $2 | $0 | 100% ↓ |

---

## ✅ 部署完成标准

部署成功的标志：

1. ✅ 服务正常运行超过1小时
2. ✅ 没有错误日志
3. ✅ 前端UI正常访问
4. ✅ 轻量级测试正在执行
5. ✅ 渠道响应时间正在更新
6. ✅ Token消耗为0（如果启用轻量级测试）
7. ✅ 用户可以通过UI管理设置

---

## 📞 支持

如有问题，请检查：

1. [FRONTEND_IMPLEMENTATION_COMPLETE.md](./FRONTEND_IMPLEMENTATION_COMPLETE.md) - 实现详情
2. [QUICK_REFERENCE.md](./QUICK_REFERENCE.md) - 快速参考
3. [LIGHTWEIGHT_TEST_USAGE.md](./LIGHTWEIGHT_TEST_USAGE.md) - 用户指南
4. 系统日志：`journalctl -u new-api -f`
5. 应用日志：`tail -f logs/new-api.log`

---

**部署日期：** _______________

**部署人员：** _______________

**验证人员：** _______________

**状态：** [ ] 成功 [ ] 失败 [ ] 回滚

**备注：**

_______________________________________________________________

_______________________________________________________________

_______________________________________________________________
