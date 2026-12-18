"""Extract figure occurrences from the visible main story of a Word package."""
import hashlib
import io
import posixpath
import re
from pathlib import Path
from urllib.parse import unquote
from zipfile import BadZipFile, ZipFile, is_zipfile

from figure_scope import word_scope
from lxml import etree as ET
from PIL import Image, ImageOps

MIB = 1024 * 1024
MAX_FILES = 500
MAX_OUTPUT = 200 * MIB
MAX_IMAGE = 50 * MIB
MAX_PIXELS = 40_000_000
NATIVE = {"JPEG": "jpg", "PNG": "png", "GIF": "gif", "WEBP": "webp"}
FIGURE = re.compile(
    r"^(?:图(?:片)?|Fig(?:ure)?s?\.?)\s*(?:[A-Z]\.?)?[\d一二三四五六七八九十]+"
    r"(?:[.－\-–]\d+)*(?!\d|所示|显示|可见|给出|反映|展示|表明|说明|描绘|中|为|是|\s+shows?\b)", re.I)
PANEL = re.compile(r"^[（(][a-zA-Z0-9]{1,3}[)）]")
IMAGE_TAGS = {"blip", "imagedata", "svgBlip", "image", "fill"}
GROUPS = {"wgp", "grpSp", "group", "wpc", "chart", "relIds", "sp", "wsp",
          "rect", "line", "polyline", "oval", "arc", "roundrect", "shape"}


def _xml(raw):
    parser = ET.XMLParser(load_dtd=False, resolve_entities=False, no_network=True,
                          remove_comments=True, remove_pis=True, huge_tree=False)
    root = ET.fromstring(raw, parser)
    if root.getroottree().docinfo.doctype:
        raise ValueError("不处理带 DTD 的 Word 部件")
    return root


def _tag(node):
    return ET.QName(node).localname


def _attr(node, *names):
    # Strict and Transitional OOXML use different namespace URIs.
    attrs = {ET.QName(key).localname: value for key, value in node.attrib.items()}
    return next((attrs[key] for key in names if key in attrs), "")


def _part(target, base="word"):
    target = unquote(target).replace("\\", "/")
    if target.startswith("//") or ":" in target or "\x00" in target:
        return ""
    joined = posixpath.normpath(posixpath.join(base, target)).lstrip("/")
    return "" if joined.startswith("../") else joined


def _relationships(z):
    name = "word/_rels/document.xml.rels"
    if name not in z.NameToInfo:
        return {}
    result = {}
    for rel in _xml(z.read(name)):
        rid = rel.get("Id")
        if not rid:
            continue
        kind = rel.get("Type", "")
        if rel.get("TargetMode", "").lower() == "external":
            result[rid] = None
        elif not kind or kind.endswith("/image"):
            result[rid] = _part(rel.get("Target", ""))
    return result


def _image_id(node):
    name = _tag(node)
    if name not in IMAGE_TAGS:
        return ""
    return _attr(node, "embed", "id", "relid", "link")


def _visible(root, rels, z):
    """Ignore tracked deletions and select exactly one compatibility branch."""
    for parent in list(root.iter()):
        if _tag(parent) == "r":
            props = next((x for x in parent if _tag(x) == "rPr"), ())
            if any(_tag(p) == "vanish" and _attr(p, "val") not in ("0", "false", "off")
                   for p in props):
                parent.clear()
                continue
        if _tag(parent) in ("tr", "tc"):
            props = next((x for x in parent if _tag(x) == _tag(parent) + "Pr"), ())
            if any(_tag(p) in ("del", "cellDel") for p in props):
                parent.clear()
                continue
        for child in list(parent):
            if _tag(child) in ("del", "moveFrom") or _tag(child).endswith("PrChange"):
                parent.remove(child)
    for alt in reversed(root.xpath('.//*[local-name()="AlternateContent"]')):
        # Prefer the original drawing when possible. For a native group use
        # the complete cached rendering if Word supplied one in the fallback.
        def score(branch):
            names = set()
            found = False
            for n in branch.iter():
                names.add(_tag(n))
                if rels.get(_image_id(n)) in z.NameToInfo:
                    found = True
            vector = bool(names & (GROUPS - {"shape"}))
            return (found, not vector if found else bool(names & GROUPS))
        choice = max(alt, key=score, default=None)
        for child in list(alt):
            if child is not choice:
                alt.remove(child)


