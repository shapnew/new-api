#!/usr/bin/env python3
"""
NovelAI API 使用示例 (Python)
需要先在 New API 中配置 NovelAI 渠道
"""

import base64
import json
import os
import requests
from pathlib import Path

# 配置（修改为你的实际值）
API_BASE = "http://localhost:3000"  # New API 部署地址
API_KEY = "sk-your-api-key-here"     # New API 的 API Key（不是 NovelAI 的）

# 请求头
HEADERS = {
    "Content-Type": "application/json",
    "Authorization": f"Bearer {API_KEY}"
}

# 输出目录
OUTPUT_DIR = Path("novelai_outputs")
OUTPUT_DIR.mkdir(exist_ok=True)


def generate_image(model, prompt, size="1024x1024", n=1, negative_prompt=None):
    """
    生成图像

    Args:
        model: 模型名称
        prompt: 提示词
        size: 图像尺寸 (宽x高)
        n: 生成数量
        negative_prompt: 负提示词（可选）

    Returns:
        list: base64 编码的图像数据列表
    """
    payload = {
        "model": model,
        "prompt": prompt,
        "size": size,
        "n": n,
        "response_format": "b64_json"
    }

    # 添加负提示词
    if negative_prompt:
        payload["extra_fields"] = {
            "negative_prompt": negative_prompt
        }

    try:
        response = requests.post(
            f"{API_BASE}/v1/images/generations",
            headers=HEADERS,
            json=payload,
            timeout=120
        )
        response.raise_for_status()

        data = response.json()
        return [item["b64_json"] for item in data["data"]]

    except requests.exceptions.RequestException as e:
        print(f"❌ 请求失败: {e}")
        if hasattr(e.response, 'text'):
            print(f"错误详情: {e.response.text}")
        return []


def save_image(b64_data, filename):
    """保存 base64 编码的图像"""
    try:
        image_data = base64.b64decode(b64_data)
        filepath = OUTPUT_DIR / filename
        with open(filepath, "wb") as f:
            f.write(image_data)
        print(f"✅ 保存成功: {filepath}")
        return True
    except Exception as e:
        print(f"❌ 保存失败: {e}")
        return False


def example_1_basic():
    """示例 1: 基础调用 (V3 模型)"""
    print("\n" + "="*60)
    print("[示例 1] 基础调用 - V3 模型")
    print("="*60)
    print("模型: nai-diffusion-3")
    print("提示词: 1girl, solo, masterpiece")
    print("尺寸: 1024x1024\n")

    images = generate_image(
        model="nai-diffusion-3",
        prompt="1girl, solo, masterpiece, best quality, beautiful detailed eyes, long hair, smile",
        size="1024x1024",
        n=1
    )

    if images:
        save_image(images[0], "example1_v3.png")


def example_2_v45():
    """示例 2: V4.5 模型（自动处理 v4_prompt）"""
    print("\n" + "="*60)
    print("[示例 2] V4.5 模型 - 自动 v4_prompt 处理")
    print("="*60)
    print("模型: nai-diffusion-4-5-full")
    print("提示词: beautiful landscape, mountains")
    print("尺寸: 1216x832 (横版)\n")

    images = generate_image(
        model="nai-diffusion-4-5-full",
        prompt="beautiful landscape, mountains, sunset, masterpiece, highly detailed, 4k",
        size="1216x832",
        n=1
    )

    if images:
        save_image(images[0], "example2_v45.png")


def example_3_negative():
    """示例 3: 带负提示词"""
    print("\n" + "="*60)
    print("[示例 3] 使用负提示词")
    print("="*60)
    print("模型: nai-diffusion-3")
    print("提示词: 1boy, standing, outdoor scene")
    print("负提示词: lowres, bad anatomy, blurry")
    print("尺寸: 832x1216 (竖版)\n")

    images = generate_image(
        model="nai-diffusion-3",
        prompt="1boy, standing, outdoor scene, masterpiece, detailed clothing, natural lighting",
        size="832x1216",
        n=1,
        negative_prompt="lowres, bad anatomy, bad hands, text, error, missing fingers, blurry, cropped, worst quality, low quality"
    )

    if images:
        save_image(images[0], "example3_negative.png")


def example_4_furry():
    """示例 4: Furry 模型"""
    print("\n" + "="*60)
    print("[示例 4] Furry V3 模型（兽人特化）")
    print("="*60)
    print("模型: nai-diffusion-furry-3")
    print("提示词: anthro fox, standing, detailed fur")
    print("尺寸: 1024x1024\n")

    images = generate_image(
        model="nai-diffusion-furry-3",
        prompt="anthro fox, standing, detailed fur, masterpiece, high quality, fluffy tail",
        size="1024x1024",
        n=1
    )

    if images:
        save_image(images[0], "example4_furry.png")


