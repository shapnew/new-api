@echo off
REM 本地测试脚本 - Windows CMD

echo ========================================
echo  方案 1: 只测前端 (5分钟)
echo ========================================
echo.

REM 1. 启动前端开发服务器
cd /d D:\new-api\.claude\worktrees\practical-haslett-a8f9fa\web\default
call bun run dev

echo.
echo 浏览器打开: http://localhost:5173
echo 测试:
echo   - 登录管理员账号
echo   - 访问 /system-settings
echo   - 检查侧边栏是否正常渲染
echo   - 进入返佣管理，新建/编辑规则
echo.
pause
