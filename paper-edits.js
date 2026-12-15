'use strict';
// Called after anchors have moved and before snapshot persistence. "mcp" is the
// workstation's writing channel. Saves from the browser never start an AI batch.
const full=require('./full-manuscript'),visible=require('./manuscript-preview').visibleText;
const {token}=require('./results-workspace'),{diffText}=require('./text-diff');
function parts(s,source){
 const rows=new Map();
 for(const chapter of full.entries(s))for(const r of chapter.rows)
  rows.set(JSON.stringify([r.nodeId,r.sectionId||'']),{title:r.title||chapter.title,text:r.text});
 const refs=full.references(s);
 if(refs)rows.set(JSON.stringify(['@references','']),{title:'参考文献',text:refs});
 for(const p of source.paragraphs||[]){
  const text=s.manuscript?.edits?.[p.id]?.text??p.text;
  if(typeof text==='string')rows.set(JSON.stringify(['@input',p.id]),{title:'导入文稿 · '+p.id,text,plain:true});
 }
 return rows;
}
function remap(m,old,next,plain){
 if(m.version!==token(old))return null;
 const a=plain?old:visible(old),b=plain?next:visible(next);
 const map=require('./comment-anchors').mapRange;
 function move(ranges){
  const kept=[];
  for(const [start,end] of ranges||[]){
   const hit=map(a,b,start,end);
   if(hit&&b.slice(hit.start,hit.end)===a.slice(start,end))kept.push([hit.start,hit.end]);
  }
  return kept;
 }
 return {version:token(next),ranges:move(m.ranges),unresolved:move(m.unresolved)};
}
function update(before,after,source,revision,origin){
 if(require('./paper-presets').workspaceFamily(after)!=='paper')return;
 const left=parts(before,source),right=parts(after,source),changes={},summary=[];
 const prev={...before.latestManuscriptMarks};
 for(const id of new Set([...left.keys(),...right.keys()])){
  const a=left.get(id),b=right.get(id),old=a?.text||'',next=b?.text||'';
  if(old===next)continue;
  if(origin!=='mcp'){
   if(prev[id]){
    const record=b&&remap(prev[id],old,next,b.plain);
    if(record)prev[id]=record;else delete prev[id];
   }
   continue;
  }
  const plain=(a||b).plain,x=plain?old:visible(old),y=plain?next:visible(next);
  const record=full.revisionRanges(old,next,plain);
  changes[id]=record;
  const removed=diffText(y,x).runs.filter(r=>r.added).map(r=>r.text);
  summary.push({id,title:(b||a).title,added:record.ranges.reduce((n,[l,r])=>n+r-l,0),
   deleted:removed.reduce((n,x)=>n+x.length,0),formatOnly:x===y,coarse:!!record.unresolved,
   removed:removed.join(' / ').slice(0,500)});
 }
 if(summary.length){
  after.latestAIEdit={revision,at:new Date().toISOString(),summary};
  after.latestManuscriptMarks=changes;
 }else{
  if(before.latestAIEdit)after.latestAIEdit=before.latestAIEdit;else delete after.latestAIEdit;
  if(before.latestManuscriptMarks)after.latestManuscriptMarks=prev;else delete after.latestManuscriptMarks;
 }
}
module.exports={update};
