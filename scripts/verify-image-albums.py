"""Check photo import and reversible albums with an isolated server and synthetic images."""
from io import BytesIO
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
from urllib.parse import urljoin

from PIL import Image
from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
PROJECT = "p-000000000001a1b0"
TITLE = "图片整理测试"
SEED = r"""
const path=require('node:path'),fs=require('node:fs'),env=process.env;
const store=require('./store').openStore(env.XUZHANG_DATA_ROOT,{skipLegacyImport:true});
const id=env.FIXTURE_ID,root=path.join(env.XUZHANG_DATA_ROOT,id);
fs.mkdirSync(root);
const input=require('./paper-presets').template('paper-research');
input.项目名称=env.FIXTURE_TITLE;
store.addProject({id,root,name:input.项目名称,input});
for(const [suffix,key] of [['1','writing-general'],['2','presentation']]){
 const project=id.slice(0,-1)+suffix,dir=path.join(env.XUZHANG_DATA_ROOT,project);
 fs.mkdirSync(dir);const data=require('./paper-presets').template(key);data.项目名称=key;
 store.addProject({id:project,root:dir,name:key,input:data});
}
store.close();
"""


def picture(name, color):
    output = BytesIO()
    Image.new("RGB", (120, 80), color).save(output, format="PNG")
    return {"name": name, "mimeType": "image/png", "buffer": output.getvalue()}


def check(page, base):
    page.set_default_timeout(16000)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    modal = page.locator("#modal")
    types = page.locator("#mat-type")
    cards = page.locator("#mat-list .mc-card")
    album = page.locator("#mat-list .mc-card[data-album-card]")
    editor = page.locator("#album-editor")
    photos = [picture("远景_1.png", "#227a71"), picture("远景_2.png", "#ebc984"),
              picture("远景_10.png", "#527b9a")]
    duplicate = {**photos[1], "name": "远景_11.png"}
    plot = picture("时间曲线.png", "#abb233")
    combined = picture("装置组合图.png", "#d75546")
    batch = [photos[2], photos[0], photos[1], duplicate, plot, combined]

    def library():
        page.goto(f"{base}/?project={PROJECT}")
        expect(page.locator(".project h3")).to_have_text(TITLE)
        if not types.is_visible():
            page.locator("aside.nav [data-page=assets]").first.click()
        expect(types).to_be_visible()
        types.select_option("图片")

    def all_files():
        response = page.request.get(f"{base}/api/assets?project={PROJECT}")
        assert response.ok
        return {item["id"]: item["sha256"] for item in response.json()}

    def commit(button):
        with page.expect_response(lambda r: r.request.method == "POST"
                                  and r.url.endswith("/api/state")) as saved:
            button.click()
        assert saved.value.ok, saved.value.text()

    def open_album(title):
        expect(album).to_have_count(1)
        expect(album).to_contain_text(title)
        expect(album).to_contain_text("3 张")
        expect(album.locator(".mc-thumb img")).to_be_visible()
        album.click()
        images = modal.locator(".mc-album figure img")
        expect(images).to_have_count(3)
        return images

    def close():
        page.keyboard.press("Escape")
        expect(modal).to_be_hidden()

    def check_other_cards():
        types.select_option("数据")
        expect(cards.filter(has_text=plot["name"])).to_have_count(1)
        expect(album).to_have_count(0)
        types.select_option("图片")
        expect(cards.filter(has_text=combined["name"])).to_have_count(1)

    library()
    page.locator("details.mc-import summary").first.click()
    page.locator("#asset-category").select_option("图片")
    page.locator("#asset-files").set_input_files(batch)
    title = page.locator("#album-preview [data-album-title]")
    expect(title).to_have_count(1)
    expect(page.locator("#album-preview [data-album-summary]")).to_contain_text("重复 1 张")
    title.fill("远景样本")
    assert all_files() == {}, "Choosing a batch for preview should not upload it"
    commit(page.locator("#asset-form button[type=submit]"))
    expect(page.locator("#album-notice")).to_be_visible()
    expect(album).to_contain_text("远景样本")
    original_files = all_files()
    assert len(original_files) == len(set(original_files.values())) == 5, original_files

    # Verify the saved graph and compare the original bytes, not just the thumbnails.
    library()
    check_other_cards()
    expect(cards).to_have_count(2)
    query = page.locator("#mc-keyword")
    query.fill("远景_10")
    expect(cards).to_have_count(1)
    expect(album).to_have_count(1)
    query.fill("")
    images = open_album("远景样本")
    for i, photo in enumerate(photos):
        image = images.nth(i)
        image.scroll_into_view_if_needed()
        image.evaluate("async img => {await img.decode(); if(!img.naturalWidth) throw Error('thumbnail')}")
        link = image.evaluate("img => img.closest('a').getAttribute('href')")
        response = page.request.get(urljoin(base, link))
        assert response.ok and response.body() == photo["buffer"], (i, link)
    page.set_viewport_size({"width": 390, "height": 844})
    assert modal.evaluate("d => d.scrollWidth <= d.clientWidth + 1")
    page.set_viewport_size({"width": 1440, "height": 900})
    modal.locator("[data-album-manage]").click()
    editor.locator("[data-album-title]").fill("远景记录")
    commit(editor.locator("[data-album-save]"))
    expect(album).to_contain_text("远景记录")
    library()
    open_album("远景记录")
    modal.locator("[data-album-manage]").click()
    page.once("dialog", lambda dialog: dialog.accept())
    commit(editor.locator("[data-album-dissolve]"))
    expect(album).to_have_count(0)
    expect(cards).to_have_count(4)
    assert all_files() == original_files
    page.locator("[data-album-existing]").click()
    editor.locator("[data-album-all]").click()
    editor.locator("[data-album-title]").fill("重新整理")
    commit(editor.locator("[data-album-save]"))
    library()
    open_album("重新整理")
    close()
    check_other_cards()
    expect(cards).to_have_count(2)
    assert all_files() == original_files
    # Deleting a member promotes the next cover. Restoration returns the original order.
    open_album("重新整理")
    remove = modal.locator('[data-image-action="delete"]')
    expect(remove).to_have_count(3)
    first = remove.first.get_attribute("data-image-id")
    page.once("dialog", lambda dialog: dialog.dismiss())
    remove.first.click()
    expect(remove).to_have_count(3)
    page.once("dialog", lambda dialog: dialog.accept())
    commit(remove.first)
    expect(remove).to_have_count(2)
    close()
    library()
    expect(album).to_contain_text("2 张")
    assert first not in album.locator("img").get_attribute("src")
    page.locator("#ml-history").check()
    deleted = page.locator(f'#mat-list [data-mc-id="{first}"]')
    expect(deleted).to_contain_text("已删除")
    deleted.click()
    commit(modal.locator('[data-image-action="restore"]'))
    expect(modal).to_be_hidden()
    page.locator("#ml-history").uncheck()
    library()
    open_album("重新整理")
    assert remove.first.get_attribute("data-image-id") == first
    close()
    single = cards.filter(has_text=combined["name"])
    single.click()
    page.once("dialog", lambda dialog: dialog.accept())
    commit(remove.first)
    expect(modal).to_be_hidden()
    library()
    expect(single).to_have_count(0)
    expect(album).to_have_count(1)
    assert all_files() == original_files
    page.locator("#ml-history").check()
    single.click()
    commit(modal.locator('[data-image-action="restore"]'))
    expect(modal).to_be_hidden()
    library()
    expect(single).to_have_count(1)
    assert not errors, errors
    print("PASS batch preview, grouping, deduplication, originals, natural order, search, edit, dissolve, cancel, delete and restore")


