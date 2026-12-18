// Confirmed findings link evidence to the paragraphs that use it.
const PaperConclusions=(()=>{
 const server=typeof module!=='undefined'&&module.exports;
 const brief=()=>server?require('./writing-brief'):WritingBrief;
 const hash=value=>(server?require('./results-workspace'):ResultsWorkspace).token(JSON.stringify(value));
 const itemFields={runId:'计算版本',question:'研究问题',claim:'结论',evidence:'证据与观察',figures:'图表',dependsOn:'前置结论',materialIds:'关联素材',status:'状态'};
 const labels={confirmed:'已确认',review:'待复核'};
 const unique=xs=>[...new Set(xs)];
 const ids=text=>unique((text||'').split(/[、,，\s]+/u).filter(Boolean));
 const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
 const validId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/.test(x)&&!['constructor','prototype'].includes(x);
 function checkFields(data,fields){
  if(!object(data)||!Object.keys(data).length)throw Error('请提供需要记录的结论');
  for(const [k,v] of Object.entries(data)){
   if(!Object.hasOwn(fields,k))throw Error('不支持的结论字段 '+k);
   if(['materialIds','dependsOn'].includes(k)){
    if(!Array.isArray(v)||v.length>80||v.some(x=>typeof x!=='string'||!x.trim()||x.length>180)||unique(v).length!==v.length)throw Error('关联编号应为不重复的列表');
   }else if(typeof v!=='string'||v.length>5000)throw Error('单个字段限 5000 字');
  }
 }
 function validate(d){
  if(!object(d)||Object.keys(d).some(k=>!['items','bindings'].includes(k))||!Array.isArray(d.items)||d.items.length>300)throw Error('结论格式无效或超过 300 项');
  if(d.bindings!==undefined){
   if(!object(d.bindings))throw Error('段落关联无效');
   for(const stamps of Object.values(d.bindings)){
    if(!object(stamps)||Object.entries(stamps).some(([k,v])=>!validId(k)||typeof v!=='string'||v.length>128))throw Error('段落关联版本无效');
   }
  }
  const all=new Map();
  for(const item of d.items){
   if(!object(item)||!validId(item.id)||all.has(item.id))throw Error('结论编号无效或重复');
   const {id,acceptedVersion,...fields}=item;
   checkFields(fields,itemFields);
   if(acceptedVersion!==undefined&&(typeof acceptedVersion!=='string'||acceptedVersion.length>128))throw Error('确认版本无效');
   if(item.status!=='confirmed'||!item.claim?.trim())throw Error('只保存已确认的结论');
   if(!item.evidence?.trim()&&!item.materialIds?.length&&!item.runId)throw Error('确认结论需要注明证据出处');
   all.set(id,item);
  }
  const active=new Set(),done=new Set();
  function visit(id){
   if(!all.has(id))throw Error('未找到前置结论 '+id);
   if(active.has(id))throw Error('结论之间不能循环依赖，涉及 '+id);
   if(done.has(id))return;
   active.add(id);
   for(const dep of all.get(id).dependsOn||[])visit(dep);
   active.delete(id);done.add(id);
  }
  for(const id of all.keys())visit(id);
 }
 function versions(s,d){
  const all=new Map(d.items.map(x=>[x.id,x])),cache=new Map();
  function get(id){
   if(cache.has(id))return cache.get(id);
   const r=all.get(id),{acceptedVersion,...body}=r;
   const deps=(r.dependsOn||[]).map(get);
   // Only registered project metadata is considered. Never open an original file.
   const sources=(r.materialIds||[]).map(k=>s.materialRecords?.[k]||null);
   if(r.runId){
    const run=s.paperRuns?.find(x=>x.id===r.runId);
    for(const file of run?.files||[])sources.push(s.materialRecords?.[file.assetId]||null);
   }
   const version=hash([body,deps.map(x=>x.version),sources]);
   const withdrawn=sources.some(x=>x&&['retired','superseded'].includes(x.lifecycle));
   const status=(withdrawn||deps.some(x=>x.status!=='confirmed')||version!==acceptedVersion?'review':'confirmed');
   const entry={...body,version,status};cache.set(id,entry);return entry;
  }
  return d.items.map(r=>get(r.id));
 }
 function patch(s,conclusions,assets){
  if(!Array.isArray(conclusions)||!conclusions.length||conclusions.length>300)throw Error('请提交有变化的结论');
  const d=structuredClone(s.paperConclusions||{items:[]}),seen=new Set();
  const files=assets&&new Set(assets.map(x=>x.id));
  for(const update of conclusions){
   if(!object(update)||!validId(update.id)||seen.has(update.id))throw Error('结论编号无效或重复');
   const {id,...values}=update;seen.add(id);checkFields(values,itemFields);
   if(values.status!=='confirmed')throw Error('只保存已确认的结论');
   if(files)for(const k of values.materialIds||[])if(!files.has(k)&&!Object.hasOwn(s.materialRecords||{},k))throw Error('项目中未找到素材 '+k);
   let item=d.items.find(x=>x.id===id);
   if(!item){item={id,question:'',claim:'',evidence:'',figures:'',dependsOn:[],materialIds:[]};d.items.push(item);}
   Object.assign(item,values);
   if(item.runId&&!s.paperRuns?.some(x=>x.id===item.runId))throw Error('当前项目没有此计算版本');
   if(!item.runId)delete item.runId;
  }
  validate(d);
  // Changing a finding never implicitly approves the reasoning downstream of it.
  for(const [i,r] of versions(s,d).entries())if(seen.has(r.id))d.items[i].acceptedVersion=r.version;
  for(const r of versions(s,d))if(seen.has(r.id)&&r.status==='review')throw Error('请先复核 '+r.id+' 的前置结论或更新失效的素材');
  s.paperConclusions=d;
 }
 function bind(s,id,rows,reviewed=true){
  const used=unique(rows.flatMap(row=>ids(row.conclusionIds)));
  if(!used.length){if(s.paperConclusions?.bindings)delete s.paperConclusions.bindings[id];return;}
  const items=new Map(versions(s,s.paperConclusions||{items:[]}).map(x=>[x.id,x]));
  const stamps={};
  for(const k of used){
   if(!items.has(k))throw Error('段落引用了未知结论 '+k);
   const existing=s.paperConclusions?.bindings?.[id]?.[k];
   if(items.get(k).status!=='confirmed'&&(reviewed||!existing))throw Error('请先在论证关系中复核结论 '+k);
   stamps[k]=(!reviewed&&existing)||items.get(k).version;
  }
  s.paperConclusions.bindings||={};s.paperConclusions.bindings[id]=stamps;
 }
 function graph(s){
  const d=s.paperConclusions;
  if(!d?.items?.length)return [];
  const items=versions(s,d).map(x=>({...x,uses:[],downstream:[]}));
  const lookup=new Map(items.map(x=>[x.id,x]));
  for(const item of items)for(const id of item.dependsOn||[])lookup.get(id).downstream.push(item.id);
  for(const n of s.blueprint.nodes.filter(n=>!n.mergedInto)){
   const b=brief(),rows=b.paragraphs(b.read(s,n.id));
   for(const [i,row] of rows.entries())for(const id of ids(row.conclusionIds)){
    const r=lookup.get(id);if(!r)continue;
    const status=r.status==='confirmed'&&d.bindings?.[n.id]?.[id]!==r.version?'review':r.status;
    r.uses.push({nodeId:n.id,title:n.part||n.title,paragraph:i+1,status});
   }
  }
  return items;
 }
 function compose(s,nodeId){
  return graph(s).filter(r=>r.uses.some(u=>u.nodeId===nodeId)).map(r=>{
   const uses=r.uses.filter(u=>u.nodeId===nodeId);
   const ref={id:r.id,status:uses[0].status,paragraphs:uses.map(u=>u.paragraph)};
   return ref.status==='confirmed'?{...ref,...(r.runId?{runId:r.runId}:{}),claim:r.claim,evidence:r.evidence,figures:r.figures,dependsOn:r.dependsOn,materialIds:r.materialIds}:ref;
  });
 }
 function audit(s){
  const issues=[],seen=new Map(),cases=s.paperDesign?.experiment?.rows;
  const clean=x=>(x||'').normalize('NFKC').toLowerCase().replace(/[\s，。,.、]/gu,'');
  const norm=x=>clean(x).replace(/^(case|工况)/,'');
  const valid=new Set((cases||[]).map(c=>norm(String(c.no))));
  for(const n of s.blueprint.nodes.filter(n=>!n.mergedInto)){
   const b=brief(),rows=b.paragraphs(b.read(s,n.id));
   for(const [i,p] of rows.entries()){
    const at={nodeId:n.id,paragraph:i+1,title:n.part||n.title},loc=at.title+'第'+at.paragraph+'段';
    const idsHere=ids(p.caseIds),missing=idsHere.filter(x=>!valid.has(norm(x)));
    if(cases?.length&&missing.length)issues.push({...at,kind:'cases',message:loc+'引用了工况表没有的编号 '+missing.join('、')+'。核对表格与数据版本。'});
    if(p.purpose&&!p.stop?.trim())issues.push({...at,kind:'stop',message:loc+'尚未标记完成任务后在哪里结束。'});
    for(const id of ids(p.conclusionIds)){
     const group=seen.get(id)||[];
     const main=p.useRole==='主要展开';
     const key=JSON.stringify([p.purpose,p.evidence,p.claim,p.useRole].map(clean).concat(idsHere.map(norm).sort()));
     const match=group.find(x=>x.nodeId!==n.id&&((main&&x.main)||(p.claim?.trim()&&p.purpose?.trim()&&x.key===key)));
     if(match)issues.push({...at,kind:'repeat',id,other:match.nodeId,message:loc+'与'+match.loc+'可能重复展开 '+id+'。保留一处详述，其余说明新的比较或归纳目的。'});
     group.push({...at,loc,key,main});seen.set(id,group);
    }
   }
  }
  for(const row of graph(s)){
   const uses=seen.get(row.id)||[];
   if(uses.length>1&&!uses.some(u=>u.main))issues.push({kind:'owner',nodeId:uses[0].nodeId,message:row.id+' 被多处引用，请指定主要展开位置。'});
   if(row.status==='review'||row.uses.some(u=>u.status==='review'))issues.push({kind:'version',id:row.id,nodeId:row.uses.find(x=>x.status==='review')?.nodeId,message:row.id+' 的证据或引用版本待复核。'});
  }
  return issues;
 }
 const usesText=r=>r.uses.map(u=>u.title+'第'+u.paragraph+'段'+(u.status==='review'?'（待复核）':'')).join('、');
 return {audit,itemFields,labels,ids,validate,patch,bind,graph,usesText,compose};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=PaperConclusions;
