// One material record, multiple chapter uses. Reads never migrate or mutate state.
const MaterialRecords=(()=>{
 const types=['图片','数据','绘图脚本','表格','文献','实验记录','其他'];
 const infer=a=>/\.pdf$/i.test(a.name)?'文献':/\.(png|jpe?g|webp|gif|bmp|tiff?)$/i.test(a.name)?'图片':/\.(py|r|m|ipynb|jl|js)$/i.test(a.name)?'绘图脚本':/\.(csv|tsv|xlsx|xls|xlsm|xlsb|ods|json)$/i.test(a.name)?'数据':a.category==='图片'?'图片':a.category==='参考资料'?'文献':types.includes(a.category)?a.category:'其他';
 const empty=id=>({id,title:'',type:'其他',assetId:'',description:'',uses:[],relatedIds:[],recording:{duration:null,validIntervals:[],analysisIntervals:[],timeZero:'',note:''},preview:{xColumn:0,yColumn:1,sheet:''},sourceVersions:{}});
 function legacy(s){const rows=[];for(const n of s.blueprint?.nodes||[]){const w=s.paperWorkflow?.nodes?.[n.id]||{};const add=(key,title,text,purpose='',relation='')=>{if(!text?.trim())return;const id='m-legacy-'+encodeURIComponent(n.id).replace(/%/g,'-')+'-'+key;rows.push({...empty(id),title,description:text,uses:[{nodeId:n.id,purpose,relation}],legacy:true});};
  add('evidence',(n.part||n.title)+' · 原有依据',n.evidence,n.claim,n.question);
  const logic=n.logic||w.argumentDraft||'';if(logic.startsWith('# 方法论证 v1\n')){try{const d=JSON.parse(logic.slice('# 方法论证 v1\n'.length));d.cards.forEach((c,i)=>add('method-'+i,c.title,[c.design,c.facts,c.sources].filter(Boolean).join('\n\n'),c.question,c.reasoning));add('notes',(n.part||n.title)+' · 补充材料',d.notes,d.goal);}catch{add('logic',(n.part||n.title)+' · 既有论证',logic);}}
  else if(logic.startsWith('# 引言论证 v2\n')){try{const d=JSON.parse(logic.slice('# 引言论证 v2\n'.length));d.cards.forEach((c,i)=>add('intro-'+i,c.title,[c.work,c.evidence].filter(Boolean).join('\n\n'),[c.why,c.response].filter(Boolean).join('\n'),c.reasoning));add('fulltext',(n.part||n.title)+' · 完整论证',d.fullText,d.goal,d.task);}catch{add('logic',(n.part||n.title)+' · 既有论证',logic);}}
  else add('logic',(n.part||n.title)+' · 既有论证',logic,n.question,n.claim);
  for(const [sid,section]of Object.entries(w.resultsSections||{})){const m=section.materials;if(m)add('result-'+encodeURIComponent(sid).replace(/%/g,'-'),(n.part||n.title)+' · '+sid+'材料',[m.sources,m.previews].filter(Boolean).join('\n\n'),m.needs);}
 }return rows;}
 // Keep the original, manuscript and source graph intact. Project a live album
 // from its saved order so restoring a picture also restores its place and cover.
 const deletedImage=r=>r?.lifecycle==='retired'&&!!r.imageDeletion;
 function albumView(r,removed){
  if(!r.galleryCoverId||!removed.size||!links(r).some(e=>e.kind==='component'&&removed.has(e.targetId)))return;
  const sections={};
  let heading,first;
  r.links=links(r).filter(e=>{
   if(e.kind!=='component')return true;
   heading=r.gallerySections?.[e.targetId]||heading;
   if(removed.has(e.targetId))return false;
   first||=e.targetId;
   if(heading){sections[e.targetId]=heading;heading='';}
   return true;
  });
  if(!first)r.lifecycle='retired';
  else if(removed.has(r.galleryCoverId))r.galleryCoverId=first;
  if(r.gallerySections)r.gallerySections=sections;
 }
 function setImageDeleted(s,assets,id,base,remove){
  const {record,expectedBase}=packet(s,assets,id);
  if(!base||expectedBase!==base||deletedImage(record)===remove)throw Error('图片状态已变化，请重新打开图片');
  if(!record.file||infer(record.file)!=='图片'||record.file.project!==s.project?.id||
     (remove&&['retired','superseded'].includes(record.lifecycle)))throw Error('请选择当前项目的已导入图片');
  const next={...record};
  if(remove){
   next.imageDeletion={previousLifecycle:record.lifecycle||null};
   next.lifecycle='retired';
  }else{
   if(next.imageDeletion.previousLifecycle==='active')next.lifecycle='active';
   else delete next.lifecycle;
   delete next.imageDeletion;
  }
  const draft={...s,materialRecords:{...s.materialRecords}};
  save(draft,assets,next,base);
  s.materialRecords=draft.materialRecords;
 }
 function list(s,assets=[]){const files=new Map(assets.map(a=>[a.id,a]));const rows=new Map([...legacy(s),...assets.map(a=>({...empty(a.id),title:a.name,type:infer(a),assetId:a.id,description:a.note||'',uses:a.part?[{nodeId:a.part,purpose:a.note||'',relation:''}]:[]}))].map(r=>[r.id,r]));for(const r of Object.values(s.materialRecords||{}))rows.set(r.id,structuredClone(r));const locations=new Map();
  const removed=new Set();
  for(const row of rows.values())if(deletedImage(row)){removed.add(row.id);removed.add(row.assetId);}
  for(const [sourceId,source] of Object.entries(s.documentFigures||{})){
   for(const item of source.items||[]){
    if(!locations.has(item.assetId))locations.set(item.assetId,[]);
    const {assetId,...position}=item;
    locations.get(assetId).push({sourceId,name:source.name,...position});
   }
  }
  return [...rows.values()].map(r=>{
   albumView(r,removed);
   const result={...r,file:files.get(r.assetId)||null};
   if(locations.has(r.assetId))result.figureSources=locations.get(r.assetId);
   if(s.documentFigures?.[r.assetId])result.figureCount=new Set(s.documentFigures[r.assetId].items.filter(x=>!removed.has(x.assetId)).map(x=>x.assetId)).size;
   return result;
  });
 }
 function version(r){const {file,updatedAt,sourceVersions,figureSources,figureCount,...d}=r;const R=typeof module!=='undefined'&&module.exports?require('./results-workspace'):ResultsWorkspace;return R.token(JSON.stringify([d,file?.sha256||'']));}
 function snapshot(s,assets=[]){
  const records=list(s,assets),byId=new Map(records.map(r=>[r.id,r])),versions=new Map();
  const token=id=>{if(!versions.has(id))versions.set(id,version(byId.get(id)||empty(id)));return versions.get(id);};
  const packet=id=>{const record=byId.get(id);if(!record)throw Error('材料不存在');return {record,expectedBase:token(id),staleSources:[...new Set([...record.relatedIds,...links(record).map(e=>e.targetId)])].filter(k=>record.sourceVersions[k]!==token(k))};};
  return {records,packet};
 }
 function packet(s,assets,id){return snapshot(s,assets).packet(id);}

 function validate(s,assets,d){if(!d||typeof d.id!=='string'||! /^(a-[a-f0-9]{16}|m-[a-zA-Z0-9-]{8,80})$/.test(d.id))throw Error('材料编号无效');
  for(const k of ['title','type','assetId','description'])if(typeof d[k]!=='string'||d[k].length>100000)throw Error('材料字段无效：'+k);
  if(d.dataCategory!==undefined&&(typeof d.dataCategory!=='string'||d.dataCategory.length>60))throw Error('数据分类最多 60 字');
  for(const key of ['shortCaption','writingNote']){
   if(d[key]!==undefined&&(typeof d[key]!=='string'||d[key].length>30000))throw Error('图表题注或配套说明格式无效');
  }
  if(!d.title.trim()||!types.includes(d.type))throw Error('请填写名称和有效类型');if(d.assetId&&!assets.some(a=>a.id===d.assetId))throw Error('文件不属于当前项目');
  if(!Array.isArray(d.uses)||d.uses.length>100)throw Error('章节用途无效');const seen=new Set();for(const u of d.uses){if(!s.blueprint.nodes.some(n=>n.id===u.nodeId)||seen.has(u.nodeId)||typeof u.purpose!=='string'||typeof u.relation!=='string')throw Error('章节用途无效或重复');seen.add(u.nodeId);}
  const all=list(s,assets);if(d.assetId&&all.some(r=>r.id!==d.id&&r.assetId===d.assetId))throw Error('此文件已有共用记录，请编辑该文件的完整信息');if(!Array.isArray(d.relatedIds)||d.relatedIds.some(id=>id===d.id||!all.some(r=>r.id===id))||new Set(d.relatedIds).size!==d.relatedIds.length)throw Error('关联材料无效');
  const r=d.recording;if(!r||!(r.duration===null||Number.isFinite(r.duration)&&r.duration>0)||typeof r.timeZero!=='string'||typeof r.note!=='string')throw Error('录制信息无效');
  for(const k of ['validIntervals','analysisIntervals']){if(!Array.isArray(r[k])||r[k].length>500)throw Error('时间区间无效');let end=-Infinity;for(const v of r[k]){if(!Number.isFinite(v.start)||!Number.isFinite(v.end)||v.start<0||v.end<=v.start||v.start<end||r.duration!==null&&v.end>r.duration||typeof v.reason!=='string')throw Error('区间须按秒递增、不重叠且在总时长内，并记录依据');end=v.end;}}
  if(r.analysisIntervals.some(v=>!r.validIntervals.some(w=>v.start>=w.start&&v.end<=w.end)))throw Error('分析区间须位于已记录的有效区间内');
  if(!d.preview||!['xColumn','yColumn'].every(k=>Number.isSafeInteger(d.preview[k])&&d.preview[k]>=0&&d.preview[k]<200)||typeof d.preview.sheet!=='string'||d.preview.xIsSeconds!==undefined&&typeof d.preview.xIsSeconds!=='boolean')throw Error('预览列设置无效');
 }
 function save(s,assets,d,expectedBase,syncSources=false){validate(s,assets,d);const old=list(s,assets).find(x=>x.id===d.id);if((old?version(old):'')!==expectedBase)throw Error('材料已变化，请重新读取后合并修改');const record=structuredClone(d);delete record.file;delete record.figureSources;delete record.figureCount;if(record.lifecycle!=='retired')delete record.imageDeletion;record.sourceVersions=old?.sourceVersions||{};if(syncSources){const lookup=new Map(list(s,assets).map(row=>[row.id,row]));record.sourceVersions=Object.fromEntries([...new Set([...record.relatedIds,...links(record).map(e=>e.targetId)])].map(id=>[id,version(lookup.get(id))]));}record.updatedAt=new Date().toISOString();s.materialRecords||={};s.materialRecords[record.id]=record;return {id:record.id};}
 const relationTypes=['component','preview','data','script','replaces'];
 function links(r){return r.links||[];}
 function visible(rows,{history=false,sources=false}={}){const replaced=new Set(rows.filter(r=>!['retired','superseded'].includes(r.lifecycle)).flatMap(r=>links(r).filter(e=>e.kind==='replaces').map(e=>e.targetId)));const nested=new Set(rows.filter(r=>!['retired','superseded'].includes(r.lifecycle)).flatMap(r=>links(r).filter(e=>['component','preview','data','script'].includes(e.kind)).map(e=>e.targetId)));return rows.filter(r=>history&&deletedImage(r)||(history||!['retired','superseded'].includes(r.lifecycle)&&!replaced.has(r.id))&&(sources||r.display==='main'||!nested.has(r.id)&&r.display!=='nested'));}
 const originalValidate=validate;
 validate=function(s,assets,d){originalValidate(s,assets,d);if(d.lifecycle!==undefined&&!['active','retired','superseded'].includes(d.lifecycle))throw Error('素材状态无效');if(d.display!==undefined&&!['auto','main','nested'].includes(d.display))throw Error('展示方式无效');if(d.links!==undefined&&(!Array.isArray(d.links)||d.links.length>300))throw Error('素材关系无效');if(d.coverId&&!links(d).some(e=>e.kind==='preview'&&e.targetId===d.coverId))throw Error('封面须选择已关联的数据预览');const rows=list(s,assets),seen=new Set();for(const e of links(d)){if(!relationTypes.includes(e.kind)||typeof e.label!=='string'||e.label.length>500||e.targetId===d.id||!rows.some(r=>r.id===e.targetId))throw Error('素材关系类型或目标无效');const key=e.kind+':'+e.targetId;if(seen.has(key))throw Error('素材关系重复');seen.add(key);}const graph=new Map(rows.map(r=>[r.id,links(r).filter(e=>e.kind!=='replaces').map(e=>e.targetId)]));graph.set(d.id,links(d).filter(e=>e.kind!=='replaces').map(e=>e.targetId));const active=new Set(),done=new Set();function visit(id){if(active.has(id))throw Error('组成和生成关系不能循环引用');if(done.has(id))return;active.add(id);for(const child of graph.get(id)||[])visit(child);active.delete(id);done.add(id);}visit(d.id);};
 // Only selected figures and their component materials are relevant to prose writing.
 function attachWritingNotes(state,packet){
  const records=Object.values(state.materialRecords||{});
  const byId=new Map(records.map(r=>[r.id,r]));
  const byAsset=new Map(records.filter(r=>r.assetId).map(r=>[r.assetId,r]));
  const notes=new Map();
  for(const block of packet.blocks)for(const figure of block.figures){
   let assetId=figure.id;
   if(figure.output?.startsWith('/api/'))assetId=new URL(figure.output,'http://localhost').searchParams.get('id')||assetId;
   const record=byId.get(figure.materialId)||byAsset.get(assetId)||byId.get(assetId);
   if(!record)continue;
   const selected=new Set();
   function visit(r){
    if(!r||selected.has(r.id))return;
    selected.add(r.id);
    const components=links(r).filter(edge=>edge.kind==='component');
    if(r.shortCaption||r.writingNote||components.length){
     notes.set(r.id,{materialId:r.id,title:r.title,shortCaption:r.shortCaption||'',writingNote:r.writingNote||'',
      ...(components.length?{components:components.map(({targetId,label})=>({materialId:targetId,label}))}:{})});
    }
    for(const edge of components)visit(byId.get(edge.targetId));
   }
   visit(record);
   const ids=[...selected].filter(id=>notes.has(id));
   if(ids.length)figure.writingNoteIds=ids;
   if(record.shortCaption)figure.caption=record.shortCaption;
  }
  if(notes.size)packet.figureWritingNotes=[...notes.values()];
  return packet;
 }
 return {deletedImage,setImageDeleted,attachWritingNotes,types,infer,empty,list,version,snapshot,packet,validate,save,legacy,relationTypes,links,visible};
})();
if(typeof module!=='undefined')module.exports=MaterialRecords;
