@echo off
REM 完整测试脚本 - Windows CMD (后端 + 前端)

echo ========================================
echo  方案 2: 完整后端测试
echo ========================================
echo.

REM 1. 构建前端
echo [1/3] 构建前端...
cd /d D:\new-api\.claude\worktrees\practical-haslett-a8f9fa\web\default
call bun run build
if %errorlevel% neq 0 (
    echo 前端构建失败！
    pause
    exit /b 1
)

REM 2. 启动后端
echo [2/3] 启动后端...
cd /d D:\new-api\.claude\worktrees\practical-haslett-a8f9fa
set PATH=D:\Go\bin;%PATH%
go run main.go

echo.
echo 浏览器打开: http://localhost:3000
echo.
pause
