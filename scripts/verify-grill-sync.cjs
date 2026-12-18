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
  // This client uses only its first tools/list, even after binding a project.
  const initial=await client.listTools();
  const frozen=new Map(initial.tools.map(t=>[t.name,t.inputSchema]));
  for(const name of ['read_argument_draft',first,'read_writing_brief',second]){
   assert(frozen.has(name),'missing from initial catalog: '+name);
   assert(frozen.get(name).required.includes('projectId'));
  }
  assert(frozen.get(first).properties.conclusions && frozen.get(first).properties.wholePaper);
  assert(frozen.get(second).properties.studio);
  assert(!frozen.has('save_chapter_plan')&&!frozen.has('read_chapter_workflow'));
  const denied=await write(first,{wholePaper:{research:'未选项目不得写入'}},true);
  assert.match(denied,/尚未选择项目/);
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
  // A template is a recommendation. Test real MCP reads, writes and composition.
  const view=(view,nodeId)=>call('read_writing_brief',{view,nodeId});
  await write(second,{nodeId,expectedBase:brief.base(get().state,nodeId),document:{paragraphPlan}});
  const start=await view('outline');
  assert.equal(start.chapters.length,4);assert(!start.confirmed&&!start.paperRules);
  const [intro,methods,results,end]=start.chapters;
  const split={id:'discussion',title:'讨论',task:'解释不同条件下的现象'};
  const q={id:'M1',nodeId:split.id,status:'待检索',target:'第二段',question:'相同条件下突升后是否快速回落？',
   purpose:'判断现象能否重复',criteria:'同设备的连续记录',zh:'瞬态 响应',en:'transient response',phenomenon:'图二出现窄峰',hypothesis:'未证实的备选解释'};
  const sync=(design,bad=false)=>write(second,{design},bad);
  await sync({questions:[q]},true);
  const five=[intro,methods,{...results,title:'结果'},split,end];
  await sync({chapters:five});
  assert.deepEqual((await view('outline')).chapters,five);
  assert.equal(brief.read(get().state,nodeId).paragraphPlan,paragraphPlan);
  assert.equal(get().state.paperWorkflow.nodes[nodeId].introManuscript.draft,'正文保持原样。');
  await sync({chapters:five.slice(0,3)},true);
  await sync({chapters:[intro,end,results],archive:[methods.id,split.id]});
  assert.equal((await view('outline')).archived.length,2);
  await sync({chapters:five});
  const L={...q,id:'L1',nodeId:intro.id,question:'哪些研究报告过相同变化？'};
  await sync({questions:[L,q]});
  assert.deepEqual((await view('literature',split.id)).questions,[q]);
  const packet=async id=>(await call('read_writing_brief',{nodeId:id})).paperPlan;
  assert(!(await packet(split.id)).verifiedLiterature);
  for(const diff of [{question:'【】'},{phenomenon:''},{status:'已核对',source:'文献三'},{nodeId:'missing'}])await sync({questions:[{...q,...diff}]},true);
  await sync({questions:[{...q,source:'文献三第2页',support:'此类仪器存在短时响应',status:'已核对'}]});
  const result=await packet(split.id);
  assert.deepEqual(result.verifiedLiterature,[{id:q.id,source:'文献三第2页',support:'此类仪器存在短时响应'}]);
  assert(!JSON.stringify(result).includes(q.hypothesis));
  assert(!(await packet(nodeId)).verifiedLiterature);
  assert.equal((await view('literature')).questions.length,2);
  const exp=await view('experiment');
  const experiment={nodeId:methods.id,columns:['样品','时间 / s'],rows:[{no:1,values:['A','10'],repeats:3},{no:2,values:['B','10'],repeats:2}],
    ...Object.fromEntries(Object.keys(exp.methods).map(k=>[k,'已确认的实验记录'])),checks:{reproduce:true,compare:true,recalculate:true},confirmed:true};
  for(const diff of [{procedure:''},{checks:{}},{rows:[experiment.rows[0],{...experiment.rows[0],no:2}]},{rows:[{no:1,values:['A']}]},{rows:[{no:1,values:['A','10']}]}])await sync({experiment:{...experiment,...diff}},true);
  await sync({experiment:{...experiment,confirmed:false}});
  assert(!(await packet(methods.id)).methods);
  await sync({experiment});
  assert.deepEqual((await packet(methods.id)).methods.endTable[1],['Case 1','A','10','3']);
  assert(!(await packet(nodeId)).methods);
  assert.deepEqual((await view('experiment')).experiment,experiment);
  const find=query=>require('../workstation-search').search(store,{projectId,query});
  assert.equal(find('存在短时响应').items[0].content.nodeId,split.id);
  assert.equal(find(q.hypothesis).total,0);
  assert.equal(find('Case 1').items[0].content.nodeId,methods.id);
  const design=require('../paper-design');
  const manual={nodeId:methods.id,rows:[{text:'| 工况 | 条件 |\n| --- | --- |\n| Case 1 | A |'}]};
  assert.equal(design.endTable(get().state,manual),'');
  await sync({chapters:[intro,methods,results,end],archive:[split.id]});
  assert.equal(find('存在短时响应').total,0);
  await sync({chapters:five});
  assert.equal(find('存在短时响应').total,1);
  const revisionBefore=get().revision;
  for(const token of ['【】','[]']){
   assert.throws(()=>store.mutate(projectId,revisionBefore,'empty-citation-'+token,{},s=>{
    s.paperWorkflow.nodes[nodeId].introManuscript.draft+='该峰值源于仪器响应'+token+'。';
   }),/文献检索清单/);
  }
  assert.equal(get().revision,revisionBefore);
  const previous=get().state,working=structuredClone(previous);
  working.paperWorkflow.nodes[nodeId].introManuscript.draft+='![](image.png) 有依据[1]。';
  design.guardCitations(previous,working);
  working.originalLocks=[{nodeId,sectionId:'',quote:'正文保持原样。'}];
  const fewer=structuredClone(working);
  design.patch(fewer,{chapters:five.slice(1),archive:[nodeId]});
  brief.guard(working,fewer,false);
  assert.equal(brief.lockedText(fewer,working.originalLocks[0]),working.paperWorkflow.nodes[nodeId].introManuscript.draft);
  console.log('PASS variable chapters, scoped retrieval, evidence projection and experimental design');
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
