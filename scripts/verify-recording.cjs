'use strict';
// Isolated stdio round trip. Use fake data and check storage independently of the MCP response.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'recording-'));
const store=require('../store').openStore(root,{skipLegacyImport:true});
const id='p-1111111111111111';
const c=new Client({name:'recording-test',version:'1'});
async function call(name,args,fail=false){
 const result=await c.callTool({name,arguments:args});
 assert.equal(!!result.isError,fail,result.content[0].text);
 if(!fail)return JSON.parse(result.content[0].text);
}
async function run(){
 store.addProject({id,name:'Test',input:require('../paper-presets').template('paper-research')});
 await c.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve(__dirname,'../mcp-server.js')],
  env:{...process.env,XUZHANG_MCP_PROFILE:'notes',XUZHANG_DATA_ROOT:root,XUZHANG_CATALOG_ROOT:root,XUZHANG_WIKI_ROOT:path.join(root,'wiki')},stderr:'ignore'}));
 const list=async()=> (await c.listTools()).tools.map(t=>t.name);
 const menu=await list();
 assert(menu.length<=8&&menu.includes('submit_discussion')&&!menu.includes('read_chapter_workflow'));
 const selected=await call('select_project',{projectId:id});
 assert.equal(selected.revision,1);
 const base={projectId:id,reason:'test',summary:'test summary',title:'Note',requestId:'record-first',baseRevision:1};
 await call('submit_discussion',{...base,noteOnly:true});
 let last=()=>store.get(id).state.discussions.at(-1);
 assert.deepEqual(last().openQuestions,[]);
 const full={...base,goal:'Discuss',requestId:'record-full',baseRevision:2,nextSteps:['One','Two'],openQuestions:['Pending']};
 await call('submit_discussion',full,true);
 await call('submit_discussion',{...base,requestId:'bad-operation',baseRevision:2,noteOnly:true,operations:[{operation:'submit_draft'}]},true);
 await call('read_template_capabilities',{view:'interfaces',groups:['writing']});
 await call('submit_discussion',full);
 await call('read_template_capabilities',{view:'interfaces',groups:[]});
 const note={...base,requestId:'record-note',baseRevision:3,noteOnly:true};
 const receipt=await call('submit_discussion',note);
 assert.equal(receipt.revision,4);
 assert(!JSON.stringify(receipt).includes('Pending'));
 assert.deepEqual(last().nextSteps,full.nextSteps);assert.deepEqual(last().openQuestions,full.openQuestions);
 assert.equal(last().status,'submitted');assert.deepEqual(last().operations,[]);
 assert.equal((await call('submit_discussion',note)).revision,4);
 await call('submit_discussion',{...note,requestId:'conflict-note'},true);
 await call('submit_discussion',{...note,baseRevision:4,requestId:'replace-plan',nextSteps:[]},true);
 await call('submit_discussion',{...note,baseRevision:4,requestId:'missing-plan',noteOnly:false},true);
 assert.equal(store.get(id).revision,4);
 assert.equal((await call('read_project',{mode:'current'})).revision,4);
 await call('read_template_capabilities',{view:'interfaces',groups:['writing']});
 assert((await list()).includes('read_chapter_workflow'));
 const notes=await call('read_task_context',{projectId:id,query:'test summary'});
 assert.equal(notes.total,3);assert.equal(notes.items[0].content.discussionId,last().id);
 assert(notes.items.every(row=>row.kind==='discussion'&&row.content.status==='submitted'));
 assert(!JSON.stringify(notes).includes('Pending'));
 await call('read_template_capabilities',{view:'interfaces',groups:[]});
 assert.deepEqual(await list(),menu);
 console.log('PASS note-only, pending tasks, full submissions, retries, conflicts, opt-in tool menu');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await c.close();store.close()});
