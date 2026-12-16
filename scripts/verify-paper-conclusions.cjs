'use strict';
// Two independent MCP connections operating on one disposable paper. No live
// project or original research file is used as a fixture.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');

async function verify(){
 const temp=fs.mkdtempDisposableSync(path.join(os.tmpdir(),'paper-conclusions-'));
 process.env.XUZHANG_DATA_ROOT=process.env.XUZHANG_CATALOG_ROOT=process.env.XUZHANG_WIKI_ROOT=temp.path;
 delete process.env.XUZHANG_MCP_PROFILE;
 const store=require('../store').openStore(temp.path),presets=require('../paper-presets'),full=require('../full-manuscript');
 const paper='p-1212121212121212',other='p-3434343434343434',read=()=>store.get(paper);
 const first='save_argument_draft',second='save_writing_brief',clients=[];
 let sequence=0;
 async function connect(name){
  const client=new Client({name,version:'1'});clients.push(client);
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve(__dirname,'../mcp-server.js')],env:{...process.env},stderr:'inherit'}));
  async function call(tool,args={},reject=false){
   const response=await client.callTool({name:tool,arguments:{projectId:paper,...args}});
   const text=response.content[0].text;
   assert.equal(!!response.isError,reject,tool+' '+text.slice(0,300));
   return reject?text:JSON.parse(text);
  }
  async function write(tool,patch,reject=false){
   const before=read();
   const result=await call(tool,{baseRevision:before.revision,requestId:'conclusions-test-'+(++sequence),reason:'保存确认的结论或写作方案',...patch},reject);
   if(reject)assert.deepEqual(read(),before,'rejected changes must be atomic');
   else assert.equal(result.revision,before.revision+1);
   return result;
  }
  const search=(query,opts={})=>call('read_task_context',{query,limit:10,...opts});
  await call('select_project');
  return {call,write,search};
 }
 const snippets=result=>result.items.map(x=>x.content.snippet).join('\n');
 const concern='仅供作者核对的顾虑Z';
 const c1={id:'C1',question:'峰值何时出现',claim:'第二组峰值较晚',evidence:'M1 第二组在第六秒达峰',figures:'图1',dependsOn:[],status:'confirmed'};
 const c2={id:'C2',question:'两组有何差别',claim:'第二组峰值推迟两秒',evidence:'M2 第一组在第四秒达峰',figures:'图2 两组达峰时间对照',dependsOn:['C1'],status:'confirmed'};
 const c3={id:'C3',claim:'尚未确认的解释',evidence:'M3 第一组峰值偏低'};
 const c4={id:'C4',question:'另一个指标',claim:'两组总时长相同',evidence:'M4 时长均为十秒',figures:'图4',dependsOn:[],status:'confirmed'};
 const privateValues=[concern,c3.claim,c3.evidence];
 function assertPrivate(result,excluded=privateValues){
  const text=JSON.stringify(result);
  for(const value of excluded)assert(!text.includes(value),'private or invalidated content leaked into composition: '+value);
 }
 function link(result,id,status,paragraphs){
  const entries=result.paperPlan.argumentLinks.filter(r=>r.id===id);
  assert.equal(entries.length,1,'repeat references should point to the same conclusion '+id);
  const row=entries[0];
  assert.equal(row.status,status);assert.deepEqual(row.paragraphs,paragraphs);
  if(status!=='confirmed')assert.deepEqual(row,{id,status,paragraphs});
  return row;
 }
 try{
  store.addProject({id:paper,name:'确认结论',input:presets.template('paper-research')});
  store.addProject({id:other,name:'隔离对照',input:presets.template('paper-research')});
  const nodeId=read().state.blueprint.nodes[0].id;
  store.mutate(paper,read().revision,'conclusions-seed',{},s=>{
   s.paperWorkflow={version:1,active:'manuscript',nodes:{[nodeId]:{introManuscript:{draft:'此处已有作者正文。'}}},history:[]};
   require('../argument-draft').updateZones(s,nodeId,{whole:{concerns:concern}});
  });
  const original=full.entries(read().state),untouched=store.get(other);
  const A=await connect('paper-conclusions');
  // New findings and subsequent edits both need explicit confirmation.
  for(const invalid of [c3,{...c3,status:'pending'}]){
   await A.write(first,{conclusions:[c1,invalid]},true);
  }
  await A.write(first,{conclusions:[c1,c2,c4]});
  const edit={id:'C1',claim:'待确认的改动'};
  for(const invalid of [edit,{...edit,status:'pending'}]){
   await A.write(first,{conclusions:[invalid]},true);
  }
  const persisted=read().state.paperConclusions.items;
  assert.deepEqual(persisted.map(r=>r.id).sort(),['C1','C2','C4']);
  assert(persisted.every(r=>r.status==='confirmed'));
  const B=await connect('paper-writing-plan');
  assert.equal((await B.search('C3')).total,0);
  const found=await B.search('C1');
  const upstream=snippets(found);
  assert(upstream.includes(c1.evidence)&&upstream.includes(c1.claim));
  assert(found.readVersion&&(await B.search('C1',{knownVersion:found.readVersion})).notModified);
  assert(snippets(await B.search('C2')).includes('C1'));

  // Link the same claim to two paragraphs and keep an independent control.
  const brief=()=>B.call('read_writing_brief',{nodeId});
  const rows=['C2','C2','C4'].map((conclusionIds,i)=>({purpose:'任务'+(i+1),stop:'终点'+(i+1),conclusionIds}));
  const paragraphPlan=JSON.stringify(rows);
  await B.write(second,{nodeId,expectedBase:(await brief()).expectedBase,document:{task:'比较峰值与时长',paragraphPlan}});
  await B.write(second,{nodeId,expectedBase:(await brief()).expectedBase,document:{order:'先比较时间，再比较时长'}});
  const saved=await brief();
  assert.equal(saved.document.task,'比较峰值与时长');
  assert(snippets(await A.search('比较峰值与时长')).includes('章节任务'));
  assert.deepEqual(JSON.parse(saved.document.paragraphPlan),rows);
  const compose=knownVersion=>B.call('read_chapter_workflow',{nodeId,trigger:'compose',...(knownVersion?{knownVersion}:{})});
  const plan=await compose();
  assertPrivate(plan);
  const linked=link(plan,'C2','confirmed',[1,2]);
  for(const field of ['claim','evidence','figures','dependsOn'])assert.deepEqual(linked[field],c2[field]);
  link(plan,'C4','confirmed',[3]);
  assert(plan.readVersion&&(await compose(plan.readVersion)).unchanged);

  // Neither a malformed graph nor an invalid chapter reference may partly commit.
  for(const invalid of [{...c1,dependsOn:['C2']},{...c1,dependsOn:['C99']},{...c1,id:'bad id!'},{...c1,materialIds:['missing-material']}]){
   await A.write(first,{conclusions:[invalid]},true);
  }
  await B.write(second,{nodeId,expectedBase:saved.expectedBase,document:{paragraphPlan:JSON.stringify([{...rows[0],conclusionIds:'C99'}])}},true);
  await B.call('select_project',{projectId:other});
  for(const query of ['C1','C2','C4'])assert.equal((await B.search(query,{projectId:other})).total,0);
  assert(snippets(await A.search('C1')).includes(c1.claim));
  await B.call('select_project');

  // A single upstream change invalidates the existing dependent, not its siblings.
  const changed={...c1,claim:'第二组峰值时间已修正',evidence:'M1 第二组在第七秒达峰'};
  await A.write(first,{conclusions:[changed]});
  assert(snippets(await B.search('C1')).includes(changed.evidence));
  const stale=snippets(await B.search('C2'));
  assert.match(stale,/待复核/);assert.match(stale,/段落|第\s*1\s*段/);
  const revised=await compose(plan.readVersion);
  assert(!revised.unchanged);assert.notEqual(revised.readVersion,plan.readVersion);
  link(revised,'C2','review',[1,2]);
  assert.equal(link(revised,'C4','confirmed',[3]).claim,c4.claim);
  assertPrivate(revised,[...privateValues,c2.claim,c2.evidence,c2.figures]);
  await A.write(first,{conclusions:[{id:'C5',claim:'沿用待复核结论',evidence:'M5 测次记录',dependsOn:['C2'],status:'confirmed'}]},true);
  assert.deepEqual((await brief()).document,saved.document);

  await B.write(second,{nodeId,expectedBase:(await brief()).expectedBase,document:{paragraphPlan}},true);

  // Reconfirming a finding does not automatically approve how it is used.
  const corrected='第二组峰值推迟三秒';
  await A.write(first,{conclusions:[{id:'C2',claim:corrected,status:'confirmed'}]});
  await B.write(second,{nodeId,expectedBase:(await brief()).expectedBase,document:{task:'对比峰值时间与总时长'}});
  const unreviewed=await compose();
  link(unreviewed,'C2','review',[1,2]);
  assertPrivate(unreviewed,[...privateValues,corrected]);
  rows[0].purpose='交代达峰时间差';
  await B.write(second,{nodeId,expectedBase:(await brief()).expectedBase,document:{paragraphPlan:JSON.stringify(rows)}});
  const reviewed=await compose();
  const restored=link(reviewed,'C2','confirmed',[1,2]);
  assert.equal(restored.claim,corrected);assert.equal(restored.evidence,c2.evidence);
  assert.deepEqual(restored.dependsOn,['C1']);
  assertPrivate(reviewed,[...privateValues,c2.claim]);
  assert.deepEqual(full.entries(read().state),original);
  assert.deepEqual(store.get(other),untouched);
  // A paper in its own folder is served by the directory relay. Asking for
  // the writing tools must not try to load the paper in the catalog database.
  const folder=path.join(temp.path,'independent'),projectId='p-4545454545454545';
  const local=require('../store').openStore(folder);
  try{
   local.addProject({id:projectId,name:'独立论文',input:presets.template('paper-research')});
   const catalog=new (require('node:sqlite').DatabaseSync)(path.join(temp.path,'项目索引.sqlite'));
   try{catalog.prepare('INSERT INTO dirs(id,name,dir) VALUES(?,?,?)').run(projectId,'独立论文',folder)}
   finally{catalog.close()}
   await A.call('select_project',{projectId});
   const caps=await A.call('read_template_capabilities',{projectId,view:'interfaces',groups:['writing']});
   assert.equal(caps.projectId,projectId);assert(caps.tools.includes(first)&&caps.tools.includes(second));
   const current=await A.call('read_template_capabilities',{projectId});
   assert.equal(current.projectId,projectId);
   const rev=local.get(projectId).revision;
   await A.call(first,{projectId,baseRevision:rev,requestId:'independent-conclusion',reason:'保存已确认的结论',conclusions:[c1]});
   assert.equal(local.get(projectId).state.paperConclusions.items[0].claim,c1.claim);
   assert(snippets(await A.search('C1',{projectId})).includes(c1.claim));
   assert.equal(read().state.paperConclusions.items[0].claim,changed.claim);
  }finally{local.close()}
  console.log('PASS confirmed-only conclusions, dependency invalidation, paragraph links, independent connections and private writing inputs');
 }finally{
  await Promise.all(clients.map(client=>client.close()));
  store.close();temp.remove();
 }
}
verify().catch(error=>{console.error(error);process.exitCode=1});
