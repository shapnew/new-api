#!/bin/bash
# NovelAI API 使用示例
# 需要先在 New API 中配置 NovelAI 渠道

# 配置（修改为你的实际值）
API_BASE="http://localhost:3000"  # New API 部署地址
API_KEY="sk-your-api-key-here"     # New API 的 API Key（不是 NovelAI 的）

# 颜色输出
GREEN='\033[0;32m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${BLUE}=== NovelAI API 测试示例 ===${NC}\n"

# 示例 1: 基础调用 (V3 模型)
echo -e "${GREEN}[示例 1] 基础调用 - V3 模型${NC}"
echo "模型: nai-diffusion-3"
echo "提示词: 1girl, solo, masterpiece, best quality"
echo "尺寸: 1024x1024"
echo ""

curl -s -X POST "$API_BASE/v1/images/generations" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $API_KEY" \
  -d '{
    "model": "nai-diffusion-3",
    "prompt": "1girl, solo, masterpiece, best quality, beautiful detailed eyes, long hair, smile",
    "size": "1024x1024",
    "n": 1,
    "response_format": "b64_json"
  }' | jq -r '.data[0].b64_json' | base64 -d > example1_v3.png 2>/dev/null

if [ -f example1_v3.png ]; then
    echo -e "${GREEN}✓ 成功生成图像: example1_v3.png${NC}"
else
    echo -e "${RED}✗ 生成失败${NC}"
fi
echo ""

# 示例 2: V4.5 模型（自动处理 v4_prompt）
echo -e "${GREEN}[示例 2] V4.5 模型 - 自动 v4_prompt 处理${NC}"
echo "模型: nai-diffusion-4-5-full"
echo "提示词: beautiful landscape, mountains, sunset"
echo "尺寸: 1216x832 (横版)"
echo ""

curl -s -X POST "$API_BASE/v1/images/generations" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $API_KEY" \
  -d '{
    "model": "nai-diffusion-4-5-full",
    "prompt": "beautiful landscape, mountains, sunset, masterpiece, highly detailed, 4k",
    "size": "1216x832",
    "n": 1
  }' | jq -r '.data[0].b64_json' | base64 -d > example2_v45.png 2>/dev/null

if [ -f example2_v45.png ]; then
    echo -e "${GREEN}✓ 成功生成图像: example2_v45.png${NC}"
else
    echo -e "${RED}✗ 生成失败${NC}"
fi
echo ""

# 示例 3: 带负提示词
echo -e "${GREEN}[示例 3] 使用负提示词${NC}"
echo "模型: nai-diffusion-3"
echo "提示词: 1boy, standing, outdoor scene"
echo "负提示词: lowres, bad anatomy, blurry"
echo "尺寸: 832x1216 (竖版)"
echo ""

curl -s -X POST "$API_BASE/v1/images/generations" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $API_KEY" \
  -d '{
    "model": "nai-diffusion-3",
    "prompt": "1boy, standing, outdoor scene, masterpiece, detailed clothing, natural lighting",
    "size": "832x1216",
    "n": 1,
    "extra_fields": {
      "negative_prompt": "lowres, bad anatomy, bad hands, text, error, missing fingers, blurry, cropped, worst quality, low quality"
    }
  }' | jq -r '.data[0].b64_json' | base64 -d > example3_negative.png 2>/dev/null

if [ -f example3_negative.png ]; then
    echo -e "${GREEN}✓ 成功生成图像: example3_negative.png${NC}"
else
    echo -e "${RED}✗ 生成失败${NC}"
fi
echo ""

# 示例 4: Furry 模型
echo -e "${GREEN}[示例 4] Furry V3 模型（兽人特化）${NC}"
echo "模型: nai-diffusion-furry-3"
echo "提示词: anthro fox, standing, detailed fur"
echo "尺寸: 1024x1024"
echo ""

