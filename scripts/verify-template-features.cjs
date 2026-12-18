'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {Client} = require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport} = require('@modelcontextprotocol/sdk/client/stdio.js');
const {chromium} = require(process.env.PLAYWRIGHT_PACKAGE || 'playwright');
const presets = require('../paper-presets');
const features = require('../template-features');
const {openStore} = require('../store');

const program = path.resolve(__dirname, '..');
const families = {
  'paper-research':'paper', 'paper-methods':'paper', 'paper-review':'paper',
  'writing-general':'general', presentation:'presentation', 'software-board':'software'
};

async function verify() {
  // A new preset with an existing content type inherits the matching UI and API contract.
  const count = presets.presets.length;
  try {
    for (const base of ['writing-general','presentation','paper-research']) {
      const template = {...presets.get(base), id:'test-'+base};
      presets.presets.push(template);
      const state = {paper:{templateId:template.id}};
      assert.equal(features.family(state),families[base]);
      assert.equal(require('../presentation-workspace').active(state),base==='presentation');
      assert.equal(presets.generalWriting(state),base==='writing-general');
      assert(features.supports(state,'strike'));
      assert(features.supports(state,base==='presentation'?'pptx':'word'));
    }
  } finally {presets.presets.length=count;}
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'template-features-'));
  process.env.XUZHANG_WIKI_ROOT=path.join(root,'wiki');
  const store = openStore(root, {skipLegacyImport:true});
  const ids = {}, fromMcp = {};
  const client = new Client({name:'feature-catalog-test',version:'1'});
  let browser;
  try {
    for (const [index,template] of Object.keys(families).entries()) {
      const id = 'p-' + (index + 16).toString(16).padStart(16,'0');
      ids[template] = id;
      store.addProject({id, name:'核对 ' + template, root, input:presets.template(template)});
    }
    const evidencePath=path.join(root,'evidence.md');
    fs.writeFileSync(evidencePath,'A distinct searchable evidence phrase.');
    const evidenceId='a-1234567890abcdef';
    store.addAsset({id:evidenceId,project:ids['paper-research'],name:'evidence.md',category:'参考',path:evidencePath,sha256:require('node:crypto').createHash('sha256').update(fs.readFileSync(evidencePath)).digest('hex')});
    await client.connect(new StdioClientTransport({command:process.execPath,args:[path.join(program,'mcp-server.js')],
      env:{...process.env,XUZHANG_DATA_ROOT:root,XUZHANG_CATALOG_ROOT:root},stderr:'ignore'}));
    const call = async (name,args={}) => {
      const result = await client.callTool({name,arguments:args});
      assert(!result.isError,result.content[0].text);
      return JSON.parse(result.content[0].text);
    };
    let nextCursor;
    const registered = [];
    do {
      const page = await client.listTools(nextCursor ? {cursor:nextCursor} : {});
      registered.push(...page.tools.map(tool=>tool.name));
      nextCursor = page.nextCursor;
    } while(nextCursor);
    const interfaces = await call('read_template_capabilities',{view:'interfaces'});
    assert.deepEqual(interfaces.tools,registered.sort());
    assert.equal(interfaces.toolCount,registered.length);
    assert(!registered.some(name=>name.includes('drama')||['read_paper_capabilities','read_writing_sources','read_writing_packet','read_chapter_composition','list_results_history','read_results_history','read_thought_map_history','read_research_judgment_history'].includes(name)));
    assert.equal((await call('read_project',{mode:'list'})).length>=6,true);
    const expanded=await call('read_template_capabilities',{view:'interfaces',groups:['all']});
    assert.equal(expanded.toolCount,expanded.totalToolCount);
    assert(expanded.toolCount>interfaces.toolCount);
    assert(!expanded.tools.some(name=>['list_projects','get_current_project','list_comments','list_assets','search_assets','read_asset_text','read_text_colors','set_text_colors','read_text_strikes','set_text_strikes','save_chapter_check_receipt'].includes(name)));
    await call('read_template_capabilities',{view:'interfaces',groups:[]});
    const matrix = await call('read_template_capabilities',{view:'matrix'});
    assert.equal(matrix.toolCount,interfaces.toolCount);
    assert.deepEqual(matrix.features,features.rows);
    assert.equal(matrix.featureCount,new Set(matrix.features.map(row=>row.id)).size);
    assert.equal(matrix.featureCount,matrix.features.length);
    assert.equal(matrix.templateCount,presets.presets.length);
    assert.deepEqual(Object.fromEntries(matrix.templates.map(t=>[t.id,t.family])),families);
    const summary = await call('read_template_capabilities');
    const defaultCounts={unselected:interfaces.toolCount,total:expanded.toolCount};
    assert.equal(summary.featureCount,matrix.featureCount);
    assert.equal(summary.templateCount,matrix.templateCount);
    for (const [template,family] of Object.entries(families)) {
      const projectId = ids[template];
      await call('select_project',{projectId});
      const entry = await call('read_project',{projectId});
      assert.equal((await call('read_project',{mode:'current'})).projectId,projectId);
      assert(Array.isArray((await call('read_comments',{projectId,mode:'list'})).items));
      assert(Array.isArray((await call('read_assets',{projectId,mode:'list'})).assets));
      const visible=(await call('read_template_capabilities',{view:'interfaces'})).tools;
      assert.equal(visible.includes('read_presentation'),family==='presentation');
      assert.equal(visible.includes('read_requirement'),family==='software');
      assert(!visible.includes('record_skill_feedback'));
      defaultCounts[family]=visible.length;
      if(template==='paper-research'){
        await call('read_template_capabilities',{view:'interfaces',groups:['maintenance']});
        await call('index_asset',{projectId,assetId:evidenceId});
        const found=await call('read_assets',{projectId,mode:'search',query:'searchable evidence'});
        const chunkId=found.results[0].chunkId;
        assert(chunkId);
        assert(JSON.stringify(await call('read_assets',{projectId,mode:'text',chunkId})).includes('distinct searchable evidence'));
        const nodeId='I-0';
        const checks=await call('read_chapter_checks',{projectId,nodeId});
        const saved=await call('save_chapter_checks',{projectId,nodeId,mode:'checks',baseRevision:checks.revision,requestId:'fixture-chapter-checks',reason:'test',expectedBase:checks.expectedBase,entries:[]});
        const workflow=await call('read_chapter_workflow',{projectId,nodeId,trigger:'compose'});
        assert.equal(workflow.revision,saved.revision);
        const receipt=await call('save_chapter_checks',{projectId,nodeId,mode:'receipt',baseRevision:workflow.revision,requestId:'fixture-chapter-receipt',reason:'test',sourceVersion:workflow.sourceVersion,conversationRef:'fixture'});
        assert.equal(receipt.revision,saved.revision+1);
      }
      await call('read_template_capabilities',{view:'interfaces',groups:['learning']});
      assert.equal(entry.deliveryPolicy,features.policy);
      assert.deepEqual(entry.templateFeatures,{family,readWith:'read_template_capabilities'});
      const current = await call('read_template_capabilities',{projectId});
      fromMcp[template] = current;
      await call('record_skill_feedback',{projectId,requestId:'ui-record-'+projectId,text:'保留本模板的交付要求。'});
      const applicable = matrix.features.filter(row=>row.supported.includes(family));
      assert.equal(current.family,family);
      assert.equal(current.policy,features.policy);
      assert.equal(current.count,applicable.length);
      assert.deepEqual(current.features.map(row=>row.id),applicable.map(row=>row.id));
      const has = id => current.features.some(row=>row.id===id);
      for(const id of ['projects','storage','history','assets'])assert(has(id),template + ' ' + id);
      assert.equal(has('annotate'),family!=='software');
      assert.equal(has('analysis'),['general','paper','presentation'].includes(family));
      assert.equal(has('word'),['paper','general'].includes(family));
      assert.equal(has('pptx'),family==='presentation');
    }

    browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH ||
      undefined});
    const page = await browser.newPage({viewport:{width:1150,height:760}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('https://template-features.test/**',async route=>{
      const url = new URL(route.request().url()), p = url.pathname;
      if (['/','/app.js','/style.css'].includes(p)) return route.fulfill({
        contentType:p==='/'?'text/html':p.endsWith('.js')?'text/javascript':'text/css',
        body:fs.readFileSync(path.join(program,p==='/'?'index.html':p.slice(1)))
      });
      let data={};
      if(p==='/api/state')data=route.request().method()==='POST'?store.save(route.request().postDataJSON()):{projects:store.list(),database:store.dbPath};
      else if(p==='/api/software')data=store.get(url.searchParams.get('project'));
      else if(p==='/api/comment-learning'&&route.request().method()==='POST')data=require('../wikiskill-workstation').importFeedback(store,route.request().postDataJSON());
      else if(p==='/api/comment-learning')data=require('../comment-learning-service').read(store,{projectId:url.searchParams.get('project'),topic:url.searchParams.get('topic'),view:url.searchParams.get('view')||'status',history:url.searchParams.has('history'),offset:Number(url.searchParams.get('offset')||0)});
      else if(p==='/api/migrate')data={preserved:[],recovered:[]};
      else if(p==='/api/versions')data={projects:store.list().map(r=>({id:r.id,revision:r.revision}))};
      else if(p==='/api/projects')data=store.projects();
      else if(p==='/api/connection')data={clients:[]};
      else if(['/api/assets','/api/asset-index','/api/project-directories'].includes(p))data=[];
      return route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
    });
    async function checkDialog(current) {
      const button=page.getByRole('button',{name:'模板功能',exact:true});
      await button.click();
      const dialog=page.getByRole('dialog');
      assert(await dialog.isVisible());
      assert((await dialog.innerText()).includes(current.policy));
      assert.equal(await dialog.locator('h3').innerText(),current.label + ' · ' + current.count + ' 项');
      const listed=await dialog.locator('dl dt').allTextContents();
      assert.deepEqual(listed.sort(),current.features.map(row=>row.name).sort());
      const overview=dialog.locator('details').filter({has:page.locator('.tf-table')});
      await overview.locator('summary').click();
      const rows=await overview.locator('tbody tr').evaluateAll(elements=>elements.map(tr=>
        [...tr.cells].map(cell=>cell.textContent)));
      const expected=matrix.features.map(row=>[row.name,...Object.keys(matrix.families).map(key=>
        row.supported.includes(key)?'可用':row.extend.includes(key)?'可扩展':'—')]);
      assert.deepEqual(rows,expected);
      await dialog.getByRole('button',{name:'批注学习记录',exact:true}).click();
      await dialog.getByRole('heading',{name:'批注学习记录',exact:true}).waitFor();
      await dialog.getByText('导入批注',{exact:true}).click();
      const isCrossTemplate=current.family==='software';
      const target=dialog.getByLabel('目标模板');
      assert.equal(presets.presetFamily(await target.inputValue()),current.family);
      if(isCrossTemplate){
        await target.selectOption('paper-research');
        assert.equal(await dialog.locator('#learning-skill option').count(),3);
        await dialog.getByLabel('目标技能').selectOption('manuscript-final-review');
      }
      await dialog.locator('#learning-title').fill('验收反馈');
      await dialog.locator('#learning-source').fill('样稿第 2 页');
      await dialog.locator('#learning-text').fill('保留原话。');
      const skillLabel=await dialog.locator('#learning-skill option:checked').textContent();
      await dialog.getByRole('button',{name:'保存为原始反馈'}).click();
      await dialog.getByRole('button',{name:'验收反馈 · '+skillLabel+' · 1 条',exact:true}).click();
      await dialog.getByText('样稿第 2 页',{exact:true}).click();
      await dialog.getByText('保留原话。',{exact:true}).waitFor();
      if(isCrossTemplate){
        await call('select_project',{projectId:ids['software-board']});
        await call('read_template_capabilities',{view:'interfaces',groups:['learning']});
        const report=await call('read_skill_learning',{projectId:ids['software-board']});
        assert(report.topics.some(t=>t.family==='paper'&&t.skill==='manuscript-final-review'));
      }
      await dialog.getByRole('button',{name:'全部记录'}).click();
      const example=dialog.locator('#learning-cases summary').filter({hasText:'明确记录'});
      await example.click();
      await dialog.getByText('保留本模板的交付要求。',{exact:true}).waitFor();
      assert.equal(await page.locator('#learning-notice,[data-action="learning-start"]').count(),0);
      await dialog.getByRole('button',{name:'关闭',exact:true}).click();
    }
    for(const template of ['paper-research','paper-methods','paper-review','software-board','presentation','writing-general']){
      await page.goto('https://template-features.test/?project='+ids[template]+'&chapter=I-0');
      await page.waitForFunction(name=>document.querySelector('.project h3')?.textContent===name &&
        !document.querySelector('#app').inert,'核对 '+template);
      const roles=await page.locator('[data-pw-toggle]').evaluateAll(els=>els.map(el=>el.dataset.pwToggle).filter(x=>['mine','mentor','ai'].includes(x)));
      // The software design board has no manuscript or annotation toolbar.
      if(template==='software-board'){
        assert.equal(await page.locator('[data-action=design-view]').count(),3);
        assert.equal(await page.locator('.wl-comment-tools').count(),0);
        assert.deepEqual(roles,[],template);
      }else{
        assert.deepEqual(roles,template.startsWith('paper-')?['mine','mentor','ai']:['mine','ai'],template);
      }
      await checkDialog(fromMcp[template]);
    }
    const projectId=ids['writing-general'];
    await call('select_project',{projectId});
    await page.locator('.main>header [data-action="wh-open"]').click();await page.locator('#modal [data-action="ps-mode"]').click();
    await page.locator('[data-action="ps-add"]').waitFor();
    const switched=await call('read_template_capabilities',{projectId});
    assert.equal(switched.family,'presentation');
    assert.deepEqual(switched.features,fromMcp.presentation.features);
    await checkDialog(switched);
    await page.locator('.main>header [data-action="wh-open"]').click();await page.locator('#modal [data-action="ps-mode"]').click();
    await page.locator('[data-wl-brief="recognition"]').waitFor();
    const restored=await call('read_template_capabilities',{projectId});
    assert.deepEqual(restored.features,fromMcp['writing-general'].features);
    await checkDialog(restored);
    assert.deepEqual(errors,[]);
    console.log('Tool counts',defaultCounts);
    console.log('PASS template catalog: '+matrix.templateCount+' templates, '+matrix.featureCount+
      ' feature groups, '+interfaces.toolCount+' discovered MCP tools, per-project export policy, browser matrix and PPT round trip');
  } finally {
    if(browser)await browser.close();
    await client.close();
    store.close();
  }
}
verify().catch(error=>{console.error(error);process.exitCode=1});
