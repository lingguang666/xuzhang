const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'rule-test-'));
process.env.XUZHANG_DATA_ROOT=process.env.XUZHANG_CATALOG_ROOT=process.env.XUZHANG_WIKI_ROOT=root;
const store=require('../store').openStore(root),id='p-0123456789abcdef',center=require('../rule-center'),learning=require('../comment-learning');
store.addProject({id,name:'fixture',input:require('../paper-presets').template('paper-research')});
const initial=center.resolve(store,id),core=structuredClone(initial.core);
core.paper.push('测试写作规则');
center.change({base:initial.head,core});
const updated=center.resolve(store,id);
assert.throws(()=>center.change({base:initial.head,core}),/版本已更新/);
assert.equal(require('../comment-learning-service').present(store,'read_chapter_workflow',{projectId:id,trigger:'compose'},{}).paperRules.version,updated.version);
center.change({base:updated.head,restore:updated.history[1].id});
assert.equal(center.resolve(store,id).version,initial.version);
function change(fn){const rev=store.get(id).revision;store.mutate(id,rev,'update-test-'+rev,{rev},fn)}
function check(n){assert.equal(learning.cases(store,id).items.length,n)}
change(s=>{s.comments.push({id:'demo-comment',text:'测试反馈',quote:'示例',segments:[],status:'todo'})});check(0);
function set(props){change(s=>{s.overrides['demo-comment']={...s.overrides['demo-comment'],...props}})}
set({status:'done'});check(0);
set({learningMarked:true});check(1);
set({learningMarked:false});check(0);assert.throws(()=>learning.inputs(store,id,['demo-comment']),/找不到选定批注/);
set({learningMarked:true});set({deletedAt:'2026-12-15'});check(1);
const draft=require('../argument-draft'),[first,second]=store.get(id).state.blueprint.nodes;
change(s=>draft.updateZones(s,first.id,{whole:{content:'MAIN',concerns:'PRIVATE_1'},chapter:{guidance:'GUIDE',content:'EVIDENCE',concerns:'PRIVATE_2'}}));
for(const name of ['read_chapter_workflow','read_manuscript_section','read_writing_packet','read_chapter_composition']){
 const result=require('../comment-learning-service').present(store,name,{projectId:id,nodeId:first.id,trigger:'compose'},{});
 assert.equal(result.writingInputs.whole.content,'MAIN');assert.equal(result.writingInputs.chapter.guidance,'GUIDE');
 assert.equal(result.writingInputs.chapter.content,'EVIDENCE');assert(!JSON.stringify(result).includes('PRIVATE_'));
}
assert.equal(draft.forWriting(store.get(id).state,second.id).chapter.content,'');
assert.equal(draft.zones(store.get(id).state,first.id).chapter.concerns,'PRIVATE_2');
const B=require('../writing-brief'),plan=[{purpose:'观察局部高温',stop:'结束于局部高温消退滞后'}];
change(s=>B.save(s,first.id,{paragraphPlan:JSON.stringify(plan)},B.base(s,first.id)));
const edit=(s,text)=>{s.paperWorkflow.nodes[first.id].introManuscript={draft:text}};
change(s=>edit(s,'导师原文。旁边的内容。'));
function browser(fn){
 const {state,revision}=store.get(id);fn(state);
 store.save({id,baseRevision:revision,requestId:'browser-test-'+revision,state});
}
browser(s=>{s.originalLocks=[{nodeId:first.id,sectionId:'',quote:'导师原文。'}]});
assert.throws(()=>change(s=>edit(s,'错误改写。')),/保护/);
assert.throws(()=>change(s=>{s.originalLocks=[]}),/保护/);
assert.throws(()=>browser(s=>{s.originalLocks=[];edit(s,'覆盖原文')}),/保护/);
change(s=>edit(s,'导师原文。可以修改其他内容。'));
browser(s=>{s.originalLocks=[]});change(s=>edit(s,'解除后改写。'));
console.log('PASS protected text');
const cross=require('../final-review').sentences([{nodeId:first.id,sectionId:'',text:'自然冷却后期，正面温度仍较高。\n\n据此，灭火剂的冷却收益应体现在两个相互联系的过程。'}],store.get(id).state);
assert.equal(cross[1].code,'order');assert.equal(cross[1].previous,cross[0].quote);
const trace=require('../paper-rule-trace');
require('../comment-learning-service').present(store,'read_chapter_workflow',{projectId:id,nodeId:first.id,trigger:'compose'},{});
change(s=>edit(s,'**无干预**时正面温度仍较高。因此灭火剂应具备持续冷却能力。该结果不能直接推广至所有电池。'));
const t=trace.report(store,id);
assert(t.cases.every(c=>c.pass),JSON.stringify(t.cases));
assert.equal(t.count,3);
assert.deepEqual(t.events[0].current.map(x=>x.code),['order','defense']);
assert.equal(t.events[0].tasks[0].packet.version,t.events[0].version);
change(s=>edit(s,'然而，初期降温快并不意味着长周期控温好。温度随后出现反弹。'));
const v=trace.report(store,id);
assert.equal(v.events[0].old.length,2);assert.equal(v.events[0].current.length,0);
console.log('PASS diagnostics and trace');
store.close();console.log('PASS rules and learning');

