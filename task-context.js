'use strict';
const crypto=require('node:crypto'),M=require('./material-records');
const token=value=>'sha256:'+crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
function catalog(packet){const r=packet.record;
 if(r.galleryCoverId)return {id:r.id,title:r.title,type:r.type,...(r.figureCount!==undefined?{figureCount:r.figureCount}:{}),uses:r.uses.map(u=>({nodeId:u.nodeId,purpose:u.purpose?.slice(0,120)})),
  album:{count:M.links(r).filter(e=>e.kind==='component').length,coverId:r.galleryCoverId,sections:Object.keys(r.gallerySections||{}).length},
  version:packet.expectedBase,staleCount:packet.staleSources.length,readWith:'read_materials(materialId)',complete:false};
 return {id:r.id,title:r.title,type:r.type,...(r.figureCount!==undefined?{figureCount:r.figureCount}:{}),uses:r.uses.map(u=>({nodeId:u.nodeId,purpose:u.purpose?.slice(0,120)})),links:M.links(r),recording:r.recording,version:packet.expectedBase,staleSources:packet.staleSources,readWith:'read_materials(materialId)',complete:false};}
// Keep a small index in the requesting MCP connection, including for projects
// served by short-lived relay processes. Store hashes only, never document text.
// Without an explicit receipt every request is a fresh read.
function receiptIndex(){
 const receipts=new Map();
 return function prepare(input){
  const {knownVersion,knownVersions,...query}=input;
  const scope=token(query),prior=receipts.get(knownVersion);
  const previous=prior?.scope===scope?prior.versions:null;
  const known={...previous,...knownVersions};
  return {args:{...query,knownVersions:known},finish(result){
   if(!Array.isArray(result.items)||!Array.isArray(result.unchanged))return result;
   const versions=Object.create(null);
   for(const id of result.unchanged)versions[id]=known[id];
   for(const item of result.items)versions[item.id]=item.version;
   if(previous){
    // Deferred items have not disappeared. They must be read before reuse.
    const deferred=new Set(result.deferred.map(item=>item.id));
    const absent=Object.keys(previous).filter(id=>!Object.hasOwn(versions,id)&&!deferred.has(id));
    if(absent.length&&result.complete)result.noLongerInScope=absent;
   }
   if(!result.complete)return result;
   const receipt=token([scope,Object.keys(versions).sort().map(id=>[id,versions[id]])]);
   if(previous&&knownVersion===receipt&&!result.items.length){
    return {...result,unchanged:[],notModified:true,readVersion:receipt};
   }
   if(receipts.size>=48)receipts.delete(receipts.keys().next().value);
   receipts.set(receipt,{scope,versions});
   return {...result,readVersion:receipt};
  }};
 };
}
function create(store){
 return function read(a){
  const row=store.get(a.projectId);if(!row)throw Error('项目不存在');const s=row.state;
  if(a.nodeId&&!s.blueprint.nodes.some(n=>n.id===a.nodeId))throw Error('章节不存在');
  const items=[],unchanged=[],deferred=[],known=a.knownVersions||{},max=a.maxChars||12000;let used=0;
  const targeted=a.materialIds?.length||a.commentIds?.length||a.textTargets?.length||a.include?.length;
  function add(key,kind,content,readWith){
   const id=a.projectId+':'+key,version=token([id,content]);
   if(known[id]===version){unchanged.push(id);return;}
   const item={id,kind,version,content},chars=JSON.stringify(item).length;
   if(used+chars>max){deferred.push({id,kind,chars,readWith});return;}
   items.push(item);used+=chars;
  }
  if(!targeted||a.materialIds?.length){
   const files=store.assets(s.assetsProject||a.projectId),snapshot=M.snapshot(s,files);
   if(a.materialIds?.length){for(const id of a.materialIds)add('material:'+id,'evidence',snapshot.packet(id),'read_materials(materialId)');}
   else{
    const rows=M.visible(snapshot.records).filter(r=>!a.nodeId||r.uses.some(u=>u.nodeId===a.nodeId));
    const offset=a.materialOffset||0,limit=a.materialLimit||15;
    for(const r of rows.slice(offset,offset+limit))add('material-index:'+r.id,'evidence-index',catalog(snapshot.packet(r.id)),'read_materials(materialId)');
    if(offset+limit<rows.length)deferred.push({kind:'evidence-index',nextOffset:offset+limit,total:rows.length,readWith:'read_task_context(materialOffset)'});
   }
  }
  for(const fact of s.knowledge||[])if(fact.kind==='事实'&&fact.status==='已确认'&&fact.enabled!==false&&!['superseded','retired'].includes(fact.lifecycle)&&(!a.nodeId||!fact.nodeId||fact.nodeId===a.nodeId))
   add('fact:'+fact.id,'confirmed-fact',{id:fact.id,text:fact.body||fact.title,source:fact.source,nodeId:fact.nodeId},'read_project_section');
  if(a.commentIds?.length){
   const reader=require('./comment-feed').createReader({...store,get:id=>id===a.projectId?row:store.get(id)});
   const packet=reader.read({projectId:a.projectId,ids:a.commentIds,context:'quote',replies:'none'});
   for(const {readVersion,...comment} of packet.items)add('comment:'+comment.id,'comment',comment,'read_comments');
   for(const context of packet.contexts)add('context:'+context.id,'target-text',context,'read_comments');
  }else if(!targeted){
   const src=require('./relations').sourceFor(store,s);
   const pending=require('./comment-feed').collect(s,src).filter(c=>c.status!=='done'&&c.workflowStage!=='review'&&(!a.nodeId||c.workflowNode===a.nodeId||s.blueprint.nodes.find(n=>n.id===a.nodeId)?.comments.includes(c.id)));
   const offset=a.commentOffset||0,limit=a.commentLimit||10;
   for(const c of pending.slice(offset,offset+limit))add('comment-index:'+c.id,'comment-index',{id:c.id,text:(c.text||'').slice(0,120),status:c.status,complete:false},'read_comments');
   if(offset+limit<pending.length)deferred.push({kind:'comment-index',nextOffset:offset+limit,total:pending.length,readWith:'read_task_context(commentOffset)'});
  }
  for(const target of a.textTargets||[]){
   const r=require('./full-manuscript').find(s,target.nodeId,target.sectionId||'');
   const paragraphs=r.text.split(/\n\s*\n/),offset=target.offset||0,limit=target.limit||1;
   paragraphs.slice(offset,offset+limit).forEach((text,i)=>add('text:'+target.nodeId+':'+(target.sectionId||'')+':'+(offset+i),'target-text',{nodeId:target.nodeId,sectionId:target.sectionId||'',paragraph:offset+i,text},'read_manuscript_section'));
   if(offset+limit<paragraphs.length)deferred.push({kind:'target-text',nodeId:target.nodeId,sectionId:target.sectionId||'',nextOffset:offset+limit,total:paragraphs.length,readWith:'read_task_context(textTargets)'});
  }
  if(a.include?.includes('plan')){if(!a.nodeId)throw Error('读取方案须指定章节');const B=require('./writing-brief');for(const [field,text] of Object.entries(B.read(s,a.nodeId)))if(text)add('plan:'+a.nodeId+':'+field,'writing-plan',{field,text},'read_writing_brief');}
  if(a.include?.includes('rules')&&store.db&&require('./paper-presets').workspaceFamily(s)==='paper'){
   const {core,version}=require('./rule-center').resolve(store,a.projectId,'core',a.nodeId);
   add('paper-core','writing-rule',{version,core},'read_task_context(include=[rules], maxChars=24000)');
  }
  if(a.include?.includes('rules'))for(const k of s.knowledge||[])if(k.kind==='写作原则'&&k.enabled!==false&&k.lifecycle!=='superseded'&&(!k.nodeId||k.nodeId===a.nodeId))add('rule:'+k.id,'writing-rule',{id:k.id,text:k.body||k.title,nodeId:k.nodeId},'read_project_section(section=rules)');
  if(a.include?.includes('rules') && store.db)for(const rule of require('./comment-learning').activeRules(store,a.projectId,null,a.nodeId))add('skill-rule:'+rule.id,'writing-rule',{skill:rule.skill,text:rule.text,nodeId:rule.nodeId},'read_skill_learning');
  return {projectId:a.projectId,revision:row.revision,items,unchanged,deferred,contentChars:used,complete:deferred.length===0};
 };
}
const conditionalReads=new Set(['read_asset_text','read_chapter_workflow','read_argument_draft','read_section_manuscript','read_material_analysis','read_materials','read_material_preview','read_manuscript_section','read_writing_brief','read_bibliography']);
function conditional(name,input,result){
 const {knownVersion,...scope}=input,{revision,updatedAt,...content}=result;
 const readVersion=token([name,scope,content]);
 return knownVersion===readVersion?{projectId:input.projectId,revision,readVersion,unchanged:true}:{...result,readVersion,unchanged:false};
}
module.exports={create,receiptIndex,catalog,token,conditionalReads,conditional};
