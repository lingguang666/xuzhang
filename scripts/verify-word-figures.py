"""Exercise the Word figure reader using only synthetic Office packages."""
from io import BytesIO
from pathlib import Path
import sys
import tempfile
import warnings
from zipfile import ZipFile, ZIP_DEFLATED

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from PIL import Image
import word_figures as word

NS = """xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
        xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
        xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
        xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
        xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"
        xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup"
        xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"
        xmlns:v="urn:schemas-microsoft-com:vml" """


def image(fmt, color):
    with BytesIO() as buf:
        Image.new("RGB", (92, 103), color).save(buf, fmt)
        return buf.getvalue()


def pic(rid, wrap="inline", attr="embed"):
    return f'<w:r><w:drawing><wp:{wrap}><a:graphic><a:blip r:{attr}="{rid}"/></a:graphic></wp:{wrap}></w:drawing></w:r>'


def write(file, body, data, prefix=""):
    rels = "".join(f'<Relationship Id="{rid}" Type="http://test/image" Target="{target}"/>'
                   for rid, target in (("a", "media/a.jpg"), ("b", "/word/media/obj%202.png"),
                                       ("c", "media/c.tif"), ("d", "media/d.svg"), ("e", "media/bad.png"),
                                       ("header", "media/logo.png")))
    external = '<Relationship Id="external" TargetMode="External" Target="https://example.invalid/photo.jpg"/>'
    with ZipFile(file, "w", compression=ZIP_DEFLATED) as z:
        z.writestr("word/document.xml", prefix + f"<w:document {NS}><w:body>{body}</w:body></w:document>")
        z.writestr("word/_rels/document.xml.rels", f"<Relationships>{rels}{external}</Relationships>")
        z.writestr("word/header1.xml", f'<w:hdr {NS}><w:p>{pic("header")}</w:p></w:hdr>')
        z.writestr("docProps/thumbnail.jpeg", image("JPEG", "lime"))
        for name, blob in data.items():
            z.writestr("word/media/" + name, blob)


