#!/usr/bin/env python3
"""Build the bundled ComfyUI prompt data and thumbnails from the upstream packs.

Inputs are the extracted optional `styles` archive and ComfyUI-Easy-Use repo.
The generated JS module and WebP thumbnails are committed with the plugin so the
ComfyUI prompt source works offline; no upstream images are fetched at runtime.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import shutil
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

EMOTION_ZH = {
    "Happy": "开心",
    "Sad": "悲伤",
    "Angry": "愤怒",
    "Surprised": "惊讶",
    "Fearful": "恐惧",
    "Disgusted": "厌恶",
    "Contemptuous": "轻蔑",
    "Excited": "兴奋",
    "Nervous": "紧张",
    "Confused": "困惑",
    "Amused": "有趣",
    "Content": "满足",
    "Disappointed": "失望",
    "Bored": "无聊",
    "Relieved": "释然",
    "In love": "恋爱中",
    "Shy": "害羞",
    "Envious": "羡慕",
    "Proud": "自豪",
    "Cautious": "谨慎",
    "Serious": "严肃",
    "Serene": "宁静",
    "Peaceful": "平和",
    "Calm": "冷静",
}


def category_from_filename(name: str) -> tuple[str, str]:
    if name.startswith("krea2_397styles-"):
        tail = name[len("krea2_397styles-") :].rsplit(".", 1)[0]
        parts = tail.split("_")
        return parts[-1], "base"
    if name.startswith("Krea2_moodboard_"):
        tail = name[len("Krea2_moodboard_") :].rsplit(".", 1)[0]
        last = tail.split("_")[-1]
        last = re.sub(r"\d+$", "", last)
        return last, "moodboard"
    return "其他", "moodboard"


def resolve_sample(samples_dir: Path, thumbnail: str) -> Path | None:
    thumb = (thumbnail or "").strip()
    if not thumb or thumb.startswith(("http://", "https://", "data:")):
        return None
    rel = thumb.replace("\\", "/")
    if rel.startswith("./"):
        rel = rel[2:]
    candidates = []
    if rel.startswith("samples/"):
        candidates.append(samples_dir.parent / rel)
    else:
        candidates.append(samples_dir / rel)
        candidates.append(samples_dir.parent / "samples" / rel)
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return None


def make_thumb(src: Path | None, out: Path) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    if src is not None:
        try:
            with Image.open(src) as image:
                image = image.convert("RGB")
                image = ImageOps.fit(image, (180, 180), method=Image.Resampling.LANCZOS)
                image.save(out, "WEBP", quality=76, method=4)
                return
        except Exception:
            pass
    # Soft placeholder for a missing sample: a muted gradient tile.
    image = Image.new("RGB", (180, 180), (223, 228, 224))
    draw = ImageDraw.Draw(image)
    for y in range(180):
        draw.line((0, y, 180, y), fill=(205, 216, 210))
    draw.ellipse((54, 54, 126, 126), fill=(160, 181, 171))
    image.save(out, "WEBP", quality=76, method=4)


def make_emotion_image(out: Path, index: int, english: str, chinese: str) -> None:
    palettes = [
        ((228, 238, 233), (117, 155, 137), "HAPPY"),
        ((235, 231, 239), (139, 126, 166), "SAD"),
        ((242, 229, 226), (181, 111, 104), "ANGRY"),
        ((232, 238, 245), (115, 140, 171), "SURPRISED"),
        ((239, 234, 226), (166, 137, 98), "FEARFUL"),
        ((229, 238, 239), (101, 151, 151), "DISGUSTED"),
        ((240, 231, 235), (168, 117, 143), "CONTENT"),
    ]
    bg, accent, _ = palettes[index % len(palettes)]
    image = Image.new("RGB", (420, 280), bg)
    draw = ImageDraw.Draw(image)
    # simple abstract face icon
    cx, cy, r = 210, 120, 68
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), outline=accent, width=5)
    eye_y = cy - 16
    draw.ellipse((cx - 30, eye_y - (3 if english not in ("SURPRISED", "FEARFUL") else 8), cx - 22, eye_y + 5), fill=accent)
    draw.ellipse((cx + 22, eye_y - 3, cx + 30, eye_y + 5), fill=accent)
    if english in ("HAPPY", "AMUSED", "CONTENT", "EXCITED"):
        draw.arc((cx - 28, cy - 8, cx + 28, cy + 32), 15, 165, fill=accent, width=5)
    elif english in ("SAD", "DISAPPOINTED", "BORED", "SERIOUS"):
        draw.arc((cx - 28, cy + 8, cx + 28, cy + 48), 195, 345, fill=accent, width=5)
    elif english in ("SURPRISED", "FEARFUL", "SHOCKED"):
        draw.ellipse((cx - 10, cy + 8, cx + 10, cy + 30), outline=accent, width=4)
    elif english in ("ANGRY", "DISGUSTED", "CONTEMPTUOUS"):
        draw.line((cx - 26, cy + 20, cx + 26, cy + 12), fill=accent, width=5)
    else:
        draw.line((cx - 22, cy + 16, cx + 22, cy + 16), fill=accent, width=4)
    try:
        font_big = ImageFont.truetype("DejaVuSans-Bold.ttf", 20)
        font_small = ImageFont.truetype("DejaVuSans.ttf", 14)
    except Exception:
        font_big = font_small = ImageFont.load_default()
    draw.text((210, 222), english.upper(), fill=accent, font=font_big, anchor="mm")
    draw.text((210, 248), chinese, fill=accent, font=font_small, anchor="mm")
    out.parent.mkdir(parents=True, exist_ok=True)
    image.save(out, "WEBP", quality=84, method=4)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--styles-dir", default="D:/deepseek/_tmp_styles_extract/styles")
    parser.add_argument("--samples-dir", default="D:/deepseek/_tmp_styles_samples/styles/samples")
    parser.add_argument("--portrait", default="D:/deepseek/_tmp_comfyui_extract/comfyui-easy-use/resources/portrait_prompt.json")
    parser.add_argument("--out", default="D:/deepseek/dsh-image-studio/lib/comfyui-prompts.js")
    parser.add_argument("--assets", default="D:/deepseek/dsh-image-studio/lib/comfyui")
    args = parser.parse_args()

    styles_dir = Path(args.styles_dir)
    samples_dir = Path(args.samples_dir)
    assets = Path(args.assets)
    thumbs_dir = assets / "thumbs"
    emotions_dir = assets / "emotions"
    if assets.exists():
        shutil.rmtree(assets)
    thumbs_dir.mkdir(parents=True, exist_ok=True)
    emotions_dir.mkdir(parents=True, exist_ok=True)

    items = []
    groups: dict[str, int] = {}
    for file in sorted(styles_dir.glob("*.json")):
        category, group = category_from_filename(file.name)
        data = json.loads(file.read_text("utf-8"))
        for index, raw in enumerate(data):
            serial = len(items) + 1
            item_id = f"comfy-style-{serial:04d}"
            title_cn = str(raw.get("name_cn") or "").strip()
            title_en = str(raw.get("name") or "").strip()
            title = title_cn or title_en or item_id
            if title_en and title_en.lower() != title.lower():
                title = f"{title} · {title_en}"
            thumb_out = thumbs_dir / f"{item_id}.webp"
            make_thumb(resolve_sample(samples_dir, str(raw.get("thumbnail") or "")), thumb_out)
            items.append({
                "id": item_id,
                "section": "styles",
                "group": group,
                "category": category,
                "title": title,
                "description": f"{'基础风格' if group == 'base' else '风格灵感'} · {category}",
                "prompt": str(raw.get("prompt") or "").strip(),
                "negativePrompt": str(raw.get("negative_prompt") or "").strip(),
                "styles": [category],
                "scenes": [],
                "image": f"comfyui://thumbs/{item_id}.webp",
            })
            groups[category] = groups.get(category, 0) + 1

    portrait_path = Path(args.portrait)
    portrait = json.loads(portrait_path.read_text("utf-8")) if portrait_path.is_file() else {}
    emotions = portrait.get("face_expression_list") or []
    for index, english in enumerate(emotions):
        item_id = f"comfy-emotion-{index + 1:03d}"
        chinese = EMOTION_ZH.get(str(english), str(english))
        image_name = f"{item_id}.webp"
        make_emotion_image(emotions_dir / image_name, index, str(english), chinese)
        items.append({
            "id": item_id,
            "section": "emotions",
            "group": "emotions",
            "category": "情绪卡",
            "title": f"{chinese} · {english}",
            "description": f"情绪卡 · 面部表情：{chinese}（{english}）",
            "prompt": f"人物面部表情：{chinese}（{english}）。",
            "negativePrompt": "",
            "styles": [],
            "scenes": [],
            "image": f"comfyui://emotions/{image_name}",
        })

    payload = {
        "groups": [
            {"id": "styles", "label": "风格迁移"},
            {"id": "emotions", "label": "情绪卡"},
        ],
        "categories": [["", "全部"]] + [[key, key] for key in sorted(groups)],
        "items": items,
    }
    out = Path(args.out)
    out.write_text(
        "// Generated by scripts/build-comfyui-assets.py — do not edit by hand.\n"
        "export const COMFYUI_GROUPS = " + json.dumps(payload["groups"], ensure_ascii=False, indent=2) + "\n\n"
        "export const COMFYUI_CATEGORIES = " + json.dumps(payload["categories"], ensure_ascii=False, indent=2) + "\n\n"
        "export const COMFYUI_PROMPTS = " + json.dumps(items, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(f"items={len(items)} styles={len(items) - len(emotions)} emotions={len(emotions)}")
    print(f"js={out.stat().st_size} bytes assets={sum(p.stat().st_size for p in assets.rglob('*') if p.is_file())} bytes")


if __name__ == "__main__":
    main()
