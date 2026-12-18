'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_PACKAGE||'playwright');
const Presets=require('../paper-presets'),Presentation=require('../presentation-workspace'),Manuscript=require('../full-manuscript');

(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'workstation-export-ui-'));
  const store=require('../store').openStore(dir,{skipLegacyImport:true});
  const doc='p-1122334400000091',ppt='p-1122334400000092';
  for(const [id,template] of [[doc,'writing-general'],[ppt,'presentation']])
    store.addProject({id,root:dir,name:template,input:Presets.template(template)});
  store.mutate(doc,1,'document-fixture',{},s=>{
    s.paperWorkflow||={version:1,active:'manuscript',nodes:{},history:[]};
    s.paperWorkflow.nodes['I-0']={methodsManuscript:{draft:'Original text'}};
  });
  store.mutate(ppt,1,'presentation-fixture',{},s=>{
    const d=Presentation.read(s);
    d.slides=[{id:'slide',nodeId:'I-0',layout:'text',title:'Example',claim:'',screen:'Example',notes:'First version',
      purpose:'',visual:'',transition:'',seconds:30,assetIds:[],sources:[]}];
    Presentation.save(s,d,Presentation.base(s),[]);
  });
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||
    undefined});
  try{
    const page=await browser.newPage(),requests=[],errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://export.test/**',async route=>{
      const req=route.request(),url=new URL(req.url()),p=url.pathname;
      if(['/','/app.js','/style.css'].includes(p))return route.fulfill({
        contentType:p==='/'?'text/html':p==='/app.js'?'text/javascript':'text/css',
        body:fs.readFileSync(path.join(__dirname,'..',p==='/'?'index.html':p.slice(1)))
      });
      if(['/api/export-word','/api/presentation-export'].includes(p)){
        const a=req.postDataJSON();requests.push({path:p,method:req.method(),header:req.headers()['x-xuzhang-client'],...a});
        if(a.revision!==store.get(a.projectId).revision)return route.fulfill({status:409,json:{error:'项目已有新版本，请核对后重新导出'}});
        return route.fulfill({contentType:'application/octet-stream',body:'binary fixture'});
      }
      let data={};
      if(p==='/api/state')data=req.method()==='POST'?store.save(req.postDataJSON()):{projects:store.list(),database:store.dbPath};
      else if(p==='/api/projects')data=store.projects();
      else if(p==='/api/presentation'){
        const a=req.postDataJSON(),result=store.mutate(a.projectId,a.baseRevision,a.requestId,a,s=>Presentation.save(s,a.document,a.expectedVersion,[]));
        data={...result,project:store.get(a.projectId)};
      }else if(p==='/api/migrate')data={preserved:[],recovered:[]};
      else if(p==='/api/versions')data={projects:store.list().map(r=>({id:r.id,revision:r.revision}))};
      else if(p==='/api/connection')data={clients:[]};
      else if(['/api/assets','/api/asset-index','/api/project-directories'].includes(p))data=[];
      return route.fulfill({json:data});
    });
    async function open(id){
      await page.goto('https://export.test/?project='+id+'&chapter=I-0');
      await page.waitForFunction(()=>document.querySelector('.project h3')&&!document.querySelector('#app').inert);
      await page.locator('aside.nav [data-action="wl-chapter"][data-node="I-0"]').click();
      await page.locator('[data-action="wl-tab"]').first().waitFor();
      assert.equal(await page.locator('.export-workflow-rule,.main>header [data-action=fm-export-word],.main>header [data-action=ps-mode]').count(),0);
    }
    const confirm=page.locator('.export-confirmation');
    async function exportWord(){
      await page.locator('.main>header [data-action="wh-open"]').click();
      await page.locator('#modal [data-action="fm-export-word"]').click();
    }
    await open(doc);
    await page.locator('[data-action="wl-tab"][data-tab="content"]').click();
    await page.locator('[data-action="fm-edit"]').first().click();
    await page.locator('.fm-editor').fill('Latest edited manuscript');
    let download=page.waitForEvent('download');await exportWord();await download;
    assert.equal(Manuscript.find(store.get(doc).state,'I-0','').text,'Latest edited manuscript');
    assert.equal(await confirm.count(),0);
    const remote=store.get(doc);
    store.mutate(doc,remote.revision,'author-revised-in-other-session',{},s=>s.paperWorkflow.nodes['I-0'].methodsManuscript.draft='Newer remote text');
    await exportWord();
    await page.getByText('项目已有新版本，请核对后重新导出',{exact:true}).waitFor();
    assert.equal(requests.at(-1).revision,remote.revision);
    await open(doc);download=page.waitForEvent('download');await exportWord();await download;
    assert.deepEqual(requests.at(-1),{path:'/api/export-word',method:'POST',header:'local-ui',projectId:doc,revision:store.get(doc).revision});

    await open(ppt);await page.locator('[data-action="wl-tab"][data-tab="content"]').click();
    await page.locator('.ps-notes details').first().evaluate(el=>el.open=true);
    await page.locator('.ps-notes textarea').first().fill('New spoken notes');
    download=page.waitForEvent('download');await page.locator('.main>header [data-format="pptx"]').click();await download;
    assert.equal(store.get(ppt).state.presentation.slides[0].notes,'New spoken notes');
    for(const format of ['pptx','docx']){
      await page.locator('.main>header [data-action="wh-open"]').click();
      assert.equal(await page.locator('#modal [data-action="fm-export-word"]').count(),0);
      download=page.waitForEvent('download');
      await page.locator('#modal [data-action="ps-export"][data-format="'+format+'"]').click();await download;
      assert.equal(await confirm.count(),0);
      assert.deepEqual(requests.at(-1),{path:'/api/presentation-export',method:'POST',header:'local-ui',projectId:ppt,revision:store.get(ppt).revision,format});
    }
    assert.deepEqual(errors,[]);
    console.log('PASS confirmed Word/PPT/script export UI: direct download, latest saved changes, stale version, pending notes, hub format and POST payload');
  }finally{await browser.close();store.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
