"""Exercise the six templates against a checked-in control inventory and disposable projects."""
from collections import Counter
import argparse
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASELINE = json.loads((ROOT / "scripts/ui-action-baseline.json").read_text(encoding="utf8"))
REFERENCE_COUNT = len(json.loads((ROOT / "classroom-references.json").read_text(encoding="utf-8-sig")))
TEMPLATES = {
    "paper-research": "电池冷却实验与温度变化研究",
    "writing-general": "城市空间与公共服务研究",
    "presentation": "研究进展汇报",
    "software-board": "城市交通模拟器",
    "paper-methods": "测量方法与误差分析",
    "paper-review": "储能材料研究综述",
}
DEFAULT_WIDTHS = [1440, 1100, 920, 768, 710, 390, 320]
# The default templates store the abstract last. The reader sees it first.
PAPER_CHAPTERS = {
    "paper-research": ["摘要", "引言", "材料与方法", "结果与讨论", "结论"],
    "paper-methods": ["摘要", "引言", "方法", "评价与结果", "讨论", "结论"],
    "paper-review": ["摘要", "范围与问题", "文献组织与证据", "主题综合", "分歧与研究缺口", "展望与结论"],
}

FIXTURE = """const store=require('./store').openStore(process.env.XUZHANG_DATA_ROOT,{skipLegacyImport:true}),presets=require('./paper-presets');
const names=JSON.parse(process.env.FIXTURE_NAMES);
JSON.parse(process.env.FIXTURE_IDS).forEach((type,i)=>{
 const id='p-'+String(i+1).padStart(16,'0'),input=presets.template(type);
 input.项目名称=names[i];input.目标='比较不同条件下的过程特征，解释观察到的差异。';
 store.addProject({id,name:names[i],input});
 // Seed a pre-existing manuscript, without simulating a new AI task.
 if(type.startsWith('paper'))store.mutate(id,1,'demo-sample-ui-'+i,{tool:'import_paper_docx'},s=>{
 if(type==='paper-research')s.importedDocument={paragraphs:[],comments:[],objects:[]};
 s.paperWorkflow||={version:1,active:'argument',nodes:{},history:[]};s.paperWorkflow.nodes[s.blueprint.nodes[0].id]={introManuscript:{draft:'不同测点的温度随时间变化，峰值出现的时刻也有差异。\\n\\n图 1 给出了各测点的温度变化。'}};
 s.comments.push({id:'n1',author:'我',status:'todo',text:'说明两组曲线的差异。',segments:[],quote:'测点',workflowNode:s.blueprint.nodes[0].id,workflowStage:'manuscript'});
 });
});store.close()"""


INSPECT = """() => {
  const visible = e => !!e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const all = selector => Array.from(document.querySelectorAll(selector)).filter(visible);
  const key = e => [e.dataset.action || e.tagName, e.dataset.page, e.dataset.tab, e.dataset.node,
                    e.getAttribute('title')].filter(Boolean).join('/');
  const controls = all('#app button,#app summary,#app input,#app select,#app textarea');
  const labels = els => els.map(e => [e.dataset.action || e.tagName, e.innerText.slice(0, 20)]);
  return {
    width: document.documentElement.scrollWidth,
    actions: controls.map(key).sort(),
    header: labels(all('.main>header button')),
    nav: labels(all('aside.nav button')),
    chapters: labels(all('aside.nav nav .wl-chapters[aria-label="论文工作区"] button')),
    outline: labels(all('aside.nav nav > [data-action=org-outline]')),
    leftover: !!document.querySelector('aside.nav .bottom,#codex-connection,.connection-details,[data-action=paper-flow]'),
    overflow: labels(controls.filter(e => e.getBoundingClientRect().right > innerWidth+1 || e.getBoundingClientRect().left < -1)),
    small: labels(controls.filter(e => e.tagName==='BUTTON' && e.clientWidth>1 && e.scrollWidth>e.clientWidth+2)),
    title: document.querySelector('.pagehead h1')?.textContent
  };
}"""


def expected_controls(state, width):
    # Keep a fixed inventory, with one shared guide and a single tools entry in the header.
    # Missing files, groups and pages are intentionally fatal, even on a clean checkout.
    groups = BASELINE["groups"]
    expected = Counter(groups["workspace"])
    for group in BASELINE["pages"][state]:
        if group == "desktopHandles" and width <= 900:
            continue
        expected.update(groups[group])
        # Each optional local classroom reference renders one additional <summary>.
        if group == "checks":
            expected["SUMMARY"] += REFERENCE_COUNT
    return expected


