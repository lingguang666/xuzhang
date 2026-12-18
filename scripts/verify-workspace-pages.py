"""Exercise the sidebar destinations using disposable SQLite projects and real browser events."""
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
TEMPLATES = ["paper-research", "paper-methods", "paper-review", "writing-general", "presentation", "software-board"]
SEED = r"""
const db=require('./store').openStore(process.env.XUZHANG_DATA_ROOT,{skipLegacyImport:true});
for(const [i,name] of JSON.parse(process.env.TEMPLATES).entries()){
 const id='p-'+String(i+1).padStart(16,'0'),input=require('./paper-presets').template(name);
 input.项目名称=name;
 input.目标='比较各组样本的变化趋势，说明它们与测量条件的关系。';
 input.写作要求=['项目示例规则'];
 db.addProject({id,name,input});
 if(name.startsWith('paper-'))db.mutate(id,1,'page-seed-'+id,{},s=>{
   s.paperWorkflow={version:1,active:'argument',history:[],nodes:{
     'I-1':{methodsManuscript:{draft:'方法章已完成。'}},
     'I-0':{introManuscript:{draft:'试验样品在相同的条件下测量。试验样品分为两组。'}}
   }};
 });
}
db.close();
"""
FRAME, TERMS, RULES = "org-outline", "studio-language", "wl-rules"
ROOT_PAGE = "#content .ws-page"
LAYOUT = """() => {
 const overflow=[];
 for(const el of document.querySelectorAll('html,#content,.ws-page')){
   if(el.scrollWidth>el.clientWidth+1)overflow.push([el.className||el.id||el.tagName,el.scrollWidth,el.clientWidth]);
 }
 for(const el of document.querySelectorAll('.ws-page button,.ws-page input,.ws-page textarea,.ws-page select')){
   if(!el.getClientRects().length||el.closest('.tm-scroll'))continue;
   const r=el.getBoundingClientRect();
   if(r.left < -1||r.right>innerWidth+1)overflow.push([(el.innerText||el.name||el.outerHTML).slice(0,50),r.left,r.right]);
 }
 return overflow;
}"""


def sidebar(page, action):
    return page.locator(f'aside.nav nav [data-action="{action}"]')


def page_state(page, action, label):
    assert page.locator(ROOT_PAGE).count() == 1, label
    assert not page.locator("#modal[open],#tm-entry").count(), label
    selected = page.locator("aside.nav nav button.active").evaluate_all("xs=>xs.map(x=>x.dataset.action)")
    assert selected == [action], (label, selected)
    assert sidebar(page, action).get_attribute("aria-current") == "page", label
    for width in (1440, 390, 320):
        page.set_viewport_size({"width": width, "height": 860})
        page.evaluate("() => new Promise(f=>requestAnimationFrame(()=>requestAnimationFrame(f)))")
        overflow = page.evaluate(LAYOUT)
        assert not overflow, (label, width, overflow)


def open_page(page, action, ready):
    sidebar(page, action).click()
    host = page.locator(ROOT_PAGE)
    host.locator(ready).first.wait_for()
    return host


def chapter(page):
    page.locator('aside.nav nav [data-action="wl-chapter"][data-node="I-0"]').click()
    page.locator('[data-action=wl-tab]').first.wait_for()
    assert not page.locator(f"{ROOT_PAGE},#tm-entry,#modal[open]").count()


def frame(page, template):
    host = open_page(page, FRAME, ".outline-map")
    host.locator('[data-outline-node="I-0"] summary').first.click()
    page_state(page, FRAME, template + " overview")
    if template.startswith("paper-"):
        host.locator('[data-frame-tab="links"]').click()
        host.locator(".frame-empty").wait_for()
        page_state(page, FRAME, template + " findings")
    host.locator('[data-frame-tab="map"]').click()
    host.locator(".tm-layout").wait_for()
    page_state(page, FRAME, template + " map")
    chapter(page)
    open_page(page, FRAME, ".outline-map,.tm-layout")
    page_state(page, FRAME, template + " return")
    print("PASS", template, "framework, map, return", flush=True)


