'use strict';
const crypto=require('node:crypto');
const hash=x=>'sha256:'+crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function collect(s,source={}){const map=new Map();for(const c of [...(source.comments||[]),...(s.comments||[]),...(s.reviewOpinions||[])])map.set(c.id,{...c,...s.overrides?.[c.id]});return [...map.values()].filter(c=>!c.deletedAt&&!c.deleted&&c.status!=='deleted');}
const anchors=require('./comment-anchors'),version=hash;
function fieldText(s,c,loc){
 const n=s.blueprint.nodes.find(n=>n.id===c.workflowNode);
 if(!loc){
  if(c.workflowStage==='argument')return n?.[c.workflowField||'logic']||'';
  if(c.workflowStage==='review')return require('./methods-workspace').reviewRead(s,n).report||'';
  try{return require('./full-manuscript').find(s,c.workflowNode,c.workflowTarget?.sectionId||'').text;}catch{return '';}
 }
 try{
  if(loc.kind==='material-analysis')return require('./material-analysis').entries(s,n.id).find(item=>item.id===loc.findingId)?.finding||'';
  if(loc.kind==='methods'){const doc=require('./methods-workspace').read(s,n,loc.stage||'argument');return String((loc.cardId?doc.cards?.find(x=>x.id===loc.cardId):doc)?.[loc.field]||'');}
  if(loc.kind==='results'){const value=require('./results-workspace').read(s,n,loc.sectionId,loc.stage)?.[loc.field];return typeof value==='string'?value:JSON.stringify(value??'');}
  if(loc.kind==='check')return String(require('./chapter-checks').packet(s,n).items.find(x=>x.id===loc.itemId)?.[loc.field]||'');
  if(loc.kind==='report')return String(require('./methods-workspace').reviewRead(s,n)?.[loc.field]||'');
  if(loc.kind==='presentation')return require('./presentation-workspace').hosts(s).find(h=>h.location.slideId===loc.slideId&&h.location.field===loc.field&&h.node===c.workflowNode)?.text||'';
  if(loc.kind==='manuscript-heading')return require('./full-manuscript').headingHosts(s).find(h=>h.heading===loc.field&&h.node===c.workflowNode&&h.section===(c.workflowTarget.sectionId||''))?.text||'';
 }catch{}
 return '';
}
function guard(s,source,a){const cs=new Map(collect(s,source).map(c=>[c.id,c]));for(const id of [...(a.commentIds||[]),...(a.commentRefs||[]).map(r=>r.id)])if(!cs.has(id))throw Error('关联批注已失效，请重新读取当前批注');for(const r of a.commentRefs||[])if(version(cs.get(r.id))!==r.version)throw Error('关联批注已有更新，请重新读取后修改');}
function stamp(before,after,sourceBefore,sourceAfter,revision){if(before)require("./comment-anchors").track(before,after,sourceBefore,sourceAfter);const prior=new Map(collect(before||{},sourceBefore).map(c=>[c.id,c])),metadata={};for(const c of collect(after,sourceAfter))metadata[c.id]=prior.has(c.id)&&version(prior.get(c.id))===version(c)?before?.commentUpdates?.[c.id]||{revision:0,at:c.date||''}:{revision,at:new Date().toISOString()};after.commentUpdates=metadata;}
function scope(c,s,a){return (!a.nodeId||c.workflowNode===a.nodeId||s.blueprint?.nodes.find(n=>n.id===a.nodeId)?.comments?.includes(c.id))&&(!a.status||c.status===a.status)&&(a.scope==='all'||(a.scope==='review'?c.workflowStage==='review':c.workflowStage!=='review'));}
function summary(c,s){return {id:c.id,version:version(c),...(['analysis','writing','integration'].includes(c.reviewHint)?{reviewHint:c.reviewHint}:{}),author:c.author||'',...(c.authorRole?{authorRole:c.authorRole,issueKey:c.issueKey}:{}),stage:c.workflowStage||'source',nodeId:c.workflowNode||null,status:c.status,updatedAt:s.commentUpdates?.[c.id]?.at||c.date||null,summary:(c.text||'').slice(0,120),textChars:(c.text||'').length,quoteChars:(c.quote||'').length,replies:(c.replies||[]).length};}
function createReader(store){
 const snapshots=new Map(),source=s=>require('./relations').sourceFor(store,s);
 function list(a){
  const current=store.get(a.projectId);if(!current)throw Error('项目不存在');
  const key=JSON.stringify([a.projectId,a.nodeId||'',a.scope||'all',a.status||'']);let snap,index=0;
  if(a.pageToken){const saved=snapshots.get(a.pageToken);if(!saved||saved.key!==key)throw Error('批注分页已失效或范围不一致，请重新读取');({snap,index}=saved);}
  else{
   let before=null;
   if(a.since){let cursor;try{cursor=JSON.parse(Buffer.from(a.since,'base64url').toString())}catch{throw Error('批注游标无效')}
    if(cursor.key!==key||!Number.isSafeInteger(cursor.revision)||cursor.revision>current.revision)throw Error('批注游标不属于当前范围');
    const old=store.db.prepare('SELECT body FROM revisions WHERE project_id=? AND revision=?').get(a.projectId,cursor.revision);if(!old)throw Error('批注基线已失效，请不带since重新读取');const state=require('./project-archive').fromDisk(store.db,a.projectId,JSON.parse(old.body));before=new Map(collect(state,source(state)).filter(c=>scope(c,state,{...a,scope:a.scope||'all'})).map(c=>[c.id,version(c)]));
   }
   const all=collect(current.state,source(current.state)).filter(c=>scope(c,current.state,{...a,scope:a.scope||'all'}));
   const changed=all.filter(c=>!before||before.get(c.id)!==version(c)).sort((x,y)=>(current.state.commentUpdates?.[y.id]?.revision||0)-(current.state.commentUpdates?.[x.id]?.revision||0)||String(y.date||'').localeCompare(String(x.date||''))||x.id.localeCompare(y.id));
   snap={revision:current.revision,total:all.length,items:changed.map(c=>summary(c,current.state)),cursor:Buffer.from(JSON.stringify({key,revision:current.revision})).toString('base64url')};
  }
  const live=new Set(collect(current.state,source(current.state)).map(c=>c.id)),items=[];let chars=0;
  while(index<snap.items.length&&items.length<(a.limit||20)){const item=snap.items[index];if(!live.has(item.id)){index++;continue}const size=JSON.stringify(item).length;if(items.length&&chars+size>6000)break;items.push(item);chars+=size;index++;}
  let nextPageToken;if(index<snap.items.length){nextPageToken=crypto.randomUUID();snapshots.set(nextPageToken,{key,snap,index});while(snapshots.size>60)snapshots.delete(snapshots.keys().next().value);}
  return {revision:current.revision,snapshotRevision:snap.revision,total:snap.total,items,complete:!nextPageToken,...(nextPageToken?{nextPageToken}:{cursor:snap.cursor}),readWith:'read_comments',instruction:'摘要不是批注全文；按编号读取需要处理的批注。读取不表示完成。跨对话缺少原内容时先读当前目录，不沿用已读假设。'};
 }
 function read(a){
  const r=store.get(a.projectId);if(!r)throw Error('项目不存在');const s=r.state,src=source(s),all=new Map(collect(s,src).map(c=>[c.id,c])),paragraphs=require('./draft-edit').currentParagraphs(src,s),contexts=new Map();
  let manuscriptHosts;
  const items=a.ids.map(id=>{const c=all.get(id);if(!c)throw Error('请求的批注已不可用，请重新读取当前目录');const v=version(c);let readVersion;const localContexts=new Map();
   const out={...summary(c,s),readVersion,text:c.text||'',quote:c.quote||'',...(c.aiTarget?{aiTarget:c.aiTarget,problem:c.problem,solution:c.solution,basis:c.basis,alternative:c.alternative,question:c.question}:{}),anchorNeedsReview:!!c.anchorNeedsReview,segments:(c.segments||[]).map((seg,i)=>{
    const p=paragraphs.find(p=>p.id===seg.block),trace=p&&anchors.paragraphTrace(c,i,p.text);
    return trace?{...seg,start:trace.start,end:trace.end,change:trace.change,...(trace.approximate?{approximate:true}:{})}:seg;
   }),target:c.workflowTarget?{location:c.workflowTarget.location,key:c.workflowTarget.key,label:c.workflowTarget.label,sectionId:c.workflowTarget.sectionId||'',start:c.workflowTarget.start,end:c.workflowTarget.end,offsetBasis:'saved-text'}:undefined};
   if(a.replies==='all')out.replies=c.replies||[];else if(a.replies==='latest')out.replies=(c.replies||[]).slice(-1);else delete out.replies;
   if(a.context&&a.context!=='none'){out.contextIds=[];for(const seg of out.segments){const i=paragraphs.findIndex(p=>p.id===seg.block);if(i<0)continue;for(let j=Math.max(0,i-(a.context==='neighbors'?1:0));j<=Math.min(paragraphs.length-1,i+(a.context==='neighbors'?1:0));j++){const p=paragraphs[j];const start=a.context==='quote'?Math.max(0,seg.start-200):0,end=a.context==='quote'?Math.min(p.text.length,seg.end+200):p.text.length,key=a.context==='quote'?p.id+':'+start+':'+end:p.id;localContexts.set(key,{id:key,paragraphId:p.id,start,end,text:p.text.slice(start,end)});out.contextIds.push(key)}}
    if(c.aiTarget?.kind==='task'){
     const t=s.software?.tasks.find(t=>t.id===c.taskId),field=c.aiTarget.field;
     const text=[].concat(t?.[field]||[]).join('\n'),start=text.indexOf(c.quote);
     if(start<0)out.contextNeedsRelocation=true;
     else {const key='task:'+c.taskId+':'+field;localContexts.set(key,{id:key,taskId:c.taskId,field,text:text.slice(Math.max(0,start-200),start+c.quote.length+200)});out.contextIds.push(key);}
    }
    if(!(c.segments||[]).length&&c.workflowNode){
     const loc=c.workflowTarget?.location;
     let hit;
     if((!loc||loc.kind==='presentation'||loc.kind==='manuscript-heading')&&(c.workflowStage==='manuscript'||anchors.hasSavedSelection(c)||(!c.workflowStage&&c.currentAnchor))){
      manuscriptHosts||=anchors.manuscriptHosts(s);
      hit=anchors.resolve(c,manuscriptHosts);
     }else{
      const text=fieldText(s,c,loc),host={node:c.workflowNode,section:c.workflowTarget?.sectionId||'',text};
      hit=anchors.resolve(c,[host]);
      if(!hit&&c.quote){const at=text.indexOf(c.quote);if(at>=0&&at===text.lastIndexOf(c.quote))hit={host,start:at,end:at+c.quote.length};}
     }
     if(!hit){out.contextNeedsRelocation=true;}
     else{
      const nearby=!!(hit.relocated||hit.approximate),sectionId=hit.host.section||'';
      if(nearby)out.contextNeedsRelocation=true;
      out.anchor={nodeId:c.workflowNode,sectionId,location:loc,start:hit.start,end:hit.end,offsetBasis:'current-text',status:nearby?'nearby':'exact',change:hit.change};
      const start=Math.max(0,hit.start-200),end=Math.min(hit.host.text.length,hit.end+200);
      const key='workflow:'+c.workflowNode+':'+hash([sectionId,loc||null,start,end]);
      localContexts.set(key,{id:key,nodeId:c.workflowNode,sectionId,location:loc,start,end,text:hit.host.text.slice(start,end),...(nearby?{relocated:true}:{})});out.contextIds.push(key);
     }
    }
    out.contextIds=[...new Set(out.contextIds)];
   }
   for(const [key,context] of localContexts){context.version=hash([a.projectId,context]);}
   readVersion=hash([a.projectId,v,a.context||'none',a.replies||'none',[...localContexts.values()],out.anchor,!!out.contextNeedsRelocation]);out.readVersion=readVersion;
   if(a.knownVersions?.[id]===readVersion){return {id,version:v,readVersion,unchanged:true};}
   for(const [key,context] of localContexts)contexts.set(key,a.knownContextVersions?.[key]===context.version?{id:key,version:context.version,unchanged:true}:context);
   return out;
  });return {revision:r.revision,items,contexts:[...contexts.values()]};
 }
 return {list,read};
}
module.exports={collect,version,guard,stamp,createReader,summary,fieldText};
