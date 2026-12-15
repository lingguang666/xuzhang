"""Compare interface and action inventory against an isolated baseline, never opening a user's manuscript."""
import os,json,sys,socket,subprocess,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
os.chdir(Path(__file__).resolve().parents[1])
out=Path('.build')/'ui-check'
out.mkdir(parents=True,exist_ok=True)
mode=sys.argv[1] if len(sys.argv)>1 else 'after'
widths=[int(x) for x in sys.argv[2:]] or [1440,1100,768,390]
templates=['paper-research','writing-general','presentation','software-board','paper-methods','paper-review']
names=['电池冷却实验与温度变化研究','城市空间与公共服务研究','研究进展汇报','城市交通模拟器','测量方法与误差分析','储能材料研究综述']
fixture="""const store=require('./store').openStore(process.env.XUZHANG_DATA_ROOT,{skipLegacyImport:true}),presets=require('./paper-presets');
const names=JSON.parse(process.env.FIXTURE_NAMES);
JSON.parse(process.env.FIXTURE_IDS).forEach((type,i)=>{
 const id='p-'+String(i+1).padStart(16,'0'),input=presets.template(type);
 input.项目名称=names[i];input.目标='比较不同条件下的过程特征，解释观察到的差异。';
 store.addProject({id,name:names[i],input});
 if(type.startsWith('paper'))store.mutate(id,1,'demo-sample-ui-'+i,{},s=>{
 s.paperWorkflow||={version:1,active:'argument',nodes:{},history:[]};s.paperWorkflow.nodes[s.blueprint.nodes[0].id]={introManuscript:{draft:'不同测点的温度随时间变化，峰值出现的时刻也有差异。\\n\\n图 1 给出了各测点的温度变化。'}};
 s.comments.push({id:'n1',author:'我',status:'todo',text:'说明两组曲线的差异。',segments:[],quote:'测点',workflowNode:s.blueprint.nodes[0].id,workflowStage:'manuscript'});
 });
});store.close()"""
inspect="""()=>{const visible=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden',all=s=>Array.from(document.querySelectorAll(s)).filter(visible);
 const key=e=>[e.tagName,e.dataset.action||'',e.dataset.page||'',e.dataset.tab||'',e.dataset.node||'',e.getAttribute('title')||''].join(':');
 const controls=all('button,summary,input,select,textarea').filter(e=>!e.closest('.bottom'));
 const labels=x=>x.map(e=>[e.dataset.action||e.tagName,e.innerText.slice(0,20)]);
 return {width:document.documentElement.scrollWidth,actions:controls.map(key).sort(),header:labels(all('.main>header button')),nav:labels(all('aside.nav button')),leftover:!!document.querySelector('aside.nav .bottom,#codex-connection,.connection-details'),overflow:labels(controls.filter(e=>e.getBoundingClientRect().right>innerWidth+1)),small:labels(controls.filter(e=>e.tagName==='BUTTON'&&e.clientWidth>1&&e.scrollWidth>e.clientWidth+2)),title:document.querySelector('.pagehead h1')?.textContent}}"""
with tempfile.TemporaryDirectory() as temp:
 with socket.socket() as sock:
  sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
 env=dict(os.environ,XUZHANG_CATALOG_ROOT=temp,XUZHANG_DATA_ROOT=temp,XUZHANG_WIKI_ROOT=temp+'/wiki',PORT=str(port),NODE_NO_WARNINGS='1',FIXTURE_NAMES=json.dumps(names),FIXTURE_IDS=json.dumps(templates))
 subprocess.run(['node','-e',fixture],env=env,check=True)
 server=subprocess.Popen(['node','server.js'],env=env,stdout=subprocess.PIPE)
 try:
  assert server.stdout.readline()
  with sync_playwright() as pw:
   b=pw.chromium.launch(executable_path=os.environ.get('CHROME_PATH','C:/Program Files/Google/Chrome/Application/chrome.exe'),headless=True)
   p=b.new_page();errors=[];failures=[];p.set_default_timeout(4000)
   p.on('pageerror',lambda e:errors.append(str(e)))
   for i,template in enumerate(templates):
    p.set_viewport_size(dict(width=1440,height=900))
    p.goto(f'http://127.0.0.1:{port}/?project=p-{i+1:016d}')
    p.wait_for_function("()=>document.querySelector('aside.nav nav button')&&!document.querySelector('#app').inert")
    p.wait_for_timeout(350)
    def capture(page):
     for w in widths:
      p.set_viewport_size(dict(width=w,height=900 if w>=1280 else 800));p.wait_for_timeout(115)
      data=p.evaluate(inspect)
      if w==1440:
       dom=p.evaluate("""()=>{function walk(el,n){if(n>7||!el.getClientRects().length)return '';return ' '.repeat(n)+el.tagName.toLowerCase()+'.'+el.className+(el.dataset.action?'@'+el.dataset.action:'')+' '+(el.firstChild?.nodeType===3?el.firstChild.textContent.trim().slice(0,25):'')+'\\n'+Array.from(el.children).map(e=>walk(e,n+1)).join('')}return walk(document.querySelector('#app'),0)}""")
       (out/f'{mode}-{template}-{page}.txt').write_text(dom,encoding='utf8')
      suffix=f'{template}-{page}-{w}'
      path=out/f'{mode}-{suffix}'
      path.with_suffix('.json').write_text(json.dumps(data,ensure_ascii=False,indent=1),encoding='utf8')
      p.screenshot(path=str(path.with_suffix('.png')))
      if data['width']>w+1 or data['overflow'] or data['small']:print('check',suffix,data['width'],data['overflow'][:3],data['small'][:3],flush=True)
      if mode!='before':
       assert not data['leftover']
       if data['width']>w+1 or data['overflow'] or data['small']:failures.append(suffix+' overflow')
       assert any(a=='project-switch' for a,_ in data['header'])
       if page=='home' and template!='software-board':
        assert sum(a=='wl-chapter' for a,_ in data['nav'])>0
        assert p.locator('button[data-action=wl-tab]:visible').count()==4
        assert p.locator('.wl-upper-tools button:visible').count()==1
        if template.startswith('paper-'):assert any(a=='paper-flow' for a,_ in data['header'])
       baseline=out/f'before-{suffix}.json'
       if baseline.exists() and data['actions']!=json.loads(baseline.read_text(encoding='utf8'))['actions']:
        from collections import Counter
        old=Counter(json.loads(baseline.read_text(encoding='utf8'))['actions']);new=Counter(data['actions'])
        failures.append((suffix,old-new,new-old))
     p.set_viewport_size(dict(width=1440,height=900))
    capture('home')
    if i in [0,1,2]:
     entry=p.locator('[data-action=wl-chapter]').first
     if entry.count():entry.click();p.wait_for_timeout(220);capture('chapter')
    if i==0:
     for tab in ['draft','plan','content']:
      p.locator('[data-action=wl-tab][data-tab='+tab+']').first.click()
      p.wait_for_timeout(200);capture(tab)
     p.locator('[data-action=wh-preview]').first.click();p.wait_for_timeout(200);capture('preview')
     p.locator('aside.nav [data-page=assets]').first.click();p.wait_for_timeout(260);capture('assets')
    print(template,'ok',flush=True)
   b.close()
   assert not errors,errors
   assert not failures,failures
 finally:
  server.terminate();server.wait()