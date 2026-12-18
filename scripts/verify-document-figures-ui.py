"""Integration checks for embedded figures using synthetic documents and an isolated store."""
from hashlib import sha256
from io import BytesIO
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
from urllib.parse import urljoin

import pymupdf
from docx import Document
from docx.shared import Inches
from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
PROJECT = "p-00000000001df123"
TITLE = "文档图片测试"
ARCHIVE = "a-1234567890abcdef"
OLD_NAME = "已存资料.docx"
WORD_NAME = "带插图的资料.docx"
PDF_NAME = "图文混排.pdf"
SEED = r"""
const path=require('node:path'),fs=require('node:fs'),env=process.env;
const store=require('./store').openStore(env.XUZHANG_DATA_ROOT,{skipLegacyImport:true});
const id=env.FIXTURE_ID,root=path.join(env.XUZHANG_DATA_ROOT,id);
const input=require('./paper-presets').template('paper-research');
input.项目名称=env.FIXTURE_TITLE;
input.内容[0].草稿='保留当前项目的原始草稿。';
store.addProject({id,root,name:input.项目名称,input});
const file=path.join(root,env.OLD_NAME),bytes=fs.readFileSync(file);
store.addAsset({id:env.ARCHIVE,project:id,path:file,name:env.OLD_NAME,category:'其他',
  sha256:require('node:crypto').createHash('sha256').update(bytes).digest('hex'),
  part:'',note:'早期导入的原件',size:bytes.length});
store.close();
"""


def raster(color):
    stream = BytesIO()
    image = Image.new("RGB", (640, 400), color)
    draw = ImageDraw.Draw(image)
    for i in range(5):
        x = 65 + i * 110
        draw.rectangle((x, 125, x + 65, 340), fill="#e9ebdd")
        draw.ellipse((x, 56, x + 65, 121), fill="#062630")
    image.save(stream, format="PNG")
    return stream.getvalue()


def word_file(label, color):
    stream = BytesIO()
    document = Document()
    document.sections[0].header.paragraphs[0].add_run().add_picture(
        BytesIO(raster("#d22b2b")), width=Inches(1))
    document.add_paragraph("An embedded illustration follows.")
    document.add_picture(BytesIO(raster(color)), width=Inches(4))
    document.add_paragraph("图 1 " + label, style="Caption")
    document.save(stream)
    return stream.getvalue()


def mixed_pdf():
    with pymupdf.open() as doc:
        for index, title in enumerate(("Field sample", "Composite view", "Dimensions"), 1):
            page = doc.new_page(width=600, height=800)
            page.insert_text((70, 100), "Measurements from a synthetic test fixture.", fontsize=12)
            area = pymupdf.Rect(100, 190, 500, 440)
            if index < 3:
                page.insert_image(area, stream=raster("#547298" if index == 1 else "#587761"))
            else:
                page.draw_rect(area, color=(0, 0, 0), fill=(0.95, 0.64, 0.19))
                for y in (220, 270, 320, 370, 420):
                    page.draw_line((110, y), (490, y), color=(0.1, 0.2, 0.3), width=2)
            if index != 1:
                page.draw_line((110, 400), (490, 400), color=(0, 0, 0), width=3)
                for x in (110, 490):
                    page.draw_line((x, 385), (x, 415), color=(0, 0, 0), width=3)
                page.insert_text((270, 390), "2.4 m", fontsize=16)
            page.insert_text((162, 465), f"Fig. {index}. {title}", fontsize=12)
            page.insert_text((70, 530), "This paragraph must remain in the source.", fontsize=12)
        return doc.tobytes(deflate=True)


