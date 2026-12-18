"""Collect visible figures from a PDF, retaining every page occurrence.

Process the page display list, not all objects in /Resources. A single unaltered
photo can retain its original file. A diagram, clipped image, or grouped panel
is rendered from its page region so labels, vectors and overlays stay together.
"""
import math
import re
from figure_scope import Scope, marker
from collections import Counter
from pathlib import Path

MAX_PAGES, MAX_ITEMS = 500, 300
MAX_BYTES, FILE_LIMIT = 200 * 1024**2, 18 * 1024**2
PIXELS = 10_000_000
CAPTION = re.compile(
    r"^(附?图|fig(?:ure)?\.?|表|table)\s*(?:[A-Z][.．-]?\s*)?"
    r"(?:\d+(?:[.-]\d+)*|[一二三四五六七八九十]+|[IVX]+)(?:[（(][a-zA-Z0-9][)）])?", re.I)
SENTENCE = re.compile(r"^(?:可见|可以看出|中[的为]|所示|展示了|给出了|表明|显示|说明了|"
                      r"shows?\b|illustrates?\b|presents?\b|depicts?\b)", re.I)
MEASURE = re.compile(r"^\s*\d+(?:[.,]\d+)?\s*(?:mm|cm|m|米|毫米|厘米)\s*$", re.I)
PANEL = re.compile(r"^\s*(?:[（(][a-z0-9][)）]|[a-z]\s*[.)、])", re.I)


def _caption(text):
    m = CAPTION.match(text)
    if not m or SENTENCE.match(text[m.end():].strip()):
        return ""
    return "table" if m[1].lower() in ("表", "table") else "figure"


def _lines(page, pdf):
    data = page.get_text("dict", flags=pdf.TEXTFLAGS_DICT & ~pdf.TEXT_PRESERVE_IMAGES)
    for block in data["blocks"]:
        for line in block.get("lines", []):
            text = "".join(s["text"] for s in line["spans"] if s.get("alpha", 255))
            text = " ".join(text.split())
            if text:
                yield pdf.Rect(line["bbox"]), text, _caption(text)


def _dx(a, b):
    return max(a.x0 - b.x1, b.x0 - a.x1, 0)


def _dy(a, b):
    return max(a.y0 - b.y1, b.y0 - a.y1, 0)


def _cx(r):
    return (r.x0 + r.x1) / 2


def _vector_parts(drawings, bounds, pdf):
    # Collapse dense plot marks into spatial buckets before joining connected
    # shapes. Text does not participate here, so a paragraph cannot create a box.
    buckets = {}
    for path in drawings:
        if not path.get("rect") or not path.get("items"):
            continue
        box = (pdf.Rect(path["rect"]) + (-.6, -.6, .6, .6)) & bounds
        if box.is_empty or box.get_area() > .9 * bounds.get_area():
            continue
        key = (int(box.x0 / 8), int(box.y0 / 8))
        bits = path["items"]
        shaped = any(it[0] in ("c", "qu") or (
            it[0] == "l" and abs(it[1][0] - it[2][0]) > 1 and abs(it[1][1] - it[2][1]) > 1
        ) for it in bits)
        if key not in buckets:
            buckets[key] = [box, 0, False, False]
        part = buckets[key]
        part[0] |= box
        part[1] += len(bits)
        part[2] |= shaped
        part[3] |= bool(path.get("fill") and min(path["fill"]) < .95)

    # Merge nearby boxes, including thin dimension lines. An axis-aligned
    # table or single blank border needs stronger evidence than a drawing.
    groups = []
    for box, n, shaped, colored in sorted(buckets.values(), key=lambda b: b[0].y0):
        i = len(groups)
        while i:
            i -= 1
            other, count, curves, ink = groups[i]
            if _dx(box, other) <= 7 and _dy(box, other) <= 7:
                box |= other
                n += count
                shaped |= curves
                colored |= ink
                groups.pop(i)
                i = len(groups)
        groups.append((box, n, shaped, colored))
    for box, n, shaped, colored in groups:
        if min(box.width, box.height) >= 14 and box.get_area() >= 500:
            yield box, shaped or (colored and n >= 2)


