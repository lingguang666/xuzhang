'use strict';
// Reapply newly written comments to an independently saved version.
const CommentMerge=(()=>{
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const omit=(o,keys)=>Object.fromEntries(Object.entries(o||{}).filter(([k])=>!keys.includes(k)));
 const refuse=message=>{throw Error(message)};
 function additions(before,after,key){
  const old=new Map(before.map(x=>[key(x),x])),seen=new Set();
  for(const x of after){const id=key(x);if(!id||seen.has(id))refuse('批注编号为空或重复');seen.add(id)}
  if(!same(before,after.filter(x=>old.has(key(x)))))refuse('本页还改动了已有批注或章节关联，请逐项核对');
  return after.filter(x=>!old.has(key(x)));
 }
 function merge(base,local,remote){
  if(!base||!local||!remote||local.project?.id!==base.project?.id||remote.project?.id!==base.project?.id)refuse('恢复记录的项目不一致');
  if(!same(omit(base,['comments','blueprint','events']),omit(local,['comments','blueprint','events'])))refuse('本页同时改动了批注以外的内容，请核对恢复文件');
  if(!same(omit(base.blueprint,['nodes']),omit(local.blueprint,['nodes']))||!same(base.blueprint.nodes.map(n=>omit(n,['comments'])),local.blueprint.nodes.map(n=>omit(n,['comments']))))refuse('本页同时改动了章节内容，请先核对');
  const extra=local.events.length-base.events.length;
  if(extra<0||!same(local.events.slice(extra),base.events))refuse('本页的操作记录与原版本不一致');
  const notes=additions(base.comments,local.comments,c=>c.id);
  if(!notes.length)refuse('恢复记录中没有可独立合并的新批注');
  const ids=new Set(notes.map(c=>c.id)),merged=structuredClone(remote);
  for(const c of notes){
   const already=remote.comments.find(x=>x.id===c.id);
   if(already){if(!same(already,c)||remote.overrides?.[c.id]?.deletedAt)refuse('同一条批注已被修改或删除，请核对');continue}
   if(c.workflowNode){
    const n=remote.blueprint.nodes.find(n=>n.id===c.workflowNode);
    if(!n||n.mergedInto)refuse('批注所在章节已移动，请核对定位');
    if(!same(base.paperWorkflow?.nodes?.[n.id],remote.paperWorkflow?.nodes?.[n.id])||!same(omit(base.blueprint.nodes.find(x=>x.id===n.id),['comments']),omit(n,['comments'])))refuse('批注所在章节也发生了修改，请核对原选区');
   }
   if((c.segments||[]).some(seg=>!same(base.manuscript?.edits?.[seg.block],remote.manuscript?.edits?.[seg.block])))refuse('批注所在段落已经修改，请核对原选区');
   if(base.importedDocument?.sha256!==remote.importedDocument?.sha256||!same(base.drama,remote.drama)||c.workflowTarget?.location?.kind==='presentation'&&!same(base.presentation,remote.presentation))refuse('批注引用的原文版本已变化');
   merged.comments.push(structuredClone(c));
  }
  for(const [index,n] of local.blueprint.nodes.entries()){
   const links=additions(base.blueprint.nodes[index].comments,n.comments,id=>id);
   if(!links.length)continue;
   const dst=merged.blueprint.nodes.find(x=>x.id===n.id);
   if(!dst||links.some(id=>!ids.has(id)))refuse('批注与章节的关联已变化');
   for(const id of links)if(!dst.comments.includes(id))dst.comments.push(id);
  }
  const count=merged.comments.length-remote.comments.length;
  if(count)merged.events.unshift(...structuredClone(local.events.slice(0,extra)));
  return {state:merged,notes,count};
 }
 return {merge};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=CommentMerge;

