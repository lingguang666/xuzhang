// Independent explanation draft. Reading never creates project content.
const ArgumentDraft=(()=>{
 const empty=()=>({version:1,goal:'',units:[],gaps:'',checks:'',sourceSnapshot:''});
 const fingerprint=text=>(typeof module!=='undefined'&&module.exports?require('./results-workspace'):ResultsWorkspace).token(text);
 const source=(s,n)=>fingerprint(JSON.stringify([n.logic||'',n.claim||'',n.question||'',Object.values(s.materialRecords||{}).filter(r=>r.uses.some(u=>u.nodeId===n.id)),s.paperWorkflow?.nodes?.[n.id]?.argumentDraft||'']));
 const read=(s,n)=>structuredClone(s.paperWorkflow?.nodes?.[n.id]?.explanationDraft||empty());
 const base=(s,n)=>fingerprint(JSON.stringify([source(s,n),s.paperWorkflow?.nodes?.[n.id]?.explanationDraft||null]));
 const unit=(id)=>({id,title:'',parentId:'',purpose:'',explanation:'',introduces:'',sources:'',relatedIds:[],attachments:[]});
 function validate(d){
  if(!d||d.version!==1||!Array.isArray(d.units)||d.units.length>150)throw Error('论证草稿格式无效');
  for(const k of ['goal','gaps','checks','sourceSnapshot'])if(typeof d[k]!=='string')throw Error('字段无效：'+k);
  const ids=new Set();
  for(const u of d.units){for(const k of ['id','title','parentId','purpose','explanation','introduces','sources'])if(typeof u[k]!=='string')throw Error('解释单元字段无效：'+k);
   if(u.sectionId!==undefined&&typeof u.sectionId!=='string')throw Error('小节关联无效');
   if(u.analysisLevel!==undefined&&!['single','within','cross','insight'].includes(u.analysisLevel))throw Error('分析层级无效');
   if(u.phenomenonIds!==undefined&&(!Array.isArray(u.phenomenonIds)||u.phenomenonIds.some(x=>typeof x!=='string')))throw Error('现象关联无效');
   if(!u.id||ids.has(u.id))throw Error('解释单元编号重复或为空');ids.add(u.id);
   if(!Array.isArray(u.relatedIds)||u.relatedIds.some(x=>typeof x!=='string')||!Array.isArray(u.attachments))throw Error('关联格式无效');
   for(const a of u.attachments){if(!['image','table','source'].includes(a.kind))throw Error('资料类型无效');for(const k of ['id','title','assetId','content','locator'])if(typeof a[k]!=='string')throw Error('资料字段无效：'+k);if(a.kind==='image'&&!a.assetId)throw Error('图片须关联项目素材编号');}
  }
  for(const u of d.units){if(u.parentId&&(!ids.has(u.parentId)||u.parentId===u.id))throw Error('上级解释不存在');if(u.relatedIds.some(x=>!ids.has(x)||x===u.id))throw Error('交叉引用不存在');const seen=new Set([u.id]);let p=u.parentId;while(p){if(seen.has(p))throw Error('解释关系不能循环');seen.add(p);p=d.units.find(x=>x.id===p).parentId;}}
  if(JSON.stringify(d).length>500000)throw Error('论证草稿过长');
  return d;
 }
 function save(s,n,d,expected){validate(d);if(base(s,n)!==expected)throw Error('论证材料或草稿已变化，请重新读取合并；未覆盖');
  s.paperWorkflow||={version:1,active:'argument',nodes:{},history:[]};const w=s.paperWorkflow;w.nodes||={};w.nodes[n.id]||={};w.history||=[];
  w.history.push({kind:'explanation-draft',nodeId:n.id,at:new Date().toISOString(),before:read(s,n)});
  w.nodes[n.id].explanationDraft=structuredClone(d);
 }
 const packet=(s,n)=>({document:read(s,n),expectedBase:base(s,n),source:source(s,n),sourceChanged:!!read(s,n).sourceSnapshot&&read(s,n).sourceSnapshot!==source(s,n),history:(s.paperWorkflow?.history||[]).filter(x=>x.kind==='explanation-draft'&&x.nodeId===n.id),skill:'argument-refinement/references/explanation-draft.md'});
 const keys=['content','guidance','concerns'];
 function zones(s,id){
  const load=k=>({...{content:'',guidance:'',concerns:''},...s.argumentZones?.entries?.[k]});
  return {whole:load('whole'),chapter:load('chapter:'+id)};
 }
 function updateZones(s,id,changes){
  if((id!==undefined||Object.hasOwn(changes,'chapter'))&&!s.blueprint.nodes.some(n=>n.id===id))throw Error('论证章节不存在');
  const current=zones(s,id),updates=[];
  for(const [scope,values] of Object.entries(changes)){
   if(!['whole','chapter'].includes(scope)||!values||typeof values!=='object')throw Error('论证范围无效');
   for(const [key,value] of Object.entries(values)){
    if(!keys.includes(key)||typeof value!=='string'||value.length>60000)throw Error('无效的论证分区或内容超过 60000 字');
    if(current[scope][key]!==value)updates.push({scope,key,before:current[scope][key],after:value});
   }
  }
  if(!updates.length)return;
  const book=s.argumentZones||={entries:{},history:[]};
  for(const u of updates){
   const target=u.scope==='whole'?'whole':'chapter:'+id;
   (book.entries[target]||={})[u.key]=u.after;
  }
  book.history.push({at:new Date().toISOString(),nodeId:id,updates});
 }
 function forWriting(s,id){
  const z=zones(s,id),pick=({content,guidance})=>({content,guidance});
  return {whole:pick(z.whole),...(id?{chapter:pick(z.chapter)}:{}),instruction:'正文内容供论述取用。写作指导仅用于组织段落，不得照抄。'};
 }
 return {empty,source,read,base,unit,validate,save,packet,zones,updateZones,forWriting};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ArgumentDraft;
