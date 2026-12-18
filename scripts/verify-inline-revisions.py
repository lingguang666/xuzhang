"""Persist a multi-save AI edit, then verify the actual previews and Office exports."""
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
from xml.etree import ElementTree
from zipfile import ZipFile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
TEMPLATES = ["paper-research", "paper-methods", "paper-review", "writing-general", "presentation"]
SEED = r"""
const db=require('./store').openStore(process.env.XUZHANG_DATA_ROOT,{skipLegacyImport:true});
for(const [i,name] of JSON.parse(process.env.TEMPLATES).entries()){
 const id='p-'+String(i+1).padStart(16,'0'),input=require('./paper-presets').template(name);
 input.项目名称=name;
 db.addProject({id,name,input});
 const write=(batch,change)=>{
   const r=db.get(id).revision;
   db.mutate(id,r,'inline-'+id+'-'+r,{editBatchId:batch},change);
 };
 if(name==='presentation'){
   write('seed',s=>s.presentation={version:1,title:'项目汇报',audience:'',duration:10,slides:[
     {id:'s1',nodeId:'I-0',layout:'text',seconds:35,assetIds:[],sources:[],purpose:'',visual:'',
      transition:'',title:'条件甲',claim:'取消判断',screen:'温度降低。',notes:'讲稿初版。'}
   ]});
   write('same-task',s=>Object.assign(s.presentation.slides[0],{title:'条件乙',screen:'温度升高。'}));
   write('same-task',s=>Object.assign(s.presentation.slides[0],{claim:'',notes:'讲稿修订。'}));
 }else{
   write('seed',s=>s.paperWorkflow={version:1,active:'argument',history:[],manuscriptTitle:'研究甲',
     references:'文献原版。',nodes:{
       'I-0':{introManuscript:{draft:'样品**偏冷**。'}},
       'I-1':{methodsManuscript:{draft:'整段移除。'}}
     }});
   write('same-task',s=>s.paperWorkflow.nodes['I-0'].introManuscript.draft='样品**中间稿**。');
   write('same-task',s=>{
     s.paperWorkflow.nodes['I-0'].introManuscript.draft='样品**升温**。';
     s.paperWorkflow.nodes['I-1'].methodsManuscript.draft='';
   });
   write('same-task',s=>Object.assign(s.paperWorkflow,{manuscriptTitle:'研究乙',references:'文献新版。'}));
 }
 write('metadata-only',s=>s.events.push({text:'仅保存记录'}));
}
const id='p-0000000000000006',input=require('./paper-presets').template('paper-research');
input.内容[0].草稿='用于核对的旧表述。';
db.addProject({id,name:'导入稿',input});
db.mutate(id,1,'import-revision-1',{tool:'submit_draft'},s=>{
 s.manuscript={edits:{'import-0-0':{text:'用于核对的新表述。'}},changes:[]};
 s.comments.push({id:'N-test',author:'我',status:'todo',text:'核对表达',quote:'表述',
  segments:[{block:'import-0-0',start:6,end:8}]});
});
db.close();
"""

# Browser selection (the source for copying) and DOM text must contain the clean draft only.
READ = """host => {
  const select=getSelection(),range=document.createRange();
  range.selectNodeContents(host);select.removeAllRanges();select.addRange(range);
  const selected=select.toString().trim();select.removeAllRanges();
  const edits=[...host.querySelectorAll('[data-latest-revision],[data-latest-deletion]')];
  return {net:host.textContent,selected,edits:edits.map(e=>{
    const r=document.createRange();r.selectNodeContents(host);r.setEndBefore(e);
    const at=r.toString().length;
    if(!e.hasAttribute('data-latest-deletion'))return [at,'add',e.textContent,getComputedStyle(e).color];
    const css=getComputedStyle(e,'::before');
    return [at,'del',e.dataset.removedQuote,css.textDecorationLine,
      css.content.includes(e.dataset.removedQuote)&&e.getBoundingClientRect().width>0];
  })};
}"""


def check(page, selector, clean, offset, removed, added):
    host = page.locator(selector)
    host.wait_for(state="visible")
    actual = host.evaluate(READ)
    edits = [[offset, "del", removed, "line-through", True]]
    if added:
        edits.append([offset, "add", added, "rgb(220, 38, 38)"])
    assert actual == dict(net=clean, selected=clean, edits=edits), (selector, actual, edits)
    assert not page.locator("[data-action=studio-edits]").count()


