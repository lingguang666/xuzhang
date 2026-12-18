'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {Client} = require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport} = require('@modelcontextprotocol/sdk/client/stdio.js');
const root = fs.mkdtempSync(path.join(os.tmpdir(),'final-review-'));
const store = require('../store').openStore(root);
const id='p-1717171717171717';
const client = new Client({name:'final-review-test',version:'1'});
(async()=>{
 try {
  store.addProject({id,name:'合稿检查测试',input:{目标:'测试',内容:[{名称:'引言'},{名称:'方法'}]}});
  const draft='**初稿**。这一组暂时采用旧名。后文使用新名。应急指挥中心（EOC）。';
  store.mutate(id,1,'fixture-review-init',{},s=>s.paperWorkflow={version:1,active:'manuscript',nodes:{'I-0':{introManuscript:{draft}},'I-1':{methodsManuscript:{draft:'暂用旧名。'}}},history:[]});
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.join(__dirname,'../mcp-server.js')],env:{...process.env,XUZHANG_DATA_ROOT:root,XUZHANG_CATALOG_ROOT:root},stderr:'pipe'}));
  async function call(name,args,expectError=false) {
   const r=await client.callTool({name,arguments:{projectId:id,...args}});
   assert.equal(!!r.isError,expectError,JSON.stringify(r));return JSON.parse(r.content[0].text);
  }
  await call('select_project',{});
  const before = await call('read_final_review',{});
  assert.ok(!('reviewChecklist' in before) && !('skill' in before));
  assert.equal((await call('read_final_review',{knownVersion:before.readVersion})).unchanged,true);
  const withSkill = await call('read_final_review',{includeSkill:true});
  assert.match(withSkill.skill,/manuscript-final-review/);
  const checklist=fs.readFileSync(path.join(__dirname,'../skills/manuscript-final-review/references/合稿验收清单.md'),'utf8');
  assert.equal(withSkill.reviewChecklist,checklist);
  for (const part of ['法2','果1','果2','结1','返工编号','作者标记优先','等作者验收']) assert.ok(checklist.includes(part),part);
  assert.notEqual(before.readVersion,withSkill.readVersion);
  const cached=await call('read_final_review',{includeSkill:true,knownVersion:withSkill.readVersion});
  assert.ok(cached.unchanged && !('reviewChecklist' in cached));
  const other=structuredClone(store.get(id));
  other.state.paper={templateId:require('../paper-presets').presets.find(x=>require('../paper-presets').presetFamily(x.id)==='general').id};
  const general=require('../final-review-service').read(other,{projectId:id,includeSkill:true});
  assert.ok(general.skill && !('reviewChecklist' in general));
  assert.deepEqual((await call('read_final_review',{view:'terms',nodeId:'I-0'})).items,[]);
  assert.equal((await call('read_final_review',{view:'termSuggestions'})).total,0);
  await call('read_template_capabilities',{view:'interfaces',groups:['writing']});
  const source=await call('read_terminology_source',{maxChars:1600});
  assert(source.complete);
  assert((await call('read_terminology_source',{maxChars:1600,knownVersion:source.readVersion})).unchanged);
  const block=source.items.find(r=>r.text.includes('应急指挥中心')),phrase='应急指挥中心（EOC）';
  const analysis={baseRevision:source.revision,expectedVersion:source.sourceVersion,requestId:'review-term-semantics',reason:'登记 AI 语义判断',
   concepts:[{preferred:'应急指挥中心',meaning:'参与指挥的机构',reason:'正文用括号给出了同一机构的缩写',names:['应急指挥中心','EOC'].map(name=>({name,scope:'document',evidence:[{blockId:block.blockId,quote:phrase}]}))}]};
  const wroteTerms=await call('save_terminology_analysis',analysis);
  assert.equal((await call('save_terminology_analysis',analysis)).revision,wroteTerms.revision);
  const suggestions=await call('read_final_review',{view:'termSuggestions',nodeId:'I-0'});
  assert(suggestions.items.some(s=>s.terms.join('/')==='应急指挥中心/EOC'));
  assert.equal(suggestions.items[0].evidence[0].quote,phrase);
  assert.equal((await call('read_final_review',{view:'termSuggestions',nodeId:'I-1'})).total,0);
  assert.equal((await call('read_final_review',{view:'termSuggestions',nodeId:'I-0',knownVersion:suggestions.readVersion})).unchanged,true);
  const quote='这一组暂时采用旧名。';
  const part=await call('read_final_review',{nodeId:'I-0',offset:3,chars:quote.length});
  assert.equal(part.text,quote);
  const item={nodeId:'I-0',sectionId:'',start:3,end:3+quote.length,quote,message:'仅供作者核对名称'};
  const save={reason:'保存本轮蓝标',baseRevision:wroteTerms.revision,expectedVersion:before.expectedVersion,requestId:'final-review-save',findings:[item]};
  await call('save_final_review_findings',{...save,requestId:'bad-quote-review',findings:[{...item,start:2}]},true);
  const wrote=await call('save_final_review_findings',save);
  assert.equal(wrote.revision,(await call('save_final_review_findings',save)).revision);
  const page=await call('read_final_review',{view:'semantic'});
  assert.equal(page.total,1);assert.equal(page.items[0].quote,quote);
  assert.equal(store.get(id).state.paperWorkflow.nodes['I-0'].introManuscript.draft,draft);
  assert.equal(store.get(id).state.textColors,undefined);
  const local={...save,scope:{nodeId:'I-1'},baseRevision:wrote.revision,requestId:'analyst-local-save',findings:[
   {nodeId:'I-1',start:0,end:4,quote:'暂用旧名',message:'确认命名'}]};
  const localWrite=await call('save_final_review_findings',local);
  assert.equal((await call('read_final_review',{view:'semantic',limit:1})).nextOffset,1);
  const clear=await call('save_final_review_findings',{...local,baseRevision:localWrite.revision,requestId:'remove-local-only',findings:[]});
  assert.equal((await call('read_final_review',{view:'semantic'})).items[0].nodeId,'I-0');
  store.mutate(id,clear.revision,'fixture-edit-manuscript',{},s=>s.paperWorkflow.nodes['I-0'].introManuscript.draft='新的正文。');
  const edited=await call('read_final_review',{view:'semantic'});assert.equal(edited.total,0);
  await call('save_terminology_analysis',{...analysis,requestId:'stale-analysis-try',baseRevision:edited.revision},true);
  assert.equal((await call('read_final_review',{view:'termSuggestions'})).total,0);
  await call('save_final_review_findings',{...save,baseRevision:edited.revision,requestId:'stale-final-review'},true);
  console.log('PASS MCP final review: compact packet, skill, exact visible offsets, idempotent save, stale detection, clean manuscript');
 } finally {await client.close();store.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