def _matching_caption(box, lines, bounds):
    best, result = float("inf"), None
    for i, (r, text, kind) in enumerate(lines):
        if not kind:
            continue
        below = r.y0 >= box.y1 - 5
        above = r.y1 <= box.y0 + 4
        gap = _dy(box, r)
        if not (below or above) or gap > (82 if below else 28):
            continue
        if _dx(box, r) > min(65, .12 * bounds.width):
            continue
        # Reject a caption beyond an intervening paragraph or another caption.
        top, bottom = (box.y1, r.y0) if below else (r.y1, box.y0)
        if any(t.y0 > top - 1 and t.y1 < bottom + 1 and _dx(t, box) == 0
               and (role or (len(s) > 30 and not PANEL.match(s)))
               for j, (t, s, role) in enumerate(lines) if j != i):
            continue
        score = gap + .18 * abs(_cx(r) - _cx(box)) + (0 if below or kind == "table" else 30)
        if score < best:
            best, result = score, i
    return result


def _regions(page, pdf, lines, scope, index):
    bounds = page.rect * page.derotation_matrix
    if not bounds.get_area():
        raise ValueError("空页面")
    pics = page.get_image_info()
    if any(p["width"] * p["height"] > 70_000_000 for p in pics):
        raise ValueError("单张图像像素数过大")
    if len(pics) > 2500 or len(lines) > 10000:
        raise ValueError("页面对象过多")
    # XRef is optional. Inline images or Form images may have no addressable
    # stream. Avoid hashing huge or unused resources solely to identify them.
    resources = page.get_images()
    if pics and sum(p[2] * p[3] for p in resources) < 45_000_000 and len(pics) < 180:
        try:
            pics = page.get_image_info(xrefs=True)
        except (ValueError, RuntimeError):
            pass

    drawings = page.get_cdrawings(extended=True)
    masks = [(pdf.Rect(p["scissor"]), len(p["items"]) != 1 or p["items"][0][0] != "re")
             for p in drawings if p["type"] == "clip" and p.get("scissor") and p.get("items")]
    if len(masks) * len(pics) > 1_000_000:
        raise ValueError("页面剪裁对象过多")
    regions = []
    for pic in pics:
        box = pdf.Rect(pic["bbox"]) & bounds
        if box.is_empty or min(box.width, box.height) < 9:
            continue
        # Forms can place an image much larger than their visible rectangle.
        # A rectangular scissor defines the visible portion; non-rectangular
        # masks also require the final composited appearance.
        cuts = pdf.Rect()
        for mask, curved in masks:
            intersection = mask & box
            if intersection.is_empty or intersection.get_area() < mask.get_area() * .9:
                continue
            portion = intersection.get_area() / box.get_area()
            if curved or portion < .995:
                pic["composite"] = True
            # Tiny unrelated inset masks must not discard most of a photo.
            if .06 <= portion < .995 and min(intersection.width, intersection.height) >= 9:
                cuts |= intersection
        if not cuts.is_empty:
            box = cuts
        if box.get_area() >= bounds.get_area() * .78:
            # Ignore a full-bleed background behind separately placed figures.
            if any(0.015 < pdf.Rect(p["bbox"]).get_area() / bounds.get_area() < .78
                   for p in pics if p is not pic):
                continue
            return [(bounds, [pic], "scan", "", None)]
        if not scope.allows(index, (box.y0 + box.y1) / 2):
            continue
        cap = _matching_caption(box, lines, bounds)
        if cap is None and (box.get_area() < 480 or max(box.width, box.height) < 23):
            continue
        if cap is not None and lines[cap][2] == "table":
            cap = None
        regions.append([box, [pic], False, cap])

    for box, distinctive in _vector_parts(drawings, bounds, pdf):
        if not scope.allows(index, (box.y0 + box.y1) / 2):
            continue
        cap = _matching_caption(box, lines, bounds)
        if cap is not None and lines[cap][2] == "table":
            continue
        if cap is None and not distinctive:
            # A dimensioned engineering outline may consist solely of thin
            # horizontal and vertical lines with no fills or figure caption.
            dimensioned = any(MEASURE.match(s) and _dx(box, t) <= 27 and _dy(box, t) <= 19
                              and (box & t).get_area() < .25 * t.get_area() for t, s, _ in lines)
            if not dimensioned:
                continue
        if box.get_area() < 1000 and cap is None:
            continue
        regions.append([box, [], True, cap])

    # One caption can describe several panels. Merge overlapping layers as
    # well, but leave distinct, uncaptained photos as separate occurrences.
    merged = []
    for box, images, vector, cap in sorted(regions, key=lambda v: v[0].y1, reverse=True):
        i = len(merged)
        while i:
            i -= 1
            other, photos, drawing, ref = merged[i]
            if cap is not None and ref is not None and cap != ref:
                continue
            overlay = (box & other).get_area() >= min(box.get_area(), other.get_area()) * .15
            shared = cap is not None and cap == ref
            stacked = (ref is not None and cap is None and _dy(box, other) < 36
                       and _dx(box, other) == 0 and box.y1 <= other.y0 + 5
                       and any(PANEL.match(s) and box.y1 - 4 < t.y0 < other.y0
                               for t, s, _ in lines))
            side_by_side = ((ref is not None or cap is not None) and _dx(box, other) <= 120
                            and abs(box.y1 - other.y1) < 15 and _dy(box, other) == 0
                            and any(PANEL.match(s) and box.y1 - 4 < t.y0 < box.y1 + 25
                                    for t, s, _ in lines))
            neighbor = (vector or drawing) and _dx(box, other) < 9 and _dy(box, other) < 9
            if not (overlay or shared or stacked or side_by_side or neighbor):
                continue
            box |= other
            images += photos
            vector |= drawing
            cap = ref if cap is None else cap
            merged.pop(i)
            i = len(merged)
        merged.append((box, images, vector, cap))

    found = []
    for box, images, vector, cap in sorted(merged, key=lambda v: (v[0].y0, v[0].x0)):
        caption = lines[cap][1][:500] if cap is not None else ""
        is_group = vector or len(images) > 1
        # Include nearby dimension text, axes and subpanel labels. Compare to
        # the original bounds to avoid growing into a paragraph line by line.
        clip = pdf.Rect(box)
        for t, text, kind in lines:
            if kind or _dx(box, t) > 27 or _dy(box, t) > 19:
                continue
            if cap is not None:
                cr = lines[cap][0]
                if (cr.y0 >= box.y1 - 5 and t.y0 >= cr.y0 - 1) or (
                        cr.y1 <= box.y0 + 4 and t.y1 <= cr.y1 + 1):
                    continue
            if (box & t).get_area() > .5 * t.get_area():
                is_group = True
            elif not (PANEL.match(text) or (
                    len(text) <= 18 and (is_group or re.search(r"\d\s*(?:mm|cm|m|°|%|米)\b", text)))):
                continue
            if t.width < box.width * 1.5 or t in box:
                clip |= t
                is_group = True
        sig = None
        if not caption and box.get_area() < bounds.get_area() * .028 and (
                box.y1 < bounds.height * .12 or box.y0 > bounds.height * .88):
            # Suppress only repeated marginal decorations, not repetitions
            # of the same figure in the body or at different locations.
            digest = images[0].get("digest") if len(images) == 1 else None
            if not digest:
                thumb = page.get_pixmap(matrix=pdf.Matrix(.4, .4),
                                        clip=box * page.rotation_matrix, annots=False)
                digest = thumb.digest
            sig = (round(box.x0 / 4), round(box.y0 / 4), digest)
        if is_group:
            clip = (clip + (-3, -3, 3, 3)) & bounds
        found.append((clip, images, "figure" if is_group else "image", caption, sig))
    return found

