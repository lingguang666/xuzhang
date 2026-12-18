'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PACKAGE||'playwright');
async function run(){
 const app=path.resolve(__dirname,'..'),root=fs.mkdtempSync(path.join(os.tmpdir(),'archive-browser-')),port='4318',base='http://127.0.0.1:'+port;
 process.env.XUZHANG_DATA_ROOT=root;process.env.XUZHANG_CATALOG_ROOT=root;
 const store=require('../store').openStore(root,{skipLegacyImport:true}),id='p-0011223399992222';
 const input=require('../paper-presets').template('paper-research');input.项目名称='验证项目';input.内容[0].草稿='原句';
 store.addProject({id,name:'验证项目',input,root});
 const wire=require('../project-archive').wire;
 const baseline=wire(store.get(id).state),local=structuredClone(baseline);
 const note={id:'note-2-1',text:'请核对这一句',workflowStage:'manuscript',workflowNode:'I-0',quote:'原句',segments:[]};
 local.comments.push(note);local.blueprint.nodes[0].comments.push(note.id);local.events.unshift({time:'测试',text:'保存论文修改批注'});
 store.mutate(id,1,'remote-image',{},s=>{s.manuscript={edits:{'import-1-0':{text:'正文与英文图、中文图'}}}});
 const job={id,baseRevision:1,requestId:'first-attempt',state:local};
 const token='1aaa0000-0000-0000-0000-000000000000';
 const baseRequire=require('node:module').createRequire(path.join(app,'server.js'));let handler;
 const mock=name=>name==='node:http'?{createServer:fn=>{handler=fn;return {on(){},listen(){}}}}:name==='./store'?{openStore:()=>store}:baseRequire(name);
 vm.runInNewContext(fs.readFileSync(path.join(app,'server.js'),'utf8'),{require:mock,__dirname:app,process:{env:{PORT:port}},console,Buffer,URL,setTimeout,clearTimeout,setInterval,clearInterval},{filename:'server.js'});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await browser.newPage();page.setDefaultTimeout(8000);page.on('pageerror',e=>console.error(e.message));
  await page.addInitScript(()=>localStorage.setItem('xuzhang-sqlite-v1-migrated','yes'));
  await page.route(base+'/**',async route=>{
   const req=route.request(),url=new URL(req.url()),headers={...req.headers(),host:url.host};let status=200,outHeaders={},body='';
   await handler({method:req.method(),url:url.pathname+url.search,headers,async *[Symbol.asyncIterator](){if(req.postDataBuffer())yield req.postDataBuffer()}},{writeHead(code,h){status=code;outHeaders=h},end(b){body=b||''},setHeader(){}});
   await route.fulfill({status,headers:outHeaders,body});
  });
  await page.addInitScript(({id,job,token})=>{
   localStorage.setItem('xuzhang-pending-v1-'+token,JSON.stringify({[id]:job}));
   localStorage.setItem('xuzhang-pending-v1-unrelated','{"format":"xuzhang-delta-journal-v3","entries":{}}');
  },{id,job,token});
  await page.goto(base+'/?project='+id+'&recoverComments='+token);
  await page.getByRole('button',{name:'合并并保存 1 条批注'}).click();
  await page.getByText('已核对第 3 版，1 条批注均已保存。').waitFor();
  let saved=store.get(id);assert.equal(saved.revision,3);assert.deepEqual(saved.state.comments,[note]);
  assert.equal(saved.state.manuscript.edits['import-1-0'].text,'正文与英文图、中文图');
  assert.equal(await page.evaluate(()=>!!localStorage.getItem('xuzhang-pending-v1-unrelated')),true);
  // Reload the originating tab after a second independent comment and a concurrent remote edit.
  const original=wire(saved.state),next=structuredClone(original);
  next.comments.push({...note,id:'second'});next.blueprint.nodes[0].comments.push('second');next.events.unshift({time:'测试2',text:'保存批注'});
  store.mutate(id,3,'remote-caption',{},s=>{s.manuscript.edits['import-1-0'].text+='和图注'});
  await page.evaluate(({id,next})=>{
   const key='xuzhang-pending-v1-'+sessionStorage.getItem('xuzhang-sqlite-v1-tab');
   localStorage.setItem(key,JSON.stringify({[id]:{id,baseRevision:3,requestId:'second-attempt',state:next}}));
  },{id,next});
  await page.goto(base+'/?project='+id);
  await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('版本 5'));
  saved=store.get(id);assert.equal(saved.state.comments.length,2);assert.equal(saved.state.manuscript.edits['import-1-0'].text,'正文与英文图、中文图和图注');
  const merge=require('../comment-merge').merge;
  const overlap=structuredClone(next);overlap.comments[0].text='本地编辑旧批注';assert.throws(()=>merge(original,overlap,saved.state),/已有批注/);
  assert.throws(()=>merge(original,{...next,manuscript:{}},saved.state),/批注以外/);
  console.log('PASS recovery preview, exact comments and links, automatic retry on stale revision, image and caption retained, unrelated journals untouched, competing edits refused.');
 }finally{await browser.close();store.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
