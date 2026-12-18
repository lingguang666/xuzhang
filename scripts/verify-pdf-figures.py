"""Regression cases for PDF display list extraction. All pages are synthetic."""
from io import BytesIO
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

import pymupdf as pdf
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import pdf_figures as figures


def sample(color, size=(320, 240), fmt="PNG"):
    out = BytesIO()
    Image.new("RGB", size, color).save(out, fmt)
    return out.getvalue()


def make_fixture(path):
    logo = sample("green", (120, 60))
    photo = sample("orange", fmt="JPEG")
    with pdf.open() as doc:
        def page(header=True):
            p = doc.new_page(width=600, height=800)
            if header:
                p.insert_image((20, 12, 80, 42), stream=logo)
            return p

        p = page()
        p.insert_image((120, 160, 360, 340), stream=photo)
        p.insert_text((170, 365), "Figure 1. A photograph")
        p.insert_text((60, 411), "Fig. 1 shows an example.")
        p.insert_image((140, 510, 180, 540), stream=sample("teal", (60, 45)))
        p.insert_text((125, 556), "Fig. 2. Detail")

        p = page()
        p.insert_text((40, 130), "Paragraph containing no image.")
        p.draw_line((35, 70), (565, 70))
        for row in range(4):
            p.draw_line((80, 190 + row * 30), (420, 190 + row * 30))
        for col in range(5):
            p.draw_line((80 + col * 85, 190), (80 + col * 85, 280))
        p.insert_text((95, 215), "table content")

        p = page()
        p.draw_polyline([(180, 160), (380, 160), (416, 220), (144, 220), (180, 160)],
                        fill=(.7, .7, .7))
        p.draw_rect((160, 224, 400, 398), fill=(.97, .51, .12))
        p.draw_line((160, 398), (160, 422))
        p.draw_line((400, 398), (400, 422))
        p.draw_line((160, 420), (400, 420))
        p.insert_text((268, 435), "2.4 m")
        p.insert_text((130, 330), "2.5 m")
        p.insert_text((270, 307), "C")
        p.insert_text((222, 473), "图 3 尺寸示意图", fontname="china-s")

        p = page()
        p.insert_image((54, 170, 274, 335), stream=photo)
        p.insert_image((308, 170, 528, 335), stream=sample("blue"))
        p.insert_text((117, 353), "(a) Before")
        p.insert_text((390, 353), "(b) After")
        p.insert_text((192, 386), "Fig. 4. Comparison of two views")

        p = page()
        with pdf.open() as source:
            sp = source.new_page(width=320, height=240)
            sp.insert_image(sp.rect, stream=photo)
            p.show_pdf_page(pdf.Rect(146, 130, 466, 370), source, 0)
        p.insert_text((186, 408), "Figure 5. Photograph inside a form")

        p = page(False)
        p.insert_image(p.rect, stream=sample("white", (600, 800)))
        p.insert_text((70, 161), "Scanned page, no reliable figure boundary.")

        p = page()
        p.insert_image((80, 230, 240, 350), stream=photo)
        p.draw_rect((80, 230, 240, 350), color=(.2, .7, .2))
        p.insert_text((120, 314), "Label inside photo")
        p.insert_text((120, 371), "Fig. 6. Mixed")
        p.insert_image((304, 230, 464, 350), stream=photo)
        p.insert_text((330, 371), "Fig. 7. Photograph")

        p = page()
        p.insert_image((80, 135, 240, 255), stream=photo)
        p.insert_text((90, 272), "Fig. 8 Upper")
        p.insert_image((80, 420, 240, 540), stream=photo)
        p.insert_text((90, 557), "Fig. 9 Lower")
        p = page()
        p.insert_text((75, 180), "Figure 10. A lonely heading with no actual figure")
        p = page()
        with pdf.open() as source:
            sp = source.new_page(width=320, height=240)
            sp.insert_image(sp.rect, stream=photo)
            p.show_pdf_page(pdf.Rect(120, 120, 320, 320), source, 0,
                            clip=pdf.Rect(100, 100, 200, 200))
        p.insert_text((121, 352), "Figure 11. Cropped")
        p = page()
        p.draw_rect((170, 200, 400, 370))
        p.draw_line((170, 370), (170, 393))
        p.draw_line((400, 370), (400, 393))
        p.draw_line((170, 393), (400, 393))
        p.insert_text((280, 408), "2.4 m")
        doc.save(path)
    return photo


def verify():
    with TemporaryDirectory(prefix="synthetic-pdf-test-") as tmp:
        path = Path(tmp) / "paper.pdf"
        original = make_fixture(path)
        out = Path(tmp) / "out"
        result = figures.extract(path, out)
        rows = result["items"]
        assert result["pages"] == 11
        assert len(result["warnings"]) == 1 and "扫描" in result["warnings"][0], result
        assert [r["page"] for r in rows] == [1, 1, 3, 4, 5, 7, 7, 8, 8, 10, 11], rows
        assert [r["kind"] for r in rows] == [
            "image", "image", "figure", "figure", "image", "figure", "image", "image", "image", "image", "figure"
        ], rows
        assert not list(out.glob("pdf-p0006-*")), "whole scanned pages must stay out of albums"
        assert rows[2]["caption"].startswith("图") and "3" in rows[2]["caption"]
        assert rows[2]["width"] >= 832 and rows[2]["height"] > 840, rows[2]
        assert rows[3]["width"] > 1360 and rows[3]["height"] > 540, rows[3]
        assert (out / rows[0]["file"]).read_bytes() == original
        assert (out / rows[4]["file"]).read_bytes() == original
        assert rows[-2]["width"] == rows[-2]["height"] and "11" in rows[-2]["caption"]
        assert rows[7]["locator"] != rows[8]["locator"]
        assert "Fig. 6" in rows[5]["caption"] and "Fig. 7" in rows[6]["caption"]
        for r in rows:
            assert r["file"] == Path(r["file"]).name
            assert f"第 {r['page']} 页" in r["locator"]
            with Image.open(out / r["file"]) as image:
                assert image.size == (r["width"], r["height"])
                image.verify()
        old = figures.MAX_ITEMS
        try:
            figures.MAX_ITEMS = 2
            limited = figures.extract(path, Path(tmp) / "limit")
            assert len(limited["items"]) == 2 and "上限" in limited["warnings"][0], limited
        finally:
            figures.MAX_ITEMS = old
        fallback_dir = Path(tmp) / "fallback"
        fallback_dir.mkdir()
        fallback = figures._fallback(path, fallback_dir)
        assert fallback["items"] and "矢量图" in fallback["warnings"][0]
        print("PASS PDF photographs, repeated headers, diagrams, captions, panels, Form XObjects, scans, repeated placements, fallback and caps")


if __name__ == "__main__":
    verify()
