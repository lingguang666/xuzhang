'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PACKAGE||'playwright');
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'chapter-view-')),store=require('../store').openStore(root,{skipLegacyImport:true}),id='p-934567890abcdef0',other='p-a34567890abcdef0';
 const input={...require('../paper-presets').template('paper-research'),workflowMode:process.env.TEST_WORKFLOW_MODE||'guided',内容:['摘要','引言','材料与方法','结果与讨论','结论'].map(名称=>({名称,草稿:名称+' 原始内容'}))};
 for(const project of [id,other])store.addProject({id:project,name:project===id?'章节视图测试':'另一个项目',root,input});
 store.mutate(id,1,'fixture-view-tabs',{},s=>{s.paperWorkflow||={version:1,active:'argument',nodes:{},history:[]};for(const n of s.blueprint.nodes)s.paperWorkflow.nodes[n.id]={methodsManuscript:{draft:n.part+' 的成稿'}};s.paperWorkflow.nodes['I-3']={resultsConfig:{sections:[{id:'3.1',title:'比较',enabled:true,goal:'认识',argument:'关系'}]}}});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://chapter-view.test/**',async route=>{
   const p=new URL(route.request().url()).pathname,post=route.request().method()==='POST';
   if(['/','/app.js','/style.css'].includes(p)){await route.fulfill({contentType:p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html',body:fs.readFileSync(path.join(__dirname,'..',p==='/'?'index.html':p.slice(1)))});return}
   let data={};if(p==='/api/state')data=post?store.save(route.request().postDataJSON()):{projects:store.list(),database:store.dbPath};
   else if(p==='/api/migrate')data={preserved:[],recovered:[]};else if(p==='/api/projects')data=store.projects();
   else if(p==='/api/versions')data={projects:store.list().map(r=>({id:r.id,revision:r.revision}))};
   else if(p==='/api/connection')data={clients:[]};else if(['/api/assets','/api/asset-index','/api/project-directories'].includes(p))data=[];
   await route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
  });
  await page.addInitScript(({id,other})=>{if(sessionStorage.seeded)return;sessionStorage.seeded='1';localStorage.setItem('xuzhang-paper-layout-'+id,JSON.stringify({view:'argument',workspaceTab:{[id+':I-0']:'materials',[id+':I-4']:'content'},explanationOpen:{[id+':I-0']:false,[id+':I-4']:true}}));localStorage.setItem('xuzhang-paper-layout-'+other,JSON.stringify({view:'argument',chapterView:'draft'}));},{id,other});
  const ready=async()=>{
   await page.waitForFunction(()=>document.querySelector('[data-action="wl-chapter"]')&&!document.querySelector('#app').inert);
   if(!await page.locator('[data-action="wl-tab"]').count()){
    const node=new URL(page.url()).searchParams.get('chapter')||'I-0';
    await page.locator('[data-action="wl-chapter"][data-node="'+node+'"]').click();
   }
   await page.locator('[data-action="wl-tab"]').first().waitFor();
  };
  const selected=()=>page.locator('[data-action="wl-tab"][aria-pressed="true"]').getAttribute('data-tab');
  const expect=async(tab,node)=>{assert.equal(await selected(),tab);assert.equal(await page.locator('#pw-chapter').inputValue(),node);if(tab==='materials')assert((await page.locator('.paper').textContent()).includes('论证材料'));if(tab==='draft')assert.equal(await page.locator('[data-studio-field="research"]').count(),1);if(tab==='plan')assert.equal(await page.locator('[data-wl-brief="recognition"]').count(),1);if(tab==='content')assert((await page.locator('.paper>h2').textContent()).includes('成稿内容'));};
  await page.goto('https://chapter-view.test/?project='+id+'&chapter=I-0');await ready();await expect('materials','I-0');
  await page.locator('[data-action="wl-chapter"][data-node="I-4"]').click();await expect('materials','I-4');
  for(const tab of ['draft','plan','content','materials']){
   await page.locator('[data-action="wl-tab"][data-tab="'+tab+'"]').click();
   for(const node of ['I-0','I-1','I-2','I-3','I-4']){await page.locator('[data-action="wl-chapter"][data-node="'+node+'"]').click();await expect(tab,node)}
   await page.locator('#pw-chapter').selectOption('I-1');await expect(tab,'I-1');
   await page.reload();await ready();await expect(tab,'I-1');
  }
  await page.locator('[data-action="wl-tab"][data-tab="draft"]').click();await page.locator('[data-action="wh-preview"]').click();await page.locator('.fm-paper').waitFor();await page.locator('[data-action="wl-chapter"][data-node="I-4"]').click();await expect('draft','I-4');
  await page.goto('https://chapter-view.test/?project='+other+'&chapter=I-0');await ready();await expect('draft','I-0');await page.locator('[data-action="wl-tab"][data-tab="content"]').click();
  await page.goto('https://chapter-view.test/?project='+id+'&chapter=I-0');await ready();await expect('draft','I-0');
  await page.locator('[data-action="wh-preview"]').click();await page.locator('[data-action="pw-view"][data-view="manuscript"]').click();assert(['plan','content'].includes(await selected()));await page.locator('[data-action="wh-preview"]').click();await page.locator('[data-action="pw-view"][data-view="argument"]').click();assert(['materials','draft'].includes(await selected()));
  await page.locator('[data-action="wl-tab"][data-tab="plan"]').click();await page.locator('[data-wl-brief="recognition"]').fill('本章仍未保存的写作安排');await page.locator('[data-action="wl-chapter"][data-node="I-4"]').click();await expect('plan','I-4');assert.notEqual(await page.locator('[data-wl-brief="recognition"]').inputValue(),'本章仍未保存的写作安排');await page.locator('[data-action="wl-chapter"][data-node="I-0"]').click();assert.equal(await page.locator('[data-wl-brief="recognition"]').inputValue(),'本章仍未保存的写作安排');
  await page.locator('[data-action="wl-tab"][data-tab="draft"]').click();await page.locator('[data-studio-field="research"]').fill('全文共用的研究分析');await page.locator('[data-action="wl-chapter"][data-node="I-4"]').click();await expect('draft','I-4');assert.equal(await page.locator('[data-studio-field="research"]').inputValue(),'全文共用的研究分析');await page.locator('[data-action="wl-chapter"][data-node="I-0"]').click();assert.equal(await page.locator('[data-studio-field="research"]').inputValue(),'全文共用的研究分析');await page.reload();await ready();await expect('draft','I-0');assert.equal(await page.locator('[data-studio-field="research"]').inputValue(),'全文共用的研究分析');
  assert.deepEqual(errors,[]);assert.equal(store.get(id).state.project.input.内容[4].草稿,'结论 原始内容');
  console.log('PASS chapter views: conflicting legacy preferences, all four tabs across five chapters, dropdown, refresh, empty results content, full-preview return, explicit mode changes and project isolation');
 }finally{await browser.close();store.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