def linked_finding(page):
    """One confirmed finding, one introduction paragraph, a later change of evidence."""
    page.set_viewport_size({"width": 1440, "height": 860})
    host = page.locator(ROOT_PAGE)
    card = host.locator('[data-finding="C1"]')
    jump = card.locator('[data-plan-edit="I-0"][data-plan-paragraph="1"]')
    task = "说明比较两组测量结果的必要性。"
    objective = "解释两组试验样品的测量差异。"
    purpose = "交代测量条件与指标。"
    claim = "首组观测值较高。"
    changed = "首组仅在首次测量时观测值较高。"

    def commit(control, key, blur=False):
        # The plan tab may also issue a metadata-only POST. Wait for our own write.
        with page.expect_response(lambda r: r.request.method == "POST" and r.url.endswith("/api/state")
                                  and key in r.request.post_data) as result:
            if blur:
                control.press("Tab")
            else:
                control.click()
        assert result.value.ok, result.value.text()

    def finding(text, new):
        host.locator('[data-finding-edit=""]' if new else '[data-finding-edit="C1"]').click()
        editor = host.locator("form.frame-editor")
        assert not editor.locator("[name=status]").count()
        if new:
            editor.locator("[name=id]").fill("C1")
            editor.locator("[name=evidence]").fill("两组样品的首次测量结果。")
        editor.locator("[name=claim]").fill(text)
        commit(editor.locator("[type=submit]"), text)
        assert card.locator("h2").inner_text() == text
        assert card.locator(".frame-state").inner_text() == "已确认"

    host.locator('[data-frame-tab="links"]').click()
    finding(claim, True)
    chapter(page)
    page.locator('[data-action=wl-tab][data-tab=plan]').first.click()
    page.get_by_text("全文写作方案", exact=True).first.click()
    goal = page.locator("[data-studio-field=objective]")
    goal.fill(objective)
    commit(goal, objective, blur=True)
    page.locator("[data-wl-brief=task]").fill(task)
    page.locator("[data-para-add]").click()
    paragraph = page.locator('[data-para="0"][data-prop=purpose]')
    paragraph.fill(purpose)
    page.locator('[data-para="0"][data-prop=conclusionIds]').fill("C1")
    commit(page.locator("[data-action=wl-save-brief]").first, purpose)
    page.reload()
    open_page(page, FRAME, ".outline-map")
    assert host.locator(".outline-goal > p").inner_text() == objective
    intro = host.locator('[data-outline-node="I-0"]')
    assert intro.locator(".outline-summary").inner_text() == task
    intro.locator("summary").first.click()
    assert purpose in intro.locator(".frame-paragraph").inner_text()
    intro.locator('[data-frame-link="C1"]').click()
    assert not card.locator(".frame-warning").count()
    jump.click()
    paragraph.wait_for()
    assert paragraph.input_value() == purpose and page.locator("#pw-chapter").input_value() == "I-0"
    assert not page.locator("[data-check-links]").count()
    open_page(page, FRAME, "[data-findings]")
    finding(changed, False)
    card.locator(".frame-warning").wait_for()
    assert "待复核" in jump.inner_text()
    jump.click()
    paragraph.wait_for()
    assert "C1" in page.locator(".paper .frame-warning").inner_text()
    assert page.locator("[data-check-links]").is_visible()
    save = page.locator("[data-action=wl-save-brief]").first
    feedback = "本章先交代比较条件。"
    page.locator("[data-wl-brief=feedback]").fill(feedback)
    commit(save, feedback)
    page.get_by_text("已读取共用写作方案", exact=True).wait_for()
    assert page.locator("[data-check-links]").is_visible()
    revised = "交代首次测量的条件与指标。"
    paragraph.fill(revised)
    commit(save, revised)
    page.get_by_text("已读取共用写作方案", exact=True).wait_for()
    open_page(page, FRAME, "[data-findings]")
    assert "待复核" in jump.inner_text()
    jump.click()
    assert paragraph.input_value() == revised
    assert page.locator("[data-wl-brief=feedback]").input_value() == feedback
    page.locator("[data-check-links]").click()
    commit(save, revised)
    page.locator("[data-check-links]").wait_for(state="detached")
    open_page(page, FRAME, "[data-findings]")
    assert not card.locator(".frame-warning").count() and "待复核" not in jump.inner_text()
    host.locator('[data-frame-tab="map"]').click()
    for target, expected in (("whole", objective), ("chapter:I-0", task)):
        host.locator(f'.tm-node[data-id="{target}"]').click()
        assert host.locator("#tm-node-form [name=task][readonly]").input_value() == expected
    print("PASS C1 linked to introduction, saved, reopened, flagged after edit, plan matches graph", flush=True)