def folders(page, base, root):
    page.set_default_timeout(25000)
    batch = Path(root) / "样例相册"
    for number, category in enumerate(("位置甲", "位置乙")):
        target = batch / category
        target.mkdir(parents=True)
        for idx in range(1, 22 if not number else 4):
            file = target / f"IMG_{idx}.png"
            file.write_bytes(picture(file.name, (40 + number * 92, idx * 7, 50))["buffer"])
    (batch / "备注.txt").write_text("ignore", encoding="utf8")
    for suffix, template in [("1", "writing-general"), ("2", "presentation")]:
        page.goto(f"{base}/?project={PROJECT[:-1]}{suffix}")
        expect(page.locator(".project h3")).to_have_text(template)
        page.locator("aside.nav [data-page=assets]").first.click()
        panel = page.locator("details").filter(has=page.locator("#asset-files"))
        panel.locator("summary").first.click()
        page.locator("#album-folder").set_input_files(str(batch))
        expect(page.locator("#album-preview [data-album-title]")).to_have_count(2)
        boxes = page.locator("#album-preview .album-box")
        large = boxes.filter(has_text="21 / 21")
        large.locator("summary").click()
        expect(large.locator("[data-album-cover]")).to_have_count(18)
        large.locator("[data-step='1']").click()
        large.locator("[data-album-cover]").last.click()
        large.locator("input[type=checkbox]").first.uncheck()
        page.locator("#asset-form button[type=submit]").click()
        expect(page.locator("#album-notice")).to_contain_text("共 23 张")
        covers = page.locator("#mat-list [data-album-card]")
        expect(covers).to_have_count(2)
        chosen = covers.filter(has_text="位置甲")
        expect(chosen.locator("img")).to_have_attribute("alt", "IMG_21.png")
        chosen.click()
        expect(page.locator("#modal .mc-album figure")).to_have_count(20)
        page.once("dialog", lambda dialog: dialog.accept())
        page.locator('#modal [data-image-action="delete"]').first.click()
        expect(page.locator("#modal .mc-album figure")).to_have_count(19)
        page.keyboard.press("Escape")
        expect(chosen).to_contain_text("19 张")
        page.locator("#ml-history").check()
        deleted = page.locator("#mat-list .mat-card").filter(has_text="已删除")
        expect(deleted).to_have_count(1)
        deleted.locator('[data-action="ml-detail"]').click()
        page.locator('#modal [data-image-action="restore"]').click()
        expect(page.locator("#modal")).to_be_hidden()
        page.locator("#ml-history").uncheck()
        expect(chosen).to_contain_text("20 张")
        response = page.request.get(f"{base}/api/assets?project={PROJECT[:-1]}{suffix}")
        assert len(response.json()) == 24
        print("PASS folders, cover, paging and single-photo exclusion", template)


def main():
    with tempfile.TemporaryDirectory(prefix="image-album-ui-") as temp:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        env = {k: v for k, v in os.environ.items() if not k.startswith("XUZHANG_")}
        env.update(XUZHANG_CATALOG_ROOT=temp, XUZHANG_DATA_ROOT=temp,
                   XUZHANG_WIKI_ROOT=str(Path(temp) / "wiki"), XUZHANG_PYTHON=sys.executable,
                   FIXTURE_ID=PROJECT, FIXTURE_TITLE=TITLE, PORT=str(port), NODE_NO_WARNINGS="1")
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
                    folders(browser.new_page(viewport={"width": 1200, "height": 850}),
                            f"http://127.0.0.1:{port}", temp)
                finally:
                    browser.close()
        finally:
            server.terminate()
            server.wait()


if __name__ == "__main__":
    main()
