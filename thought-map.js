const ThoughtMap=(()=>{
 const clone=x=>structuredClone(x),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const token=x=>(typeof ResultsWorkspace!=='undefined'?ResultsWorkspace:require('./results-workspace')).token(JSON.stringify(x));
 const fields=['question','task','approach','prerequisites','output','issues'];
 function outline(s){return (s.blueprint?.nodes||[]).filter(n=>!n.mergedInto).map(n=>({id:n.id,title:n.title,sections:(s.paperWorkflow?.nodes?.[n.id]?.resultsConfig?.sections||[]).filter(x=>x.enabled).map(x=>({id:x.id,title:x.title,goal:x.goal||'',argument:x.argument||''}))}));}
 const plans=()=>typeof module!=='undefined'&&module.exports?require('./paper-plan'):PaperPlan;
 function binding(s){
  if(!plans().applies(s))return null;
  const {plan,chapters}=plans().read(s);
  return {objective:plan.objective,tasks:new Map(chapters.map(c=>[c.id,c.task]))};
 }
 function taskFor(b,n){
  if(!b)return undefined;
  if(n.kind==='whole')return b.objective;
  if(n.kind==='chapter'&&n.workspace)return b.tasks.get(n.workspace);
 }
 const boundTask=(s,n)=>taskFor(binding(s),n);
 function project(b,d){
  if(b)for(const n of d.nodes)n.task=taskFor(b,n)??n.task;
  return d;
 }
 function rawSeed(s,b=binding(s)){
  const rows=outline(s);
  if(b){
   // Follow the manuscript when creating a graph. Never rearrange a saved graph.
   const order=new Map(Array.from(b.tasks.keys(),(id,i)=>[id,i]));
   rows.sort((a,c)=>order.get(a.id)-order.get(c.id));
  }
  const nodes=[{id:'whole',parent:'',kind:'whole',title:'全文研究目标',task:b?'':s.blueprint?.goal||'',question:'',approach:'',prerequisites:'',output:'',issues:'',status:'draft',workspace:'',section:''}];for(const n of rows){nodes.push({id:'chapter:'+n.id,parent:'whole',kind:'chapter',title:n.title,workspace:n.id,section:'',status:'draft',...Object.fromEntries(fields.map(k=>[k,'']))});for(const t of n.sections)nodes.push({id:'section:'+n.id+':'+t.id,parent:'chapter:'+n.id,kind:'section',title:t.title,workspace:n.id,section:t.id,status:'draft',...Object.fromEntries(fields.map(k=>[k,k==='task'?t.goal:k==='question'?t.argument:'']))});}return {nodes,edges:[]};}
 function seed(s){const b=binding(s);return project(b,rawSeed(s,b));}
 function read(s){return s.thoughtMap?.document?project(binding(s),clone(s.thoughtMap.document)):seed(s);}
 function base(s){
  const b=binding(s),sources=[outline(s),s.blueprint?.goal||'',s.thoughtMap||null];
  if(b)sources.push([b.objective,...b.tasks]);
  return token(sources);
 }
 function validate(d,s){const paper=!s||plans().applies(s);if(!d||!Array.isArray(d.nodes)||!Array.isArray(d.edges)||d.nodes.length>200||d.edges.length>600)throw Error('结构图最多200个节点、600条联系');const ids=new Set();for(const n of d.nodes){if(!n||typeof n.id!=='string'||!/^[\w:.-]{1,160}$/.test(n.id)||ids.has(n.id))throw Error('节点编号无效或重复');ids.add(n.id);if(!['whole','chapter','section'].includes(n.kind)||!['draft','confirmed','review'].includes(n.status))throw Error('节点类型或状态无效');for(const k of ['title','parent','workspace','section',...fields]){const max=paper&&k==='task'?(n.kind==='whole'?200000:n.kind==='chapter'&&n.workspace?100000:5000):5000;if(typeof n[k]!=='string'||n[k].length>max)throw Error('节点字段需为不超过'+max+'字的文本');}if(!n.title.trim())throw Error('请填写节点标题');}const roots=d.nodes.filter(n=>n.kind==='whole');if(roots.length!==1||roots[0].parent)throw Error('必须保留唯一全文目标');for(const n of d.nodes){const p=d.nodes.find(x=>x.id===n.parent);if(n.kind==='chapter'&&p?.kind!=='whole'||n.kind==='section'&&p?.kind!=='chapter')throw Error('章节须归属全文，小节须归属章节');}const es=new Set();for(const e of d.edges){if(!e||typeof e.id!=='string'||es.has(e.id)||!ids.has(e.from)||!ids.has(e.to)||e.from===e.to)throw Error('联系编号或端点无效');es.add(e.id);if(!['open','resolved'].includes(e.status))throw Error('联系状态无效');for(const k of ['id','label','issue'])if(typeof e[k]!=='string'||e[k].length>3000)throw Error('联系字段无效');if(!e.label.trim())throw Error('请说明联系提供什么');}}
 function diff(a,b){const rows=[];if(!same(a.nodes.map(x=>x.id),b.nodes.map(x=>x.id)))rows.push({kind:'order',id:'order',before:{order:a.nodes.map(x=>x.id).join(' → ')},after:{order:b.nodes.map(x=>x.id).join(' → ')}});for(const kind of ['nodes','edges']){const ids=new Set([...a[kind],...b[kind]].map(n=>n.id));for(const id of ids){const before=a[kind].find(n=>n.id===id)||null,after=b[kind].find(n=>n.id===id)||null;if(!same(before,after))rows.push({kind,id,before,after});}}return rows;}
 function impact(a,b){const changed=new Set(diff(a,b).flatMap(r=>r.kind==='nodes'?[r.id]:[r.before?.from,r.before?.to,r.after?.from,r.after?.to]).filter(Boolean));const all=[...a.edges,...b.edges];let reach=new Set(changed);for(let i=0;i<b.nodes.length;i++){let size=reach.size;for(const e of all)if(reach.has(e.from))reach.add(e.to);for(const n of b.nodes)if(reach.has(n.parent))reach.add(n.id);if(size===reach.size)break;}for(const e of all)if(changed.has(e.to))reach.add(e.from);for(const n of b.nodes)if(changed.has(n.parent))reach.add(n.id);return [...reach].filter(id=>!changed.has(id)&&b.nodes.some(n=>n.id===id));}
 function check(s,d){const rows=[],b=binding(s),source=project(b,rawSeed(s,b));for(const n of d.nodes){if(n.issues)rows.push({nodeId:n.id,text:n.issues,type:'待处理'});if(n.workspace&&!s.blueprint?.nodes.some(x=>x.id===n.workspace&&!x.mergedInto))rows.push({nodeId:n.id,text:'对应工作区已归档或不存在，请调整关联。',type:'工作区变化'});const old=s.thoughtMap?.source?.nodes?.find(x=>x.id===n.id),now=source.nodes.find(x=>x.id===n.id);if(old&&now&&!same(taskFor(b,now)===undefined?old:{...old,task:now.task},now)&&n.sourceStamp!==token(now))rows.push({nodeId:n.id,text:'原章节标题或小节任务已变化，请核对骨架。',type:'来源变化'});if(n.status==='review')rows.push({nodeId:n.id,text:'关联任务调整后，需复核本节点。',type:'影响复核'});}for(const n of source.nodes)if(!d.nodes.some(x=>x.workspace===n.workspace&&x.section===n.section))rows.push({nodeId:n.id,text:'工作区新增内容尚未纳入骨架：'+n.title,type:'结构缺口'});for(const e of d.edges)if(e.issue&&e.status==='open')rows.push({nodeId:e.to,edgeId:e.id,text:e.issue,type:'跨章问题'});return rows;}
 function ensure(s){s.thoughtMap||={document:rawSeed(s),source:seed(s),history:[],proposals:[]};return s.thoughtMap;}
 function sameLink(a,b){return a?.kind===b.kind&&(b.kind==='whole'||a.workspace===b.workspace);}
 // Store only graph edits. Old task text stays in its original record for
 // comparison; a new link never makes the graph a second copy of the plan.
 function forStorage(s,d){
  const b=binding(s),raw=clone(d);
  if(!b)return raw;
  const prior=new Map((s.thoughtMap?.document?.nodes||[]).map(n=>[n.id,n]));
  for(const n of raw.nodes){
   const task=taskFor(b,n);
   if(task===undefined)continue;
   if(n.task!==task)throw Error('全文目标和已关联的章节任务请到写作方案中修改，关系图只显示当前方案。');
   const old=prior.get(n.id);
   n.task=sameLink(old,n)?old.task:'';
  }
  return raw;
 }
 function save(s,d,expected,reason,actor='用户'){
  validate(d,s);
  if(base(s)!==expected)throw Error('思路或章节来源已变化，请重读后合并；输入保留');
  if(!reason?.trim())throw Error('请填写调整理由');
  const before=read(s),changes=diff(before,d);
  if(!changes.length)return false;
  const affected=impact(before,d),after=clone(d);
  for(const n of after.nodes)if(affected.includes(n.id))n.status='review';
  const stored=forStorage(s,after),m=ensure(s);
  const entry={id:'h-'+Date.now()+'-'+m.history.length,at:new Date().toISOString(),reason,actor,changes:diff(before,after),affected};
  // If the user removes/relinks a node, preserve any hidden legacy text as
  // well as the visible task shown in the normal before/after history.
  const removed=m.document.nodes.filter(n=>n.task&&!stored.nodes.some(x=>n.id===x.id&&sameLink(n,x))&&before.nodes.find(x=>x.id===n.id)?.task!==n.task);
  if(removed.length)entry.legacyTasks=removed.map(({id,workspace,task})=>({id,workspace,task}));
  m.history.push(entry);
  m.document=stored;
  return true;
 }
 function propose(s,d,expected,reason,id){
  validate(d,s);
  if(base(s)!==expected)throw Error('思路已变化，请重读');
  if(!reason?.trim()||!id||s.thoughtMap?.proposals.some(x=>x.id===id))throw Error('建议理由或编号无效');
  const before=read(s);
  if(!diff(before,d).length)throw Error('建议没有变化');
  forStorage(s,d);
  ensure(s).proposals.push({id,at:new Date().toISOString(),reason,status:'pending',sourceToken:token([outline(s),s.blueprint?.goal]),
   ...(plans().applies(s)?{linkedPlan:true}:{}),before,document:clone(d),affected:impact(before,d)});
 }
 function decide(s,id,accept,expected){
  if(base(s)!==expected)throw Error('思路已变化，请重读');
  const p=s.thoughtMap?.proposals.find(x=>x.id===id);
  if(!p||p.status!=='pending')throw Error('建议不在待审状态');
  if(accept){
   const stale='建议基于旧骨架，请重新合并后提交建议';
   if(p.sourceToken&&p.sourceToken!==token([outline(s),s.blueprint?.goal]))throw Error(stale);
   const current=read(s),next=clone(p.document);
   if(!same(current,p.before)){
    // Previously saved proposals compare against raw legacy nodes. Non-task
    // changes remain reviewable if the original graph is still identical.
    if(p.linkedPlan||!plans().applies(s)||!same(s.thoughtMap.document,p.before))throw Error(stale);
    for(const n of next.nodes){
     const old=p.before.nodes.find(x=>x.id===n.id);
     if(sameLink(old,n)&&old.task===n.task)n.task=current.nodes.find(x=>x.id===n.id).task;
    }
   }
   save(s,next,expected,'采纳建议：'+p.reason,'用户');
  }
  p.status=accept?'accepted':'rejected';p.decidedAt=new Date().toISOString();
 }
 function packet(s){const document=read(s);return {document,expectedBase:base(s),issues:check(s,document),proposals:(s.thoughtMap?.proposals||[]).filter(x=>x.status==='pending').map(({id,at,reason,affected,before,document})=>({id,at,reason,affected,changes:diff(before,document)})),historySummary:{total:s.thoughtMap?.history.length||0,readWith:'read_thought_map_history'},instruction:plans().applies(s)?'已关联的章节任务和全文目标来自写作方案，修改请用 save_writing_brief。关系图仅调整前提、跨章依赖与图内信息，提案待用户审核，不改稿。':'全文/章节/小节骨架，不代替详细论证或正文。已有目录只作起点，空任务不推断填满。AI调整使用propose_thought_map，用户在全文框架的章节关系中审阅采纳。需要时按章节读取相关任务、前提及跨章问题；发现任务或范围变化提出更新，不伪造确认。历史按条读取。'};}
 function context(s,workspace){const d=read(s),own=d.nodes.filter(n=>n.kind==='whole'||n.workspace===workspace),ids=new Set(own.map(n=>n.id)),edges=d.edges.filter(e=>ids.has(e.from)||ids.has(e.to)),linked=new Set(edges.flatMap(e=>[e.from,e.to]));return {nodes:d.nodes.filter(n=>ids.has(n.id)||linked.has(n.id)),edges,issues:check(s,d).filter(i=>ids.has(i.nodeId)||linked.has(i.nodeId)),pendingProposals:(s.thoughtMap?.proposals||[]).filter(p=>p.status==='pending').length,instruction:'当前章节任务与跨章依赖；详细骨架用read_thought_map，调整用propose_thought_map。新增骨架任务不自动建立正文编辑区，不以任务状态代替论证或成稿门槛。'};}
 return {token,context,boundTask,fields,outline,seed,read,base,validate,diff,impact,check,save,propose,decide,packet};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ThoughtMap;