def check_navigation(data, template, label):
    if template != "software-board":
        assert not any(a in ("ps-mode", "fm-export-word") for a, _ in data["header"]), label
        assert ["wh-open", "工具与连接"] in data["header"], label
        assert not any(a == "wh-open" or t == "工具与设置" for a, t in data["nav"]), label
    if template in PAPER_CHAPTERS:
        expected = [["wh-preview", "全文预览"]]
        expected += [["wl-chapter", chapter] for chapter in PAPER_CHAPTERS[template]]
        expected += [["wl-references", "参考文献"]]
        assert data["chapters"] == expected, (label, data["chapters"])
        assert data["outline"] == [["org-outline", "全文框架"]], (label, data["outline"])
        assert not any(a == "studio-edits" for a, _ in data["nav"]), label


def exercise_paper_navigation(page, template):
    nav = page.locator("aside.nav nav")
    modal = page.locator("#modal")
    page.locator(".main>header [data-action=wh-open]").click()
    for action in ("wh-check", "wh-reload", "wh-restart", "storage-open", "archive-open"):
        assert modal.locator(f"[data-action={action}]").is_visible(), (template, action)
    modal.locator("[data-action=close]").click()
    nav.locator("[data-action=wl-rules]").click()
    main = page.locator('.ws-page')
    main.locator("[data-action=rc-project]").click()
    main.locator("[data-action=wl-rule]").first.click()
    main.locator("#wl-rule-form textarea").wait_for()
    main.locator("[data-action=rc-cancel]").click()
    assert not modal.is_visible()
    nav.locator("[data-action=org-outline]").click()
    main.locator(".outline-map").wait_for()
    assert main.locator("[data-outline-node]").count() == len(PAPER_CHAPTERS[template])
    assert not modal.is_visible()
    nav.locator("[data-action=wl-references]").click()
    page.wait_for_function("""() => {
      const r = document.querySelector('#fm-references h2')?.getBoundingClientRect();
      return r && r.top >= 0 && r.top < innerHeight;
    }""")
    chapter = nav.locator("[data-action=wl-chapter]").first
    node = chapter.get_attribute("data-node")
    assert node == f"I-{len(PAPER_CHAPTERS[template])-1}", template
    chapter.click()
    page.wait_for_function("id => document.querySelector('#pw-chapter')?.value === id", arg=node)
    assert page.locator(".pagehead h1").inner_text() == "摘要", template


def check_guide(page, paper, label):
    trigger = page.locator('.main>header [data-action="workspace-architecture"]')
    assert trigger.count() == 1 and trigger.inner_text().strip() == "工作站架构", label
    trigger.click()
    guide = page.locator("#modal .ws-guide")
    guide.wait_for(state="visible")

    def check_figure(selector, labels):
        figure = guide.locator(selector)
        figure.wait_for(state="visible")
        size = figure.bounding_box()
        assert size and size["width"] > 0 and size["height"] > 0, (label, selector, size)
        missing = set(labels) - set(figure.locator("text").all_text_contents())
        assert not missing, (label, selector, "missing diagram labels", missing)
        # A tall diagram can scroll vertically. Its navigation must fit without horizontal panning.
        assert page.locator("#modal").evaluate(
            "e => e.scrollWidth <= e.clientWidth+1 && e.getBoundingClientRect().right <= innerWidth+1"
        ), (label, selector, "dialog overflow")
        assert guide.locator("[data-guide-close],[data-guide-tab]").evaluate_all(
            "els => els.every(e => e.getBoundingClientRect().left >= -1 && e.getBoundingClientRect().right <= innerWidth+1)"
        ), (label, selector, "dialog controls offscreen")

    architecture = ["你与 AI 的对话", "工作站长期记录", "完成后学习", "验证并升级规则"]
    writing = ["论证材料", "论证草稿", "写作方案", "正文生成", "成稿检查", "翻译与检查", "批注学习与规则升级"]
    check_figure(".ws-architecture svg", architecture)
    if paper:
        assert guide.locator("[data-guide-tab]").count() == 2, label
        architecture_tab = guide.locator('[data-guide-tab="architecture"]')
        writing_tab = guide.locator('[data-guide-tab="writing"]')
        assert writing_tab.inner_text().strip() == "论文写作流程", label
        assert architecture_tab.get_attribute("aria-selected") == "true", label
        writing_tab.click()
        check_figure(".studio-flow svg", writing)
        assert writing_tab.get_attribute("aria-selected") == "true", label
        assert not guide.locator(".ws-architecture svg").is_visible(), label
        architecture_tab.click()
        check_figure(".ws-architecture svg", architecture)
        assert not guide.locator(".studio-flow svg").is_visible(), label
        if page.viewport_size["width"] in (1440, 390):
            architecture_tab.press("ArrowRight")
            check_figure(".studio-flow svg", writing)
            writing_tab.press("ArrowLeft")
            check_figure(".ws-architecture svg", architecture)
    else:
        assert not guide.locator("[data-guide-tab],.studio-flow").count(), label
    guide.locator("[data-guide-close]").click()
    page.locator("#modal").wait_for(state="hidden")


