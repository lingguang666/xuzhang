from pathlib import Path
import json
import tempfile,os,subprocess,socket
from playwright.sync_api import sync_playwright
os.chdir(Path(__file__).resolve().parents[1])
with tempfile.TemporaryDirectory() as tmp:
 with socket.socket() as sk:
  sk.bind(('127.0.0.1',0));port=sk.getsockname()[1]
 os.environ.update(NODE_NO_WARNINGS="1",XUZHANG_CATALOG_ROOT=tmp,XUZHANG_DATA_ROOT=tmp,PORT=str(port),XUZHANG_WIKI_ROOT=tmp+'/wiki')
 folder=Path(tmp)/'wiki/项目/p-0123456789abcdef/原始反馈'
 folder.mkdir(parents=True)
 rows=[dict(source=str(i),text=('图' if i<7 else '正文')+str(i)) for i in range(21)]
 for key,items in [('sample',rows),('sample-train',rows[:5])]:
  (folder/(key+'.json')).write_text(json.dumps(dict(projectId='p-0123456789abcdef',name='样例',family='paper',skill='argument-refinement',feedback=items)),encoding='utf8')
 for _ in range(2):
  subprocess.run(['node','paper-feedback.js','p-0123456789abcdef'],check=True)
 assert len(list((folder.parent/'学习素材库').glob('*.json')))==1
 js="""const id='p-0123456789abcdef',s=require('./store').openStore(process.env.XUZHANG_DATA_ROOT);if(!s.get(id)){s.addProject({id,name:'fixture',input:require('./paper-presets').template('paper-research')});s.mutate(id,1,'demo-test-01',{},x=>{x.paperWorkflow||={version:1,active:'argument',nodes:{},history:[]};x.paperWorkflow.nodes[x.blueprint.nodes[0].id]={introManuscript:{draft:'导师原句。其他内容。'}};x.comments.push({id:'note1',author:'我',text:'测试反馈',status:'todo',segments:[],workflowNode:'I-0',workflowStage:'manuscript',workflowTarget:{key:'rendered-draft',sectionId:'',start:5,end:9,previewSnapshot:'导师原句。其他内容。'},quote:'其他内容'})})}console.log(require('./comment-learning').cases(s,id).items.length);s.close()"""
 def count():return int(subprocess.check_output(['node','-e',js]).decode().strip())
 assert count()==0
 server=subprocess.Popen(['node','server.js'],stdout=subprocess.PIPE)
 try:
  server.stdout.readline()
  with sync_playwright() as pw:
   b=pw.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or ('C:/Program Files/Google/Chrome/Application/chrome.exe' if os.name=='nt' else None),headless=True)
   p=b.new_page();p.set_default_timeout(2500);p.on('pageerror',lambda e:print('error',e))
   p.goto('http://127.0.0.1:'+str(port)+'/?project=p-0123456789abcdef');p.wait_for_timeout(700)
   p.locator('aside.nav [data-action=wl-chapter][data-node=I-0]').click()
   a=p.locator('[data-action=mark-lesson]')

   for n in [1,0,1]:
    a.first.click();p.wait_for_timeout(750);print(count(),a.first.inner_text());assert count()==n
    p.reload();p.wait_for_timeout(500)
   draft=p.locator('[data-action=wl-tab][data-tab=draft]')
   draft.click()
   p.locator('[data-studio-field=research]').fill('本研究按三个问题组织')
   p.locator('[data-tab=plan]').click()
   zone=p.locator('[data-zone=chapter-concerns]')
   zone.fill('PRIVATE_779')
   zone.press('Tab')
   p.wait_for_timeout(700)
   p.reload();p.wait_for_timeout(600);p.locator('[data-tab=plan]').click()
   assert zone.input_value()=='PRIVATE_779'
   content=p.locator('[data-zone=chapter-content]')
   content.fill('证据和指导');content.select_text()
   p.locator('[data-transfer=guidance]').click()
   assert p.locator('[data-zone=chapter-guidance]').input_value()=='证据和指导'
   p.wait_for_timeout(600)
   plan=p.locator('[data-tab=plan]')
   plan.click();p.locator('[data-para-add]').click()
   p.locator('[data-prop=purpose]').fill('分析局部高温')
   p.locator('[data-prop=stop]').fill('不提前讨论灭火剂')
   p.locator('[data-action=wl-save-brief]').first.click()
   p.wait_for_timeout(650);p.reload();p.wait_for_timeout(550);plan.click()
   assert p.locator('[data-prop=stop]').input_value()=='不提前讨论灭火剂'
   content=p.locator('[data-tab=content]');content.click()
   p.get_by_text('原文保护 · 全文',exact=False).first.click()
   box=p.locator('[aria-label=待保护原文]');box.focus()
   box.evaluate('(el)=>el.setSelectionRange(0,5)')
   p.locator('[data-lock]').click();p.wait_for_timeout(600)
   p.reload();p.wait_for_timeout(600);content.click()
   p.get_by_text('原文保护 · 全文 1',exact=False).first.click()
   p.once('dialog',lambda d:d.accept());p.locator('[data-unlock]').click();p.wait_for_timeout(600)
   print('PASS design/lock UI')
   p.locator('[data-action=wl-rules]').click()
   p.locator('#rc-query').wait_for(state='attached')
   p.locator('[data-tab-rc="1"]').click()
   p.get_by_text('共 21 条',exact=False).first.wait_for()
   p.locator('[data-step="10"]').click()
   p.get_by_text('第 2 页',exact=False).first.wait_for()
   p.locator('#feedback-search input').fill('图');p.locator('#feedback-search button').click()
   p.get_by_text('共 7 条',exact=False).first.wait_for()
   p.locator('[data-tab-rc="3"]').click()
   p.get_by_text('自动检查样例 · 6 / 6 通过',exact=False).first.wait_for()
   print('PASS UI')
   assert not p.locator('#modal[open]').count()
   p.locator('[data-action=workspace-architecture]').click()
   p.locator('[data-guide-tab=writing]').click()
   assert '论文完成后' in p.locator('.studio-flow svg').text_content()
   p.locator('[data-guide-close]').click()
   p.locator('[data-action=studio-language]').first.click()
   p.locator('.st-lang').get_by_text('手动增加').click()
   p.locator('[placeholder=中文名称]').fill('试验样本')
   p.locator('[placeholder=英文译名]').fill('test sample')
   p.locator('[data-st-tab="1"]').click()
   p.locator('.st-lang').get_by_text('另存为项目表达').first.click()
   p.get_by_text('存入本机共用库',exact=True).first.click()
   p.get_by_text('停用共用',exact=True).first.wait_for()
   p.locator('[data-st-tab="2"]').click()
   p.locator('.st-lang summary').first.click()
   p.locator('[aria-label=本节译文]').first.fill('Initial observation.')
   p.locator('[data-st-save]').click()
   p.wait_for_timeout(700)
   p.reload();p.wait_for_timeout(600)
   p.locator('[data-action=studio-language]').first.click()
   assert p.locator('[placeholder=英文译名]').input_value()=='test sample'
   p.locator('[data-st-tab="2"]').click()
   assert p.locator('[aria-label=本节译文]').first.input_value()=='Initial observation.'
   print('PASS flow, terms, language')
   p.locator('aside.nav [data-action=wl-chapter][data-node=I-0]').click()
   subprocess.run(['node','-e',"""const s=require('./store').openStore(process.env.XUZHANG_DATA_ROOT),id='p-0123456789abcdef';s.mutate(id,s.get(id).revision,'rewrite-test-ai',{},x=>{x.paperWorkflow.nodes['I-0'].introManuscript.draft='导师原句。新发现。'});s.close()"""],check=True)
   p.reload();p.wait_for_timeout(650)
   if p.locator('.fm-paper').count():p.locator('aside.nav [data-action=wl-chapter][data-node=I-0]').click()
   p.locator('[data-tab=content]').click()
   assert ''.join(p.locator('.paper [data-latest-revision]').all_text_contents())=='新发现'
   p.locator('[data-action=pw-batch-single][data-id=note1]').first.click()
   p.locator('[data-action=pw-batch-confirm]').click()
   p.wait_for_timeout(800);p.reload();p.wait_for_timeout(650)
   if p.locator('.fm-paper').count():p.locator('aside.nav [data-action=wl-chapter][data-node=I-0]').click()
   p.locator('[data-tab=content]').click()
   assert ''.join(p.locator('.paper [data-latest-revision]').all_text_contents())=='新发现'
   subprocess.run(['node','-e',"""const s=require('./store').openStore(process.env.XUZHANG_DATA_ROOT),c=require('./comment-learning').cases(s,'p-0123456789abcdef').items[0];require('node:assert/strict').equal(c.accepted.text,'新发现');s.close()"""],check=True)
   assert not p.locator('[data-action=studio-edits]').count()
   assert ''.join(p.locator('.paper [data-latest-deletion]').evaluate_all('els => els.map(el => el.dataset.removedQuote)'))=='其他内容'
   print('PASS saved red text and selected correction after real deletion')
   b.close()
 finally:server.terminate();server.wait()
