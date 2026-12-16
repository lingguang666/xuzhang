'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'edits-'));
const env={...process.env,XUZHANG_DATA_ROOT:root,XUZHANG_CATALOG_ROOT:root,XUZHANG_WIKI_ROOT:path.join(root,'wiki')};
const projectId='p-34123456789abcde',input=require('../paper-presets').template('paper-research');
const {openStore}=require('../store'),clients=[];
const key=i=>JSON.stringify(['@input','import-'+i+'-0']);
async function connect(name){
 const client=new Client({name,version:'1.0.0'});
 await client.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve(__dirname,'../mcp-server.js')],env,stderr:'pipe'}));
 clients.push(client);
 async function call(name,args){
  const r=await client.callTool({name,arguments:{projectId,...args}});
  const raw=r.content[0].text;
  assert(!r.isError,raw);
  return JSON.parse(raw);
 }
 await call('select_project',{});
 return call;
}
async function main(){
 let db=openStore(root);
 input.内容[0].草稿='第一条原文。';input.内容[1].草稿='第二条原文。';
 db.addProject({id:projectId,name:'接力改文',input});
 const a=await connect('writer-a'),b=await connect('writer-b');
 const edit=(requestId,i,expectedText,text,editBatchId)=>({
  requestId,editBatchId,reason:'核对原位标记',baseRevision:db.get(projectId).revision,
  edits:[{paragraphId:'import-'+i+'-0',expectedText,text}]
 });
 const command=edit('rewrite-part-1',0,'第一条原文。','第一条中间稿。');
 const start=await a('submit_draft',command);
 assert.equal(start.editBatchId,command.requestId);
 assert.deepEqual(await a('submit_draft',command),start);
 const batch=start.editBatchId;
 await b('submit_draft',edit('rewrite-part-2',1,'第二条原文。','第二条新稿。',batch));
 await a('submit_draft',edit('rewrite-part-3',0,'第一条中间稿。','第一条终稿。',batch));
 const r=db.get(projectId);
 assert.deepEqual(r.state.latestManuscriptMarks[key(0)].deletions,[{at:3,text:'原文'}]);
 assert.deepEqual(r.state.latestManuscriptMarks[key(0)].ranges,[[3,5]]);
 assert.equal(r.state.latestManuscriptMarks[key(1)].deletions[0].text,'原文');
 assert.equal(r.state.latestAIEdit.baseRevision,1);
 assert.equal(r.state.latestAIEdit.revision,4);
 r.state.events.unshift({text:'查看记录'});delete r.state.latestAIEdit;delete r.state.latestManuscriptMarks;
 db.save({id:projectId,requestId:'browser-check-1',baseRevision:r.revision,state:r.state});
 db.close();db=openStore(root);
 assert.equal(db.get(projectId).state.latestAIEdit.summary.length,2);
 await b('submit_draft',edit('rewrite-part-4',0,'第一条终稿。','第一条原文。',batch));
 assert.deepEqual(Object.keys(db.get(projectId).state.latestManuscriptMarks),[key(1)]);
 await a('submit_draft',edit('rewrite-new-job',0,'第一条原文。','第一条。'));
 const marks=db.get(projectId).state.latestManuscriptMarks;
 assert.deepEqual(Object.keys(marks),[key(0)]);
 assert.deepEqual(marks[key(0)].deletions,[{at:3,text:'原文'}]);
 assert.deepEqual(marks[key(0)].ranges,[]);
 const split='p-34123456789abcd1';
 db.addProject({id:split,name:'分节',input:require('../paper-presets').template('writing-general')});
 db.mutate(split,1,'old-chapter',{},s=>s.paperWorkflow={version:1,active:'manuscript',history:[],nodes:{
  'I-0':{introManuscript:{draft:'前置背景。符号与旧内容。末句。'}}
 }});
 db.mutate(split,2,'split-chapter',{},s=>s.paperWorkflow.nodes['I-0'].compositionWorkflow={sections:{
  '1.1':{document:{draft:'前置背景。'}},'1.2':{document:{draft:'符号与新内容。'}}
 }});
 const splitMarks=db.get(split).state.latestManuscriptMarks;
 assert.deepEqual(Object.keys(splitMarks),['["I-0","1.2"]']);
 assert.deepEqual(Object.values(splitMarks)[0].deletions,[{at:3,text:'旧'},{at:7,text:'末句。'}]);
 const other='p-134123456789abcd';
 db.addProject({id:other,name:'独立编程项目',input:require('../paper-presets').template('software-board')});
 db.mutate(other,1,'software-only',{},s=>s.blueprint.nodes[0].title='设计');
 assert.equal(db.get(other).state.latestAIEdit,undefined);
 db.close();
 console.log('PASS two independent MCP clients, batch replay, clean reversal, metadata, restart, new task and software exclusion');
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{for(const c of clients)await c.close();});