def check_copy(page, selector, clean, removed):
    # This runs in an isolated headless Chromium context, against the fixture origin.
    text, html = page.locator(selector).evaluate("""async host => {
      const selection=getSelection(),range=document.createRange();
      range.selectNodeContents(host);selection.removeAllRanges();selection.addRange(range);
      if(!document.execCommand('copy'))throw Error('Copy failed');
      selection.removeAllRanges();
      const [item]=await navigator.clipboard.read();
      return [await navigator.clipboard.readText(),await (await item.getType('text/html')).text()];
    }""")
    assert text.strip() == clean and removed not in html, (selector, text)


def check_download(page, button, expected, rejected):
    with page.expect_download(timeout=20000) as result:
        page.locator(button).first.click()
    with ZipFile(result.value.path()) as archive:
        body = "".join(t.text or "" for name in archive.namelist()
                       if name == "word/document.xml" or name.startswith(("ppt/slides/slide", "ppt/notesSlides/notesSlide"))
                       if name.endswith(".xml") for t in ElementTree.fromstring(archive.read(name)).iter()
                       if t.tag.endswith("}t"))
    assert all(word in body for word in expected), (button, body)
    assert not any(word in body for word in rejected), (button, body)


def preview(page, template, *, first=False):
    page.locator(".project h3").filter(has_text=template).wait_for()
    page.wait_for_function("() => !document.querySelector('#app').inert")
    if first:
        page.locator(".paper [data-latest-deletion]").first.wait_for(state="attached")
    else:
        page.locator("aside.nav [data-action=wh-preview]").click()
    if template == "presentation":
        check(page, ".ps-slide h2", "条件乙", 2, "甲", "乙")
        check(page, ".ps-words", "温度升高。", 2, "降低", "升高")
        check(page, ".ps-claim", "", 0, "取消判断", "")
        check(page, ".ps-note-preview", "讲稿修订。", 2, "初版", "修订")
    else:
        check(page, ".fm-paper h1", "研究乙", 2, "甲", "乙")
        check(page, "#fm-I-0 .mp-preview", "样品升温。", 2, "偏冷", "升温")
        check(page, "#fm-I-1 .mp-preview", "", 0, "整段移除。", "")
        check(page, "#fm-references .mp-preview", "文献新版。", 2, "原", "新")


def exercise(browser, base):
    errors = []
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.context.grant_permissions(["clipboard-read", "clipboard-write"], origin=base)
    page.set_default_timeout(5000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    for i, template in enumerate(TEMPLATES, 1):
        page.goto(f"{base}/?project=p-{i:016d}")
        preview(page, template, first=True)
        page.reload()
        preview(page, template)
        if template == "presentation":
            check_copy(page, ".ps-note-preview", "讲稿修订。", "初版")
            rejected = ["温度降低", "取消判断", "初版"]
            check_download(page, '[data-action=ps-export][data-format=pptx]', ["温度升高"], rejected)
            check_download(page, '[data-action=ps-export][data-format=docx]', ["讲稿修订"], rejected)
        elif template == "paper-research":
            check_copy(page, "#fm-I-0 .mp-preview", "样品升温。", "偏冷")
            page.locator('.main>header [data-action=wh-open]').click()
            check_download(page, '#modal [data-action=fm-export-word]', ["升温", "文献新版"],
                           ["偏冷", "中间稿", "整段移除", "文献原版"])
        page.locator('aside.nav [data-action=wl-chapter][data-node="I-0"]').click()
        page.locator('[data-action=wl-tab][data-tab=content]').first.click()
        if template == "presentation":
            check(page, ".ps-note-preview", "讲稿修订。", 2, "初版", "修订")
        else:
            check(page, '[data-manuscript-preview=chapter]', "样品升温。", 2, "偏冷", "升温")
        assert not errors, errors
        print("PASS", template, flush=True)
    page.goto(f"{base}/?project=p-0000000000000006")
    page.locator(".project h3").filter(has_text="导入稿").wait_for()
    page.wait_for_function("() => !document.querySelector('#app').inert")
    check(page, ".fm-imported [data-pid=import-0-0]", "用于核对的新表述。", 5, "旧", "新")
    assert not errors, errors
    page.locator('.fm-imported .comment-pin[data-id="N-test"]').click()
    check(page, ".fm-imported [data-pid=import-0-0]", "用于核对的新表述。", 5, "旧", "新")
    assert not errors, errors
    print("PASS edited source paragraph and comment pin")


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
