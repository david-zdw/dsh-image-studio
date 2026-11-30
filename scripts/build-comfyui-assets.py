#!/usr/bin/env python3
"""Build the bundled ComfyUI prompt data and thumbnails from the upstream packs.

Inputs are the extracted optional `styles` archive and ComfyUI-Easy-Use repo.
The generated JS module and WebP thumbnails are committed with the plugin so the
ComfyUI prompt source works offline; no upstream images are fetched at runtime.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps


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


def build_style_set_maps(styles_dir: Path) -> tuple[dict[str, str], dict[str, str]]:
    """Map ComfyUI-Easy-Use style items to their style-set JSON file stem."""
    by_prompt: dict[str, str] = {}
    by_name: dict[str, str] = {}
    if not styles_dir.is_dir():
        return by_prompt, by_name
    for file in sorted(styles_dir.glob("*.json")):
        try:
            data = json.loads(file.read_text("utf-8"))
        except Exception:
            continue
        for raw in data if isinstance(data, list) else []:
            prompt = str(raw.get("prompt") or "").strip()
            name = str(raw.get("name") or "").strip()
            if prompt:
                by_prompt.setdefault(prompt, file.stem)
            if name:
                by_name.setdefault(name, file.stem)
    return by_prompt, by_name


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


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--styles-dir", default="D:/deepseek/_tmp_styles_extract/styles")
    parser.add_argument("--samples-dir", default="D:/deepseek/_tmp_styles_samples/styles/samples")
    parser.add_argument("--comfyui-styles-dir", default="D:/deepseek/_tmp_comfyui_extract/comfyui-easy-use/styles")
    parser.add_argument("--out", default="D:/deepseek/dsh-image-studio/lib/comfyui-prompts.js")
    parser.add_argument("--assets", default="D:/deepseek/dsh-image-studio/lib/comfyui")
    args = parser.parse_args()

    styles_dir = Path(args.styles_dir)
    samples_dir = Path(args.samples_dir)
    comfyui_styles_dir = Path(args.comfyui_styles_dir)
    style_by_prompt, style_by_name = build_style_set_maps(comfyui_styles_dir)
    assets = Path(args.assets)
    thumbs_dir = assets / "thumbs"
    if assets.exists():
        shutil.rmtree(assets)
    thumbs_dir.mkdir(parents=True, exist_ok=True)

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
                "description": f"{'风格' if group == 'base' else '情绪卡'} · {category}",
                "prompt": str(raw.get("prompt") or "").strip(),
                "negativePrompt": str(raw.get("negative_prompt") or "").strip(),
                "styleSet": style_by_prompt.get(str(raw.get("prompt") or "").strip()) or style_by_name.get(title_en, ""),
                "styles": [category],
                "scenes": [],
                "image": f"comfyui://thumbs/{item_id}.webp",
            })
            groups[category] = groups.get(category, 0) + 1

    payload = {
        "groups": [
            {"id": "base", "label": "风格"},
            {"id": "moodboard", "label": "情绪卡"},
        ],
        "categories": [["", "全部"]] + [[key, key] for key in sorted({str(item["category"]) for item in items})],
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
    print(f"items={len(items)} styles={len(items)}")
    print(f"js={out.stat().st_size} bytes assets={sum(p.stat().st_size for p in assets.rglob('*') if p.is_file())} bytes")


if __name__ == "__main__":
    main()