def _rows(root, allowed):
    """Anchor text boxes to the containing body paragraph, even inside tables."""
    rows, stack = [], []
    ns = ET.QName(root).namespace
    number = 0
    for event, node in ET.iterwalk(root, events=("start", "end")):
        tag = _tag(node)
        if tag == "p" and ET.QName(node).namespace == ns:
            if event == "end":
                stack.pop()
            else:
                if not stack:
                    number += 1
                locator = f"正文第 {number} 段"
                if any(_tag(p) == "tbl" for p in node.iterancestors()):
                    locator += " · 表格内"
                if stack:
                    stack[0]["nested"] += 1
                    locator += f" · 文本框第 {stack[0]['nested']} 段"
                row = dict(allowed=node in allowed, locator=locator, nested=0, refs=[], parts=[], caption="",
                           panel="", style="", drawing=False)
                stack.append(row)
                rows.append(row)
            continue
        if event != "start" or not stack:
            continue
        row = stack[-1]
        if tag == "t" and ET.QName(node).namespace == ns and node.text:
            row["parts"].append(node.text)
        elif tag == "pStyle":
            row["style"] = _attr(node, "val")
        elif tag in GROUPS:
            # Text boxes and the VML wrapper around a picture are not
            # themselves missing figures.
            if tag not in ("shape", "wsp") or not any(
                    _tag(x) in ("txbxContent", "imagedata", "blip") for x in node.iter()):
                row["drawing"] = True
        elif tag in IMAGE_TAGS:
            if tag == "svgBlip" and any(_tag(p) == "blip" for p in node.iterancestors()):
                continue
            ids = [_image_id(node)]
            if tag == "blip":
                ids.extend(_image_id(sub) for sub in node.iterdescendants() if _tag(sub) == "svgBlip")
            if any(ids) or tag in ("blip", "imagedata", "svgBlip"):
                row["refs"].append([rid for rid in ids if rid])
    return rows


def _captions(rows):
    pending, above = [], ""
    for row in rows:
        if not row["allowed"]:
            pending.clear()
            above = ""
            continue
        text = " ".join("".join(row["parts"]).split())[:700]
        has_image = row["refs"] or row["drawing"]
        if has_image:
            row["caption"] = above
            above = ""
            pending.append(row)
        if not text:
            continue
        if FIGURE.match(text) or (row["style"].lower() in ("caption", "题注")
                                  and not re.match(r"^(?:表|table)", text, re.I)):
            if pending:
                for earlier in pending:
                    earlier["caption"] = text
                pending.clear()
                above = ""
            else:
                above = text
        elif PANEL.match(text) and pending:
            pending[-1]["panel"] = text
        elif not has_image:
            pending.clear()
            above = ""


def _svg(raw):
    # Only self-contained vectors are allowed. Never resolve a URL or file path.
    tree = _xml(raw)
    if _tag(tree) != "svg":
        raise ValueError("不是 SVG")
    for node in tree.iter():
        if _tag(node).lower() in ("script", "foreignobject", "include"):
            raise ValueError("SVG 含外部或活动内容")
        for key, value in node.attrib.items():
            if ET.QName(key).localname in ("href", "src") and not value.strip().startswith("#"):
                raise ValueError("SVG 含非本地引用")
        if any(re.search(r"@import|url\(\s*(?!#)", v, re.I)
               for v in [node.text or "", *node.attrib.values()]):
            raise ValueError("SVG 包含外部引用")
    import pymupdf
    with pymupdf.open(stream=raw, filetype="svg") as doc:
        page = doc[0]
        side = max(page.rect.width, page.rect.height)
        if side <= 0:
            raise ValueError("SVG 图幅无效")
        zoom = min(4, 4000 / side)
        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=True)
        return pix.tobytes("png"), "png", pix.width, pix.height


