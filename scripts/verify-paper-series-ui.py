"""Full browser flow on an isolated catalog. No user projects or raw files."""
import os
import socket
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PROJECT = 'p-1111222233334444'
SEED = r"""
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const dir=process.env.XUZHANG_DATA_ROOT,store=require('./store').openStore(dir,{skipLegacyImport:true});
const id=process.env.FIXTURE_ID,root=path.join(dir,id);fs.mkdirSync(root);
const input=require('./paper-presets').template('paper-research');
input.项目名称='数值分析验收';
store.addProject({id,root,name:input.项目名称,input});
const file=path.join(root,'test.csv'),data=Buffer.from('time,A,B\n0,1,2\n1,2,1\n2,2,4\n3,3,1\n');
fs.writeFileSync(file,data);
store.addAsset({project:id,id:'a-1234567890123456',path:file,name:'test.csv',category:'数据',part:'',size:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')});
const draft='合成读数存在差异。';
store.mutate(id,1,'paper-series-fixture',{},s=>{
 s.paperWorkflow={version:1,active:'manuscript',nodes:{'I-0':{introManuscript:{draft}}},history:[]};
 const ai=require('./ai-comments');
 const host=ai.readTargets(store,{state:s,revision:1},{projectId:id,offset:0}).items.find(h=>h.preview===draft);
 ai.apply(store,s,{projectId:id,items:[{issueKey:'example',target:host.target,quote:'合成读数',problem:'缺少对象',solution:'补充组名',basis:'需要可核对',question:'哪一组？'}]});
});
store.close();
"""
def check(page,base,env):
    page.set_default_timeout(7000)
    errors=[]
    page.on('pageerror',lambda exc:errors.append(str(exc)))
    page.on('response',lambda r: errors.append((r.status,r.url)) if r.status>=400 and '/api/' in r.url else None)
    url=base+'/?project='+PROJECT+'&chapter=I-0'
    page.goto(url)
    expect(page.locator('.project h3')).to_have_text('数值分析验收')
    page.locator('aside.nav [data-page=assets]').first.click()
    page.locator('#mat-type').select_option('数据')
    card=page.locator('[data-mc-id="a-1234567890123456"]')
    card.click()
    page.locator('[data-series-new]').click()
    form=page.locator('#series-form')
    for field,value in dict(unit='k',end='4',threshold='2',caseId='组一').items():
        form.locator('[name="'+field+'"]').fill(value)
    form.locator('[data-add]').click()
    form.locator('[name=caseId]').last.fill('组二')
    form.locator('[name=label]').last.fill('对照')
    form.locator('[type=submit]').click()
    expect(form.locator('.series-out')).to_contain_text('反转')
    expect(form.locator('.series-plot svg')).to_be_visible()
    if os.environ.get('XUZHANG_SERIES_SCREENSHOT'):
        form.locator('.series-out').screenshot(path=os.environ['XUZHANG_SERIES_SCREENSHOT'])
    page.set_viewport_size({'width':390,'height':844})
    assert form.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
    page.set_viewport_size({'width':1280,'height':850})
    form.locator('[data-keep]').click()
    replay=page.locator('[data-replay]')
    expect(replay).to_be_visible()
    page.reload()
    expect(page.locator('.project h3')).to_have_text('数值分析验收')
    if not page.locator('#mat-type').is_visible():
        page.locator('aside.nav [data-page=assets]').first.click()
    page.locator('#mat-type').select_option('数据')
    card.click()
    page.locator('[data-series-open]').first.click()
    replay.click()
    expect(page.locator('.series-status')).to_contain_text('复算一致')
    page.keyboard.press('Escape')
    page.locator('aside.nav [data-action=org-outline]').click()
    page.locator('[data-frame-tab=links]').click()
    page.locator('[data-finding-edit=""]').click()
    page.locator('.frame-editor [name=id]').fill('C1')
    page.locator('.frame-editor [name=claim]').fill('判据改变后出现排序反转。')
    page.locator('.frame-editor [name=runId]').select_option(index=1)
    with page.expect_response(lambda r:'/api/state' in r.url and r.request.method=='POST' and r.ok):
        page.locator('.frame-editor button[type=submit]').click()
    page.locator('[data-finding=C1] [data-series-open]').click()
    replay.click()
    expect(page.locator('.series-status')).to_contain_text('复算一致')
    page.keyboard.press('Escape')
    page.goto(url)
    expect(page.locator('.project h3')).to_have_text('数值分析验收')
    if not page.locator('.pw-grid').is_visible():
        page.locator('aside.nav [data-page=review]').first.click()
    button=page.locator('[data-rail^="AI-"] .rail-open').first
    if not button.is_visible():
        page.locator('.wl-comment-tools summary, .wl-comment-tools button').first.click()
        page.get_by_text('AI 批注',exact=False).first.click()
    button.click()
    expect(page.locator('#reply-form')).to_be_visible()
    for message in ['请按两组比较','再补充连续时间']:
        page.locator('#reply').fill(message)
        with page.expect_response(lambda r:'/api/state' in r.url and r.request.method=='POST' and r.ok):
            page.locator('#reply-form button').click()
    page.reload()
    button.click()
    expect(page.locator('.pw-comment.is-selected .reply')).to_have_count(2)
    expect(page.locator('.pw-comment.is-selected')).to_contain_text('再补充连续时间')
    assert not errors, errors
    print('PASS browser analysis, save, reload, replay, AI thread and two persisted replies')


def main(exercise=check):
    with tempfile.TemporaryDirectory() as temp:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port=sock.getsockname()[1]
        env=dict(os.environ,XUZHANG_CATALOG_ROOT=temp,XUZHANG_DATA_ROOT=temp,XUZHANG_WIKI_ROOT=temp+'/wiki',
                 XUZHANG_PYTHON=sys.executable,FIXTURE_ID=PROJECT,PORT=str(port),NODE_NO_WARNINGS='1')
        subprocess.run(['node','-e',SEED],cwd=ROOT,env=env,check=True)
        server=subprocess.Popen(['node','server.js'],cwd=ROOT,env=env,stdout=subprocess.PIPE)
        try:
            assert server.stdout.readline()
            with sync_playwright() as pw:
                chrome=Path('C:/Program Files/Google/Chrome/Application/chrome.exe')
                browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or (str(chrome) if chrome.exists() else None),headless=True)
                page=browser.new_page()
                try:
                    exercise(page,f'http://127.0.0.1:{port}',env)
                except Exception:
                    print(page.locator('body').inner_text()[-650:])
                    raise
                finally:
                    browser.close()
        finally:
            server.terminate()
            server.wait()


if __name__=='__main__':
    main()
