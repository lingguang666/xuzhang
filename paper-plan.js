// The overview, dependency map and composition packet read the same plan.
// Only saved fields take precedence. A deliberate empty string is a decision.
const PaperPlan=(()=>{
 const server=typeof module!=='undefined'&&module.exports;
 const fields=['objective','question','thread','intro','mapping','scope','figures'];
 const applies=s=>(server?require('./paper-presets'):PaperPresets).workspaceFamily(s)==='paper';
 function read(s){
  const full=server?require('./full-manuscript'):FullManuscript;
  const writing=server?require('./writing-brief'):WritingBrief;
  const book=s.paperStudio||{},conflicts=[];
  const registered=new Map((s.blueprint?.nodes||[]).map(n=>[n.id,n]));
  // Only the saved map is a legacy source. Pending proposals and old snapshots
  // can be reviewed in the map but never feed a manuscript.
  const graph=s.thoughtMap?.document?.nodes||[];
  const graphTasks=(kind,id)=>graph.filter(n=>n.kind===kind&&(kind==='whole'||n.workspace===id))
    .map(n=>['旧关系图 · '+n.title,n.task]);
  function resolve(field,label,official,candidates,nodeId,fallback=''){
   const rows=candidates.filter(([,value])=>typeof value==='string'&&value.trim());
   const current=typeof official==='string'?official:rows[0]?.[1]??fallback;
   for(const [source,legacy] of rows){
    if(legacy.trim()===current.trim())continue;
    conflicts.push({field,label,source,current,legacy,...(nodeId?{nodeId}:{})});
   }
   return current;
  }
  const plan=Object.fromEntries(fields.map(k=>[k,book[k]??'']));
  plan.objective=resolve('objective','全文目标',book.objective,[
   ['旧全文框架',s.blueprint?.goal],...graphTasks('whole')
  ]);
  const chapters=full.entries(s).map(({nodeId:id,title})=>{
   const n=registered.get(id),brief=writing.read(s,id);
   // A template's starter question is only a final fallback. Do not report
   // every starter question as a conflict with the author's own task.
   const task=resolve('task','章节任务',brief.task,[
    ['旧章节安排',s.paperOrganization?.nodes?.[id]?.task],...graphTasks('chapter',id)
   ],id,n?.question||'');
   return {id,title,task,brief};
  });
  return {plan,chapters,conflicts};
 }
 return {applies,read};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=PaperPlan;
