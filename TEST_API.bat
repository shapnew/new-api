@echo off
REM API 测试脚本 - 后端启动后运行

echo ========================================
echo  API 测试
echo ========================================
echo.

REM 1. 健康检查
echo [1] 健康检查...
curl -s http://localhost:3000/api/status
echo.

REM 2. 测试 chat completions (需要先创建用户和 API key)
echo.
echo [2] Chat Completions 测试...
echo 请先在页面创建用户和 API key，然后设置:
echo   set USER_KEY=sk-your-key-here
echo.
if defined USER_KEY (
    curl -X POST http://localhost:3000/v1/chat/completions ^
      -H "Authorization: Bearer %USER_KEY%" ^
      -H "Content-Type: application/json" ^
      -d "{\"model\":\"gpt-4o-mini\",\"messages\":[{\"role\":\"user\",\"content\":\"say hi\"}]}"
) else (
    echo 跳过 - 未设置 USER_KEY
)

echo.
echo ========================================
echo  测试项检查清单
echo ========================================
echo.
echo [ ] T1: 系统设置页 (/system-settings) 侧边栏正常
echo [ ] T2: 返佣规则 新建/编辑/开关 正常
echo [ ] T3: Chat Completions 计费正确
echo [ ] T4: RatioOverride 管理员设置生效
echo [ ] T5: RatioOverride 普通用户无法写入
echo.
echo 请逐项测试并记录结果！
echo.
pause