def check(page, base):
    page.set_default_timeout(20000)
    expect.set_options(timeout=20000)
    errors, receipts = [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))

    def collect(response):
        if response.request.method == "POST" and "/api/document-figures?" in response.url:
            receipts.append(response)

    page.on("response", collect)

    def api(route):
        response = page.request.get(base + route)
        assert response.ok, response.status
        return response.json()

    def snapshot():
        return next(r["state"] for r in api("/api/state")["projects"] if r["id"] == PROJECT)

    def assets():
        return {a["id"]: a for a in api("/api/assets?project=" + PROJECT)}

    def library():
        page.goto(f"{base}/?project={PROJECT}")
        expect(page.locator(".project h3")).to_have_text(TITLE)
        if not page.locator("#mat-type").is_visible():
            page.locator("aside.nav [data-page=assets]").first.click()
        expect(page.locator("#mat-type")).to_be_visible()

    def wait_reports(count):
        expect(page.locator("#doc-figure-result [data-doc-report]")).to_have_count(count)
        assert len(receipts) == count, [(r.status, r.url) for r in receipts]
        for response in receipts:
            assert response.ok, response.text()[:500]
        results = [r.json() for r in receipts]
        receipts.clear()
        return results

    def chooser():
        section = page.locator("#doc-figures")
        if not section.evaluate("d => d.open"):
            section.locator("summary").first.click()
        return section

    library()
    before = snapshot()
    assert not before.get("documentFigures") and set(assets()) == {ARCHIVE}
    originals = {WORD_NAME: word_file("现场样本", "#926733"), PDF_NAME: mixed_pdf()}
    page.locator("details.mc-import summary").first.click()
    page.locator("#asset-category").select_option("参考资料")
    page.locator("#asset-files").set_input_files([
        {"name": name, "mimeType": "application/pdf" if name.endswith(".pdf")
         else "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
         "buffer": body} for name, body in originals.items()
    ])
    expect(page.locator("#asset-extract-figures")).to_be_checked()
    assert not receipts and set(assets()) == {ARCHIVE}
    page.locator("#asset-form button[type=submit]").click()
    saved = wait_reports(2)
    assert sum(s["added"] for s in saved) >= 4
    figures = snapshot()["documentFigures"]
    assert ARCHIVE not in figures
    sources = {v["name"]: k for k, v in figures.items()}
    files = assets()
    for name, body in originals.items():
        assert files[sources[name]]["sha256"] == sha256(body).hexdigest()
    word = figures[sources[WORD_NAME]]["items"]
    pdf = figures[sources[PDF_NAME]]["items"]
    assert len(word) == 1 and "现场样本" in word[0]["caption"] and "段" in word[0]["locator"], word
    assert {i["page"] for i in pdf} == {1, 2, 3}, pdf
    for index, tag in enumerate(("Field sample", "Composite view", "Dimensions"), 1):
        assert any(i["page"] == index and tag in i["caption"] for i in pdf), pdf
    assert all(i["assetId"] in files for i in word + pdf)
    assert len({i["assetId"] for i in pdf}) >= 3
    library()
    page.locator("#mat-type").select_option("图片")
    cards = page.locator("#mat-list .mc-card")
    modal = page.locator("#modal")
    expect(cards.first).to_be_visible()
    source_text, captions = [], []
    for card in cards.all():
        card.click()
        origin = modal.locator(".doc-sources [data-doc-origin]")
        expect(origin.first).to_be_visible()
        source_text.extend(origin.all_text_contents())
        captions.extend(modal.locator(".doc-sources .doc-caption").all_text_contents())
        for link in origin.all():
            file_url = urljoin(base, link.get_attribute("href"))
            result = page.request.get(file_url)
            assert result.ok and result.body() in originals.values(), file_url
        photo = modal.locator(".mc-gallery img").first
        photo.scroll_into_view_if_needed()
        photo.evaluate("async img => { await img.decode(); if (!img.naturalWidth) throw Error('empty'); }")
        page.keyboard.press("Escape")
        expect(modal).to_be_hidden()
    assert "现场样本" in "".join(captions) and "Dimensions" in "".join(captions), captions
    assert any("页" in t for t in source_text) and any("段" in t for t in source_text), source_text

    # Previously archived records are never processed just by browsing them.
    assert not receipts and ARCHIVE not in snapshot()["documentFigures"]
    panel = chooser()
    panel.locator("[data-doc-all]").uncheck()
    panel.locator(f'[data-doc-source][value="{ARCHIVE}"]').check()
    panel.locator("[data-doc-extract]").click()
    legacy = wait_reports(1)[0]
    assert legacy["sourceId"] == ARCHIVE and legacy["added"] == 1
    current = snapshot()["documentFigures"]
    assert "归档样本" in current[ARCHIVE]["items"][0]["caption"]
    ids = set(assets())
    library()
    panel = chooser()
    panel.locator("[data-doc-all]").check()
    panel.locator("[data-doc-extract]").click()
    repeated = wait_reports(3)
    assert all(r["added"] == 0 for r in repeated)
    assert set(assets()) == ids
    # Resubmitting the same originals through the upload form must not create
    # duplicate document records, source links, or another album.
    library()
    page.locator("details.mc-import summary").first.click()
    page.locator("#asset-files").set_input_files([
        {"name": PDF_NAME, "mimeType": "application/pdf", "buffer": originals[PDF_NAME]},
        {"name": WORD_NAME, "mimeType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
         "buffer": originals[WORD_NAME]}
    ])
    page.locator("#asset-form button[type=submit]").click()
    assert all(r["added"] == 0 and r["albumCount"] == 0 for r in wait_reports(2))
    assert set(assets()) == ids
    # The directory picker must forward documents alongside photos. An image
    # present both as a loose file and in Word gets one asset with two uses.
    library()
    with tempfile.TemporaryDirectory(prefix="doc-folder-") as batch:
        folder = Path(batch)
        (folder / "reference.docx").write_bytes(word_file("相同的现场图", "#59225b"))
        (folder / "scene.png").write_bytes(raster("#59225b"))
        (folder / PDF_NAME).write_bytes(originals[PDF_NAME])
        (folder / "ignore.txt").write_text("irrelevant", encoding="utf8")
        page.locator("details.mc-import summary").first.click()
        page.locator("#album-folder").set_input_files(batch)
        expect(page.locator("#asset-extract-figures")).to_be_checked()
        page.locator("#asset-form button[type=submit]").click()
        folder_receipts = wait_reports(2)
        assert all(r["added"] == 0 for r in folder_receipts)
        assert len(assets()) == len(ids) + 2
        scene = next(a["id"] for a in assets().values() if a["name"] == "scene.png")
        reference = next(d for d in snapshot()["documentFigures"].values() if d["name"] == "reference.docx")
        assert reference["items"][0]["assetId"] == scene
    # Delete a PDF image through the source gallery. Re-extraction must not
    # bring it back, even if the original PDF contains the same occurrence.
    library()
    page.locator("#mat-type").select_option("文献")
    page.locator('#mat-list [data-mc-pdf="ready"]').first.click()
    gallery = modal.locator("[data-doc-gallery]")
    expect(gallery.locator("figure")).to_have_count(3)
    remove = gallery.locator('[data-image-action="delete"]').first
    removed_id = remove.get_attribute("data-image-id")
    page.once("dialog", lambda dialog: dialog.accept())
    remove.click()
    expect(gallery.locator("figure")).to_have_count(2)
    page.keyboard.press("Escape")
    library()
    panel = chooser()
    panel.locator(f'[data-doc-source][value="{sources[PDF_NAME]}"]').check()
    panel.locator("[data-doc-extract]").click()
    receipt = wait_reports(1)[0]
    assert receipt["skippedDeleted"] == 1 and receipt["reused"] == 2 and receipt["added"] == 0
    assert removed_id not in {r["assetId"] for r in receipt["sample"]}
    library()
    page.locator("#mat-type").select_option("图片")
    expect(page.locator("#mat-list [data-album-card]")).to_contain_text("2 张")
    page.locator("#ml-history").check()
    page.locator(f'#mat-list [data-mc-id="{removed_id}"]').click()
    modal.locator('[data-image-action="restore"]').click()
    expect(modal).to_be_hidden()
    library()
    page.locator("#mat-type").select_option("图片")
    expect(page.locator("#mat-list [data-album-card]")).to_contain_text("3 张")
    after = snapshot()
    for key in ("manuscript", "importedDocument", "comments", "blueprint", "overrides"):
        assert after.get(key) == before.get(key), key
    assert after["project"]["input"]["内容"] == before["project"]["input"]["内容"]
    assert not errors, errors
    print("PASS Word and raster/mixed/vector PDF extraction, source links, backfill, repeated uploads, folder dedup and unchanged draft")