def run_checks(browser, port, widths, output):
    page = browser.new_page()
    page.set_default_timeout(8000)
    errors, visited = [], set()
    page.on("pageerror", lambda e: errors.append(str(e)))

    def capture(template, view):
        state = f"{template}-{view}"
        for width in widths:
            label = f"{state}-{width}"
            page.set_viewport_size(dict(width=width, height=900 if width >= 1280 else 800))
            page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
            data = page.evaluate(INSPECT)
            if output:
                (output / f"after-{label}.json").write_text(
                    json.dumps(data, ensure_ascii=False, indent=1), encoding="utf8")
                page.screenshot(path=str(output / f"after-{label}.png"))
            actual, expected = Counter(data["actions"]), expected_controls(state, width)
            assert actual == expected, (label, "missing", expected-actual, "unexpected", actual-expected)
            assert not data["leftover"], (label, "obsolete controls")
            assert data["width"] <= width+1 and not data["overflow"] and not data["small"], (
                label, data["width"], data["overflow"], data["small"])
            assert ["workspace-architecture", "工作站架构"] in data["header"], label
            assert ["project-switch", "切换项目"] in data["header"], label
            check_navigation(data, template, label)
            if view == "home":
                if template != "software-board":
                    assert any(a == "wl-chapter" for a, _ in data["nav"]), label
                    assert page.locator('button[data-action="wl-tab"]:visible').count() == 4, label
                    assert page.locator(".wl-upper-tools button:visible").count() == 1, label
                check_guide(page, template.startswith("paper-"), label)
            visited.add((state, width))
        page.set_viewport_size(dict(width=1440, height=900))

    for index, template in enumerate(TEMPLATES, 1):
        page.goto(f"http://127.0.0.1:{port}/?project=p-{index:016d}")
        page.wait_for_function("""name => document.querySelector('.project h3')?.textContent===name &&
            document.querySelector('aside.nav nav button') && !document.querySelector('#app').inert""",
            arg=TEMPLATES[template])
        capture(template, "home")
        if template in PAPER_CHAPTERS:
            exercise_paper_navigation(page, template)
        if template in ("paper-research", "writing-general", "presentation"):
            # Keep testing the same chapter as before the navigation reorder.
            page.locator('aside.nav [data-action="wl-chapter"][data-node="I-0"]').click()
            capture(template, "chapter")
        if template == "paper-research":
            for tab in ["draft", "plan", "content"]:
                page.locator(f'[data-action="wl-tab"][data-tab="{tab}"]').first.click()
                page.locator(f'[data-action="wl-tab"][data-tab="{tab}"][aria-pressed="true"]').wait_for()
                capture(template, tab)
            page.locator('aside.nav [data-action="wh-preview"]').click()
            page.locator(".fm-paper").wait_for()
            capture(template, "preview")
            page.set_viewport_size(dict(width=1467, height=781))
            note = page.locator('[data-rail="n1"]')
            note.locator('.rail-open').click()
            note.locator("#reply").wait_for()
            assert not note.locator('#status,label[for=status],.bp-link,#bp-comment-target,[data-action=bp-from-comment]').count()
            assert all(t not in note.text_content() for t in ("当前处理状态", "关联章节与蓝图", "AI处理后可标为"))
            for action in ("mark-lesson", "pw-batch-single"):
                assert note.locator(f'[data-action="{action}"]').is_visible()
            assert note.get_by_text("定位原文", exact=True).is_visible()
            note.locator("#reply").fill("新项目的补充意见")
            with page.expect_response(lambda r: r.request.method == "POST" and r.url.endswith("/api/state")
                                      and "新项目的补充意见" in r.request.post_data) as saved:
                note.locator("#reply-form button").click()
            assert saved.value.ok, saved.value.text()
            note.locator(".reply").filter(has_text="新项目的补充意见").wait_for()
            switch = page.locator('[data-pw-toggle="leftOpen"]')
            directory = page.locator("#pw-left")
            assert directory.is_visible() and switch.inner_text() == "收起目录"
            assert not page.locator(".export-workflow-rule,.pw-controls [data-action=docx-open],aside.nav .project .tag").count()
            paper = page.locator(".fm-paper")
            width = paper.bounding_box()["width"]
            switch.click()
            assert not directory.is_visible() and switch.get_attribute("aria-expanded") == "false"
            assert paper.bounding_box()["width"] > width and page.locator("aside.nav").is_visible()
            page.reload()
            page.locator(".fm-paper").wait_for()
            assert not directory.is_visible() and switch.inner_text() == "展开目录"
            switch.click()
            assert directory.is_visible() and switch.get_attribute("aria-expanded") == "true"
            for screen in (953, 768, 390):
                page.set_viewport_size(dict(width=screen, height=781))
                page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
                assert directory.is_visible()
                width = paper.bounding_box()["width"]
                switch.click()
                assert not directory.is_visible()
                if screen == 953:
                    assert paper.bounding_box()["width"] > width + 100
                switch.click()
                assert directory.is_visible()
            page.set_viewport_size(dict(width=1467, height=781))
            page.locator('[data-action="wl-navigation"]').click()
            assert directory.is_visible() and not page.locator("aside.nav").is_visible()
            page.locator('[data-action="wl-navigation"]').click()
            page.locator('.main>header [data-action="wh-open"]').click()
            for action in ("fm-export-word", "ps-mode", "docx-open"):
                assert page.locator(f'#modal [data-action="{action}"]').is_visible()
            page.locator("#modal [data-action=close]").last.click()
            page.locator("aside.nav [data-page=assets]").first.click()
            page.locator("[data-action=mat-refresh]").first.wait_for()
            for selector in ("#mat-type", "#mat-chapter", "#mc-keyword", "#ml-history"):
                assert page.locator(selector).is_visible(), ("materials", selector)
            for selector in ("#asset-form", "#asset-search-form"):
                assert page.locator(selector).count() == 1, ("materials", selector)
            categories = page.locator("#mat-type option").evaluate_all("els => els.map(e => e.value)")
            assert {"图片", "数据", "文献"} <= set(categories), categories
            assert "绘图脚本" not in categories and not page.locator("#ml-sources").count(), categories
            capture(template, "assets")
        print(template, "ok", flush=True)

    required = {(state, width) for state in BASELINE["pages"] for width in widths}
    assert visited == required, ("untested states", required-visited)
    assert not errors, errors
    print(f"PASS {len(visited)} interface states, {len(TEMPLATES)*len(widths)} guide interactions, "
          f"{len(PAPER_CHAPTERS)} paper navigation flows and material filters")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", nargs="?", choices=["after"], default="after")
    parser.add_argument("widths", nargs="*", type=int, default=DEFAULT_WIDTHS)
    parser.add_argument("--capture", action="store_true", help="Keep local diagnostics under .build/ui-check")
    args = parser.parse_args()
    output = None
    if args.capture and not os.environ.get("CI"):
        output = ROOT / ".build/ui-check"
        output.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as temp:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        env = dict(os.environ, XUZHANG_CATALOG_ROOT=temp, XUZHANG_DATA_ROOT=temp,
                   XUZHANG_WIKI_ROOT=temp+"/wiki", PORT=str(port), NODE_NO_WARNINGS="1",
                   FIXTURE_NAMES=json.dumps(list(TEMPLATES.values())), FIXTURE_IDS=json.dumps(list(TEMPLATES)))
        subprocess.run(["node", "-e", FIXTURE], cwd=ROOT, env=env, check=True)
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
                    run_checks(browser, port, args.widths, output)
                finally:
                    browser.close()
        finally:
            server.terminate()
            server.wait()


if __name__ == "__main__":
    main()
