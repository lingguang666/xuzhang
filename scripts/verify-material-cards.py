"""Exercise paper material cards using generated files and an isolated project.

Run after the UI build with Python, Pillow and Playwright Chromium installed.
"""
from io import BytesIO
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
from urllib.parse import urljoin

from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PROJECT = "p-0000000000000042"
TITLE = "材料卡片验收"
SEED = r"""
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const M=require('./material-records'), env=process.env;
const store=require('./store').openStore(env.XUZHANG_DATA_ROOT,{skipLegacyImport:true});
const id=env.FIXTURE_ID,root=path.join(env.XUZHANG_DATA_ROOT,id);
const input=require('./paper-presets').template('paper-research');
input.项目名称=env.FIXTURE_TITLE;
store.addProject({id,root,name:input.项目名称,input});
const aid=i=>'a-'+String(i).padStart(16,'0');
const names=['温度.csv','时间曲线.png','绘制曲线.py','设备照片.png','装置组合图.png','未归档.py'];
names.forEach((name,i)=>{
 const file=path.join(root,name),bytes=fs.readFileSync(file);
 store.addAsset({project:id,id:aid(i+1),path:file,name,part:'',category:i===0?'数据':[2,5].includes(i)?'其他':'图片',
   sha256:crypto.createHash('sha256').update(bytes).digest('hex'),size:bytes.length});
});
store.mutate(id,1,'card-fixture',{},s=>{
 s.paperWorkflow={...s.paperWorkflow,version:1,nodes:{},active:'argument',history:[],
   references:'[1] Example A. Measurements in a test fixture[J]. Sample Journal, 2023.'};
 const assets=store.assets(id);
 for(const [source,kind,target] of [[2,'script',3],[1,'preview',2],[5,'component',4]]){
   const r=M.list(s,assets).find(x=>x.id===aid(source));
   M.save(s,assets,{...r,links:[{kind,targetId:aid(target),label:''}]},M.version(r),true);
 }
});
store.close();
"""


def seed(temp, env):
    folder = Path(temp) / PROJECT
    folder.mkdir()
    (folder / '温度.csv').write_text("time,temp\n0,21\n1,24\n2,27\n", encoding="utf8")
    (folder / '绘制曲线.py').write_text("# Synthetic fixture only\n", encoding="utf8")
    (folder / '未归档.py').write_text("# Independent second script\n", encoding="utf8")
    plot = Image.new("RGB", (120, 80), "white")
    ImageDraw.Draw(plot).line([(8, 72), (60, 45), (112, 18)], fill="#147a76", width=4)
    plot.save(folder / "时间曲线.png")
    photo = Image.new("RGB", (120, 80), "#5e7c92")
    photo.save(folder / "设备照片.png")
    combined = Image.new("RGB", (240, 80))
    combined.paste(photo)
    combined.paste(plot, (120, 0))
    combined.save(folder / "装置组合图.png")
    subprocess.run(["node", "-e", SEED], cwd=ROOT, env=env, check=True)

    # Keep the source PDF outside of the project until the browser supplies it.
    payload = BytesIO()
    import pymupdf
    combined.save(payload, format="PNG")
    with pymupdf.open() as doc:
        front = doc.new_page()
        front.insert_text((50, 75), "Declaration of originality")
        front.insert_image((50, 170, 290, 250), stream=payload.getvalue())
        page = doc.new_page()
        page.insert_text((50, 75), "1. Introduction")
        page.insert_image((50, 170, 290, 250), stream=payload.getvalue())
        page.insert_text((50, 270), "Fig. 1. Sample reference")
        return doc.tobytes()


