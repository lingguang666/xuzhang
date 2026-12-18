'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PACKAGE||'playwright');
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'comment-menu-')),store=require('../store').openStore(root,{skipLegacyImport:true}),id='p-834567890abcdef0';
 const draft='先介绍对象和条件，再解释观测到的关系。'.repeat(200);
 store.addProject({id,name:'菜单测试',root,input:{...require('../paper-presets').template('paper-research'),workflowMode:'flexible',内容:[{名称:'引言',草稿:draft},{名称:'材料与方法',草稿:draft}]}});
 store.mutate(id,1,'fixture-comment-menu',{},s=>{s.paperWorkflow||={version:1,active:'argument',history:[],nodes:{}};for(const n of s.blueprint.nodes)s.paperWorkflow.nodes[n.id]={methodsManuscript:{draft}}});
 const report=store.mutate(id,2,'menu-test-ai-comment',{},s=>require('../ai-comments').apply(store,s,{projectId:id,items:[{issueKey:'comparison',problem:'缺少比较对象',solution:'写出对应工况',target:{kind:'manuscript',nodeId:'I-0',sectionId:''},quote:draft.slice(3,1200),start:3}]}),true);
 assert.equal(report.items[0].status,'created');const aiId=report.items[0].id;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://comment-menu.test/**',async route=>{
   const u=new URL(route.request().url()),p=u.pathname,post=route.request().method()==='POST';
   if(['/','/app.js','/style.css'].includes(p)){await route.fulfill({contentType:p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html',body:fs.readFileSync(path.join(__dirname,'..',p==='/'?'index.html':p.slice(1)))});return}
   let data={};
   if(p==='/api/state')data=post?store.save(route.request().postDataJSON()):{projects:store.list(),database:store.dbPath};
   else if(p==='/api/migrate')data={preserved:[],recovered:[]};
   else if(p==='/api/projects')data=store.projects();
   else if(p==='/api/versions')data={projects:store.list().map(r=>({id:r.id,revision:r.revision}))};
   else if(p==='/api/connection')data={clients:[]};
   else if(['/api/assets','/api/asset-index','/api/project-directories'].includes(p))data=[];
   await route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
  });
  await page.setViewportSize({width:1280,height:900});await page.goto('https://comment-menu.test/?project='+id+'&chapter=I-1');
  await page.waitForFunction(()=>document.querySelector('.wl-comment-tools')&&!document.querySelector('#app').inert);
  if(!await page.locator('[data-action="wl-tab"]').count())await page.locator('[data-action="wl-chapter"][data-node="I-1"]').click();
  await page.locator('[data-action="wl-tab"][data-tab="content"]').click();
  const check=async()=>{
   await page.waitForFunction(()=>document.querySelector('.wl-comment-actions')?.matches(':popover-open'));
   const observation=await page.locator('.wl-comment-actions').evaluate(menu=>({rect:menu.getBoundingClientRect().toJSON(),placement:menu.dataset.placement,width:innerWidth,height:innerHeight,buttons:[...menu.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {text:b.textContent,clickable:hit===b||b.contains(hit)}})}));
   assert(observation.rect.width>0&&observation.rect.left>=7&&observation.rect.right<=observation.width-7,JSON.stringify(observation));
   assert(observation.rect.top>=7&&observation.rect.bottom<=observation.height-7,JSON.stringify(observation));
   assert(observation.buttons.length>=3&&observation.buttons.every(x=>x.clickable),JSON.stringify(observation));
   return observation;
  };
  for(const width of [1280,960,848,480]){
   await page.setViewportSize({width,height:627});
   const summary=page.locator('.wl-comment-tools>summary');await summary.click();
   const observation=await check();assert(observation.buttons.some(x=>x.text==='标记选中文字'));
   await summary.click();assert.equal(await page.locator('.wl-comment-tools').getAttribute('open'),null);
   console.log('PASS menu viewport '+width+'x627: '+observation.placement+', annotation and text-mark actions hit-test correctly');
  }
  await page.setViewportSize({width:848,height:627});await page.locator('.wl-comment-tools>summary').click();await check();
  await page.evaluate(()=>window.scrollTo(0,650));await page.waitForTimeout(50);await check();
  // A clipping ancestor and a maximally stacked ordinary overlay must not hide it.
  await page.evaluate(()=>{document.querySelector('.pw-controls').style.overflow='hidden';const r=document.querySelector('.wl-comment-actions').getBoundingClientRect(),overlay=document.createElement('div');overlay.id='menu-obstruction';overlay.style.cssText=`position:fixed;left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px;background:white;z-index:2147483647`;document.body.append(overlay)});
  await check();await page.evaluate(()=>document.querySelector('#menu-obstruction').remove());
  await page.keyboard.press('Escape');assert.equal(await page.locator('.wl-comment-tools').getAttribute('open'),null);assert.equal(await page.locator('.wl-comment-tools>summary').evaluate(e=>e===document.activeElement),true);
  await page.locator('.wl-comment-tools>summary').press('Enter');await check();await page.locator('.pagehead h1').click();assert.equal(await page.locator('.wl-comment-tools').getAttribute('open'),null);
  await page.locator('.wl-comment-tools>summary').click();await page.locator('.wl-comment-actions [data-action="pw-authors"]').click();
  await page.locator('#modal[open]').waitFor();assert.equal(await page.locator('.wl-comment-tools').getAttribute('open'),null);await page.keyboard.press('Escape');
  const mine=await page.locator('.wl-comment-actions [data-pw-toggle="mine"]').getAttribute('aria-pressed');await page.locator('.wl-comment-tools>summary').click();await page.locator('.wl-comment-actions [data-pw-toggle="mine"]').click();assert.equal(await page.locator('.wl-comment-actions [data-pw-toggle="mine"]').getAttribute('aria-pressed'),String(mine!=='true'));await page.keyboard.press('Escape');
  await page.locator('[data-action="wh-preview"]').click();await page.locator('.fm-paper').waitFor();assert.equal(await page.locator('.pagehead small').innerText(),'如果你完成了修改，就告诉 AI“升级技能”。如果遇到经常出现的错误，就说“记录一下”。');await page.locator('.wl-comment-tools>summary').click();await check();
  await page.screenshot({path:path.join(__dirname,'../.build/comment-menu-ui.png')});await page.keyboard.press('Escape');
  await page.setViewportSize({width:848,height:280});await page.locator('.wl-comment-tools>summary').click();await check();await page.keyboard.press('Escape');
  await page.setViewportSize({width:1280,height:627});await page.locator('.wl-comment-tools>summary').click();await page.locator('[data-action="wl-chapter"][data-node="I-0"]').click();assert.equal(await page.locator(':popover-open').count(),0);assert.equal(await page.locator('.wl-comment-tools').count(),1);
  await page.locator('[data-action="wl-chapter"][data-node="I-1"]').click();
  await page.locator('[data-action="wl-tab"][data-tab="materials"]').click();
  const card=page.locator('[data-rail="'+aiId+'"]'),marker=page.locator('[data-pn-marker="'+aiId+'"]');
  assert.equal(await marker.count(),0);
  await card.locator('[data-action="comment"]').first().click();
  await page.locator('.fm-paper').waitFor();
  assert.equal(await marker.evaluate(el=>el.closest('[data-manuscript-node]').dataset.manuscriptNode),'I-0');
  const position=()=>page.evaluate(id=>{
   const m=document.querySelector('[data-pn-marker="'+id+'"]'),c=document.querySelector('[data-rail="'+id+'"]');
   const a=m.getBoundingClientRect(),b=c.getBoundingClientRect();return [a.top,b.top,innerHeight,m.previousSibling?.textContent.length];
  },aiId);
  const [markY,cardY,height,offset]=await position();assert(markY>=0&&markY<height);assert(Math.abs(markY-cardY)<3);assert.equal(offset,3);
  await card.waitFor();await marker.waitFor();assert((await card.textContent()).includes('缺少比较对象'));
  await card.locator('.pn-link').click();await card.locator('p').filter({hasText:'写出对应工况'}).waitFor();
  assert.equal(await card.locator('select').count(),0);
  await card.locator('[data-action="pw-batch-single"]').click();
  await page.locator('[data-action="pw-batch-confirm"]').click();
  await marker.waitFor({state:'detached'});await card.waitFor({state:'detached'});
  assert.deepEqual(errors,[]);
  console.log('PASS menu interactions: viewport flip, sticky scroll, clipping and stacking escape, keyboard/outside dismissal, authors dialog, source filter, full preview, short window and chapter switch');
 }finally{await browser.close();store.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
