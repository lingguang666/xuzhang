"""Check the two discussion prompts without touching the host clipboard or a user's project."""
import json
import os
from pathlib import Path
import runpy
import socket
import subprocess
import tempfile

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
UI = runpy.run_path(str(ROOT / "scripts/verify-unified-ui.py"))
TEMPLATES = UI["TEMPLATES"]


def exercise(page, base):
    page.set_default_timeout(7500)
    errors, writes = [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.add_init_script("""Object.defineProperty(navigator, 'clipboard', {value: {
      async writeText(text) {
        if (window.refuse) throw new Error("clipboard denied");
        window.copied = text;
      }
    }});""")
    modal = page.locator("#modal")
    writing = modal.locator("[data-guide-tab=writing]")
    rounds = modal.locator(".ws-grill")

    watching = False

    def watch(req):
        if watching and req.method not in ("GET", "HEAD"):
            writes.append(req.url)

    page.on("request", watch)
    for index, (preset, title) in enumerate(TEMPLATES.items(), 1):
        page.goto(f"{base}/?project=p-{index:016d}")
        expect(page.locator(".project h3")).to_have_text(title)
        page.locator(".main>header [data-action=workspace-architecture]").click()
        expect(modal.locator(".ws-architecture svg")).to_be_visible()
        expect(rounds).to_have_count(0)
        if not preset.startswith("paper-"):
            expect(writing).to_have_count(0)
            modal.locator("[data-guide-close]").click()
            continue

        watching = True
        for width in (1440, 320):
            page.set_viewport_size({"width": width, "height": 840})
            writing.click()
            expect(modal.locator(".studio-flow svg")).to_be_visible()
            expect(rounds).to_have_count(2)
            for i, (topic, line) in enumerate((("论证草稿", "图表计划"), ("写作方案", "跨章关系"))):
                row = rounds.nth(i)
                preview = row.locator(".ws-grill-preview")
                expect(preview).to_contain_text(topic)
                expect(preview).to_have_attribute("aria-expanded", "false")
                for key in ("prompt", "sync"):
                    field = row.locator(f"[data-grill-text={key}]")
                    button = row.locator(f"[data-grill-copy={key}]")
                    text = field.input_value()
                    assert all(k not in text for k in ("handoff", "讨论接续", "下一问"))
                    ordinal = "一二"[i]
                    if key == "prompt":
                        assert text.startswith(f"$grill-with-docs\n现在进行第{ordinal}次论文讨论")
                        assert len(text) > 800 and "read_task_context(query)" in text and "同步" in text
                        assert f"同步第{ordinal}轮已确认" not in text
                    else:
                        assert text.startswith(f"同步第{ordinal}轮已确认") and line in text
                        assert ("conclusionIds" if i else "confirmed") in text and "留在对话里" in text
                    page.evaluate("() => { window.copied = null; window.refuse = false; }")
                    button.click()
                    expect(button).to_have_text("已复制")
                    assert page.evaluate("window.copied") == text
                    expect(field).to_be_hidden()
                    page.evaluate("window.refuse = true")
                    button.click()
                    expect(field).to_be_visible()
                    expect(row.locator("[role=status]")).to_contain_text("手动复制")
                    assert field.evaluate("""e => e === document.activeElement && e.readOnly &&
                        e.selectionStart === 0 && e.selectionEnd === e.value.length""")
                    assert modal.locator("#guide-panel").evaluate("e => e.scrollWidth <= e.clientWidth + 1")
                    preview.click()
                    expect(field).to_be_hidden()
                preview.press("Enter")
                expect(row.locator(".ws-grill-text")).to_be_visible()
                preview.press("Enter")
            modal.locator("[data-guide-tab=architecture]").click()
            expect(rounds).to_have_count(0)
        modal.locator("[data-guide-close]").click()
        watching = False
    assert not errors and not writes, (errors, writes)
    print("PASS three paper presets, desktop/mobile, 24 copies, 24 manual fallbacks, no project writes")


def main():
    with tempfile.TemporaryDirectory() as temp:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        env = dict(os.environ, XUZHANG_CATALOG_ROOT=temp, XUZHANG_DATA_ROOT=temp,
                   XUZHANG_WIKI_ROOT=temp+"/wiki", PORT=str(port), NODE_NO_WARNINGS="1",
                   FIXTURE_NAMES=json.dumps(list(TEMPLATES.values())), FIXTURE_IDS=json.dumps(list(TEMPLATES)))
        subprocess.run(["node", "-e", UI["FIXTURE"]], cwd=ROOT, env=env, check=True)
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
                    exercise(browser.new_page(), f"http://127.0.0.1:{port}")
                finally:
                    browser.close()
        finally:
            server.terminate()
            server.wait()


if __name__ == "__main__":
    main()