def example_5_batch():
    """示例 5: 批量生成"""
    print("\n" + "="*60)
    print("[示例 5] 批量生成（n=2）")
    print("="*60)
    print("模型: nai-diffusion-3")
    print("提示词: simple test image")
    print("数量: 2 张")
    print("尺寸: 512x512 (快速测试)\n")

    images = generate_image(
        model="nai-diffusion-3",
        prompt="simple test image, colorful, abstract",
        size="512x512",
        n=2
    )

    if len(images) >= 2:
        save_image(images[0], "example5_batch_1.png")
        save_image(images[1], "example5_batch_2.png")


def example_6_v5():
    """示例 6: V5 最新模型"""
    print("\n" + "="*60)
    print("[示例 6] V5 最新模型")
    print("="*60)
    print("模型: nai-diffusion-5-full")
    print("提示词: futuristic city, cyberpunk")
    print("尺寸: 1024x1536 (竖版)\n")

    images = generate_image(
        model="nai-diffusion-5-full",
        prompt="futuristic city, cyberpunk, neon lights, masterpiece, ultra detailed",
        size="1024x1536",
        n=1
    )

    if images:
        save_image(images[0], "example6_v5.png")


def list_models():
    """列出所有支持的模型"""
    print("\n" + "="*60)
    print("支持的 NovelAI 模型")
    print("="*60)

    models = {
        "V3 系列": [
            "nai-diffusion-3 (通用)",
            "nai-diffusion-furry-3 (兽人特化)"
        ],
        "V4 系列": [
            "nai-diffusion-4-curated-preview",
            "nai-diffusion-4-full"
        ],
        "V4.5 系列": [
            "nai-diffusion-4-5-curated",
            "nai-diffusion-4-5-full"
        ],
        "V5 系列": [
            "nai-diffusion-5-curated",
            "nai-diffusion-5-full"
        ]
    }

    for category, model_list in models.items():
        print(f"\n{category}:")
        for model in model_list:
            print(f"  - {model}")


def list_sizes():
    """列出常用尺寸"""
    print("\n" + "="*60)
    print("常用尺寸参考")
    print("="*60)

    sizes = {
        "正方形": [
            "512x512 (快速测试)",
            "1024x1024 (标准)"
        ],
        "竖版 (Portrait)": [
            "832x1216",
            "1024x1536"
        ],
        "横版 (Landscape)": [
            "1216x832",
            "1536x1024"
        ],
        "最大分辨率": [
            "1536x2048 (竖版最大)",
            "2048x1536 (横版最大)"
        ]
    }

    for category, size_list in sizes.items():
        print(f"\n{category}:")
        for size in size_list:
            print(f"  - {size}")


def main():
    """主函数"""
    print("\n" + "="*60)
    print("NovelAI API 测试示例")
    print("="*60)
    print(f"API Base: {API_BASE}")
    print(f"输出目录: {OUTPUT_DIR.absolute()}\n")

    # 运行所有示例
    try:
        example_1_basic()
        example_2_v45()
        example_3_negative()
        example_4_furry()
        example_5_batch()
        example_6_v5()

        # 列出信息
        list_models()
        list_sizes()

    except KeyboardInterrupt:
        print("\n\n⚠️  测试被用户中断")
    except Exception as e:
        print(f"\n\n❌ 发生错误: {e}")

    # 总结
    print("\n" + "="*60)
    print("测试完成")
    print("="*60)

    output_files = list(OUTPUT_DIR.glob("*.png"))
    if output_files:
        print(f"\n生成了 {len(output_files)} 个图像文件:")
        for f in sorted(output_files):
            size = f.stat().st_size / 1024  # KB
            print(f"  - {f.name} ({size:.1f} KB)")
    else:
        print("\n未生成任何图像")

    print("\n提示:")
    print("1. 如果所有请求都失败，请检查:")
    print("   - New API 是否正在运行")
    print("   - NovelAI 渠道是否正确配置")
    print("   - API Key 是否有效")
    print("   - NovelAI Token (pst-...) 是否在渠道配置中设置")
    print("")
    print("2. 如果网络超时:")
    print("   - NovelAI 在中国大陆需要代理")
    print("   - 确保 New API 服务器可以访问 image.novelai.net")
    print("")
    print("3. 文档:")
    print("   - docs/novelai-integration.md")
    print("   - docs/novelai-quick-reference.md")


if __name__ == "__main__":
    main()
