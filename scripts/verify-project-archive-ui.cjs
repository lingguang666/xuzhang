'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PACKAGE||'playwright');
async function run(){
 const app=path.resolve(__dirname,'..'),root=fs.mkdtempSync(path.join(os.tmpdir(),'archive-browser-')),port='4318',base='http://127.0.0.1:'+port;
 process.env.XUZHANG_DATA_ROOT=root;process.env.XUZHANG_CATALOG_ROOT=root;
 const store=require('../store').openStore(root,{skipLegacyImport:true}),id='p-0011223399992222';
 const input=require('../paper-presets').template('paper-research');input.项目名称='验证项目';input.内容[0].草稿='原句';
 store.addProject({id,name:'验证项目',input,root});
 store.mutate(id,1,'archive-browser-seed',{},s=>{
  s.comments=[{id:'deleted',text:'已归档意见',quote:'原句',segments:[{block:'import-0-0',start:0,end:2}]}];s.overrides.deleted={deletedAt:'2026-11-25'};
  s.paperWorkflow={version:1,active:'argument',nodes:{'I-0':{plan:'当前方案'}},history:[{at:'2026-11-24',kind:'plan',nodeId:'I-0',before:{plan:'旧版写作方案'}}]};
 });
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
  await page.goto(base+'/?project='+id);
  await page.waitForFunction(()=>document.getElementById('save-status')?.textContent.includes('版本 2')).catch(async e=>{throw Error(e.message+' '+await page.locator('body').innerText().then(t=>t.slice(0,1000)))});
  let open=page.locator('[data-action="archive-open"]:visible');
  if(!await open.count())await page.locator('[data-action="wh-open"]:visible').first().click();
  await open.first().click();await page.locator('#modal summary').first().click();
  await page.getByText('2026-11-24 · plan',{exact:true}).click();
  await page.getByRole('button',{name:'查看历史内容'}).click();
  await page.locator('#modal pre').filter({hasText:'旧版写作方案'}).waitFor({state:'visible'});
  await page.getByRole('button',{name:'已删除批注'}).click();
  await page.getByRole('button',{name:'已归档意见'}).click();
  await page.getByRole('button',{name:'恢复批注',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('#modal').open);
  assert.equal(store.get(id).revision,3);assert.equal(store.get(id).state.comments[0].id,'deleted');
  console.log('PASS browser: project archive, on-demand chapter history, deleted comment details and restoration through normal HTTP handlers');
 }finally{await browser.close();store.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
