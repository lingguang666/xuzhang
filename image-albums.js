// An album is an ordered set of references. The individual assets never move.
const ImageAlbums=(()=>{
 'use strict';
 const server=typeof module!=='undefined'&&module.exports;
 const records=()=>server?require('./material-records'):MaterialRecords;
 const planner=()=>server?require('./image-album-plan'):ImageAlbumPlan;
 const active=r=>!['retired','superseded'].includes(r.lifecycle);
 function candidates(s,assets,editing=''){
  const M=records(),cards=server?require('./material-card-groups'):MaterialCardGroups;
  const rows=M.list(s,assets);
  const taken=new Set(rows.filter(r=>active(r)&&r.id!==editing).flatMap(r=>M.links(r)
   .filter(e=>['component','preview'].includes(e.kind)).map(e=>e.targetId)));
  return cards.build(rows,s,{sources:true}).cards.filter(c=>{
   const r=c.record;
   return c.type==='图片'&&!c.album&&r.file&&!r.galleryCoverId&&c.category!=='组合图'
    &&!c.components.length&&!c.data.length&&!c.scripts.length&&!taken.has(r.id)
    &&!taken.has(r.assetId)&&r.display!=='main'&&planner().eligibleName(r.file.name);
  }).map(c=>c.record);
 }
 function label(value){
  if(typeof value!=='string'||!value.trim()||value.trim().length>120)throw Error('请为图集填写 1 至 120 字的名称');
  return value.trim();
 }
 function uses(rows){
  const mapped=new Map();
  for(const r of rows)for(const use of r.uses||[])if(!mapped.has(use.nodeId))mapped.set(use.nodeId,{nodeId:use.nodeId,purpose:'',relation:''});
  return [...mapped.values()];
 }
 function create(s,assets,groups){
  const M=records(),eligible=candidates(s,assets),byId=new Map();
  for(const r of eligible){byId.set(r.id,r);byId.set(r.assetId,r);}
  const draft={...s,materialRecords:{...s.materialRecords}},seen=new Set(),created=[];
  let count=0,requested=0;
  for(const g of groups){
   const ids=[];
   for(const k of g.ids){
    requested++;
    const r=byId.get(k);if(!r)continue;
    const key=r.file.sha256||r.assetId;
    if(seen.has(key))continue;
    seen.add(key);ids.push(r.id);
   }
   if(ids.length<2){for(const k of ids){const r=byId.get(k);seen.delete(r.file.sha256||r.assetId);}continue;}
   for(const group of planner().split({...g,title:label(g.title?.slice(0,120)),ids})){
    const members=group.ids.map(k=>byId.get(k));
    const id='m-'+crypto.randomUUID();
    const cover=byId.get(g.coverId)?.id;
    const record={...M.empty(id),type:'图片',title:label(group.title),uses:uses(members),
     galleryCoverId:group.ids.includes(cover)?cover:group.ids[0],
     links:group.ids.map(targetId=>({kind:'component',targetId,label:''}))};
    M.save(draft,assets,record,'',true);
    created.push({id,title:group.title,count:members.length});count+=members.length;
   }
  }
  if(created.length)s.materialRecords=draft.materialRecords;
  return {created,skipped:requested-count};
 }
 // Keep any labels, section boundaries and non-component relationships on an existing album.
 function edit(s,assets,id,update,base){
  const M=records(),all=M.list(s,assets),found=all.find(r=>r.id===id);
  if(!found?.galleryCoverId||!active(found))throw Error('图集不存在或已停用');
  if(update.dissolve)return M.save(s,assets,{...found,lifecycle:'retired'},base);
  const links=M.links(found),prior=new Map(links.filter(e=>e.kind==='component').map(e=>[e.targetId,e]));
  const pool=new Map(candidates(s,assets,id).map(r=>[r.id,r]));
  const ids=update.ids,chosen=new Set(ids);
  if(chosen.size!==ids.length||ids.length<2||ids.length>300)throw Error('一册需包含 2 至 300 张不同的图片');
  if(!chosen.has(update.coverId))throw Error('请从图集中选择封面');
  if(ids.some(k=>!prior.has(k)&&!pool.has(k)))throw Error('有图片已归入其他图集或不再可用');
  const next={...found,title:label(update.title),galleryCoverId:update.coverId,
   links:[...ids.map(k=>prior.get(k)||{kind:'component',targetId:k,label:''}),...links.filter(e=>e.kind!=='component')]};
  if(found.gallerySections){
   const sections={};let heading;
   for(const k of prior.keys()){
    if(found.gallerySections[k])heading=found.gallerySections[k];
    if(chosen.has(k)&&heading){sections[k]=heading;heading='';}
   }
   next.gallerySections=sections;
  }
  const used=new Set(next.uses.map(u=>u.nodeId));
  next.uses=[...next.uses,...uses(all.filter(r=>chosen.has(r.id)&&!prior.has(r.id))).filter(u=>!used.has(u.nodeId))];
  // Do not silently acknowledge source revisions when only organising the album.
  const added=ids.filter(k=>!prior.has(k));
  const out=M.save(s,assets,next,base);
  const saved=s.materialRecords[id];
  saved.sourceVersions={...saved.sourceVersions};
  for(const k of added)saved.sourceVersions[k]=M.version(pool.get(k));
  for(const k of prior.keys())if(!chosen.has(k))delete saved.sourceVersions[k];
  return out;
 }
 return {create,edit,candidates};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ImageAlbums;
