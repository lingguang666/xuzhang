'use strict';
// The store owns the last writing task. A browser save, comment, import or
// metadata update must never replace it with whatever the client last saw.
const full=require('./full-manuscript'),presentation=require('./presentation-workspace');
const {visibleText}=require('./manuscript-preview'),{token}=require('./results-workspace');
const {revisionDiff}=require('./revision-diff');
const key=(...fields)=>JSON.stringify(fields);
function parts(s,source,ppt){
 const rows=new Map();
 if(ppt){
  rows.set(key('@title',''),{text:s.presentation?.title??s.project?.name??'汇报',title:'汇报题目',plain:true});
  for(const h of presentation.hosts(s)){
   if(['title','screen','claim','notes'].includes(h.location.field))
    rows.set(key(h.node,h.section),{text:h.text,title:h.location.slideId,plain:true});
  }
  return rows;
 }
 const chapters=full.entries(s);
 for(const c of chapters)for(const r of c.rows)
  rows.set(key(r.nodeId,r.sectionId||''),{title:r.title||c.title,text:r.text,chapter:r.nodeId});
 for(const h of full.headingHosts(s,chapters))if(h.heading!=='references')
  rows.set(key(h.node,h.section||'',h.heading),{text:h.text||'',title:h.text,plain:true,heading:true});
 rows.set(key('@references',''),{title:'参考文献',text:full.references(s)});
 for(const p of source?.paragraphs||[]){
  const text=s.manuscript?.edits?.[p.id]?.text??p.text;
  if(typeof text==='string')rows.set(key('@input',p.id),{title:'导入文稿 · '+p.id,text,plain:true});
 }
 return rows;
}
// Reverse the saved display delta only for this block. No extra manuscript
// snapshot, timestamps or model/session identity needed to join later saves.
function baseline(text,mark){
 const edits=[...mark.ranges.map(([at,end])=>({at,end})),...mark.deletions];
 edits.sort((a,b)=>a.at-b.at||Number(!!a.end)-Number(!!b.end));
 let offset=0,prior='';
 for(const e of edits){
  if(e.at>offset)prior+=text.slice(offset,e.at);
  if(e.text)prior+=e.text;
  offset=Math.max(offset,e.end??e.at);
 }
 return prior+text.slice(offset);
}
// When an old chapter draft is replaced by section drafts (or vice versa),
// compare the chapter once, then map the changes back to the new section keys.
// Splitting unchanged text into sections alone must not paint all of it red.
function repartition(left,right,marks){
 const groups=rows=>{
  const result=new Map();
  for(const [id,r] of rows)if(r.chapter){
   if(!result.has(r.chapter))result.set(r.chapter,[]);
   result.get(r.chapter).push({id,text:visibleText(r.text),raw:r.text});
  }
  return result;
 };
 const projected=new Map();
 if(!Array.from(left).some(([id,r])=>r.chapter&&!right.has(id)))return projected;
 const prior=groups(left);
 for(const [chapter,rows] of groups(right)){
  const old=prior.get(chapter);
  if(!old||!old.some(r=>!right.has(r.id)))continue;
  const before=old.map(r=>{
   const m=marks?.[r.id];
   return m?.version===token(r.raw)&&m.deletions?baseline(r.text,m):r.text;
  }).join('');
  const diff=revisionDiff(before,rows.map(r=>r.text).join(''));
  let start=0;
  for(const row of rows){
   const end=start+row.text.length,last=row===rows.at(-1);
   const ranges=diff.ranges.filter(([a,b])=>a<end&&b>start).map(([a,b])=>[Math.max(a,start)-start,Math.min(b,end)-start]);
   const deletions=diff.deletions.filter(d=>d.at>=start&&(d.at<end||last)).map(d=>({...d,at:d.at-start}));
   projected.set(row.id,{ranges,deletions});
   start=end;
  }
 }
 return projected;
}
function remap(mark,old,next,a,b){
 if(mark.version!==token(old))return null;
 const map=require('./comment-anchors').mapRange;
 const move=ranges=>(ranges||[]).flatMap(([i,j])=>{
  const hit=map(a,b,i,j);
  return hit&&b.slice(hit.start,hit.end)===a.slice(i,j)?[[hit.start,hit.end]]:[];
 });
 const deletions=[];
 for(const {at,text} of mark.deletions||[]){
  // Retain a deletion only if an adjacent surviving character locates it.
  const i=at<a.length?at:at-1;
  if(i<0)continue;
  const hit=map(a,b,i,i+1);
  if(hit&&b.slice(hit.start,hit.end)===a[i])deletions.push({at:at===i?hit.start:hit.end,text});
 }
 return {version:token(next),ranges:move(mark.ranges),unresolved:move(mark.unresolved),deletions};
}
function update(before,after,source,revision,origin,batch,oldSource=source){
 const family=require('./paper-presets').workspaceFamily(after);
 if(!['paper','general','presentation'].includes(family))return;
 const ppt=family==='presentation',field=ppt?'latestPresentationMarks':'latestManuscriptMarks';
 const left=parts(before,oldSource,ppt),right=parts(after,source,ppt);
 const carry={...before[field]},prev=before.latestAIEdit;
 const ai=origin==='mcp'&&!!batch,join=ai&&prev?.editBatchId===batch&&prev.field===field;
 const changes=join?{...carry}:{},summary=new Map(join?prev.summary.map(x=>[x.id,x]):[]);
 const moved=ai&&!ppt?repartition(left,right,join?carry:null):new Map();
 let written=false;
 for(const [id,row] of right){
  const prior=left.get(id),old=prior?.text||'',next=row.text;
  const projected=moved.get(id);
  if(!projected&&(old===next||(!prior&&row.heading)))continue;
  const a=row.plain?old:visibleText(old),b=row.plain?next:visibleText(next),m=carry[id];
  if(!projected&&(!ai||a===b)){
   if(m){
    const r=a===b?{...m,version:token(next)}:remap(m,old,next,a,b);
    if(r)carry[id]=r;else delete carry[id];
    if(join&&r)changes[id]=r;
   }
   continue;
  }
  const original=join&&m?.version===token(old)&&m.deletions?baseline(a,m):a;
  const d=projected||revisionDiff(original,b);
  if(!d.deletions.length&&!d.ranges.length){
   if(!projected||join&&changes[id])written=true;
   delete changes[id];summary.delete(id);continue;
  }
  written=true;
  changes[id]={version:token(next),...d};
  summary.set(id,{id,title:row.title,added:d.ranges.reduce((n,[l,r])=>n+r-l,0),
   deleted:d.deletions.reduce((n,e)=>n+e.text.length,0),removed:d.deletions.map(e=>e.text).join(' / ').slice(0,500)});
 }
 for(const id of left.keys())if(!right.has(id)){delete carry[id];delete changes[id];summary.delete(id);}
 if(written){
  after.latestAIEdit={editBatchId:batch,baseRevision:join?prev.baseRevision:revision-1,
   revision,field,at:new Date().toISOString(),summary:[...summary.values()]};
  after[field]=changes;
 }else{
  if(prev)after.latestAIEdit=prev;else delete after.latestAIEdit;
  if(before[field])after[field]=carry;else delete after[field];
 }
}
module.exports={update};
