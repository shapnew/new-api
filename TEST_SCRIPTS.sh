#!/bin/bash
# 第 6 章测试脚本 - 在真实环境执行
# 使用前请设置 BASE 变量为你的域名

# ============================================
# 前置准备
# ============================================
# export BASE="https://your-domain.com"
# export ADMIN_TOKEN="your-admin-token"
# export USER_B_TOKEN="sk-your-user-b-key"

echo "=== T1: 系统设置页可用性 ==="
echo "请手动访问 /system-settings 页面，检查侧边栏是否正常渲染"
echo "预期：无白屏，无 getNavGroups is not defined 错误"

echo ""
echo "=== T2: 返佣规则 CRUD ==="
echo "请在系统设置 > 返佣管理中："
echo "1. 新建一条规则（rule_code=test_rule, L1=10%, daily_limit=1000, monthly_limit=10000）"
echo "2. 保存后刷新，编辑它，改个字段再存"
echo "3. 开关 is_active 两次"
echo "4. 检查数据库确认 daily_limit/monthly_limit 没有被清零"

echo ""
echo "=== T3: 文本 chat 计费对账 ==="
echo "记录 B 调用前余额，然后执行："
# curl -s $BASE/v1/chat/completions \
#   -H "Authorization: Bearer $USER_B_TOKEN" \
#   -H "Content-Type: application/json" \
#   -d '{"model":"gpt-4o-mini","messages":[{"role":"user","content":"say hi in 3 words"}]}'
echo "记录调用后余额，确认：扣费 = 消费日志 quota；余额 = 调用前 - quota"

echo ""
echo "=== T4: RatioOverride 生效测试 ==="
echo "管理员给 B 设 ratio_override = {\"default\": 0.5}"
echo "B 再发一次与 T3 相同的请求"
echo "预期：本次扣费约为 T3 的一半"

echo ""
echo "=== T5: RatioOverride 越权写入被拒 ==="
echo "用普通用户 B 的 key 尝试给自己打折："
# curl -s -X PUT $BASE/api/user/self/setting \
#   -H "Authorization: Bearer $USER_B_TOKEN" \
#   -H "Content-Type: application/json" \
#   -d '{"ratio_override":{"default":0.01}}'
echo "重新读 B 的 setting，确认 ratio_override 未被写入"

echo ""
echo "=== T7: 视频 seconds 计费一致 ==="
echo "用不同 seconds 值测试："
# curl -s $BASE/v1/videos/generations \
#   -H "Authorization: Bearer $USER_B_TOKEN" \
#   -H "Content-Type: application/json" \
#   -d '{"model":"happyhorse-1.1-t2v","prompt":"a cat","seconds":10}'
echo "预期：扣费按 10 秒计（不是 DefaultDuration）"

echo ""
echo "=== T8: 视频分辨率不可套利 ==="
echo "用便宜档模型名 + metadata 塞高分辨率："
# curl -s $BASE/v1/videos/generations \
#   -H "Authorization: Bearer $USER_B_TOKEN" \
#   -H "Content-Type: application/json" \
#   -d '{"model":"happyhorse-1.1-t2v","prompt":"a cat","metadata":{"resolution":"1080P"}}'
echo "预期：返回 400，提示分辨率须通过模型名后缀表达"

echo ""
echo "=== T9: 跨模态门卫零扣费 ==="
echo "用 chat 端点调视频模型："
# curl -s $BASE/v1/chat/completions \
#   -H "Authorization: Bearer $USER_B_TOKEN" \
#   -H "Content-Type: application/json" \
#   -d '{"model":"happyhorse-1.1-t2v","messages":[{"role":"user","content":"hi"}]}'
echo "预期：返回 400，零扣费"

echo ""
echo "=== T10: 渠道连通性测试不试发计费渠道 ==="
echo "在后台对 HappyHorse 渠道点'测试'"
echo "预期：显示'不支持测试/已跳过'，不产生上游视频任务"

echo ""
echo "=== 6.3 资金守恒对账 SQL ==="
cat << 'EOF'
-- 返佣相关
SELECT
  (SELECT COALESCE(SUM(commission_quota),0) FROM commission_logs WHERE status IN ('settled','pending')) AS total_commission,
  (SELECT COALESCE(SUM(quota),0) FROM logs WHERE type=2) AS total_consumption;

-- 钱包守恒（针对测试用户 B）
-- 初始充值额 - Σ(B 的消费 quota) == B 当前余额
EOF

echo ""
echo "=== 测试完成 ==="
echo "请将测试结果记录下来，发给我分析"