def _image_bytes(page, clip, pics, kind, pdf):
    if kind == "image" and len(pics) == 1:
        im = pics[0]
        a, b, c, d, _, _ = im["transform"]
        # Do not export the whole underlying image if the page shows a crop.
        if (im.get("xref") and not im.get("has-mask") and not im.get("composite")
                and page.rotation == 0
                and a > 0 and d > 0 and not b and not c and tuple(clip) == tuple(im["bbox"])
                and im["width"] * im["height"] <= 35_000_000):
            original = page.parent.extract_image(im["xref"])
            if (original and original["ext"] in ("png", "jpeg") and not original.get("smask")
                    and len(original["image"]) <= FILE_LIMIT):
                return (original["image"], "jpg" if original["ext"] == "jpeg" else "png",
                        original["width"], original["height"])
    # Match the contributing photo resolution unless the compound area would
    # become excessive. Pure vector content gets at least 216 dpi.
    scale = 3.0
    for pic in pics:
        w, h = pdf.Rect(pic["bbox"]).width, pdf.Rect(pic["bbox"]).height
        scale = max(scale, pic["width"] / max(w, 1), pic["height"] / max(h, 1))
    scale = min(scale, 12, math.sqrt(PIXELS / clip.get_area()), 8000 / max(clip.width, clip.height))
    pix = page.get_pixmap(matrix=pdf.Matrix(scale, scale), clip=clip * page.rotation_matrix,
                          colorspace=pdf.csRGB, alpha=False, annots=False)
    data, ext = pix.tobytes("png"), "png"
    if len(data) > FILE_LIMIT:
        data, ext = pix.tobytes("jpeg", jpg_quality=94), "jpg"
    return data, ext, pix.width, pix.height


