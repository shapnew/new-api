#!/bin/bash
# 打包部署文件

PACKAGE_NAME="new-api-deployment-$(date +%Y%m%d_%H%M%S).tar.gz"

echo "📦 正在打包部署文件..."

tar czf "$PACKAGE_NAME" \
    new-api-linux-amd64 \
    deploy.sh \
    verify_commission.sh \
    README_DEPLOYMENT.md \
    DEPLOYMENT_GUIDE.md

if [ $? -eq 0 ]; then
    echo "✅ 打包完成: $PACKAGE_NAME"
    echo "📊 文件大小: $(du -h $PACKAGE_NAME | cut -f1)"
    echo ""
    echo "📤 上传到服务器："
    echo "   scp $PACKAGE_NAME user@server:/tmp/"
    echo ""
    echo "📂 在服务器上解压："
    echo "   cd /tmp"
    echo "   tar xzf $PACKAGE_NAME"
    echo "   chmod +x deploy.sh verify_commission.sh"
else
    echo "❌ 打包失败"
    exit 1
fi
