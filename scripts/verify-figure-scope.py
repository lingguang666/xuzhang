"""Synthetic thesis and journal tests. No workstation database or project files."""
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

import pymupdf
from docx import Document
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import word_figures
import pdf_figures
from figure_scope import marker


def raster(color):
    out = BytesIO()
    Image.new("RGB", (260, 140), color).save(out, "PNG")
    return out.getvalue()


def check_word(d):
    doc = Document()
    body_image = raster("green")
    doc.add_picture(BytesIO(body_image))  # logo precedes even the thesis title
    for title in ("硕 士 学 位 论 文", "学位论文原创性声明", "关于学位论文使用授权的说明",
                  "摘要", "Abstract", "目 录", "第一章 绪论......1", "附录 A 实验图.....90"):
        doc.add_paragraph(title)
        doc.add_picture(BytesIO(raster("red")))
    doc.add_heading("第一章 绪论", 1)
    doc.add_paragraph("附录 A 中给出了另一组照片。")
    doc.add_picture(BytesIO(body_image))
    doc.add_paragraph("图 1 现场")
    doc.add_heading("2 材料与方法", 1)
    doc.add_picture(BytesIO(raster("orange")))  # uncaptained photo
    doc.add_paragraph("参考文献")
    doc.add_picture(BytesIO(raster("red")))
    doc.add_heading("附录 A 补充试验", 1)
    doc.add_picture(BytesIO(raster("purple")))
    doc.add_paragraph("图 A1 记录")
    for title in ("致 谢", "作者简历", "攻读硕士学位期间发表的论文", "版权授权书"):
        doc.add_paragraph(title)
        doc.add_picture(BytesIO(raster("red")))
    source = d / "thesis.docx"
    doc.save(source)
    out = d / "word"
    result = word_figures.extract(source, out)
    items = result["items"]
    assert len(items) == 3, result
    assert [x["caption"] for x in items] == ["图 1 现场", "", "图 A1 记录"], items
    assert (out / items[0]["file"]).read_bytes() == body_image
    assert len(list(out.iterdir())) == 3
    target = d / "main.json"
    subprocess.run([sys.executable, "-B", str(ROOT / "parse-paper-docx.py"), str(source), str(target)],
                   capture_output=True, check=True)
    main = json.loads(target.read_text(encoding="utf8"))
    assert main["counts"]["images"] == 3 and main["counts"]["uniqueImages"] == 3, main["counts"]
    assert len(main["imageUses"]) == 3 and len(list(d.glob("*.raw"))) == 3
    assert main["paragraphs"][0]["images"] == []
    assert any(p["text"] == "学位论文原创性声明" for p in main["paragraphs"])
    assert all(x["paragraph"] != main["paragraphs"][0]["id"] for x in main["imageUses"])


def check_pdf(d):
    source = d / "thesis.pdf"
    photo = raster("green")
    with pymupdf.open() as doc:
        for idx, heading in enumerate(("", "独 创 性 声 明", "学位论文版权使用授权书", "摘 要", "目录",
                                       "第一章 绪论", "第二章 实验装置", "参考文献", "附录 A 补充照片",
                                       "致谢", "作者简介", "Declaration of Originality"), 1):
            p = doc.new_page()
            p.insert_text((50, 72), heading, fontname="china-s" if not heading.isascii() else "helv")
            p.insert_image((120, 240, 380, 380), stream=photo)
            if idx == 5:
                p.insert_text((75, 128), "第一章 绪论 .......... 1", fontname="china-s")
                p.insert_text((75, 150), "附录 A .... 21", fontname="china-s")
            if idx == 7:
                p.insert_text((75, 500), "References")
                p.insert_image((120, 580, 380, 720), stream=raster("red"))
            if idx == 9:
                p.insert_text((110, 398), "Fig. A1. Photo")
        doc.save(source)
    result = pdf_figures.extract(source, d / "pdf")
    assert [r["page"] for r in result["items"]] == [6, 7, 9], result
    fallback_dir = d / "fallback"
    fallback_dir.mkdir()
    fallback = pdf_figures._fallback(source, fallback_dir)
    assert [r["page"] for r in fallback["items"]] == [6, 9], fallback
    with pymupdf.open() as doc:
        p = doc.new_page()
        p.insert_text((50, 48), "Abstract")
        p.insert_image((80, 90, 240, 190), stream=raster("red"))
        p.insert_text((60, 292), "1. Introduction")
        p.insert_image((120, 330, 380, 470), stream=photo)
        p.insert_text((120, 490), "Fig. 1. Research photograph")
        doc.save(d / "short.pdf")
    single = pdf_figures.extract(d / "short.pdf", d / "journal")
    assert len(single["items"]) == 1 and single["items"][0]["caption"].startswith("Fig. 1"), single


if __name__ == "__main__":
    assert not marker("第1章 绪论 ....... 1")
    assert not marker("附录 A 中列出了试验结果。")
    assert marker("附 录 A") == marker("Appendix B. Measurements") == "appendix"
    assert marker("学位论文独创性声明") == marker("Declaration of Originality") == "declaration"
    with TemporaryDirectory(prefix="doc-scope-") as temp:
        check_word(Path(temp))
        check_pdf(Path(temp))
    print("PASS Word manuscript, Word attachments, thesis PDF, PDF fallback and mixed first page")
