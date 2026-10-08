#!/bin/bash
# 🚀 new-api 快速部署脚本
# 用法: ./deploy.sh

set -e  # 遇到错误立即退出

echo "🚀 开始部署 new-api..."

# 配置区域 - 根据你的实际情况修改
APP_DIR="/path/to/new-api"              # 应用目录
APP_NAME="new-api"                       # 二进制文件名
SERVICE_NAME="new-api"                   # systemd 服务名（如果使用 systemd）
USE_SYSTEMD=true                         # true=使用systemd, false=使用直接启动

# 颜色输出
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# 检查是否为 root 或有 sudo 权限
if [ "$EUID" -ne 0 ] && ! sudo -n true 2>/dev/null; then
    echo -e "${RED}❌ 需要 root 权限或 sudo 权限${NC}"
    exit 1
fi

# 1. 检查新文件是否存在
if [ ! -f "/tmp/new-api-linux-amd64" ]; then
    echo -e "${RED}❌ 错误: /tmp/new-api-linux-amd64 不存在${NC}"
    echo "请先上传文件到 /tmp/"
    exit 1
fi

echo -e "${GREEN}✅ 找到新文件: /tmp/new-api-linux-amd64${NC}"

# 2. 切换到应用目录
cd "$APP_DIR" || exit 1
echo -e "${GREEN}✅ 切换到目录: $APP_DIR${NC}"

# 3. 备份当前版本
BACKUP_NAME="${APP_NAME}.backup.$(date +%Y%m%d_%H%M%S)"
if [ -f "$APP_NAME" ]; then
    cp "$APP_NAME" "$BACKUP_NAME"
    echo -e "${GREEN}✅ 备份成功: $BACKUP_NAME${NC}"
else
    echo -e "${YELLOW}⚠️  警告: 未找到旧版本，跳过备份${NC}"
fi

# 4. 停止服务
echo "⏸️  停止服务..."
if [ "$USE_SYSTEMD" = true ]; then
    sudo systemctl stop "$SERVICE_NAME" || true
    sleep 2
else
    pkill -9 "$APP_NAME" || true
    sleep 2
fi
echo -e "${GREEN}✅ 服务已停止${NC}"

# 5. 替换二进制文件
mv /tmp/new-api-linux-amd64 "./$APP_NAME"
chmod +x "$APP_NAME"
echo -e "${GREEN}✅ 二进制文件已替换${NC}"

# 6. 启动服务
echo "▶️  启动服务..."
if [ "$USE_SYSTEMD" = true ]; then
    sudo systemctl start "$SERVICE_NAME"
    sleep 3
    if sudo systemctl is-active --quiet "$SERVICE_NAME"; then
        echo -e "${GREEN}✅ 服务启动成功（systemd）${NC}"
    else
        echo -e "${RED}❌ 服务启动失败！${NC}"
        echo "查看日志: sudo journalctl -u $SERVICE_NAME -n 50"
        exit 1
    fi
else
    nohup "./$APP_NAME" > logs/app.log 2>&1 &
    sleep 3
    if pgrep -f "$APP_NAME" > /dev/null; then
        echo -e "${GREEN}✅ 服务启动成功（直接启动）${NC}"
    else
        echo -e "${RED}❌ 服务启动失败！${NC}"
        echo "查看日志: tail -f logs/app.log"
        exit 1
    fi
fi

# 7. 验证服务
echo "🔍 验证服务..."
sleep 2

# 检查进程
if pgrep -f "$APP_NAME" > /dev/null; then
    echo -e "${GREEN}✅ 进程运行中${NC}"
    ps aux | grep "$APP_NAME" | grep -v grep
else
    echo -e "${RED}❌ 进程未运行！${NC}"
    exit 1
fi

# 检查端口（假设是 3000，根据实际情况修改）
PORT=3000
if netstat -tlnp 2>/dev/null | grep ":$PORT " > /dev/null; then
    echo -e "${GREEN}✅ 端口 $PORT 正在监听${NC}"
else
    echo -e "${YELLOW}⚠️  警告: 端口 $PORT 未监听，请检查配置${NC}"
fi

# 8. 测试 API
echo "🔍 测试 API..."
if curl -s http://localhost:$PORT/api/status > /dev/null; then
    echo -e "${GREEN}✅ API 响应正常${NC}"
else
    echo -e "${YELLOW}⚠️  警告: API 未响应，请检查日志${NC}"
fi

echo ""
echo -e "${GREEN}🎉 部署完成！${NC}"
echo ""
echo "📋 后续步骤："
echo "  1. 监控日志: tail -f logs/app.log"
echo "  2. 检查返佣任务: 登录数据库查询 system_tasks 表"
echo "  3. 测试返佣功能: 使用有邀请人的账号消费"
echo ""
echo "⚠️  如果出现问题，回滚命令："
echo "  sudo systemctl stop $SERVICE_NAME"
echo "  cp $BACKUP_NAME $APP_NAME"
echo "  sudo systemctl start $SERVICE_NAME"
echo ""
