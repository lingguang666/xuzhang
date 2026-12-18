'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PACKAGE||'playwright');
const P=require('../presentation-workspace'),T=require('../text-strikes'),C=require('../text-colors');
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'shared-marks-')),store=require('../store').openStore(root,{skipLegacyImport:true});
 const paper='p-938456789abcdef1',slides='p-938456789abcdef2',other='p-938456789abcdef3',nodeId='I-0';
 const presets=require('../paper-presets'),general={...presets.template('writing-general'),workflowMode:'flexible'};
 for(const [id,name] of [[paper,'同模板甲项目'],[other,'同模板乙项目']])store.addProject({id,name,root,input:general});
 store.addProject({id:slides,name:'汇报测试',root,input:presets.template('presentation')});
 const full=require('../full-manuscript');
 function setupNote(s,id,author,source,quote,sectionId,key){
  const start=source.lastIndexOf(quote);
  s.comments.push({id,author,quote,text:'请修改圈选原句',status:'todo',segments:[],workflowStage:'manuscript',workflowNode:nodeId,
   workflowTarget:{key,sectionId,start,end:start+quote.length,previewSnapshot:source}});
 }
 store.mutate(paper,1,'fixture-document',{},s=>{
  s.paperWorkflow={version:1,active:'manuscript',history:[],nodes:{[nodeId]:{methodsManuscript:{draft:'**重复** / 重复。甲项目旧句'}}}};
  setupNote(s,'N-reviewed-A','我','重复 / 重复。甲项目旧句','甲项目旧句','','rendered-draft');
 });
 store.mutate(paper,2,'apply-note-project-a',{},s=>full.revise(s,nodeId,'','**重复** / 重复。甲项目旧句','**重复** / 重复。'));
 const sourceB='前置背景。符号与旧内容。导师原话。';
 store.mutate(other,1,'fixture-legacy-document',{},s=>{
  s.paperWorkflow={version:1,active:'manuscript',history:[],nodes:{[nodeId]:{methodsManuscript:{draft:sourceB}}}};
  setupNote(s,'N-reviewed-B','记录人',sourceB,'旧内容','chapter','selected-text');
  setupNote(s,'W-mentor-B','导师',sourceB,'导师原话','chapter','selected-text');
 });
 store.mutate(other,2,'apply-note-project-b',{},s=>{
  const composition=require('../chapter-composition'),node=s.blueprint.nodes.find(n=>n.id===nodeId);
  for(const [section,draft] of [['1.1','前置背景。'],['1.2','符号与新内容。']])
   composition.saveSection(s,node,section,{draft,review:''},composition.base(s,node),'测试中采用分节稿','fixture');
 });
 store.mutate(other,3,'confirm-reviewed-note',{},s=>{s.overrides['N-reviewed-B'].status='done';});
 const packet=require('../comment-feed').createReader(store).read({projectId:other,ids:['N-reviewed-B'],context:'quote'});
 assert.equal(packet.items[0].anchor.sectionId,'1.2');assert.equal(packet.items[0].anchor.change,'replaced');assert.equal(packet.contexts[0].text,'符号与新内容。');
 const slide={id:'s1',nodeId,title:'标题',claim:'要点',screen:'重复 / 重复。',notes:'重复 / 重复。',purpose:'',visual:'',transition:'',layout:'text',seconds:10,assetIds:[],sources:[]};
 store.mutate(slides,1,'fixture-slide',{},s=>P.save(s,{...P.empty(s),slides:[slide,{...slide,id:'s2'}]},P.base(s),[]));
 const sourceProject='p-938456789abcdef4',sourceQuote='来源旧词';
 store.addProject({id:sourceProject,name:'带历史段落的项目',root,input:{...general,目标:'测试',内容:[{名称:'第一章',草稿:'段首来源旧词段末'}]}});
 store.mutate(sourceProject,1,'legacy-source-comment',{},s=>{
  const segment={block:'import-0-0',start:2,end:6};
  s.manuscript={edits:{'import-0-0':{text:'段首新词段末'}},changes:[]};
  s.comments.push({id:'N-source',author:'我',text:'修改这一处',quote:sourceQuote,status:'done',segments:[{...segment,start:0,end:0}],
   anchorNeedsReview:true,anchorHistory:[{paragraphId:segment.block,text:'段首来源旧词段末',segments:[segment]}]});
 });
 store.mutate(slides,2,'annotate-slide-claim',{},s=>setupNote(s,'N-slide-claim','记录人','要点','要点','ppt:s2:claim','selected-text'));
 store.mutate(slides,3,'remove-slide-claim',{},s=>{const d=P.read(s);d.slides[1].claim='';P.save(s,d,P.base(s),[])});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://marks.test/**',async route=>{
   const req=route.request(),p=new URL(req.url()).pathname;
   if(['/','/app.js','/style.css'].includes(p))return route.fulfill({contentType:p==='/'?'text/html':p.endsWith('.js')?'text/javascript':'text/css',body:fs.readFileSync(path.join(__dirname,'..',p==='/'?'index.html':p.slice(1)))});
   let data={};
   if(p==='/api/state')data=req.method()==='POST'?store.save(req.postDataJSON()):{projects:store.list(),database:store.dbPath};
   if(p==='/api/migrate')data={preserved:[],recovered:[]};if(p==='/api/projects')data=store.projects();
   if(p==='/api/versions')data={projects:store.list().map(r=>({id:r.id,revision:r.revision}))};
   if(p==='/api/connection')data={clients:[]};if(['/api/assets','/api/asset-index','/api/project-directories'].includes(p))data=[];
   if(p==='/api/presentation'){const a=req.postDataJSON(),v=store.mutate(a.projectId,a.baseRevision,a.requestId,{...a,tool:'web-presentation'},s=>P.save(s,a.document,a.expectedVersion,[]));data={...v,project:store.get(a.projectId)};}
   await route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
  });
  const open=async id=>{
   await page.goto('https://marks.test/?project='+id+'&chapter='+nodeId);
   await page.waitForFunction(()=>document.querySelector('[data-action="wl-chapter"]')&&!document.querySelector('#app').inert);
   if(!await page.locator('[data-action=wl-tab]').count())await page.locator('aside.nav [data-action="wl-chapter"][data-node="I-0"]').click();
   await page.locator('[data-action="wl-tab"][data-tab="content"]').click();
  };
  const select=async (locator,quote,drag=false)=>{
   const box=await locator.evaluate((host,{quote,drag})=>{
    host.scrollIntoView({block:'center'});
    const walker=document.createTreeWalker(host,NodeFilter.SHOW_TEXT),nodes=[];let node;
    while((node=walker.nextNode()))nodes.push(node);
    const offset=host.textContent.lastIndexOf(quote);if(offset<0)throw Error('Missing text: '+quote);
    const range=document.createRange();let total=0;
    for(const n of nodes){const next=total+n.length;
     if(offset>=total&&offset<next)range.setStart(n,offset-total);
     if(offset+quote.length>total&&offset+quote.length<=next){range.setEnd(n,offset+quote.length-total);break;}total=next;
    }
    if(drag){const r=range.getBoundingClientRect();return {start:r.left+1,end:r.right-1,y:r.top+r.height/2};}
    getSelection().removeAllRanges();getSelection().addRange(range);host.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
   },{quote,drag});
   if(drag){await page.mouse.move(box.start,box.y);await page.mouse.down();await page.mouse.move(box.end,box.y,{steps:8});await page.mouse.up();}
  };
  const apply=async(host,button,quote="重复")=>{
   await select(host,quote);await page.locator('.wl-comment-tools>summary').click();
   await page.locator('[data-action="pw-mark-menu"]').click();await page.locator('#modal').getByRole('button',{name:button,exact:true}).click();
   await page.waitForFunction(()=>!document.querySelector('#modal').open&&document.querySelector('#save-status').textContent.includes('已保存到'));
  };
  await open(paper);
  const paperHost=page.locator('[data-manuscript-preview="chapter"]').first();
  await apply(paperHost,'添加删除线');
  assert.equal(await paperHost.locator('[data-revision-strike]').textContent(),'重复');
  assert.equal(T.read(store.get(paper).state,null,{nodeId}).strikes[0].start,9);
  await apply(paperHost,'取消删除线');assert.equal(await paperHost.locator('[data-revision-strike]').count(),0);
  await apply(paperHost,'添加删除线','重复 / 重复');
  assert.equal((await paperHost.locator('[data-revision-strike]').allTextContents()).join(''),'重复 / 重复');
  await page.reload();await paperHost.locator('[data-revision-strike]').first().waitFor();
  assert.equal(await paperHost.locator('[data-revision-strike]').first().evaluate(el=>getComputedStyle(el).textDecorationLine),'line-through');
  await apply(paperHost,'取消删除线','重复 / 重复');
  const traces=page.locator('.paper .pn-removed-quote');
  assert.deepEqual(await traces.evaluateAll(els=>els.map(e=>e.dataset.removedQuote)),['甲项目旧句']);
  const switchViaMenu=async id=>{
   await page.locator('[data-action="project-switch"]').first().click();
   await page.locator('[data-action="project-enter"][data-id="'+id+'"]').click();
   await page.waitForFunction(id=>new URL(location.href).searchParams.get('project')===id,id);
   await page.locator('[data-action="wh-preview"]').first().click();
  };
  await switchViaMenu(other);
  const old=page.locator('.paper [data-removed-quote="旧"]');
  await old.waitFor({state:'attached'});
  const position=await old.evaluate(el=>{
   const host=el.closest('[data-manuscript-preview]'),range=document.createRange();
   range.selectNodeContents(host);range.setEndBefore(el);
   return {before:range.toString(),text:host.textContent,width:el.getBoundingClientRect().width,style:getComputedStyle(el,'::before').textDecorationLine};
  });
  assert.deepEqual([position.before,position.text,position.style],['符号与','符号与新内容。','line-through']);assert(position.width>0);
  assert.deepEqual(await traces.evaluateAll(els=>els.map(e=>e.dataset.removedQuote)),['旧','导师原话。'],'AI changes track exact deletions across section splits');
  assert.equal(store.get(other).state.overrides['N-reviewed-B'].status,'done');
  await page.locator('[data-action="pw-focus"]').first().click();
  assert.equal(await old.count(),1,'closing the comment rail keeps the trace');
  await page.locator('[data-action="pw-focus"]').first().click();
  await switchViaMenu(paper);assert.equal(await page.locator('[data-removed-quote="甲项目旧句"]').count(),1);
  assert.equal(await old.count(),0);
  await switchViaMenu(other);await page.reload();await old.waitFor({state:'attached'});
  await page.locator('[data-action="pw-batch-single"][data-id="N-reviewed-B"]').click();
  await page.locator('[data-action="pw-batch-confirm"]').click();
  await page.waitForFunction(()=>!document.querySelector('[data-id=N-reviewed-B]')&&document.querySelector('#save-status').textContent.includes('已保存到'));
  assert.equal(await old.count(),1);
  assert(require('../project-archive').currentRecord(store.db,other,'N-reviewed-B').deletedAt);
  assert(!store.get(other).state.comments.some(c=>c.id==='N-reviewed-B'));
  assert.equal(full.find(store.get(other).state,nodeId,'1.2').text,'符号与新内容。');assert(!store.get(paper).state.overrides['N-reviewed-A']?.deletedAt);
  await switchViaMenu(paper);
  const fullHost=page.locator('[data-manuscript-preview="full"][data-manuscript-node="I-0"]').first();
  await select(fullHost,'重复',true);
  await page.getByRole('group',{name:'选中文字操作'}).getByRole('button',{name:'＋ 批注'}).click();
  await page.locator('#pw-reader-note-text').fill('只删除第二处重复');
  await page.locator('#pw-reader-note-form button[type="submit"]').click();
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('已保存到'));
  const original=store.get(paper),clicked=original.state.comments.find(c=>c.text==='只删除第二处重复');
  assert.equal(clicked.workflowTarget.start,5);
  store.mutate(paper,original.revision,'delete-selected-second-occurrence',{},s=>full.revise(s,nodeId,'','**重复** / 重复。','**重复** / 。'));
  await page.reload();const repeat=fullHost.locator('[data-removed-quote="重复"]');await repeat.waitFor({state:'attached'});
  assert.equal(await repeat.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el.closest('[data-manuscript-preview]'));r.setEndBefore(el);return r.toString();}),'重复 / ');
  assert.equal(await fullHost.textContent(),'重复 / 。');
  assert.equal(await page.evaluate(()=>[...(CSS.highlights.get('pw-comment-lines')||[])].filter(r=>r.toString()==='重复').length),0);
  await open(slides);
  const deletedClaim=page.locator('[data-ps-id="s2"] .ps-claim [data-removed-quote="要点"]');
  await deletedClaim.waitFor({state:'attached'});assert.equal(await page.locator('[data-ps-id="s1"] .pn-removed-quote').count(),0);
  const notes=page.locator('[data-ps-id="s1"] .ps-note-preview'),screen=page.locator('[data-ps-id="s1"] .ps-words');
  await apply(notes,'蓝色');await apply(notes,'添加删除线');
  let target={nodeId,sectionId:'ppt:s1:notes',kind:'manuscript'};
  assert.equal(C.read(store.get(slides).state,null,target).colors[0].start,5);
  assert.equal(T.read(store.get(slides).state,null,target).strikes[0].start,5);
  assert.equal(T.read(store.get(slides).state,null,{...target,sectionId:'ppt:s2:notes'}).strikes.length,0);
  await page.reload();await notes.locator('[data-revision-strike]').waitFor();assert.equal(await notes.locator('[style*="52, 108, 189"]').count(),1);
  await page.locator('[data-ps-id="s1"] .ps-notes details summary').click();
  await page.locator('[data-ps-id="s1"] .ps-notes textarea').fill('刚写：重复 / 重复。');
  // Mark the edited preview before separately saving the slide.
  await apply(notes,'取消删除线');assert.equal(T.read(store.get(slides).state,null,target).strikes.length,0);
  assert.equal(C.read(store.get(slides).state,null,target).colors[0].start,8);
  assert.equal(await notes.locator('[data-latest-revision]').count(),0);
  const saved=store.get(slides);
  store.mutate(slides,saved.revision,'fixture-next-edit',{},s=>{const doc=P.read(s);doc.slides[0].screen+='新的';P.save(s,doc,P.base(s),[])});
  await page.reload();await screen.locator('[data-latest-revision]').waitFor();
  assert.equal(await screen.locator('[data-latest-revision]').textContent(),'新的');
  assert.equal(await notes.locator('[data-latest-revision]').count(),0);
  await page.goto('https://marks.test/?project='+sourceProject);
  await page.locator('.fm-imported').waitFor();
  const source=page.locator('[data-pid="import-0-0"]'),deletedSource=source.locator('[data-latest-deletion][data-removed-quote="来源旧"]');
  await deletedSource.waitFor({state:'attached'});
  await page.locator('.comment-pin[data-id="N-source"]').click();
  assert.equal(await deletedSource.count(),1);assert.equal(await source.textContent(),'段首新词段末');
  assert.equal(await deletedSource.evaluate(el=>getComputedStyle(el,'::before').textDecorationLine),'line-through');
  assert.deepEqual(errors,[]);console.log('PASS deleted and replaced selections across same-template projects, confirmed comments, refocus, reload, removal, legacy source paragraphs and empty slide fields');
  console.log('PASS manual text marks: repeated Markdown and slide text, field isolation and latest-only revisions');
 }finally{await browser.close();store.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