def check(tmp):
    source = tmp / "source.docx"
    images = {"a.jpg": image("JPEG", "blue"), "obj 2.png": image("PNG", "red"),
              "c.tif": image("TIFF", "orange"), "logo.png": image("PNG", "yellow"),
              "unused.png": image("PNG", "pink"), "bad.png": b"invalid bytes"}
    body = f"""
    <w:p>{pic("a")}</w:p>
    <w:p><w:r><w:t>图 1 实拍图</w:t></w:r></w:p>
    <w:tbl><w:tr><w:tc><w:p>{pic("b", "anchor")}</w:p></w:tc></w:tr>
    <w:tr><w:tc><w:p><w:r><w:t>（a）侧面</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
    <w:p><w:r><w:t>Fig. 2 Geometry</w:t></w:r></w:p>
    <w:p><w:r><w:pict><v:shape><v:imagedata r:id="a"/></v:shape></w:pict></w:r></w:p>
    <w:p><w:r><w:t>图3说明了上述关系。</w:t></w:r></w:p>
    <w:p><wps:wsp><w:txbxContent><w:p>{pic("c")}</w:p>
    <w:p><w:r><w:t>图3 尺寸示意</w:t></w:r></w:p></w:txbxContent></wps:wsp></w:p>
    <w:p><mc:AlternateContent><mc:Choice>{pic("a")}</mc:Choice>
    <mc:Fallback>{pic("b")}</mc:Fallback></mc:AlternateContent></w:p>
    <w:p><w:r><w:t>正文</w:t></w:r></w:p>
    <w:p><mc:AlternateContent><mc:Choice><wpg:wgp><wps:wsp/></wpg:wgp></mc:Choice>
    <mc:Fallback><v:shape><v:imagedata r:id="b"/></v:shape></mc:Fallback></mc:AlternateContent></w:p>
    <w:p><w:del>{pic("header")}</w:del><w:moveFrom>{pic("header")}</w:moveFrom></w:p>
    <w:tbl><w:tr><w:trPr><w:del/></w:trPr><w:tc><w:p>{pic("header")}</w:p></w:tc></w:tr></w:tbl>
    <w:p><w:r><w:rPr><w:vanish/></w:rPr><a:blip r:embed="header"/></w:r></w:p>
    <w:p>{pic("external", attr="link")}{pic("missing")}{pic("e")}</w:p>
    <w:p><w:drawing><wpg:wgp><wps:wsp/></wpg:wgp></w:drawing></w:p>"""
    write(source, body, images)
    prior = source.read_bytes()
    out = tmp / "output"
    result = word.extract(source, out)
    assert prior == source.read_bytes()
    items = result["items"]
    assert len(items) == 6, result
    assert len(list(out.iterdir())) == 3
    assert items[0]["caption"] == "图 1 实拍图"
    assert "表格" in items[1]["locator"] and items[1]["caption"] == "Fig. 2 Geometry · （a）侧面"
    assert "文本框" in items[3]["locator"] and items[3]["caption"] == "图3 尺寸示意"
    assert items[2]["caption"] == ""
    assert items[2]["file"] == items[0]["file"] == items[4]["file"]
    assert items[1]["file"] == items[5]["file"]
    assert (out / items[0]["file"]).read_bytes() == images["a.jpg"]
    assert (out / items[1]["file"]).read_bytes() == images["obj 2.png"]
    assert all((x["width"], x["height"]) == (92, 103) for x in items)
    assert all("正文第 " in msg for msg in result["warnings"]), result
    for text in ("原生绘图", "外链", "未找到", "解码失败"):
        assert any(text in w for w in result["warnings"]), result
    assert not any("example.invalid" in w for w in result["warnings"])
    print("PASS inline, floating, tables, captions, text boxes, VML, compatibility rendering, duplicates and exclusions")

    docm = tmp / "macro.docm"
    vector = (b'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">'
              b'<rect x="0" y="0" width="120" height="60" fill="#339900"/></svg>')
    write(docm, '<w:p><a:blip r:embed="d"/></w:p>', {"d.svg": vector})
    result = word.extract(docm, tmp / "svg")
    try:
        import pymupdf
    except ImportError:
        assert result["warnings"]
    else:
        assert result["items"][0]["width"] > 100, result
    unsafe = b'<svg xmlns="http://www.w3.org/2000/svg"><image href="file:///untrusted"/></svg>'
    write(docm, '<w:p><a:blip r:embed="d"/></w:p>', {"d.svg": unsafe})
    result = word.extract(docm, tmp / "unsafe")
    assert not result["items"] and result["warnings"]
    write(source, f'<w:p>{pic("a")}{pic("a")}</w:p>', images)
    word.MAX_FILES = 1
    result = word.extract(source, tmp / "limit")
    assert len(result["items"]) == 1 and result["warnings"]
    word.MAX_FILES = 500
    word.MAX_OUTPUT = 1
    result = word.extract(source, tmp / "bytes")
    assert not result["items"] and result["warnings"]
    doc = tmp / "legacy.doc"
    doc.write_bytes(b"OLD FORMAT")
    assert "DOCX" in word.extract(doc, tmp / "legacy")["warnings"][0]
    write(source, "<w:p/>", {}, '<!DOCTYPE doc [<!ENTITY x "unknown">]>')
    try:
        word.extract(source, tmp / "entities")
        raise AssertionError("DTD not rejected")
    except ValueError as err:
        assert "DTD" in str(err)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        with ZipFile(source, "a") as z:
            z.writestr("word/document.xml", "duplicate")
    try:
        word.extract(source, tmp / "duplicates")
        raise AssertionError("Duplicate parts not rejected")
    except ValueError as err:
        assert "重名" in str(err)
    print("PASS optional SVG rendering, blocked external references, limits, invalid DOC, DTD and duplicate ZIP members")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="word-figures-") as temp:
        check(Path(temp))
