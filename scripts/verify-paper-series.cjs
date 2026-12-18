'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
async function verify(){
 const temp=fs.mkdtempDisposableSync(path.join(os.tmpdir(),'paper-series-'));
 const projectId='p-2323232323232323',root=path.join(temp.path,projectId);
 fs.mkdirSync(root);
 process.env.XUZHANG_DATA_ROOT=process.env.XUZHANG_CATALOG_ROOT=process.env.XUZHANG_WIKI_ROOT=temp.path;
 delete process.env.XUZHANG_MCP_PROFILE;
 const store=require('../store').openStore(temp.path,{skipLegacyImport:true}),read=()=>store.get(projectId);
 const input=require('../paper-presets').template('paper-research');
 const clients=[];
 let seq=0;
 async function connect(){
  const c=new Client({name:'series',version:'1'});clients.push(c);
  await c.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve(__dirname,'../mcp-server.js')],env:process.env,stderr:'inherit'}));
  async function call(name,args={},bad=false){
   const r=await c.callTool({name,arguments:{projectId,...args}});
   assert.equal(!!r.isError,bad,name+': '+r.content[0].text.slice(0,400));
   return JSON.parse(r.content[0].text);
  }
  await call('select_project');
  return call;
 }
 function add(id,data){
  const name=id+'.csv',file=path.join(root,name),bytes=Buffer.from('time,A,B\n'+data.map(row=>row.join(',')).join('\n'));
  fs.writeFileSync(file,bytes);
  store.addAsset({project:projectId,id,path:file,name,part:'',category:'数据',sha256:crypto.createHash('sha256').update(bytes).digest('hex'),size:bytes.length});
  return file;
 }
 try{
  store.addProject({id:projectId,name:'试算验收',root,input});
  const data=[0,4,4,5,6,6,7,8].map((v,i)=>[i,v,[0,2,3,5,6,7,8,8][i]]);
  const first=add('a-1111111111111111',data);
  const analysis={title:'负荷对照',originName:'记录开始',start:0,end:8,interval:1,threshold:6,unit:'u',split:4,
   sources:[2,3].map((valueColumn,i)=>({assetId:'a-1111111111111111',label:'曲线'+i,caseId:'组'+i,timeColumn:1,valueColumn,conditions:{A:String(i),B:'固定'},event:9}))};
  const call=await connect(),get=(args,bad=false)=>call('read_argument_draft',{view:'analysis',...args},bad);
  const write=(name,args,bad=false)=>call(name,{baseRevision:read().revision,requestId:'series-test-'+(++seq),reason:'验收',...args},bad);
  const before=read(),{run}=await get({analysis});
  const spatial=structuredClone(analysis);
  spatial.sources.forEach((s,i)=>{s.weight=i+1;s.caseId='同场'});
  const measured=(await get({analysis:spatial})).run.result;
  assert(measured.comparisons[0].scope.includes('同场'));
  assert.equal(measured.spatial[0].mean,(measured.series[0].mean+measured.series[1].mean*2)/3);
  assert.deepEqual(read(),before);
  assert.deepEqual(run.result.series.map(x=>x.duration),[4,4]);
  assert(run.result.series.every(x=>x.peakVsEvent.includes('早于')));
  assert(run.result.comparisons[0].reversal);
  assert.deepEqual(run.result.comparisons[0].changed,['A']);
  const auto=(await get({analysis:{...analysis,threshold:undefined}})).run;
  assert(auto.result.exploratory&&auto.result.comparisons[0].reversal);
  assert.equal(auto.result.threshold,5.5);
  await get({analysis:{...analysis,split:7.5}},true);
  const changed=structuredClone(analysis);changed.threshold=8;
  assert.deepEqual((await get({analysis:changed})).run.result.series.map(x=>x.longest),[1,2]);
  assert.deepEqual((await get({analysis:{...analysis,threshold:4}})).run.result.series.map(x=>x.duration),[7,5]);
  await write('save_argument_draft',{analysis,expectedRunId:'wrong'},true);
  assert.deepEqual(before,read());
  const save={analysis:run.recipe,expectedRunId:run.id,conclusions:[{id:'A1',claim:'累计时间排序改变',runId:run.id,status:'confirmed'},
   {id:'B1',claim:'需区分目标',dependsOn:['A1'],evidence:'对照',status:'confirmed'}],requestId:'unique-save-1',baseRevision:before.revision};
  const response=await write('save_argument_draft',save);
  assert.deepEqual(await write('save_argument_draft',save),response);
  assert.equal(read().state.paperRuns.length,1);
  const hits=await call('read_task_context',{query:run.id});
  assert(hits.items.some(x=>x.content.runId===run.id));
  const draft='样例的观测结果。';
  store.mutate(projectId,read().revision,'seed-note',{},s=>{
   s.paperWorkflow={version:1,active:'manuscript',nodes:{'I-0':{introManuscript:{draft}}},history:[]};
  });
  const host=(await call('read_ai_comment_targets')).items.find(h=>h.preview===draft);
  const notes=await write('save_ai_comments',{items:[{issueKey:'groups',quote:'样例',target:host.target,problem:'对象缺失',solution:'说明组别',basis:'对照资料',question:'是哪一组？'}]});
  const commentId=notes.items[0].id,reply=read();
  reply.state.overrides[commentId]={replies:['第一条','第二条'].map(text=>({author:'我',text,time:'2026-12-17'}))};
  store.save({id:projectId,baseRevision:reply.revision,state:reply.state,requestId:'two-user-replies'});
  const thread=async c=>(await c('read_comments',{ids:[commentId]})).items[0];
  assert.equal((await thread(call)).basis,'对照资料');
  assert.deepEqual((await thread(call)).replies.map(x=>x.text),['第一条','第二条']);
  await write('reply_comment',{commentId,text:'按两个问题逐项说明。'});
  const {chapters}=await call('read_writing_brief',{view:'outline'});
  await write('save_writing_brief',{design:{chapters:[...chapters,{id:'extra',title:'讨论扩展',task:'说明比较依据'}]}});
  async function plan(nodeId,useRole){
   const {expectedBase}=await call('read_writing_brief',{nodeId});
   const row={purpose:'比较两组',useRole,claim:'存在差异',stop:'说明差异',conclusionIds:'A1',caseIds:'1,2'};
   await write('save_writing_brief',{nodeId,expectedBase,document:{paragraphPlan:JSON.stringify([row])}});
  }
  await plan(chapters[0].id,'主要展开');await plan('extra','主要展开');
  const check=async()=> (await call('read_writing_brief',{view:'audit'})).issues;
  assert((await check()).some(x=>x.kind==='repeat'));
  const repeated=[chapters[0].id,'extra'].map(nodeId=>({nodeId,text:'分组对照发现同一判据下两个组的累计持续时间相同。'}));
  const sentences=()=>require('../final-review').sentences(repeated,read().state);
  assert.equal(sentences().at(-1).code,'repeat');
  await plan('extra','共用对照');assert(!(await check()).some(x=>x.kind==='repeat'));
  assert.equal(sentences().at(-1).code,'');
  const reopen=await connect();
  assert.deepEqual((await thread(reopen)).replies.map(x=>x.author),['我','我','Codex']);
  assert.equal((await reopen('read_argument_draft',{view:'analysis',runId:run.id,replay:true})).match,true);
  const graph=()=>require('../paper-conclusions').graph(read().state);
  assert.equal(graph()[0].uses.length,2);
  data[6][2]=5;add('a-2222222222222222',data);
  const withAsset=(assetId)=>({...analysis,sources:analysis.sources.map(x=>({...x,assetId}))});
  const next=(await get({analysis:withAsset('a-2222222222222222')})).run;
  assert.deepEqual(next.result.series.map(x=>x.duration),[4,3]);
  await write('save_argument_draft',{analysis:next.recipe,expectedRunId:next.id});
  assert(graph().every(x=>x.status==='confirmed'));
  await write('save_argument_draft',{conclusions:[{id:'A1',runId:next.id,status:'confirmed'}]});
  assert(graph()[0].uses.every(u=>u.status==='review'));assert.equal(graph()[1].status,'review');
  assert.equal(read().state.paperRuns.length,2);
  const gap=structuredClone(data);gap[5][1]='';add('a-3333333333333333',gap);
  const broken=(await get({analysis:withAsset('a-3333333333333333')})).run.result;
  assert.equal(broken.series[0].longest,2);assert(broken.comparisons[0].blocked);
  const irregular=structuredClone(data);irregular[2][0]=2.5;add('a-4444444444444444',irregular);
  assert.equal((await get({analysis:withAsset('a-4444444444444444')})).run.result.series[0].duration,undefined);
  await get({analysis:withAsset('foreign')},true);
  fs.appendFileSync(first,'\n8,1,2');
  await get({runId:run.id,replay:true},true);
  assert.equal((await get({runId:run.id})).run.id,run.id);
  console.log('PASS paper analysis: real MCP discovery, 2 Grill rounds, repeated requests, replay, controls, stale dependencies, missing/irregular data');
 }finally{
  for(const client of clients)await client.close();
  store.close();temp.remove();
 }
}
verify().catch(e=>{console.error(e);process.exitCode=1});
