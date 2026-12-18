'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {Client} = require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport} = require('@modelcontextprotocol/sdk/client/stdio.js');
const {openStore} = require('../store');
const {template} = require('../paper-presets');
const Full = require('../full-manuscript');
const Preview = require('../manuscript-preview');

const root = fs.mkdtempSync(path.join(os.tmpdir(),'xuzhang-local-delivery-'));
const id = 'p-1919191919191919', other = 'p-1919191919191920';
const target = {source:'local',nodeId:'I-0',sectionId:'chapter'};
const location = {nodeId:target.nodeId,sectionId:target.sectionId};
const first = 'sha256:' + '1'.repeat(64);
const approval = {
 projectId:id,
 analysis:{version:first,ref:'作者回复1',quote:'接受第一轮'},
 writing:{version:'sha256:' + '2'.repeat(64),basedOn:first,ref:'作者回复2',quote:'接受第二轮'}
};
const draft = '本文比较了**两组**样本的变化。';
const revised = '本文比较了**两组**样本在相同条件下的变化。';
let store, client;
async function connect(projectId) {
 client = new Client({name:'local-delivery-test',version:'1'});
 await client.connect(new StdioClientTransport({
  command:process.execPath,args:[path.join(__dirname,'../mcp-server.js')],
  env:{...process.env,XUZHANG_DATA_ROOT:root,XUZHANG_CATALOG_ROOT:root},stderr:'pipe'
 }));
 const initialTools=await client.listTools();
 for(const name of ['read_section_manuscript','save_section_manuscript','read_final_review']){
  assert.ok(initialTools.tools.some(tool=>tool.name===name),'连接时缺少 '+name);
 }
 await call('select_project',{projectId});
 const {tools} = await client.listTools();
 for (const name of ['read_section_manuscript','save_section_manuscript']) {
  assert.ok(tools.some(tool => tool.name===name && tool.inputSchema.properties.source),name+' 缺少本地来源入口');
 }
}
async function call(name,args,expectError=false) {
 const result = await client.callTool({name,arguments:{projectId:id,...args}});
 assert.equal(!!result.isError,expectError,name+' '+JSON.stringify(result));
 if (!expectError) return JSON.parse(result.content[0].text);
}
function saveArgs(base,requestId,document={draft,approval}) {
 return {...target,baseRevision:base.revision,expectedBase:base.expectedBase,requestId,
  reason:'按作者验收的两轮本地成果交付正式稿',userConfirmation:'同意把本次正文写入工作站',
  conversationRef:'作者授权-'+requestId,document:JSON.stringify(document)};
}
async function verifyPreview(text) {
 const state = store.get(id).state;
 const rows = Full.entries(state).flatMap(chapter=>chapter.rows);
 assert.deepEqual(rows.map(({nodeId,sectionId,text})=>({nodeId,sectionId,text})),[{...location,text}]);
 const manuscript = await call('read_manuscript_section',location);
 assert.equal(manuscript.text,text);
 const review = await call('read_final_review',location);
 assert.equal(review.text,Preview.visibleText(text));
 assert.ok(review.complete);
 const checklist=await call('read_final_review',{includeSkill:true});
 assert.deepEqual(checklist.localReports,[{analysis:first,writing:approval.writing.version,sections:[location]}]);
 assert.ok(!JSON.stringify(checklist).includes(approval.writing.quote));
 return review.expectedVersion;
}
async function run() {
 store = openStore(root);
 store.addProject({id,name:'本地正式稿验证',input:{...template('paper-research'),workflowMode:'guided'}});
 store.addProject({id:other,name:'通用写作验证',input:template('writing-general')});
 await connect(id);
 const initial = store.get(id);
 const blank = await call('read_section_manuscript',target);
 assert.equal(blank.draft,'');
 assert.equal(blank.revision,initial.revision);
 assert.ok(blank.expectedBase);
 const invalid = [
  ['missing-approval',{draft}],
  ['missing-analysis',{draft,approval:{...approval,analysis:undefined}}],
  ['missing-writing',{draft,approval:{...approval,writing:undefined}}],
  ['unapproved-analysis',{draft,approval:{...approval,analysis:{...approval.analysis,quote:' '}}}],
  ['copied-report',{draft,approval,argumentDraft:'第一轮完整论证报告'}],
  ['copied-plan',{draft,approval:{...approval,writing:{...approval.writing,report:'第二轮完整写作方案'}}}],
  ['wrong-project',{draft,approval:{...approval,projectId:other}}],
  ['stale-analysis',{draft,approval:{...approval,writing:{...approval.writing,basedOn:'sha256:'+'3'.repeat(64)}}}],
  ['reused-version',{draft,approval:{...approval,writing:{...approval.writing,version:first}}}],
  ['reused-confirmation',{draft,approval:{...approval,analysis:{...approval.analysis,ref:approval.writing.ref}}}],
  ['foreign-image',{draft:draft+'\n\n![跨项目图](/api/file?project='+other+'&id=foreign)',approval}],
  ['missing-image',{draft:draft+'\n\n![缺失图](/api/file?project='+id+'&id=missing)',approval}]
 ];
 for (const [name,document] of invalid) {
  await call('save_section_manuscript',saveArgs(blank,'local-'+name,document),true);
  assert.deepEqual(store.get(id),initial,name+' 不应修改任何记录');
 }
 const write = saveArgs(blank,'local-first-delivery');
 const saved = await call('save_section_manuscript',write);
 assert.equal(saved.revision,blank.revision+1);
 assert.equal((await call('save_section_manuscript',write)).revision,saved.revision);
 const reviewVersion = await verifyPreview(draft);

 // Reopen both the database and the MCP connection without any in-memory handoff.
 await client.close();
 store.close();
 store = openStore(root);
 await connect(id);
 const current = await call('read_section_manuscript',target);
 assert.equal(current.revision,saved.revision);
 assert.equal(current.draft,draft);
 assert.deepEqual(current.previousVersions,{analysis:approval.analysis.version,writing:approval.writing.version});
 assert.notEqual(current.expectedBase,blank.expectedBase);
 assert.equal(await verifyPreview(draft),reviewVersion);
 const edit = saveArgs(current,'local-revise-manuscript',{draft:revised,approval});
 await call('save_section_manuscript',{...edit,requestId:'local-stale-text',expectedBase:blank.expectedBase},true);
 assert.equal(store.get(id).revision,current.revision);
 await call('save_section_manuscript',edit);
 assert.notEqual(await verifyPreview(revised),reviewVersion);
 assert.equal((await call('read_section_manuscript',target)).draft,revised);
 const state = store.get(id).state;
 assert.deepEqual(state.project,initial.state.project);
 assert.deepEqual(state.blueprint,initial.state.blueprint);
 assert.deepEqual(Object.keys(state.paperWorkflow.nodes),[target.nodeId]);
 const node = state.paperWorkflow.nodes[target.nodeId];
 assert.equal(node.localDeliveries.length,1);
 const [record] = node.localDeliveries;
 assert.deepEqual(record.analysis,approval.analysis);
 assert.deepEqual(record.writing,approval.writing);
 assert.equal(record.ref,edit.conversationRef);
 assert.equal(record.quote,edit.userConfirmation);
 for (const key of ['argumentDraft','explanationDraft','writingBrief','resultsSections']) {
  assert.equal(node[key],undefined,'不应复制站内报告 '+key);
 }
 assert.ok(!node.compositionWorkflow?.plan?.blocks?.length);
 assert.equal((await call('read_section_manuscript',{...target,nodeId:'I-1'})).draft,'');

 await call('select_project',{projectId:other});
 const general = store.get(other);
 await call('read_section_manuscript',{...target,projectId:other},true);
 const generalWrite = saveArgs(blank,'local-general-project',{draft,approval:{...approval,projectId:other}});
 await call('save_section_manuscript',{...generalWrite,projectId:other,baseRevision:general.revision},true);
 assert.deepEqual(store.get(other),general);
 console.log('PASS local delivery: two approvals, scope, stale writes, preview, reopen, revision, final review');
}
run().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{
 await client?.close();
 store?.close();
});
