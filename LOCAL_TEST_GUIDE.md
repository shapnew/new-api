# 本地测试指南

## 方案 1：最简单 - 只测前端（5 分钟）

适合验证：P0-1（系统设置页崩溃）、P1-10/P1-11（返佣规则）

```bash
# 1. 启动前端开发服务器
cd /d/new-api/.claude/worktrees/practical-haslett-a8f9fa/web/default
bun run dev

# 2. 浏览器打开 http://localhost:5173
# 3. 登录管理员账号
# 4. 访问 /system-settings，检查：
#    - 侧边栏是否正常渲染（P0-1）
#    - 返佣管理页面是否可用
#    - 新建/编辑规则是否正常（P1-10, P1-11）
```

## 方案 2：完整后端 + SQLite（15 分钟）

适合验证：所有 P0/P1 修复

### 前置条件
- Go 1.22+ ✅ (你有 /d/Go/bin/go.exe)
- Bun ✅ (你有)
- SQLite（自动创建）

### 步骤

```bash
# 1. 构建前端
cd /d/new-api/.claude/worktrees/practical-haslett-a8f9fa/web/default
bun run build
cd /d/new-api/.claude/worktrees/practical-haslett-a8f9fa/web/classic
bun run build

# 2. 启动后端（使用 SQLite）
cd /d/new-api/.claude/worktrees/practical-haslett-a8f9fa
export PATH="/d/Go/bin:$PATH"
go run main.go

# 3. 浏览器打开 http://localhost:3000
# 4. 首次访问会进入初始化页面，设置管理员账号
```

### 测试用例

#### T1: 系统设置页（P0-1）
1. 登录管理员
2. 访问 `/system-settings`
3. ✅ 预期：侧边栏正常，无白屏

#### T2: 返佣规则（P1-10, P1-11）
1. 系统设置 > 返佣管理
2. 新建规则：rule_code=test, L1=10%
3. 保存后刷新，编辑规则
4. ✅ 预期：规则正常保存/编辑

#### T3: 前端 i18n（P1-12）
1. 浏览器切换到英文语言
2. 访问返佣相关页面
3. ✅ 预期：显示英文而非中文

## 方案 3：用 Docker（推荐，最完整）

```bash
cd /d/new-api/.claude/worktrees/practical-haslett-a8f9fa

# 1. 构建并启动
make build-all-frontends
docker compose -f docker-compose.dev.yml up -d

# 2. 访问 http://localhost:3000
# 3. 测试完成后停止
docker compose -f docker-compose.dev.yml down
```

## 我能帮你做的

你运行后端后，我可以：
1. ✅ 写 curl 命令帮你测试 API
2. ✅ 分析你的测试结果
3. ✅ 检查数据库状态（如果你能访问）
4. ✅ 验证代码逻辑

## 快速验证脚本

```bash
# 后端启动后，运行这些命令测试

# 1. 健康检查
curl http://localhost:3000/api/status

# 2. 创建测试用户（如果有注册接口）
# 3. 测试 chat completions
curl -X POST http://localhost:3000/v1/chat/completions \
  -H "Authorization: Bearer sk-test-key" \
  -H "Content-Type: application/json" \
  -d '{"model":"gpt-4o-mini","messages":[{"role":"user","content":"hi"}]}'
```

你想用哪个方案？我可以帮你执行具体的步骤。
