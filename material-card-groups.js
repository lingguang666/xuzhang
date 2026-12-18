// Pure view over MaterialRecords.list(). Grouping never edits records, opens files,
// evaluates plotting code or writes inferred relationships back to a project.
const MaterialCardGroups=(()=>{
 'use strict';
 const tidy=value=>typeof value==='string'?value.trim().replace(/\s+/g,' '):'';
 const key=value=>tidy(value).normalize('NFKC').toLowerCase();
 const stem=name=>name.replace(/\.[^.\\/]+$/,'');
 const label=r=>tidy(r.title)||tidy(r.file?.name)||r.id;
 const isData=r=>r?.type==='数据';
 const isImage=r=>r?.type==='图片';
 const isScript=r=>r?.type==='绘图脚本';
 const unique=rows=>[...new Set(rows)];
 const metrics=[
  ['温度',/温度|温升|升温|降温|热电偶|temperature/i],
  ['浓度',/浓度|体积分数|concentration/i],
  ['压力',/压力|压强|pressure/i],
  ['流量',/流量|flow[ _-]?rate/i],
  ['表面张力',/表面张力|surface[ _-]?tension/i],
  ['电压',/电压|voltage/i],['电流',/电流|current(?![a-z])/i],
  ['质量',/失重|质量损失|质量变化|质量测量|mass[ _-]?loss/i],
  ['热释放速率',/热释放速率|heat[ _-]?release[ _-]?rate|(?:^|\W)hrr(?:$|\W)/i],
  ['时间',/熄灭时间|响应时间|灭火时间|起火时间|燃烧时长/]
 ];
 function dataGroup(r,previews){
  if(tidy(r.dataCategory))return tidy(r.dataCategory);
  const purpose=tidy(r.uses?.find(u=>tidy(u.purpose))?.purpose);
  for(const text of [label(r),r.file?.name,r.shortCaption,previews.map(p=>label(p)+' '+(p.shortCaption||'')).join(' '),purpose]){
   if(!text)continue;
   const matches=metrics.filter(([,re])=>re.test(text)).map(([name])=>name);
   if(matches.length)return matches.join('、');
  }
  return (purpose||stem(label(r))).slice(0,36)||'数据';
 }
 function typeOf(record){
  const file=record.file?.name||'';
  if(/\.(py|r|m|ipynb|jl|js)$/i.test(file))return '绘图脚本';
  if(/\.pdf$/i.test(file))return '文献';
  if(/\.(xlsx?|xlsm|xlsb|csv|tsv|ods)$/i.test(file))return '数据';
  if(/\.(?:png|jpe?g|webp|gif|bmp|tiff?)$/i.test(file))return '图片';
  // Historically every file in 参考资料 was tagged 文献, including notes and DOCX.
  if(file&&record.type==='文献')return '其他';
  return record.type||'其他';
 }
 function indexUnique(index,id,item){
  if(id)index.set(id,index.has(id)&&index.get(id)!==item?null:item);
 }
 function build(rows,state={},options={}){
  const cards=[],byId=new Map(),unboundScripts=[];
  const list=rows.map(record=>({id:record.id,type:typeOf(record),record,
   data:new Set(),previews:new Set(),components:new Set(),scripts:new Set()}));
  const enabled=item=>!['retired','superseded'].includes(item.record.lifecycle);
  const replaced=new Set(list.filter(enabled).flatMap(({record:r})=>(r.links||[]).filter(e=>e.kind==='replaces').map(e=>e.targetId)));
  const active=list.filter(item=>enabled(item)&&!replaced.has(item.id));
  const ids=new Map(),names=new Map(),hashes=new Map(),stems=new Map(),scriptOutputs=new Map();
  const photos=new Set(),composites=new Set(),charts=new Set(),generated=new Set(),nestedData=new Set();
  for(const item of active){
   const r=item.record,name=key(r.file?.name);
   indexUnique(ids,item.id,item);indexUnique(ids,r.assetId,item);
   indexUnique(names,name,item);indexUnique(hashes,r.file?.sha256,item);
   if(name)indexUnique(stems,item.type+'|'+stem(name),item);
   if(!isImage(item))continue;
   const caption=[r.title,r.file?.name,r.shortCaption].join(' ');
   if(/合成图|组合图|组图|拼图|拼接图|多面板|composite/i.test(caption))composites.add(item);
   if(/照片|实拍|实物|实体图|现场图|实验图像|示意图|photo/i.test(caption))photos.add(item);
   if(/曲线|折线图|柱状图|散点图|条形图|箱线图|直方图|热力图|变化趋势图|line[ _-]?chart|bar[ _-]?chart|scatter[ _-]?plot/i.test(caption))charts.add(item);
  }
  const protectedImage=item=>photos.has(item)||composites.has(item);
  function preview(data,image){
   if(!isData(data)||!isImage(image))return;
   data.previews.add(image);image.data.add(data);generated.add(image);
  }
  function script(owner,source){
   if(!(isImage(owner)||isData(owner))||!isScript(source))return;
   owner.scripts.add(source);
   if(!scriptOutputs.has(source))scriptOutputs.set(source,new Set());
   scriptOutputs.get(source).add(owner);
  }
  // Existing relationships are directed. A plot may name its spreadsheet
  // instead of the spreadsheet naming the plot. Never require a reverse edge.
  for(const item of active){
   for(const edge of item.record.links||[]){
    const target=ids.get(edge.targetId);
    if(!target||item===target)continue;
    if(edge.kind==='component'&&isImage(item)){
     item.components.add(target);composites.add(item);
    }
    if(edge.kind==='script')script(item,target);
    if(edge.kind==='preview')preview(item,target);
    if(edge.kind==='data'){
     if(isImage(item))preview(target,item);
     if(isData(item)&&isData(target)){item.data.add(target);nestedData.add(target);}
     if(isScript(item))script(target,item);
    }
    if(edge.kind==='preview'&&isScript(item))script(target,item);
   }
   if(item.record.coverId)preview(item,ids.get(item.record.coverId));
  }
  // Older imports can store data and preview edges directly on the script.
  // A shared script with multiple inputs AND outputs cannot identify pairings.
  for(const [source,owners] of scriptOutputs){
   if(!(source.record.links||[]).some(e=>e.kind==='data'||e.kind==='preview'))continue;
   const data=[...owners].filter(isData),images=[...owners].filter(isImage);
   if(data.length!==1&&images.length!==1)continue;
   for(const image of images){
    if(generated.has(image)||protectedImage(image))continue;
    for(const input of data)preview(input,image);
   }
  }
  // Resolve only exact project ids, unique filenames or local asset URLs.
  // An ambiguous filename or a foreign-project URL is not evidence of a link.
  function resolve(value){
   const v=tidy(value);
   if(/^\/api\/(image-preview|file|asset)\?/.test(v)){
    const q=new URLSearchParams(v.slice(v.indexOf('?')+1));
    if(q.has('project')&&state.project?.id&&q.get('project')!==state.project.id)return;
    return ids.get(q.get('id'));
   }
   return ids.get(v)||names.get(key(v));
  }
  for(const chapter of Object.values(state.paperWorkflow?.nodes||{})){
   for(const fig of chapter.figureWorkspace?.document?.items||[]){
    if(fig.status==='omit')continue;
    const material=ids.get(fig.materialId),output=resolve(fig.output);
    const image=isImage(output)?output:isImage(material)?material:ids.get(fig.id);
    if(!isImage(image))continue;
    if(fig.kind==='composite')composites.add(image);
    if(fig.kind==='photo')photos.add(image);
    if(fig.kind==='line')charts.add(image);
    if(isData(material))preview(material,image);
    for(const token of (fig.sources||'').split(/[,;\r\n，；、]+/)){
     const source=resolve(token);
     if(isScript(source))script(image,source);
     if(isData(source)&&fig.kind==='line')preview(source,image);
    }
   }
  }
  for(const card of state.figureCards||[]){
   for(const out of card.outputs||[]){
    if(out.stale)continue;
    const image=hashes.get(out.outputHash);
    if(!isImage(image))continue;
    for(const file of out.sourceFiles||[]){
     const source=hashes.get(file.sha256);
     if(file.role==='data')preview(source,image);
     if(file.role==='script'||file.role==='script-reference')script(image,source);
    }
   }
  }
  // Older cards used relatedIds without roles. A generic relation to a
  // photograph does not turn it into a data plot.
  const related=new Map();
  for(const item of active)for(const id of item.record.relatedIds||[]){
   const other=ids.get(id);
   if(!other)continue;
   const owner=isScript(item)?other:item,source=isScript(item)?item:other;
   if(isScript(source))script(owner,source);
   const image=isImage(item)?item:other,data=isData(item)?item:other;
   if(isData(data)&&charts.has(image)&&!protectedImage(image)){
    if(!related.has(image))related.set(image,new Set());
    related.get(image).add(data);
   }
  }
  for(const [image,sources] of related)if(!generated.has(image))for(const data of sources)preview(data,image);
  const bound=new Set(active.flatMap(item=>[...item.scripts]));
  for(const item of active){
   const name=stem(key(item.record.file?.name));
   if(!name||stems.get(item.type+'|'+name)!==item)continue;
   // Do not match serial numbers, generic exports or shared substrings.
   if(name.length<2||/^(?:data|chart|figure|plot|image|file|数据|图|图片|绘图)?[\d _.-]*$/i.test(name))continue;
   if(isImage(item)&&charts.has(item)&&!protectedImage(item)&&!generated.has(item)){
    preview(stems.get('数据|'+name),item);
   }
   if(isScript(item)&&!bound.has(item)){
    const image=stems.get('图片|'+name),data=stems.get('数据|'+name);
    if(image&&!photos.has(image)&&!image.scripts.size)script(image,item);
    else if(image===undefined&&data&&!data.scripts.size)script(data,item);
   }
  }
  // A photo album is a fileless record with an explicit cover. Ordinary
  // composite figures keep their independent source cards.
  const albums=new Map(),albumMembers=new Set();
  for(const item of active){
   const r=item.record;
   if(!isImage(item)||r.assetId||!r.galleryCoverId)continue;
   const members=[...item.components].filter(p=>isImage(p)&&p.record.file);
   albums.set(item,(members.find(p=>p.id===r.galleryCoverId)||members[0])?.record);
   for(const member of members)albumMembers.add(member);
  }
  const shown=new Set(options.history?list:active);
  const mounted=new Set();
  const originals=items=>unique(items).map(item=>item.record);
  for(const item of shown){
   if(isScript(item))continue;
   const record=item.record;
   if(record.galleryCoverId&&record.lifecycle==='retired'&&!(record.links||[]).some(e=>e.kind==='component'))continue;
   if(!options.sources&&albumMembers.has(item)&&record.display!=='main')continue;
   if(!options.sources&&nestedData.has(item)&&record.display!=='main')continue;
   if(isImage(item)&&!protectedImage(item)&&generated.has(item))continue;
   // A recognized plot whose source cannot be located still has a visible
   // preview in Data. Never invent a spreadsheet or silently drop the plot.
   const missingData=isImage(item)&&!protectedImage(item)&&charts.has(item);
   const type=missingData?'数据':item.type;
   const sources=[...item.data],images=missingData?[item]:[...item.previews];
   const parts=[...item.components],scripts=[...item.scripts];
   if(isData(item)){
    const visited=new Set([item]);
    for(const source of sources){
     if(visited.has(source))continue;
     visited.add(source);
     sources.push(...source.data);images.push(...source.previews);scripts.push(...source.scripts);
    }
    const cover=images.find(img=>img.id===record.coverId);
    if(cover)images.unshift(cover);
   }
   for(const image of images)scripts.push(...image.scripts);
   const previews=originals(images),data=originals(sources.filter(r=>r!==item)),components=originals(parts);
   const category=albums.has(item)?'图集':type==='数据'?dataGroup(record,previews):composites.has(item)?'组合图':photos.has(item)?'实体图':type;
   const card={id:item.id,type,title:label(record),record,category,groupingKey:category,missingData,
    previews,data,components,scripts:originals(scripts),records:originals([item,...sources,...images,...parts,...scripts])};
   if(albums.has(item)){card.album=true;card.cover=albums.get(item);}
   cards.push(card);byId.set(item.id,card);
   for(const s of scripts)mounted.add(s);
  }
  // Cards have priority over references to their component records. Scripts
  // without a target stay available to the binding UI, never a separate tab.
  for(const card of cards)for(const preview of card.previews)if(!byId.has(preview.id))byId.set(preview.id,card);
  for(const card of cards)for(const record of card.records)if(!byId.has(record.id))byId.set(record.id,card);
  for(const item of shown)if(isScript(item)&&!mounted.has(item))unboundScripts.push(item.record);
  return {cards,byId,unboundScripts};
 }
 return {build};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=MaterialCardGroups;