def _pixels(raw, part):
    if part.lower().endswith(".svg"):
        return _svg(raw)
    # In particular do not invoke external programs to open arbitrary EPS/OLE data.
    with Image.open(io.BytesIO(raw), formats=[*NATIVE, "BMP", "DIB", "TIFF", "WMF", "JPEG2000"]) as im:
        w, h = im.size
        if w * h > MAX_PIXELS or max(w, h) > 65535 or min(w, h) < 1:
            raise ValueError("图片像素超过限制")
        im.load()
        if im.format in NATIVE:
            return raw, NATIVE[im.format], w, h
        stream = io.BytesIO()
        picture = ImageOps.exif_transpose(im).convert("RGBA")
        picture.save(stream, "PNG")
        return stream.getvalue(), "png", *picture.size


def extract(source: Path, output: Path) -> dict:
    """Return one entry per use. Repeated uses reference the same output file."""
    source, output = Path(source), Path(output)
    items, warnings = [], []
    result = {"items": items, "warnings": warnings}
    if not is_zipfile(source):
        if source.suffix.lower() == ".doc":
            warnings.append("旧版 DOC 不能直接提图，请另存为 DOCX 后补提")
        else:
            warnings.append("Word 文档已加密或文件格式无效，请提供可打开的 DOCX 副本")
        return result
    output.mkdir(parents=True, exist_ok=True)
    with ZipFile(source) as z:
        infos = z.infolist()
        if len(infos) > 10000 or sum(i.file_size for i in infos) > 400 * MIB:
            raise ValueError("Word 文档展开后体积或文件数量超限")
        if len(set(z.namelist())) != len(infos):
            raise ValueError("Word 压缩包存在重名成员")
        for part in ("word/document.xml", "word/_rels/document.xml.rels"):
            if part in z.NameToInfo and z.getinfo(part).file_size > 32 * MIB:
                raise ValueError("Word 文档结构超过 32 MB")
        if "word/document.xml" not in z.NameToInfo:
            raise ValueError("缺少 Word 文档正文")
        doc = _xml(z.read("word/document.xml"))
        body = next((n for n in doc if _tag(n) == "body"), None)
        if body is None:
            raise ValueError("缺少 Word 正文区域")
        rels = _relationships(z)
        _visible(body, rels, z)
        rows = _rows(body, word_scope(body))
        _captions(rows)
        cache, written = {}, set()
        total = 0
        for row in rows:
            if not row["allowed"]:
                continue
            where = row["locator"]
            caption = " · ".join(filter(None, (row["caption"], row["panel"])))
            if row["drawing"]:
                warnings.append(where + " 有 Word 原生绘图或组合图，未能完整还原，请对照原文核对")
            for idx, alternatives in enumerate(row["refs"], 1):
                locator = where + (f" · 第 {idx} 幅" if len(row["refs"]) > 1 else "")
                if len(items) >= MAX_FILES:
                    warnings.append(f"{locator} 起未继续提取，已达 {MAX_FILES} 幅上限")
                    return result
                error = "缺少嵌入图片编号"
                for rid in alternatives:
                    target = rels.get(rid, "")
                    if target is None:
                        error = "外链图片未访问"
                        continue
                    if target not in z.NameToInfo:
                        error = "未找到嵌入原图"
                        continue
                    if z.getinfo(target).file_size > MAX_IMAGE:
                        error = "单张图片超过 50 MB"
                        continue
                    if target not in cache:
                        try:
                            data, ext, w, h = _pixels(z.read(target), target)
                        except (OSError, ValueError, SyntaxError, ImportError, RuntimeError, KeyError,
                                BadZipFile, Image.DecompressionBombError, ET.XMLSyntaxError):
                            cache[target] = None
                        else:
                            name = "word-" + hashlib.sha256(data).hexdigest() + "." + ext
                            if len(data) > MAX_IMAGE:
                                error = "转换后的单张图片超过 50 MB"
                                continue
                            if name not in written:
                                if total + len(data) > MAX_OUTPUT:
                                    warnings.append(locator + " 起未继续提取，图片总量超过 200 MB")
                                    return result
                                with (output / name).open("xb") as out:
                                    out.write(data)
                                total += len(data)
                                written.add(name)
                            cache[target] = (name, w, h)
                    if cache[target] is None:
                        error = "图件解码失败或矢量格式不支持，请核对原图"
                        continue
                    name, w, h = cache[target]
                    items.append(dict(file=name, width=w, height=h, locator=locator,
                                      caption=caption, kind="figure" if caption else "image"))
                    break
                else:
                    warnings.append(locator + " " + error)
    return result