def _emit(out, item, blob):
    data, ext, width, height = blob
    if not data or len(data) > FILE_LIMIT or width < 1 or height < 1:
        raise ValueError("单张图输出超限或内容为空")
    name = f"pdf-p{item['page']:04d}-{item['number']:03d}.{ext}"
    with (out / name).open("xb") as image:
        image.write(data)
    return {**item, "file": name, "width": width, "height": height}


def _item(page, number, caption, kind):
    where = "扫描页（待核对）" if kind == "scan" else f"第 {number} 幅"
    return {"page": page, "number": number, "caption": caption, "kind": kind,
            "locator": f"第 {page} 页 · {where}"}


def _fallback_text(page):
    # Some pypdf versions decode UniGB-UTF16 strings as legacy single-byte
    # text. Read only explicitly Unicode operators as a second source of headings.
    resources = page.get("/Resources", {})
    if hasattr(resources, "get_object"):
        resources = resources.get_object()
    fonts = resources.get("/Font", {})
    if hasattr(fonts, "get_object"):
        fonts = fonts.get_object()
    unicode_fonts = {key for key, font in fonts.items() if re.match(
        r"^/Uni\w+-(UTF16|UCS2)-[HV]$", str(font.get_object().get("/Encoding", "")))}
    font, extra, whole = "", [], False
    area = float(page.cropbox.width) * float(page.cropbox.height)

    def inspect(op, args, cm, tm):
        nonlocal font, whole
        if op == b"Tf" and args:
            font = args[0]
        elif op == b"Do" and abs(cm[0]*cm[3] - cm[1]*cm[2]) >= .78 * area:
            whole = True
        elif font in unicode_fonts and op in (b"Tj", b"TJ") and args:
            chunks = args[0] if op == b"TJ" else args
            buf = b"".join(x if isinstance(x, bytes) else x.original_bytes
                           for x in chunks if isinstance(x, (str, bytes)))
            extra.append(buf.decode("utf-16-be", "strict"))

    text = page.extract_text(visitor_operand_before=inspect) or ""
    return text.splitlines() + extra, whole


def _fallback(source, out):
    import io
    from pypdf import PdfReader
    from PIL import Image
    doc = PdfReader(str(source), strict=False)
    if doc.is_encrypted and not doc.decrypt(""):
        raise ValueError("PDF 需要密码，未提取插图")
    n, items, size = len(doc.pages), [], 0
    warnings = ["缺少 PyMuPDF，仅提取嵌入的位图。矢量图、组合图、扫描页及图题请另外核对。"]
    if n > MAX_PAGES:
        warnings.append(f"仅核对前 {MAX_PAGES} 页，请拆分文档后继续。")
    events, readable, mixed = [], set(), set()
    for i in range(min(n, MAX_PAGES)):
        try:
            lines, whole = _fallback_text(doc.pages[i])
            if whole:
                mixed.add(i)
            if not any(s.strip() for s in lines):
                continue
            readable.add(i)
            kinds = [marker(s) for s in lines]
            events.extend((i, n, k) for n, k in enumerate(kinds) if k)
            if any(k in ("cover", "declaration", "end", "toc", "abstract") for k in kinds):
                mixed.add(i)
        except Exception:
            warnings.append(f"第 {i+1} 页无法确认图片位置，已跳过。")
    scope = Scope(events)
    for i in sorted(readable - mixed):
        if not scope.allows(i, math.inf):
            continue
        try:
            page = doc.pages[i]
            for k, image in enumerate(page.images, 1):
                if len(items) >= MAX_ITEMS or size >= MAX_BYTES:
                    warnings.append("达到图量上限，部分页面尚未检查。请拆分文档后继续。")
                    return {"items": items, "warnings": warnings, "pages": n}
                with Image.open(io.BytesIO(image.data)) as pix:
                    w, h = pix.size
                    if min(w, h) < 16:
                        continue
                    if w * h > 35_000_000:
                        raise ValueError("图像像素数过大")
                    if pix.format in {"JPEG", "PNG"}:
                        blob = (image.data, "jpg" if pix.format == "JPEG" else "png", w, h)
                    else:
                        buf = io.BytesIO()
                        pix.convert("RGB").save(buf, format="PNG")
                        blob = (buf.getvalue(), "png", w, h)
                    size += len(blob[0])
                    if size > MAX_BYTES:
                        warnings.append("达到字节上限，部分页面尚未检查。请拆分文档后继续。")
                        return {"items": items, "warnings": warnings, "pages": n}
                    items.append(_emit(out, _item(i + 1, k, "", "image"), blob))
        except Exception:
            warnings.append(f"第 {i + 1} 页未完整提取，请核对原文。")
    return {"items": items, "warnings": warnings, "pages": n}


