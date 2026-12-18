"""Decode embedded document illustrations in an isolated working directory."""
from pathlib import Path
import hashlib
import json
import sys
import warnings
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 80_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)
MIMES = {"PNG": "png", "JPEG": "jpg", "GIF": "gif", "WEBP": "webp"}


def run(source, output):
    if source.suffix.lower() == ".pdf":
        from pdf_figures import extract
    else:
        from word_figures import extract
    result = extract(source, output)
    notes = list(result.get("warnings", []))
    files, items = {}, []
    total = 0
    for original in result["items"]:
        loc = str(original.get("locator", ""))[:180]
        try:
            if len(items) >= 1500 or len(files) >= 500 or total >= 200 * 1024 * 1024:
                notes.append("图件达到单份文档处理上限，剩余内容未提取，请分卷处理。")
                break
            candidate = (output / original["file"]).resolve(strict=True)
            if candidate.parent != output.resolve() or not 0 < candidate.stat().st_size <= 50 * 1024 * 1024:
                raise ValueError("图件文件缺失或过大")
            blob = candidate.read_bytes()
            sha = hashlib.sha256(blob).hexdigest()
            if sha not in files:
                if total + len(blob) > 200 * 1024 * 1024:
                    notes.append("图件总量超过 200 MB，剩余内容未提取。")
                    break
                with Image.open(candidate) as image:
                    ext = MIMES[image.format]
                    w, h = image.size
                    image.thumbnail((480, 320), Image.Resampling.LANCZOS)
                    rgba = ImageOps.exif_transpose(image).convert("RGBA")
                    thumb = Image.new("RGB", rgba.size, "white")
                    thumb.paste(rgba, mask=rgba.getchannel("A"))
                    thumb.save(output / (sha + ".thumb"), format="JPEG", quality=85)
                (output / (sha + ".raw")).write_bytes(blob)
                files[sha] = {"ext": ext, "width": w, "height": h}
                total += len(blob)
            item = {"sha": sha, "locator": loc, "caption": str(original.get("caption") or "")[:500],
                    "kind": original.get("kind", "image")}
            if original.get("page"):
                item["page"] = int(original["page"])
            items.append(item)
        except Exception as exc:
            notes.append(f"{loc} 图件没有完整解码，已跳过（{type(exc).__name__}）。")
    if not items and not notes:
        notes.append("没有识别到独立图件，请核对原件是否含绘图对象、扫描页或外链图片。")
    return {"items": items, "files": files, "warnings": notes}


if __name__ == "__main__":
    src = Path(sys.argv[1])
    destination = Path(sys.argv[2])
    try:
        data = run(src, destination)
    except ImportError as exc:
        data = {"error": f"提图依赖未安装（{exc.name}），请检查工作站的文档组件。"}
    except Exception as exc:
        data = {"error": "无法解析文档，请检查文件是否损坏或加密。" + str(exc)[:280]}
    (destination / "manifest.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf8")