def language(page, template):
    host = open_page(page, TERMS, ".st-lang")
    tabs = host.locator("[data-st-tab]")
    if page.viewport_size["width"] >= 1000:
        assert tabs.evaluate_all("xs=>xs.every(x=>x.offsetTop===xs[0].offsetTop)"), "term tabs should form one row"
    host.get_by_text("手动增加", exact=True).click()
    zh = host.locator('[aria-label="中文名称"]').first
    en = host.locator('[aria-label="英文译名"]').first
    name = "test sample " + template
    zh.fill("试验样品")
    en.fill(name)
    page_state(page, TERMS, template + " terms")
    for tab in (1, 2, 0):
        host.locator(f'[data-st-tab="{tab}"]').click()
        page_state(page, TERMS, f"{template} tab {tab}")
    chapter(page)
    open_page(page, TERMS, ".st-lang")
    assert en.input_value() == name and zh.input_value() == "试验样品"
    with page.expect_response(lambda r: r.request.method == "POST" and r.url.endswith("/api/state")) as saved:
        host.locator("[data-st-save]").click()
    assert saved.value.ok, saved.value.text()
    assert host.locator("[data-st-save]").is_disabled()
    assert not page.locator("#modal[open]").count()
    page.reload()
    page.locator(".project h3").filter(has_text=template).wait_for(state="attached")
    open_page(page, TERMS, ".st-lang")
    assert en.input_value() == name and zh.input_value() == "试验样品"
    print("PASS", template, "terminology draft, server save, reload", flush=True)


def rules(page, template):
    paper = template.startswith("paper-")
    selector = "#rc-core-form" if paper else "[data-action=wl-rule]"
    host = open_page(page, RULES, selector)
    page_state(page, RULES, template + " rules")
    if paper:
        host.locator("[data-action=rc-project]").click()
    host.locator('[data-action="wl-rule"][data-id="R0"]').click()
    editor = host.locator("#wl-rule-form")
    editor.wait_for()
    assert editor.locator('[name="text"]').input_value() == "项目示例规则"
    page_state(page, RULES, template + " edit project rule")
    editor.locator("[data-action=rc-cancel]").click()
    chapter(page)
    open_page(page, RULES, selector)
    page_state(page, RULES, template + " rules return")
    print("PASS", template, "rules, edit, return", flush=True)