def extract(source: Path, output: Path):
    """Write figures under output and return a JSON-serializable manifest."""
    source, output = Path(source), Path(output)
    output.mkdir(parents=True, exist_ok=True)
    try:
        import pymupdf as pdf
    except (ImportError, OSError):
        return _fallback(source, output)
    with pdf.open(source) as doc:
        if not doc.is_pdf or (doc.needs_pass and not doc.authenticate("")):
            raise ValueError("文档不是有效的 PDF 或需要密码，未提取插图")
        result = {"items": [], "warnings": [], "pages": len(doc)}
        items, warnings = result["items"], result["warnings"]
        pages, margins, size, scans = [], Counter(), 0, 0
        if len(doc) > MAX_PAGES:
            warnings.append(f"仅核对前 {MAX_PAGES} 页，请拆分文档后继续。")
        events, readable = [], []
        for index in range(min(MAX_PAGES, len(doc))):
            try:
                page = doc[index]
                lines = list(_lines(page, pdf))
                readable.append(index)
                for rect, text, _ in lines:
                    kind = marker(text)
                    if not kind:
                        continue
                    pos = rect.y0
                    # A signature or logo can sit above a front-matter heading.
                    if kind in ("declaration", "cover", "toc", "abstract", "end") and pos < page.rect.height * .35:
                        pos = 0
                    events.append((index, pos, kind))
            except Exception:
                warnings.append(f"第 {index+1} 页无法确认图件范围，已跳过。")
        scope = Scope(events)
        starts = {p for p, y, _ in events if scope.allows(p, y)}
        for index in readable:
            try:
                if not scope.allows(index, 0) and index not in starts:
                    continue
                page = doc[index]
                regions = _regions(page, pdf, list(_lines(page, pdf)), scope, index)
                margins.update({r[-1] for r in regions if r[-1]})
                pages.append((index, regions))
            except Exception as exc:
                reason = str(exc) if isinstance(exc, ValueError) else "页面内容异常"
                warnings.append(f"第 {index + 1} 页未完整解析（{reason[:60]}），请核对原文。")
        for index, regions in pages:
            number = 0
            for clip, pics, kind, caption, sig in regions:
                if kind == "scan":
                    scans += 1
                    continue
                if sig and margins[sig] > 1:
                    continue
                if len(items) >= MAX_ITEMS or size >= MAX_BYTES:
                    warnings.append(f"从第 {index + 1} 页起未完整提取，达到图量上限。请拆分文档后继续。")
                    return result
                number += 1
                try:
                    blob = _image_bytes(doc[index], clip, pics, kind, pdf)
                    size += len(blob[0])
                    if size > MAX_BYTES:
                        warnings.append(f"从第 {index + 1} 页起未完整提取，达到字节上限。请拆分文档后继续。")
                        return result
                    items.append(_emit(output, _item(index + 1, number, caption, kind), blob))
                except Exception:
                    warnings.append(f"第 {index + 1} 页第 {number} 幅未能输出，请核对原文。")
        if scans:
            warnings.append(f"{scans} 页疑似扫描件，无法确认独立研究图，已跳过整页。")
        return result