def main():
    with tempfile.TemporaryDirectory(prefix="doc-figure-fixture-") as temp:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        env = {k: v for k, v in os.environ.items() if not k.startswith("XUZHANG_")}
        env.update(XUZHANG_CATALOG_ROOT=temp, XUZHANG_DATA_ROOT=temp,
                   XUZHANG_WIKI_ROOT=str(Path(temp) / "wiki"), XUZHANG_PYTHON=sys.executable,
                   FIXTURE_ID=PROJECT, FIXTURE_TITLE=TITLE, ARCHIVE=ARCHIVE, OLD_NAME=OLD_NAME,
                   PORT=str(port), NODE_NO_WARNINGS="1")
        folder = Path(temp) / PROJECT
        folder.mkdir()
        (folder / OLD_NAME).write_bytes(word_file("归档样本", "#1e7473"))
        subprocess.run(["node", "-e", SEED], cwd=ROOT, env=env, check=True)
        server = subprocess.Popen(["node", "server.js"], cwd=ROOT, env=env, stdout=subprocess.PIPE)
        try:
            if not server.stdout.readline():
                raise RuntimeError("Fixture server failed to start")
            chrome = os.environ.get("CHROME_PATH")
            local = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")
            if not chrome and not os.environ.get("CI") and local.exists():
                chrome = str(local)
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=chrome, headless=True)
                try:
                    check(browser.new_page(viewport={"width": 1440, "height": 900}),
                          f"http://127.0.0.1:{port}")
                finally:
                    browser.close()
        finally:
            server.terminate()
            server.wait()


if __name__ == "__main__":
    main()
