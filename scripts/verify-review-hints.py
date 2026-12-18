"""Exercise the real paper annotation controls and MCP in a disposable project."""
import json
import runpy
import subprocess
from pathlib import Path

from playwright.sync_api import expect

fixture = runpy.run_path(str(Path(__file__).with_name('verify-paper-series-ui.py')))
MCP = r"""
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
const client=new Client({name:'review-hint-test',version:'1'},{capabilities:{}});
(async()=>{
 const projectId=process.env.FIXTURE_ID;
 await client.connect(new StdioClientTransport({command:process.execPath,args:['mcp-server.js'],env:process.env}));
 async function call(name,args){
  const r=await client.callTool({name,arguments:{projectId,...args}});
  if(r.isError)throw Error(JSON.stringify(r));
  return JSON.parse(r.content[0].text);
 }
 await call('select_project',{});
 const list=await call('read_comments',{mode:'list'});
 const detail=await call('read_comments',{ids:list.items.map(c=>c.id)});
 console.log(JSON.stringify([list.items,detail.items]));
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>client.close());
"""


def check(page, base, env):
    def read():
        return json.loads(subprocess.check_output(['node','-e',MCP], cwd=fixture['ROOT'], env=env, encoding='utf8'))

    def saved():
        return page.expect_response(lambda r:'/api/state' in r.url and r.request.method=='POST' and r.ok)

    errors=[]
    page.on('pageerror',lambda exc:errors.append(str(exc)))
    page.set_default_timeout(6000)
    page.goto(base+'/?project='+env['FIXTURE_ID']+'&chapter=I-0')
    expect(page.locator('.project h3')).to_have_text('数值分析验收')
    ai=page.locator('[data-rail^="AI-"] .rail-open').first
    ai.click()
    reply=page.locator('#reply')
    reply.fill('尚未提交的回复')
    with saved():
        reply.press('Alt+1')
    expect(reply).to_be_focused()
    expect(reply).to_have_value('尚未提交的回复')
    expect(page.locator('[data-review-hint=analysis]')).to_have_attribute('aria-pressed','true')
    with saved():
        page.locator('[data-review-hint=writing]').click()
    expect(reply).to_have_value('尚未提交的回复')
    page.reload()
    ai.click()
    expect(page.locator('[data-review-hint=writing]')).to_have_attribute('aria-pressed','true')
    reply.fill('保留已有标记')
    with saved():
        page.locator('#reply-form [type=submit]').click()
    expect(page.locator('[data-review-hint=writing]')).to_have_attribute('aria-pressed','true')
    with saved():
        reply.press('Alt+2')
    expect(page.locator('[data-review-hint][aria-pressed=true]')).to_have_count(0)
    host=page.locator('[data-manuscript-preview]').filter(has_text='合成读数').first
    page.locator('.pw-tools-dock [data-action=annotate]').first.click()
    host.evaluate("""el=>{
        el.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));
        const r=document.createRange(); r.selectNodeContents(el);
        const sel=getSelection(); sel.removeAllRanges(); sel.addRange(r);
        el.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
    }""")
    new=page.locator('#pw-reader-note-text')
    new.fill('请消除章节重复')
    new.press('Alt+3')
    new.press('Alt+3')
    expect(page.locator('#pw-reader-note-form [aria-pressed=true][data-review-hint]')).to_have_count(0)
    new.press('Alt+3')
    expect(new).to_have_value('请消除章节重复')
    with saved():
        page.locator('#pw-reader-note-form [type=submit]').click()
    page.reload()
    expect(page.locator('.review-hint-badge')).to_have_text('合稿·衔接')
    for rows in read():
        assert len(rows)==2,rows
        assert next(c for c in rows if c['id'].startswith('N-'))['reviewHint']=='integration'
        assert 'reviewHint' not in next(c for c in rows if c['id'].startswith('AI-'))
    page.locator('[data-rail^="N-"] .rail-open').first.click()
    with saved():
        page.locator('[data-review-hint=integration]').click()
    for rows in read():
        assert all('reviewHint' not in c for c in rows)
    assert not errors,errors
    print('PASS review hints on new and existing comments, shortcut toggles, reply preservation, reload, MCP list and detail')


if __name__=='__main__':
    fixture['main'](check)