(async()=>{
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
 const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
 const client=new Client({name:'zone-test',version:'1'},{capabilities:{}});
 try{
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve(__dirname,'../mcp-server.js')],env:{...process.env},stderr:'inherit'}));
  const call=async(name,args)=>{const r=await client.callTool({name,arguments:args});assert(!r.isError,r.content[0].text.slice(0,250));return JSON.parse(r.content[0].text)};
  await call('read_project',{mode:'list'});await call('select_project',{projectId:id});
  const a={projectId:id,nodeId:first.id};
  const draft=await call('read_argument_draft',a);
  assert.equal(draft.zones.chapter.concerns,'PRIVATE_2');
  const result=await call('read_chapter_workflow',{...a,trigger:'compose'});
  assert.equal(result.writingInputs.chapter.content,'EVIDENCE');
  assert.deepEqual(result.paragraphDesign.rows,plan);
  assert(!JSON.stringify(result).includes('PRIVATE_'));
  const sentences=await call('read_final_review',{...a,view:'sentences',limit:1});
  assert.equal(sentences.nextOffset,1);assert.equal(sentences.items[0].plan.stop,plan[0].stop);
  assert.equal(sentences.items[0].code,'');assert.equal(sentences.items[0].following,'温度随后出现反弹。');
  assert(!JSON.stringify(sentences).includes('PRIVATE_'));
  await call('save_argument_draft',{...a,baseRevision:draft.revision,requestId:'whole-research-1',reason:'保存材料与全文分析',expectedBase:draft.expectedBase,document:JSON.stringify(draft.document),wholePaper:{research:'PRIVATE_RESEARCH',report:'PRIVATE_REPORT'}});
  const whole=await call('read_argument_draft',{...a,nodeId:second.id});
  assert.equal(whole.wholePaper.research,'PRIVATE_RESEARCH');
  const brief=await call('read_writing_brief',a);
  assert(!JSON.stringify(brief).includes('PRIVATE_'));
  await call('save_writing_brief',{...a,baseRevision:brief.revision,requestId:'paper-plan-1',reason:'更新全文目标',expectedBase:brief.expectedBase,document:brief.document,studio:{objective:'OBJECTIVE',phrases:[{section:'引言',task:'研究目标',text:'为研究……',source:'案例'}],glossary:[{zh:'热失控',en:'thermal runaway',abbr:'TR',note:''}]}});
  const packet=await call('read_chapter_workflow',{...a,trigger:'compose'});
  assert.equal(packet.paperPlan.plan.objective,'OBJECTIVE');
  assert.equal(packet.paperPlan.expressions[0].text,'为研究……');
  assert.equal(packet.paperPlan.glossary[0].en,'thermal runaway');
  assert(!JSON.stringify(packet).includes('PRIVATE_'));
  console.log('PASS MCP composition isolation, whole analysis, plan, phrase, bilingual glossary and sentence review');
 }finally{await client.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