def design(page):
    def open_plan():
        chapter(page)
        page.locator('[data-action=wl-tab][data-tab=plan]').first.click()
        page.locator("[data-design=outline]").wait_for()

    def click(key):
        page.locator(f'[data-pd="{key}"]').click()

    def fill(k, value):
        page.locator(f'[data-k="{k}"]').fill(value)

    def commit(marker):
        with page.expect_response(lambda r: r.request.method == "POST" and r.url.endswith("/api/state")
                                  and marker in r.request.post_data) as result:
            click("save")
        assert result.value.ok, result.value.text()
        page.locator("[data-pd=save]").wait_for(state="detached")

    open_plan()
    assert "4 章" in page.locator("[data-design=outline]").inner_text()
    assert not page.locator("[data-design=questions]").count()
    page.locator("[data-design=outline] summary").click()
    click("outline")
    click("add")
    page.locator("[data-k=title]").last.fill("独立讨论")
    page.locator("[data-k=task]").last.fill("解释观察差异")
    page.locator("[data-pd=up]").last.click()
    commit("独立讨论")
    page.locator('aside.nav [data-action=wl-chapter]').filter(has_text="独立讨论").wait_for()
    page.locator("[data-design=questions] > summary").click()
    click("M")
    for k in ("target", "purpose", "zh", "criteria", "phenomenon"):
        fill(k, "试验中出现短时峰值")
    fill("question", "【】")
    fill("en", "short peak")
    click("save")
    assert "请填写" in page.locator(".pd-panel [role=status]").inner_text()
    fill("question", "相似条件下是否观察到短时峰值？")
    commit("short peak")
    page.locator("[data-design=experiment] > summary").click()
    click("experiment")
    fill("col0", "处理时间 / s")
    fill("v0", "10")
    fill("repeats", "2")
    click("case")
    page.locator("[data-k=v0]").last.fill("20")
    page.locator("[data-k=repeats]").last.fill("3")
    for k in ("object", "preparation", "apparatus", "procedure", "comparison", "calculation"):
        fill(k, "已核对记录")
    for k in ("reproduce", "compare", "recalculate", "confirmed"):
        page.locator(f'[data-k="{k}"]').check()
    commit("处理时间 / s")
    page.reload()
    open_plan()
    assert "5 章" in page.locator("[data-design=outline]").inner_text()
    page.locator(".main>header [data-action=workspace-architecture]").click()
    page.locator("#modal [data-guide-tab=writing]").click()
    prompt = page.locator("#modal [data-grill-text=prompt]").last.input_value()
    assert "已确认的正文共 5 章" in prompt and "独立讨论、结论" in prompt
    page.locator("#modal [data-guide-close]").click()
    page.locator("[data-design=experiment] > summary").click()
    assert page.locator(".pd-panel tbody tr").last.locator("td").all_inner_texts() == ["Case 2", "20", "3"]
    page.locator("[data-design=questions] > summary").click()
    assert "M1" in page.locator(".pd-item").inner_text()
    assert not page.locator("#modal[open]").count()
    page.locator('aside.nav [data-action="wh-preview"]').click()
    page.locator("#fm-I-1 [data-case-table]").wait_for()
    page.locator('.main>header [data-action=wh-open]').click()
    with page.expect_download(timeout=20000) as result:
        page.locator("[data-action=fm-export-word]").first.click()
    from zipfile import ZipFile
    from xml.etree import ElementTree
    with ZipFile(result.value.path()) as archive:
        doc = ElementTree.fromstring(archive.read("word/document.xml"))
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    text = "".join(n.text or "" for n in doc.iter(ns + "t"))
    assert text.count("Case 2") == 1 and text.index("方法章已完成") < text.index("Case 2") < text.index("3 结果")
    assert "4 独立讨论" in text and "5 结论" in text and "short peak" not in text
    borders = doc.find(".//" + ns + "tblBorders")
    assert {edge.tag for edge in borders} == {ns + "top", ns + "bottom"}
    assert doc.find(".//" + ns + "tcBorders/" + ns + "bottom") is not None
    print("PASS editable outline, literature questions and experimental table persisted", flush=True)


def exercise(browser, base):
    errors = []
    page = browser.new_page(viewport={"width": 1440, "height": 860})
    page.set_default_timeout(7000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    for i, template in enumerate(TEMPLATES, 1):
        page.goto(f"{base}/?project=p-{i:016d}")
        page.locator(".project h3").filter(has_text=template).wait_for(state="attached")
        assert not page.locator("#tm-entry").count()
        if template == "software-board":
            assert not page.locator(ROOT_PAGE).count()
            assert all(not sidebar(page, key).count() for key in (FRAME, TERMS, RULES))
            assert page.locator("[data-action=design-view]").count() == 3
            print("PASS software-board unchanged", flush=True)
        else:
            frame(page, template)
            if template == "paper-research":
                linked_finding(page)
                design(page)
            if template.startswith("paper-"):
                language(page, template)
            else:
                assert not sidebar(page, TERMS).count()
            rules(page, template)
        assert not errors, errors


def main():
    with tempfile.TemporaryDirectory() as tmp:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        env = dict(os.environ, XUZHANG_DATA_ROOT=tmp, XUZHANG_CATALOG_ROOT=tmp, XUZHANG_WIKI_ROOT=tmp + "/wiki",
                   TEMPLATES=json.dumps(TEMPLATES), PORT=str(port), NODE_NO_WARNINGS="1")
        subprocess.run(["node", "-e", SEED], check=True, env=env, cwd=ROOT)
        server = subprocess.Popen(["node", "server.js"], env=env, cwd=ROOT, stdout=subprocess.PIPE)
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
                    exercise(browser, f"http://127.0.0.1:{port}")
                finally:
                    browser.close()
        finally:
            server.terminate()
            server.wait()


if __name__ == "__main__":
    main()
