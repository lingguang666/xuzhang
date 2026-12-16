'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');

async function verify(){
 const temp=fs.mkdtempDisposableSync(path.join(require('node:os').tmpdir(),'grill-sync-'));
 process.env.XUZHANG_DATA_ROOT=process.env.XUZHANG_CATALOG_ROOT=process.env.XUZHANG_WIKI_ROOT=temp.path;
 delete process.env.XUZHANG_MCP_PROFILE;
 const store=require('../store').openStore(temp.path),client=new Client({name:'grill-sync-test',version:'1'});
 const presets=require('../paper-presets'),brief=require('../writing-brief'),draft=require('../argument-draft');
 const projectId='p-0123456789abcdef',otherId='p-fedcba9876543210',get=()=>store.get(projectId);
 const first='save_argument_draft',second='save_writing_brief';
 let seq=0;
 const call=async(name,args,expectError=false)=>{
  const result=await client.callTool({name,arguments:{projectId,...args}});
  assert.equal(!!result.isError,expectError,name+' '+result.content[0].text.slice(0,250));
  return expectError?result.content[0].text:JSON.parse(result.content[0].text);
 };
 const write=async(name,patch,expectError=false)=>{
  const before=get();
  const response=await call(name,{baseRevision:before.revision,requestId:'sync-test-'+(++seq),reason:'同步已确认的讨论',...patch},expectError);
  if(expectError)assert.deepEqual(get(),before,'failed write must be atomic');
  else assert.equal(response.revision,before.revision+1);
  return response;
 };
 try{
  store.addProject({id:projectId,name:'paper',input:presets.template('paper-research')});
  store.addProject({id:otherId,name:'general',input:presets.template('writing-general')});
  const {state,revision}=get(),node=state.blueprint.nodes[0],nodeId=node.id;
  const paragraphPlan=JSON.stringify([{purpose:'段落任务',stop:'已有终点'}]);
  brief.save(state,nodeId,{recognition:'原认识',order:'手工顺序',paragraphPlan},brief.base(state,nodeId));
  state.paperStudio={intro:'原引言方案',report:'已有简报'};
  draft.updateZones(state,nodeId,{whole:{guidance:'手工指导'},chapter:{concerns:'原章节顾虑'}});
  store.save({id:projectId,baseRevision:revision,requestId:'setup-fixture',state});
  store.mutate(projectId,get().revision,'fixture-draft',{},s=>{s.paperWorkflow.nodes[nodeId].introManuscript={draft:'正文保持原样。'}});
  const original=get();
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve(__dirname,'../mcp-server.js')],env:{...process.env},stderr:'inherit'}));
  await call('select_project',{});

  // Whole-paper sync must not invent a chapter draft, history or paragraph plan.
  await write(first,{wholePaper:{research:'第一轮结论'}});
  assert.equal(get().state.paperStudio.report,'已有简报');
  await write(first,{zones:{whole:{content:'正文认识',concerns:'内部待核'}}});
  await write(first,{wholePaper:{report:''}});
  await write(second,{studio:{objective:'第二轮目标'}});
  const saved=get().state;
  assert.deepEqual(saved.paperWorkflow,original.state.paperWorkflow);
  assert.deepEqual(saved.paperStudio,{intro:'原引言方案',report:'',research:'第一轮结论',objective:'第二轮目标'});
  const zones=draft.zones(saved,nodeId);
  assert.deepEqual(zones.whole,{content:'正文认识',guidance:'手工指导',concerns:'内部待核'});
  assert.equal(zones.chapter.concerns,'原章节顾虑');
  assert(!JSON.stringify(draft.forWriting(saved,nodeId)).includes('内部待核'));

  // Chapter patches require both project revision and a matching chapter version.
  const chapter=await call('read_writing_brief',{nodeId});
  const update={nodeId,expectedBase:chapter.expectedBase,document:{recognition:'新认识'}};
  await write(second,update);
  const changed=brief.read(get().state,nodeId);
  assert.equal(changed.order,'手工顺序');
  assert.equal(changed.recognition,'新认识');
  assert.equal(changed.paragraphPlan,paragraphPlan);
  await write(second,{...update,studio:{objective:'不要回填'}},true);
  const expectedBase=brief.base(get().state,nodeId);
  await write(second,{nodeId,expectedBase,document:{order:'',paragraphPlan:''}});
  assert.deepEqual(brief.read(get().state,nodeId),{...changed,order:'',paragraphPlan:''});
  const current=await call('read_argument_draft',{nodeId});
  const full={nodeId,expectedBase:current.expectedBase,document:JSON.stringify({...current.document,goal:'章内目标'})};
  await write(first,{...full,zones:{chapter:{content:'章节认识'}}});
  assert.equal(draft.read(get().state,node).goal,'章内目标');
  assert.equal(draft.zones(get().state,nodeId).chapter.concerns,'原章节顾虑');
  await write(first,{...full,wholePaper:{report:'过期写入'}},true);

  for(const invalid of [{},{wholePaper:{}},{wholePaper:{invalid:'x'}},{zones:{}},{zones:{whole:{}}},{zones:{chapter:{content:'x'}}},
   {zones:{whole:{wrong:'x'}},wholePaper:{research:'不能部分写入'}},{wholePaper:{report:'x'},nodeId},{document:'{}'}]){
   await write(first,invalid,true);
  }
  for(const invalid of [{},{studio:{}},{studio:{research:'x'}},{studio:{unknown:'x'}},{studio:{objective:5}},
   {studio:{objective:'x'},nodeId},{document:{order:'x'}},{nodeId,expectedBase:brief.base(get().state,nodeId),document:{typo:'x'}}]){
   await write(second,invalid,true);
  }
  await write(first,{baseRevision:original.revision,wholePaper:{research:'过期写入'}},true);
  await write(second,{baseRevision:original.revision,studio:{objective:'过期写入'}},true);
  await write(second,{baseRevision:undefined,studio:{objective:'缺少版本'}},true);
  await write('submit_discussion',{title:'讨论记录',goal:'记录方案',summary:'只同步变化',openQuestions:[],nextSteps:[],
   operations:[{operation:first,reason:'材料补充',wholePaper:{report:'简报补充'}},{operation:second,reason:'目标细化',studio:{objective:'目标细化'}}]});
  assert.equal(get().state.paperStudio.report,'简报补充');
  assert.equal(get().state.paperStudio.objective,'目标细化');
  assert.deepEqual(require('../full-manuscript').entries(get().state),require('../full-manuscript').entries(original.state));
  assert.deepEqual(get().state.manuscript,original.state.manuscript);
  await call('select_project',{projectId:otherId});
  const other=store.get(otherId),target={projectId:otherId,baseRevision:other.revision};
  await write(first,{...target,wholePaper:{research:'x'}},true);
  await write(second,{...target,studio:{objective:'x'}},true);
  assert.deepEqual(store.get(otherId),other);
  console.log('PASS two-round paper sync, chapter patches, validation, atomicity and manuscript isolation');
 }finally{
  await client.close();
  store.close();
  temp.remove();
 }
}
verify().catch(e=>{console.error(e);process.exitCode=1});