def run_checks(page, base, pdf, temp):
    errors = []
    page.set_default_timeout(10000)
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    modal = page.locator("#modal")
    types = page.locator("#mat-type")
    cards = page.locator("#mat-list")
    missing = cards.locator("[data-mc-pdf=missing]")
    ready = cards.locator("[data-mc-pdf=ready]")

    def card(i):
        return cards.locator(f'[data-mc-id="a-{i:016d}"]')

    def open_library():
        page.goto(f"{base}/?project={PROJECT}")
        expect(page.locator(".project h3")).to_have_text(TITLE)
        if not types.is_visible():
            page.locator("aside.nav [data-page=assets]").first.click()
        expect(types).to_be_visible()
        assert "绘图脚本" not in types.locator("option").all_text_contents()

    def close():
        page.keyboard.press("Escape")
        expect(modal).to_be_hidden()

    def mobile_fit():
        page.set_viewport_size({"width": 390, "height": 844})
        page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth + 1")
        assert modal.evaluate("d => d.scrollWidth<=d.clientWidth + 1"), "Material details overflow on mobile"
        page.set_viewport_size({"width": 1440, "height": 900})

    def relations(i):
        card(i).click()
        modal.locator(".mc-options [data-mc-link]").click()
        return modal.locator("#mc-relations")

    def preview(i):
        # A broken thumbnail must fail even when its alt text rendered.
        target = f"a-{i:016d}"
        image = modal.locator(f'.mc-gallery img[src*="{target}"]').first
        image.scroll_into_view_if_needed()
        expect(image).to_be_visible()
        image.evaluate("async img => { await img.decode(); if (!img.naturalWidth) throw Error('Image failed') }")

    open_library()
    types.select_option("图片")
    expect(card(4)).to_be_visible()
    expect(card(5)).to_be_visible()
    expect(card(2)).to_have_count(0)
    expect(card(3)).to_have_count(0)
    card(5).click()
    preview(4)
    close()

    # The photo already belongs to the composite. Linking them in reverse is a cycle.
    form = relations(4)
    reverse = form.locator('input[name=component][value="a-0000000000000005"]')
    reverse.check()
    form.locator("[type=submit]").click()
    expect(form.locator("[role=status]")).to_contain_text("循环")
    reverse.uncheck()
    close()

    types.select_option("数据")
    expect(card(1)).to_be_visible()
    expect(card(3)).to_have_count(0)
    card(1).click()
    preview(2)
    expect(modal.locator("[data-mc-script]").first).to_be_visible()
    expect(modal).to_contain_text("绘制曲线.py")
    mobile_fit()
    close()

    # Remove and restore the explicit preview through the user-facing editor.
    for checked in (False, True):
        form = relations(1)
        box = form.locator('input[name=preview][value="a-0000000000000002"]')
        expect(box).to_be_checked(checked=not checked)
        box.set_checked(checked)
        form.locator("[type=submit]").click()
        expect(modal).to_be_hidden()

    # A script may arrive before its figure. Associate it without a standalone card.
    expect(card(6)).to_have_count(0)
    page.locator("#mc-unbound summary").click()
    page.locator("[data-mc-assign]").click()
    modal.locator('input[name=owner][value="a-0000000000000002"]').check()
    modal.locator("#mc-relations [type=submit]").click()
    expect(modal).to_be_hidden()
    expect(page.locator("[data-mc-assign]")).to_have_count(0)
    types.select_option("文献")
    expect(missing).to_have_count(1)
    expect(missing).to_contain_text("缺失")
    expect(ready).to_have_count(0)
    missing.click()
    modal.locator("input[type=file]").set_input_files(
        {"name": "sample.pdf", "mimeType": "application/pdf", "buffer": pdf})
    expect(modal).to_be_hidden()
    expect(ready).to_have_count(1)
    expect(missing).to_have_count(0)

    open_library()
    types.select_option("数据")
    card(1).click()
    preview(2)
    expect(modal.locator("[data-mc-script]")).to_have_count(2)
    expect(modal).to_contain_text("未归档.py")
    expect(modal).to_contain_text("绘制曲线.py")
    close()
    types.select_option("文献")
    expect(ready).to_have_count(1)
    expect(missing).to_have_count(0)
    ready.click()
    expect(modal.locator("[data-doc-gallery] img")).to_have_count(1)
    expect(modal.locator("[data-doc-gallery] [data-doc-origin]")).to_contain_text("第 2 页")
    expect(modal.locator("[data-doc-gallery] [data-doc-origin]")).to_have_count(1)
    link = modal.locator('a[href*="reference-pdf"]').first
    expect(link).to_be_visible()
    mobile_fit()
    response = page.request.get(urljoin(base, link.get_attribute("href")))
    assert response.ok and response.headers["content-type"].startswith("application/pdf")
    assert response.body() == pdf
    originals = list((Path(temp) / PROJECT / "02_参考资料").glob("*/原文件/*.pdf"))
    assert len(originals) == 1 and originals[0].read_bytes() == pdf, originals
    close()
    assert not errors, errors
    print("PASS paper cards, physical and composite images, data plots, attached scripts and persistent PDFs")


def main():
    with tempfile.TemporaryDirectory() as temp:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        env = dict(os.environ, XUZHANG_CATALOG_ROOT=temp, XUZHANG_DATA_ROOT=temp,
                   XUZHANG_WIKI_ROOT=temp+"/wiki", XUZHANG_PYTHON=sys.executable,
                   FIXTURE_ID=PROJECT, FIXTURE_TITLE=TITLE, PORT=str(port), NODE_NO_WARNINGS="1")
        pdf = seed(temp, env)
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
                    run_checks(browser.new_page(), f"http://127.0.0.1:{port}", pdf, temp)
                finally:
                    browser.close()
        finally:
            server.terminate()
            server.wait()


if __name__ == "__main__":
    main()
