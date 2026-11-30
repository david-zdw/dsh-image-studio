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


OVERRIDE_FILE = Path(__file__).with_name("comfyui-category-overrides.json")


def load_category_overrides() -> dict[str, str]:
    if not OVERRIDE_FILE.is_file():
        return {}
    return json.loads(OVERRIDE_FILE.read_text("utf-8"))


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


def source_category_from_filename(name: str) -> tuple[str, str]:
    """Mirror ComfyUI-Easy-Use's style-set filenames: each file is a collection."""
    stem = name.rsplit(".", 1)[0]
    if stem.endswith("_styles"):
        return stem[:-7].split("_")[-1], "base"
    return stem.split("_")[-1], "moodboard"


def load_source_category_map(zip_path: Path) -> tuple[dict[str, tuple[str, str]], dict[tuple[str, str], tuple[str, str]]]:
    """Map upstream style prompts/names to ComfyUI-Easy-Use's file-based labels."""
    by_prompt: dict[str, tuple[str, str]] = {}
    by_name: dict[tuple[str, str], tuple[str, str]] = {}
    if not zip_path.is_file():
        return by_prompt, by_name
    try:
        archive = zipfile.ZipFile(zip_path, metadata_encoding="gbk")
    except Exception:
        return by_prompt, by_name
    for entry in archive.namelist():
        if "/styles/" not in entry or not entry.lower().endswith(".json") or entry.lower().endswith("_cn.json"):
            continue
        label, group = source_category_from_filename(entry)
        try:
            data = json.loads(archive.read(entry).decode("utf-8-sig"))
        except Exception:
            continue
        if not isinstance(data, list):
            continue
        for raw in data:
            if not isinstance(raw, dict):
                continue
            prompt = str(raw.get("prompt") or "").strip()
            name = str(raw.get("name") or "").strip()
            value = (label, group)
            if prompt:
                by_prompt.setdefault(prompt, value)
            if name:
                by_name.setdefault((name, group), value)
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
    parser.add_argument("--comfyui-zip", default="C:/Users/David/OneDrive/Desktop/音频/comfyui-easy-use.zip")
    parser.add_argument("--out", default="D:/deepseek/dsh-image-studio/lib/comfyui-prompts.js")
    parser.add_argument("--assets", default="D:/deepseek/dsh-image-studio/lib/comfyui")
    args = parser.parse_args()

    styles_dir = Path(args.styles_dir)
    samples_dir = Path(args.samples_dir)
    assets = Path(args.assets)
    thumbs_dir = assets / "thumbs"
    if assets.exists():
        shutil.rmtree(assets)
    thumbs_dir.mkdir(parents=True, exist_ok=True)

    items = []
    groups: dict[str, int] = {}
    overrides = load_category_overrides()
    source_by_prompt, source_by_name = load_source_category_map(Path(args.comfyui_zip))
    for file in sorted(styles_dir.glob("*.json")):
        category, group = category_from_filename(file.name)
        data = json.loads(file.read_text("utf-8"))
        for index, raw in enumerate(data):
            serial = len(items) + 1
            item_id = f"comfy-style-{serial:04d}"
            title_cn = str(raw.get("name_cn") or "").strip()
            title_en = str(raw.get("name") or "").strip()
            source_value = source_by_prompt.get(str(raw.get("prompt") or "").strip()) or source_by_name.get((title_en, group))
            if source_value is not None:
                category, group = source_value
            else:
                category = overrides.get(title_en, category)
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
        "categories": [["", "全部"]] + [[key, key] for key in sorted({str(item["category"]).split("-")[0] for item in items})],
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
