#!/bin/bash
# 数据库验证脚本 - 检查返佣系统修复是否生效

# 配置 - 根据你的实际情况修改
DB_HOST="localhost"
DB_PORT="3306"
DB_NAME="new_api"
DB_USER="root"
DB_PASS="your_password"

# 颜色
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

MYSQL_CMD="mysql -h$DB_HOST -P$DB_PORT -u$DB_USER -p$DB_PASS $DB_NAME -s -N"

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}  返佣系统验证脚本${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

# 1. 检查 system_tasks 表是否存在
echo -e "${YELLOW}1. 检查 system_tasks 表...${NC}"
TABLE_EXISTS=$($MYSQL_CMD -e "SHOW TABLES LIKE 'system_tasks';" 2>/dev/null | wc -l)
if [ "$TABLE_EXISTS" -eq 1 ]; then
    echo -e "${GREEN}   ✅ system_tasks 表存在${NC}"
else
    echo -e "${RED}   ❌ system_tasks 表不存在！${NC}"
    exit 1
fi
echo ""

# 2. 检查返佣任务数量
echo -e "${YELLOW}2. 检查返佣任务统计...${NC}"
$MYSQL_CMD -e "
SELECT
    status as '状态',
    COUNT(*) as '数量'
FROM system_tasks
WHERE type = 'commission_process'
GROUP BY status
ORDER BY
    CASE status
        WHEN 'pending' THEN 1
        WHEN 'running' THEN 2
        WHEN 'succeeded' THEN 3
        WHEN 'failed' THEN 4
    END;
" | while IFS=$'\t' read -r status count; do
    case $status in
        pending)
            echo -e "   🔵 待处理: ${BLUE}$count${NC}"
            ;;
        running)
            echo -e "   🟡 处理中: ${YELLOW}$count${NC}"
            ;;
        succeeded)
            echo -e "   ✅ 成功: ${GREEN}$count${NC}"
            ;;
        failed)
            echo -e "   ❌ 失败: ${RED}$count${NC}"
            ;;
    esac
done
echo ""

# 3. 最近的返佣任务
echo -e "${YELLOW}3. 最近 5 条返佣任务...${NC}"
$MYSQL_CMD -e "
SELECT
    id,
    task_id,
    status,
    FROM_UNIXTIME(created_at) as created_time
FROM system_tasks
WHERE type = 'commission_process'
ORDER BY created_at DESC
LIMIT 5;
" | column -t -s $'\t'
echo ""

# 4. 失败的任务详情
FAILED_COUNT=$($MYSQL_CMD -e "SELECT COUNT(*) FROM system_tasks WHERE type = 'commission_process' AND status = 'failed';")
if [ "$FAILED_COUNT" -gt 0 ]; then
    echo -e "${RED}⚠️  发现 $FAILED_COUNT 个失败任务${NC}"
    echo -e "${YELLOW}   失败任务详情:${NC}"
    $MYSQL_CMD -e "
    SELECT
        task_id,
        payload,
        error_message,
        FROM_UNIXTIME(updated_at) as update_time
    FROM system_tasks
    WHERE type = 'commission_process' AND status = 'failed'
    ORDER BY updated_at DESC
    LIMIT 3;
    " | column -t -s $'\t'
    echo ""
fi

# 5. 最近的返佣记录
echo -e "${YELLOW}4. 最近 5 条返佣记录...${NC}"
$MYSQL_CMD -e "
SELECT
    id,
    user_id as '用户ID',
    inviter_id as '邀请人ID',
    amount as '金额',
    level as '层级',
    FROM_UNIXTIME(created_at) as '创建时间'
FROM commission_logs
ORDER BY created_at DESC
LIMIT 5;
" | column -t -s $'\t'
echo ""

# 6. 返佣统计
echo -e "${YELLOW}5. 返佣总体统计...${NC}"
$MYSQL_CMD -e "
SELECT
    '总返佣次数' as metric,
    COUNT(*) as value
FROM commission_logs
UNION ALL
SELECT
    '总返佣金额',
    SUM(amount)
FROM commission_logs
UNION ALL
SELECT
    '今日返佣次数',
    COUNT(*)
FROM commission_logs
WHERE FROM_UNIXTIME(created_at) >= CURDATE()
UNION ALL
SELECT
    '今日返佣金额',
    IFNULL(SUM(amount), 0)
FROM commission_logs
WHERE FROM_UNIXTIME(created_at) >= CURDATE();
" | column -t -s $'\t'
echo ""

# 7. 检查配置
echo -e "${YELLOW}6. 返佣配置...${NC}"
$MYSQL_CMD -e "
SELECT
    \`key\`,
    value
FROM options
WHERE \`key\` LIKE 'Commission%'
ORDER BY \`key\`;
" | column -t -s $'\t'
echo ""

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  验证完成！${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""
echo "💡 提示:"
echo "  - 如果看到 pending 任务，说明任务已创建，等待处理"
echo "  - 如果看到 succeeded 任务，说明返佣系统工作正常"
echo "  - 如果看到 failed 任务，查看 error_message 定位问题"
echo ""
