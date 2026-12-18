'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),P=require('../presentation-workspace');
const {chromium}=require(process.env.PLAYWRIGHT_PACKAGE||'playwright');
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'presentation-ui-')),store=require('../store').openStore(root,{skipLegacyImport:true}),id='p-1122334455667802';
 store.addProject({id,name:'PPT UI fixture',root,input:require('../paper-presets').template('presentation')});
 const png=path.join(root,'photo.png');fs.writeFileSync(png,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lL8AAAAASUVORK5CYII=','base64'));const image=await require('../paper-media').importImage(store,{projectId:id,path:png});
 const doc=P.read(store.get(id).state);doc.slides=[{id:'page-1',nodeId:'I-0',title:'First page',claim:'Main claim',screen:'Visible screen text',notes:'Matching spoken text',purpose:'Opening question',visual:'Evidence illustration',transition:'Next step',layout:'split',seconds:50,assetIds:[],sources:['original-page-1']},{id:'page-2',nodeId:'I-1',title:'Second page',claim:'',screen:'Second screen 图3',notes:'Second spoken text',purpose:'Next question',visual:'Text',transition:'',layout:'text',seconds:30,assetIds:[],sources:[]}];
 store.mutate(id,1,'fixture-presentation-ui',{},s=>{
   P.save(s,doc,P.base(s),[]);
   const A=require('../material-analysis'),M=require('../material-records'),m={...M.empty('m-review-001'),title:'测试记录',uses:[{nodeId:'I-0',purpose:'判断依据',relation:''}]};
   M.save(s,[],m,'');A.save(s,[],{nodeId:'I-0',findingId:'obs',expectedVersion:'',finding:'试验记录有转折',reasonText:'前后走势不同',evidence:[{materialId:m.id,locator:'第2行',observation:'变化',version:M.packet(s,[],m.id).expectedBase}]});
 });
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
 try{const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];let blockSave=false,releaseSave,notifySave;page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://presentation.test/**',async route=>{const u=new URL(route.request().url()),p=u.pathname,post=route.request().method()==='POST';
   if(['/','/app.js','/style.css'].includes(p))return route.fulfill({contentType:p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html',body:fs.readFileSync(path.join(__dirname,'..',p==='/'?'index.html':p.slice(1)))});
   let data={};if(p==='/api/state')data=post?store.save(route.request().postDataJSON()):{projects:store.list(),database:store.dbPath};
   else if(p==='/api/presentation'){const a=route.request().postDataJSON(),result=store.mutate(a.projectId,a.baseRevision,a.requestId,a,s=>P.save(s,a.document,a.expectedVersion,store.assets(id)));data={...result,project:store.get(id)};if(blockSave){notifySave();await new Promise(resolve=>releaseSave=resolve)}}
   else if(p==='/api/presentation-image')return route.fulfill({contentType:'image/png',body:fs.readFileSync(png)});
   else if(p==='/api/assets')data=store.assets(id);
   else if(p==='/api/migrate')data={preserved:[],recovered:[]};else if(p==='/api/projects')data=store.projects();else if(p==='/api/versions')data={projects:store.list().map(r=>({id:r.id,revision:r.revision}))};else if(p==='/api/connection')data={clients:[]};else if(['/api/assets','/api/asset-index','/api/project-directories'].includes(p))data=[];
   return route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
  });
  const ready=()=>page.waitForFunction(()=>(document.querySelector('[data-action="wl-tab"]')||document.querySelector('.ps-slide'))&&!document.querySelector('#app').inert);
  await page.goto('https://presentation.test/?project='+id+'&chapter=I-0');await ready();
  await page.locator('aside.nav [data-action="wl-chapter"][data-node="I-0"]').click();
  assert.equal(await page.locator('.main>header [data-action="ps-export"]').count(),2);
  await page.locator('[data-action="wl-tab"][data-tab="plan"]').click();await page.locator('[data-ps-field="purpose"]').waitFor();
  assert.equal(await page.locator('[data-action="wl-tab"][data-tab="plan"]').textContent(),'汇报方案');
  await page.locator('[data-action="wl-tab"][data-tab="content"]').click();await page.locator('.ps-slide').waitFor();assert((await page.locator('.ps-slide').textContent()).includes('Visible screen text'));
  const analysisButton=page.locator('[data-action="ps-analysis"]').first();
  await analysisButton.evaluate(el=>{let p=el.parentElement;while(p){if(p.tagName==='DETAILS')p.open=true;p=p.parentElement;}});
  await analysisButton.click();assert((await page.locator('[data-ps-field="sources"]').inputValue()).includes('analysis.obs'));
  await page.locator('[data-action="ps-review"]').click();assert((await page.locator('#modal').innerText()).includes('检查当前 2 页'));
  await page.locator('#modal [data-action="ps-locate"][data-slide="page-2"]').click();
  assert.equal(await page.locator('.ps-card').count(),2);await page.locator('[data-action="wl-chapter"][data-node="I-0"]').click();
  await page.locator('[data-action="ps-pick"]').click();await page.locator('[data-ps-asset]').check();await page.locator('[data-action="ps-images-apply"]').click();await page.waitForFunction(()=>document.querySelector('.ps-slide img')?.naturalWidth>0);
  await page.locator('.ps-notes details').first().evaluate(e=>e.open=true);await page.locator('.ps-notes textarea').fill('Rehearsal script updated');await page.reload();await ready();assert.equal(await page.locator('.ps-notes textarea').inputValue(),'Rehearsal script updated');
  await page.locator('[data-action="ps-save"]').click();await page.waitForFunction(()=>!localStorage.getItem('xuzhang-presentation-draft-p-1122334455667802'));assert.equal(store.get(id).state.presentation.slides[0].notes,'Rehearsal script updated');
  assert.deepEqual(store.get(id).state.presentation.slides[0].assetIds,[image.assetId]);
  await page.locator('.ps-notes details').first().evaluate(e=>e.open=true);await page.locator('.ps-notes textarea').fill('Submitted script');blockSave=true;const enteredSave=new Promise(resolve=>notifySave=resolve);await page.locator('[data-action="ps-save"]').click();await enteredSave;await page.locator('.ps-notes details').first().evaluate(e=>e.open=true);await page.locator('.ps-notes textarea').fill('Typed while saving');blockSave=false;releaseSave();await page.waitForFunction(()=>document.querySelector('.paper>.actions [role="status"]')?.textContent.includes('待保存'));assert.equal(store.get(id).state.presentation.slides[0].notes,'Submitted script');assert.equal(await page.locator('.ps-notes textarea').inputValue(),'Typed while saving');await page.locator('[data-action="ps-save"]').click();await page.waitForFunction(()=>!localStorage.getItem('xuzhang-presentation-draft-p-1122334455667802'));assert.equal(store.get(id).state.presentation.slides[0].notes,'Typed while saving');
  await page.locator('[data-action="wl-chapter"][data-node="I-1"]').click();assert.equal(await page.locator('[data-action="wl-tab"][aria-pressed="true"]').getAttribute('data-tab'),'content');assert.equal(await page.locator('.ps-notes textarea').inputValue(),'Second spoken text');
  await page.locator('[data-action="wh-preview"]').click();assert.equal(await page.locator('.ps-slide').count(),2);assert.equal(await page.locator('.ps-notes textarea').count(),2);
  await page.locator('[data-ps-id="page-2"] [data-action="ps-up"]').click();assert.equal(await page.locator('.ps-card').first().getAttribute('data-ps-id'),'page-2');assert.equal(await page.locator('.ps-card').first().locator('.ps-notes textarea').inputValue(),'Second spoken text');
  await page.locator('[data-action="ps-save"]').click();await page.waitForFunction(()=>!localStorage.getItem('xuzhang-presentation-draft-p-1122334455667802'));assert.equal(store.get(id).state.presentation.slides[0].id,'page-2');
  for(const width of [1500,814]){await page.setViewportSize({width,height:900});assert(await page.locator('.ps-slide').first().isVisible());assert(await page.locator('[data-ps-id="page-1"] .ps-slide').evaluate(slide=>slide.querySelector('.ps-screen').getBoundingClientRect().bottom<=slide.querySelector('.ps-claim').getBoundingClientRect().top+1),'screen and claim must not overlap')}
  assert.deepEqual(errors,[]);
  await page.locator('[data-action="wh-preview"]').click();
  const choose=async(selector,start,end)=>{await page.locator('[data-action="pw-note"]').first().click();await page.locator(selector).evaluate((el,{start,end})=>{const text=el.firstChild,r=document.createRange();r.setStart(text,start);r.setEnd(text,end);const s=window.getSelection();s.removeAllRanges();s.addRange(r);el.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));el.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));},{start,end});await page.locator('#pw-reader-note-text').waitFor()};
  await choose('[data-ps-id="page-1"] .ps-words',0,7);await page.locator('#pw-reader-note-text').fill('PPT screen comment');await page.locator('#pw-reader-note-form button[type="submit"]').click();await page.waitForFunction(()=>document.querySelector('#save-status')?.textContent.includes('已保存到'));
  await choose('[data-ps-id="page-2"] .ps-note-preview',0,6);await page.locator('#pw-reader-note-text').fill('PPT script comment');await page.locator('#pw-reader-note-form button[type="submit"]').click();await page.waitForFunction(()=>document.querySelector('#save-status')?.textContent.includes('已保存到'));
  await page.locator('[data-ps-id="page-1"] [data-action="ps-comment"]').click();await page.locator('#pw-reader-note-text').fill('PPT image comment');await page.locator('#pw-reader-note-form button[type="submit"]').click();await page.waitForFunction(()=>document.querySelector('#save-status')?.textContent.includes('已保存到'));
  const comments=store.get(id).state.comments;assert.equal(comments.length,3);assert.equal(comments[0].workflowTarget.location.slideId,'page-1');assert.equal(comments[1].workflowTarget.location.field,'notes');assert.equal(comments[2].workflowTarget.location.field,'title');
  await page.reload();await ready();assert.equal(await page.locator('[data-pn-marker]').count(),3);
  const changed=store.get(id);store.mutate(id,changed.revision,'delete-commented-ppt-text',{},s=>{const d=P.read(s);d.slides.find(p=>p.id==='page-1').screen='';P.save(s,d,P.base(s),store.assets(id))});await page.reload();await ready();assert.equal(await page.locator('[data-pn-marker]').count(),3);assert.equal(await page.locator('.ps-words .pn-removed-quote').count(),1);assert.deepEqual(errors,[]);
  await page.locator('[data-action="wl-chapter"][data-node="I-1"]').click();
  const beforeSwitch=structuredClone(store.get(id).state.presentation);await page.locator('.main>header [data-action="wh-open"]').click();await page.locator('#modal [data-action="ps-mode"]').click();await page.locator('[data-wl-brief="recognition"]').waitFor();assert.equal(store.get(id).state.workspaceFormat,'document');assert.deepEqual(store.get(id).state.presentation,beforeSwitch);await page.locator('.main>header [data-action="wh-open"]').click();await page.locator('#modal [data-action="ps-mode"]').click();await page.locator('.ps-slide').first().waitFor();assert.equal(store.get(id).state.workspaceFormat,'presentation');assert.deepEqual(store.get(id).state.presentation,beforeSwitch);await page.reload();await ready();assert.equal(await page.locator('.ps-slide').count(),1);
  const general='p-1122334455667803';store.addProject({id:general,name:'General to PPT',root,input:require('../paper-presets').template('writing-general')});const original=structuredClone(store.get(general).state);await page.goto('https://presentation.test/?project='+general+'&chapter=I-0');await ready();await page.locator('.main>header [data-action="wh-open"]').click();await page.locator('#modal [data-action="ps-mode"]').click();await page.locator('[data-action="ps-add"]').waitFor();assert.equal(store.get(general).state.workspaceFormat,'presentation');assert.deepEqual(store.get(general).state.blueprint,original.blueprint);assert.deepEqual(store.get(general).state.project,original.project);assert.equal(store.get(general).state.presentation.slides.length,0);
  console.log('PASS presentation UI: renamed tabs, wireframe/notes pairing, unsaved refresh recovery, explicit save, chapter persistence, overview/reordering and narrow viewport');
 }finally{await browser.close();store.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