curl -s -X POST "$API_BASE/v1/images/generations" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $API_KEY" \
  -d '{
    "model": "nai-diffusion-furry-3",
    "prompt": "anthro fox, standing, detailed fur, masterpiece, high quality, fluffy tail",
    "size": "1024x1024",
    "n": 1
  }' | jq -r '.data[0].b64_json' | base64 -d > example4_furry.png 2>/dev/null

if [ -f example4_furry.png ]; then
    echo -e "${GREEN}✓ 成功生成图像: example4_furry.png${NC}"
else
    echo -e "${RED}✗ 生成失败${NC}"
fi
echo ""

# 示例 5: 批量生成
echo -e "${GREEN}[示例 5] 批量生成（n=2）${NC}"
echo "模型: nai-diffusion-3"
echo "提示词: simple test image"
echo "数量: 2 张"
echo "尺寸: 512x512 (快速测试)"
echo ""

response=$(curl -s -X POST "$API_BASE/v1/images/generations" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $API_KEY" \
  -d '{
    "model": "nai-diffusion-3",
    "prompt": "simple test image, colorful, abstract",
    "size": "512x512",
    "n": 2
  }')

# 提取多张图像
echo "$response" | jq -r '.data[0].b64_json' | base64 -d > example5_batch_1.png 2>/dev/null
echo "$response" | jq -r '.data[1].b64_json' | base64 -d > example5_batch_2.png 2>/dev/null

if [ -f example5_batch_1.png ] && [ -f example5_batch_2.png ]; then
    echo -e "${GREEN}✓ 成功生成 2 张图像: example5_batch_1.png, example5_batch_2.png${NC}"
else
    echo -e "${RED}✗ 生成失败${NC}"
fi
echo ""

# 示例 6: 测试所有支持的模型
echo -e "${GREEN}[示例 6] 列出所有支持的模型${NC}"
echo ""
echo "V3 系列:"
echo "  - nai-diffusion-3 (通用)"
echo "  - nai-diffusion-furry-3 (兽人特化)"
echo ""
echo "V4 系列:"
echo "  - nai-diffusion-4-curated-preview"
echo "  - nai-diffusion-4-full"
echo ""
echo "V4.5 系列:"
echo "  - nai-diffusion-4-5-curated"
echo "  - nai-diffusion-4-5-full"
echo ""
echo "V5 系列:"
echo "  - nai-diffusion-5-curated"
echo "  - nai-diffusion-5-full"
echo ""

# 示例 7: 不同尺寸测试
echo -e "${GREEN}[示例 7] 常用尺寸参考${NC}"
echo ""
echo "正方形:"
echo "  - 512x512 (快速测试)"
echo "  - 1024x1024 (标准)"
echo ""
echo "竖版 (Portrait):"
echo "  - 832x1216"
echo "  - 1024x1536"
echo ""
echo "横版 (Landscape):"
echo "  - 1216x832"
echo "  - 1536x1024"
echo ""
echo "最大分辨率:"
echo "  - 1536x2048 (竖版最大)"
echo "  - 2048x1536 (横版最大)"
echo ""

# 总结
echo -e "${BLUE}=== 测试完成 ===${NC}\n"
echo "生成的图像文件:"
ls -lh example*.png 2>/dev/null || echo "未找到生成的图像"
echo ""
echo "提示:"
echo "1. 如果所有请求都失败，请检查:"
echo "   - New API 是否正在运行"
echo "   - NovelAI 渠道是否正确配置"
echo "   - API Key 是否有效"
echo "   - NovelAI Token (pst-...) 是否在渠道配置中设置"
echo ""
echo "2. 如果网络超时:"
echo "   - NovelAI 在中国大陆需要代理"
echo "   - 确保 New API 服务器可以访问 image.novelai.net"
echo ""
echo "3. 查看详细错误:"
echo "   - 移除 'jq' 命令查看完整 JSON 响应"
echo "   - 检查 New API 的日志输出"
