'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {Client} = require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport} = require('@modelcontextprotocol/sdk/client/stdio.js');
const {chromium} = require(process.env.PLAYWRIGHT_PACKAGE || 'playwright');
const Materials = require('../material-records');
const ArgumentDraft = require('../argument-draft');
const Presets = require('../paper-presets');
const program = path.join(__dirname, '..');

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'general-analysis-'));
  const store = require('../store').openStore(root, {skipLegacyImport:true});
  const projectId = 'p-1234987600000011', paperId = 'p-1234987600000012', nodeId = 'I-0';
  const curve = 'm-curve-001', log = 'm-notes-001';
  store.addProject({id:projectId, name:'通用资料分析测试', root, input:Presets.template('writing-general')});
  store.addProject({id:paperId, name:'论文对照', root, input:Presets.template('paper-research')});
  const legacy = {...ArgumentDraft.empty(), goal:'旧稿中的独立目标'};
  store.mutate(projectId, 1, 'analysis-fixture', {}, s => {
    s.paperWorkflow ||= {version:1, active:'argument', nodes:{}, history:[]};
    s.paperWorkflow.nodes[nodeId] = {explanationDraft:structuredClone(legacy)};
    for (const [id,title,description] of [[curve,'温度曲线','第4分钟开始回落'],[log,'操作记录','第6分钟开启冷却']]) {
      Materials.save(s, [], {...Materials.empty(id), title, description, uses:[{nodeId,purpose:'',relation:''}]}, '');
    }
  });
  store.mutate(paperId,1,'paper-materials-fixture',{},s=>{
    for(const [id,title] of [[curve,'曲线'],[log,'日志']]) Materials.save(s,[],{...Materials.empty(id),title,uses:[{nodeId,purpose:'说明现象',relation:''}]},'');
  });
  const baseline = structuredClone(store.get(projectId).state);
  const client = new Client({name:'general-analysis-test', version:'1'});
  let browser;
  try {
    await client.connect(new StdioClientTransport({command:process.execPath,args:[path.join(program,'mcp-server.js')],
      env:{...process.env,XUZHANG_DATA_ROOT:root,XUZHANG_CATALOG_ROOT:root},stderr:'ignore'}));
    const request = (name, args) => client.callTool({name, arguments:{projectId,...args}});
    const call = async (name, args={}) => {
      const result = await request(name,args);
      assert(!result.isError, result.content[0].text);
      return JSON.parse(result.content[0].text);
    };
    await call('select_project');
    assert((await call('read_project')).functions.includes('资料分析'));
    const opening = await call('read_chapter_workflow',{nodeId});
    assert.equal(opening.mode,'material-analysis');
    assert.equal(opening.analysis.saveWith,'save_material_analysis');
    assert.match(opening.suggestion,/用户/);
    assert.equal((await call('read_material_analysis',{nodeId})).total,0);
    assert.deepEqual(store.get(projectId).state,baseline);
    const reference = async (id,locator,observation) => ({materialId:id,locator,observation,
      version:(await call('read_materials',{materialId:id})).expectedBase});
    const curveRef = await reference(curve,'曲线第4分钟','测点温度在第4分钟开始下降');
    const logRef = await reference(log,'第6分钟的操作','记录显示第6分钟开始冷却');
    const write = (findingId,fields) => ({
      nodeId,findingId,baseRevision:store.get(projectId).revision,expectedVersion:'',
      reason:'保存讨论中采用的判断',requestId:crypto.randomUUID(),...fields
    });
    const single = write('turn-point',{finding:'测点温度出现回落',reasonText:'相邻读数连续降低',evidence:[curveRef]});
    const saved = await call('save_material_analysis',single);
    assert.deepEqual(await call('save_material_analysis',single),saved);
    const joint = write('timing',{finding:'温度回落与干预的先后值得区分',reasonText:'两类记录给出不同事件的时刻',evidence:[curveRef,logRef]});
    await call('save_material_analysis',joint);
    const detail = await call('read_material_analysis',{nodeId,findingId:'timing'});
    assert(detail.item.evidence.every(ref=>ref.status==='current'));
    const corrected = '温度在开启冷却前已经开始回落';
    const revision = write('timing',{expectedVersion:detail.expectedVersion,finding:corrected,
      reasonText:'两个记录共用计时起点，回落早于操作两分钟',evidence:detail.item.evidence});
    await call('save_material_analysis',revision);
    assert((await request('save_material_analysis',{...revision,requestId:crypto.randomUUID(),baseRevision:store.get(projectId).revision})).isError);
    const bad = {...logRef,materialId:'m-missing-001'};
    assert((await request('save_material_analysis',write('bad',{finding:'缺来源',reasonText:'无法核对',evidence:[bad]}))).isError);
    const brief = await call('read_writing_brief',{nodeId});
    assert.equal(brief.analysis.count,2);
    const writing = await call('read_task_context',{writing:'sources',nodeId});
    assert(writing.sources.some(s=>s.key==='analysis.timing' && s.title.includes(corrected)));
    assert(!JSON.stringify(writing.sources).includes(curveRef.observation));
    const list = await call('read_material_analysis',{nodeId});
    assert.equal(list.total,2);
    assert(!JSON.stringify(list).includes(logRef.observation));
    assert.equal((await call('read_material_analysis',{nodeId,knownVersion:list.readVersion})).unchanged,true);
    assert.equal((await call('read_material_analysis',{nodeId:'I-1'})).total,0);
    assert.deepEqual(store.get(projectId).state.paperWorkflow.nodes[nodeId].explanationDraft,legacy);
    assert.deepEqual(store.get(projectId).state.project,baseline.project);
    await call('select_project',{projectId:paperId});
    assert.equal((await call('read_material_analysis',{projectId:paperId,nodeId})).total,0);
    assert.equal((await call('read_chapter_workflow',{projectId:paperId,nodeId})).draftReadWith,'read_argument_draft');
    const paperEvidence=await Promise.all([curve,log].map(async materialId=>({materialId,locator:'第1行',observation:'对照记录',version:(await call('read_materials',{projectId:paperId,materialId})).expectedBase})));
    await call('save_material_analysis',{...joint,projectId:paperId,requestId:'paper-finding-fixture',baseRevision:store.get(paperId).revision,evidence:paperEvidence});
    const paperSources=await call('read_task_context',{writing:'sources',projectId:paperId,nodeId});
    assert(paperSources.sources.some(item=>item.key==='analysis.timing'));
    assert.equal((await call('read_material_analysis',{projectId:paperId,nodeId,findingId:'timing'})).item.evidence.length,2);
    await call('select_project',{projectId});

    browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH ||
      undefined});
    const page=await browser.newPage({viewport:{width:900,height:720}});
    const errors=[]; page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{
      writeText:async text=>{window.copiedDiscussion=text;}
    }}));
    await page.route('https://general-analysis.test/**',async route=>{
      const p=new URL(route.request().url()).pathname;
      if (['/','/app.js','/style.css'].includes(p)) return route.fulfill({
        contentType:p==='/'?'text/html':p.endsWith('.js')?'text/javascript':'text/css',
        body:fs.readFileSync(path.join(program,p==='/'?'index.html':p.slice(1)))
      });
      let data={};
      if(p==='/api/state')data=route.request().method()==='POST'?store.save(route.request().postDataJSON()):{projects:store.list(),database:store.dbPath};
      else if(p==='/api/migrate')data={preserved:[],recovered:[]};
      else if(p==='/api/projects')data=store.projects();
      else if(p==='/api/versions')data={projects:store.list().map(r=>({id:r.id,revision:r.revision}))};
      else if(p==='/api/connection')data={clients:[]};
      else if(['/api/assets','/api/asset-index','/api/project-directories'].includes(p))data=[];
      return route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
    });
    const tab=page.locator('[data-action="wl-tab"][data-tab="draft"]');
    await page.goto('https://general-analysis.test/?project='+projectId+'&chapter='+nodeId);
    await page.waitForFunction(()=>document.querySelector('[data-action="wl-tab"]')&&!document.querySelector('#app').inert);
    await tab.click(); assert.equal(await tab.textContent(),'资料分析');
    assert.equal(await page.locator('.ma-finding').count(),2);
    assert.equal(await page.locator('[data-ad-field]').count(),0);
    await page.getByText('选择本轮资料',{exact:true}).click();
    await page.locator('[data-ma-material]').nth(0).check();await page.locator('[data-ma-material]').nth(1).check();
    await page.getByRole('button',{name:'复制讨论提示',exact:true}).click();
    const prompt=await page.evaluate(()=>window.copiedDiscussion);
    for(const value of [projectId,nodeId,curve,log])assert(prompt.includes(value));
    assert(!prompt.includes(curveRef.observation));
    const card=page.locator('.ma-finding').filter({hasText:corrected});
    await card.getByText('查看依据与理由').click();
    assert((await card.innerText()).includes('两个记录共用计时起点'));
    await card.getByRole('button',{name:'操作记录',exact:true}).click();
    assert((await page.locator('#modal').innerText()).includes('第6分钟开启冷却'));
    await page.locator('#modal [data-action="close"]').click();
    await card.locator('[data-finding="timing"]').click();
    assert((await page.evaluate(()=>window.copiedDiscussion)).includes('timing'));
    await page.getByRole('button',{name:'查看原论证草稿'}).click();
    assert((await page.locator('#modal').innerText()).includes(legacy.goal));
    await page.locator('#modal [data-action="close"]').click();
    await page.locator('.pw-controls [data-action="pw-note"]').click();
    await page.locator('#pw-note-target').selectOption({label:corrected});
    await page.locator('#pw-note-text').fill('再核对计时起点');
    await page.locator('#pw-note-form [type="submit"]').click();
    await page.waitForFunction(()=>document.querySelector('#save-status')?.textContent.includes('已保存到 SQLite'));
    const comments = await call('read_comments',{mode:'list',nodeId});
    const comment = comments.items.find(c=>c.summary==='再核对计时起点');
    assert(comment);
    const feedback=await call('read_comments',{ids:[comment.id],context:'quote',replies:'none'});
    assert.equal(feedback.items[0].target.location.findingId,'timing');
    assert(feedback.contexts.some(c=>c.text.includes(corrected)));
    await page.locator('#pw-chapter').selectOption('I-1');
    assert.equal(await page.locator('.ma-finding').count(),0);
    await page.locator('#pw-chapter').selectOption(nodeId);
    await page.reload(); await page.locator('.ma-finding').last().waitFor();
    await page.locator('.main>header [data-action="wh-open"]').click();await page.locator('#modal [data-action="ps-mode"]').click();
    await page.locator('[data-action="ps-add"]').waitFor();await tab.click();
    assert.equal(await tab.textContent(),'论证草稿');
    assert.equal(await page.locator('.ma-view').count(),0);
    assert.equal((await call('read_material_analysis',{nodeId})).total,2);
    await page.locator('[data-action="wl-tab"][data-tab="materials"]').click();
    await page.locator('.ma-chapter-analysis>summary').click();
    assert.equal(await page.locator('.ma-finding').count(),2);
    await page.locator('.main>header [data-action="wh-open"]').click();await page.locator('#modal [data-action="ps-mode"]').click();
    await page.locator('[data-wl-brief="recognition"]').waitFor();await tab.click();
    assert.equal(await page.locator('.ma-finding').count(),2);
    const notes = await call('read_materials',{materialId:log});
    await call('save_material',{baseRevision:notes.revision,requestId:crypto.randomUUID(),reason:'修订资料',
      expectedBase:notes.expectedBase,document:JSON.stringify({...notes.record,description:'更新计时记录'})});
    const stale = await call('read_material_analysis',{nodeId,findingId:'timing'});
    assert.equal(stale.item.evidence.find(ref=>ref.materialId===log).status,'changed');
    assert((await request('save_material_analysis',write('timing',{...revision,requestId:crypto.randomUUID(),
      baseRevision:store.get(projectId).revision,expectedVersion:stale.expectedVersion}))).isError);
    await call('save_material_analysis',write('timing',{expectedVersion:stale.expectedVersion,remove:true}));
    assert.equal((await call('read_material_analysis',{nodeId})).total,1);
    assert.deepEqual(errors,[]);
    console.log('PASS general analysis: discussion routing, single and combined evidence, revision, compact reads, writing sources, real chapter UI, source navigation, legacy access, PPT round trip and withdrawal');
  } finally {
    if(browser)await browser.close();
    await client.close();store.close();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
