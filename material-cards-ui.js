// Paper library. The shared material records remain the only editable graph.
const mcPaper=()=>TemplateFeatures.family(state)==='paper';
const mcTypes=['图片','数据','文献','表格','实验记录','其他'];
let mcQuery='',mcOwner='',mcView=null,mcPdf=null,mcPending=null;
function mcAssets(form){
 const project=currentId();
 if(mcOwner!==project){mcOwner=project;mcQuery='';matType='';matChapter='';mlHistory=false;mcPdf=null;mcPending=null;mcView=null}
 if(!mcTypes.includes(matType))matType='';
 if(matChapter&&matChapter!=='unassigned'&&!state.blueprint.nodes.some(n=>n.id===matChapter))matChapter='';
 const options=(items,chosen)=>items.map(([id,title])=>`<option value="${esc(id)}" ${id===chosen?'selected':''}>${esc(title)}</option>`).join('');
 const chapters=[['','全部章节'],['unassigned','未关联章节'],...state.blueprint.nodes.filter(n=>!n.mergedInto).map(n=>[n.id,n.part||n.title])];
 return head('素材管理','按章节和类型整理图片、数据与文献。')+`<div class="mc-library">
  <div class="mc-toolbar">
   <label>类型<select id="mat-type">${options([['','全部类型'],...mcTypes.map(t=>[t,t])],matType)}</select></label>
   <label>章节<select id="mat-chapter">${options(chapters,matChapter)}</select></label>
   <label class="mc-search">查找<input id="mc-keyword" type="search" maxlength="100" value="${esc(mcQuery)}" placeholder="名称、指标、文件名"></label>
   <label class="mc-check"><input type="checkbox" id="ml-history" ${mlHistory?'checked':''}>含历史版本</label>
   ${btn('新增文字材料','mat-new')}${btn('刷新文件','mat-refresh')}
  </div>
  ${albumTools()}<div class="mc-folds"><details class="mc-import"><summary>导入文件</summary>${form}</details>${docExtractPanel()}<details><summary>搜索文件内容</summary>${assetSearchView()}</details></div>
  ${docResults()}${originalDocumentLink()}
  <div id="mc-info" role="status"></div><div id="mat-list" class="mc-list"></div><div id="mc-unbound"></div></div>`;
}
function mcFetch(force=false){
 const project=currentId(),ticket=mcPending;
 if(ticket?.project===project)return ticket.promise;
 if(!force&&mcPdf?.project===project&&mcPdf.revision===versions[project])return;
 const request={project};
 mcPending=request;
 request.promise=api('/api/reference-pdfs?'+new URLSearchParams({project}),{collect:true})
  .then(result=>{if(mcPending===request&&currentId()===project)mcPdf={...result,project,revision:versions[project]}})
  .catch(err=>{if(mcPending===request&&currentId()===project)mcPdf={project,revision:versions[project],error:err.message,items:[]}})
  .finally(()=>{if(mcPending!==request)return;mcPending=null;if(page==='assets'&&project===currentId())mcDraw()});
 return request.promise;
}
function mcImageUrl(r,size='thumb'){
 return '/api/image-preview?'+new URLSearchParams({project:currentId(),id:r.assetId,size,v:r.file?.sha256||''});
}
const mcName=r=>r.title||r.file?.name||'未命名材料';
function mcFileUrl(r){
 return '/api/file?'+new URLSearchParams({project:r.file?.project||currentId(),id:r.assetId});
}
function mcPdfs(rows,all){
 const map=new Map(rows.map(r=>[r.id,r]));
 const cards=[],claimed=new Set();
 for(const item of mcPdf?.items||[]){
  const record=map.get(item.materialId)||rows.find(r=>r.assetId&&r.assetId===item.assetId);
  if(record)claimed.add(record.id);
  if(item.assetId)claimed.add(item.assetId);
  if(!mlHistory&&['retired','superseded'].includes(record?.lifecycle))continue;
  cards.push({id:'pdf-'+item.id,type:'文献',title:item.title||item.citation||item.name||'文献',pdf:item,record,records:record?[record]:[]});
 }
 if(!mcPdf||mcPdf.error){
  // A disconnected server is different from a missing PDF. Keep existing cards accessible.
  for(const c of all.filter(c=>c.type==='文献'||/\.pdf$/i.test(c.record.file?.name||''))){
   if(claimed.has(c.id))continue;
   cards.push({...c,type:'文献',pdf:{status:'unknown',name:c.record.file?.name||'',reason:'原件状态待核对'}});
  }
 }
 return cards;
}
function mcCard(c){
 const r=c.record,pdf=c.pdf,ready=pdf?.status==='ready',cover=!pdf&&(c.album?c.cover:c.type==='图片'?r:c.previews?.[0]);
 const category=pdf?'PDF':c.category||c.type;
 const uses=[...new Set(c.records.flatMap(x=>x.uses||[]).map(u=>state.blueprint.nodes.find(n=>n.id===u.nodeId)?.part).filter(Boolean))];
 const mark=MaterialRecords.deletedImage(r)?'已删除':c.album?c.components.length+' 张':pdf?(ready?'已归档':pdf.status==='missing'?'原件缺失':'待核对'):c.missingData?'源数据待关联':c.type==='数据'&&c.previews.length?c.previews.length+' 张生成图':c.components?.length?c.components.length+' 张原图':'';
 const subtitle=pdf?(ready?pdf.path:pdf.reason||'缺少 PDF 原件'):r.file?.name&&r.file.name!==c.title?r.file.name:r.shortCaption||r.description||r.uses?.[0]?.purpose||'';
 const ext=r?.file?.name?.split('.').at(-1)?.toUpperCase();
 return `<button type="button" class="mc-card" ${c.album?'data-album-card':''} data-mc-id="${esc(c.id)}" ${pdf?'data-mc-pdf="'+esc(pdf.status)+'"':''}>
 <span class="mc-meta"><span class="mc-badge">${esc(category)}</span>${mark?`<span class="mc-status ${(pdf&&!ready)||c.missingData?'mc-warn':''}">${esc(mark)}</span>`:''}</span>
 ${cover?.file?`<span class="mc-thumb"><img src="${mcImageUrl(cover)}" loading="lazy" alt="${esc(mcName(cover))}"></span>`:''}
 <strong>${pdf?.number?'['+esc(pdf.number)+'] ':''}${esc(c.title)}</strong>
 ${subtitle?`<span class="mc-description" title="${esc(subtitle.slice(0,600))}">${esc(ready?subtitle:subtitle.slice(0,260))}</span>`:''}
 <span class="mc-foot">${esc([r?.figureCount?'文内 '+r.figureCount+' 张图':'',!pdf&&r.file&&ext?.length<10?ext:'',c.type==='数据'&&r.preview?.sheet?r.preview.sheet:'',uses.slice(0,2).join('、'),(c.scripts?.length?c.scripts.length+' 份脚本':''),r?.lifecycle&&r.lifecycle!=='active'?'历史版本':''].filter(Boolean).join(' · ')||(pdf?(ready?'查看原件':'查看文献'):c.album?'查看全部图片':'查看详情'))}<span aria-hidden="true">↗</span></span></button>`;
}
function mcDraw(){
 docPanelMount();
 const host=$('#mat-list.mc-list');if(!host||!mcPaper()||mcOwner!==currentId())return;
 // A render can mount several legacy chapter adapters on the same page.
 // Reuse their view when the records, controls and effective project did not change.
 const inputs=[state,state.materialRecords,versions[mcOwner],matLoaded,matError,assetList,mcPdf,matType,matChapter,mlHistory,mcQuery];
 if(host.mcInputs&&inputs.every((value,i)=>value===host.mcInputs[i]))return;
 host.mcInputs=inputs;
 const rows=matRows(),grouped=MaterialCardGroups.build(rows,state,{history:mlHistory});
 const pdfs=mcPdfs(rows,grouped.cards);
 const others=grouped.cards.filter(c=>c.type!=='文献'&&!/\.pdf$/i.test(c.record.file?.name||''));
 const library=[...others,...pdfs],q=mcQuery.trim().toLowerCase();
 const hasChapter=c=>!matChapter||(matChapter==='unassigned'?!c.records.some(r=>r.uses?.length):c.records.some(r=>r.uses?.some(u=>u.nodeId===matChapter)));
 const shown=library.filter(c=>(!matType||matType===c.type)&&hasChapter(c)&&(!q||[c.title,c.category,c.pdf?.citation,c.pdf?.path,...c.records.flatMap(r=>[r.file?.name,r.title,r.description,...(r.figureSources||[]).flatMap(s=>[s.name,s.locator,s.caption])])].join(' ').toLowerCase().includes(q)));
 mcView={project:currentId(),cards:new Map(library.map(c=>[c.id,c])),grouped,rows};
 const byType=new Map();
 for(const c of shown){
  const name=c.type==='数据'?(c.category&&c.category!=='数据'?'数据 · '+c.category:'数据'):c.type;
  if(!byType.has(name))byType.set(name,[]);
  byType.get(name).push(c);
 }
 const sections=[...byType].sort((a,b)=>mcTypes.indexOf(a[1][0].type)-mcTypes.indexOf(b[1][0].type));
 const pending=matLoaded!==currentId()&&!matError;
 const missing=shown.filter(c=>c.pdf?.status==='missing').length;
 $('#mc-info').innerHTML=`<span>${pending?'正在加载素材…':shown.length+' 张卡片'}${missing?' · '+missing+' 篇缺少 PDF':''}</span>`+
  ((matType===''||matType==='文献')?(mcPdf?.error?`<span class="mc-warn">文献原件暂未核对 · ${esc(mcPdf.error)}</span>`:!mcPdf?'<span>正在核对文献原件…</span>':matType&&mcPdf.folder?`<span class="mc-folder">${esc(mcPdf.folder)}</span>`:''):'');
 host.innerHTML=sections.map(([type,cards])=>`<section class="mc-section"><h2>${esc(type)} <small>${cards.length}</small></h2><div class="mc-grid">${cards.map(mcCard).join('')}</div></section>`).join('')||
 (pending||(!mcPdf&&matType==='文献')?'':`<p class="mc-empty">${esc(matError||(q||matChapter?'没有符合条件的素材':'当前分类暂无素材'))}</p>`);
 const unbound=$('#mc-unbound');
 unbound.innerHTML=grouped.unboundScripts.length&&(!matType||['图片','数据'].includes(matType))?`<details><summary>待关联的绘图文件 · ${grouped.unboundScripts.length}</summary>${grouped.unboundScripts.map(s=>`<div class="mc-file"><span>${esc(mcName(s))}</span>${mcFileLink(s)}<button type="button" data-mc-assign="${esc(s.id)}">关联图件</button></div>`).join('')}</details>`:'';
}

function mcFileLink(r,label='下载'){
 return r?.file?`<a href="${mcFileUrl(r)}" download="${esc(r.file.name)}">${label}</a>`:'';
}
function mcFileRow(r,script=false){
 return `<div class="mc-file" ${script?'data-mc-script="'+esc(r.id)+'"':''}><span>${esc(r.file?.name||mcName(r))}</span>${mcFileLink(r)}${btn('详情','mat-edit',`data-id="${esc(r.id)}"`)}</div>`;
}
function mcGallery(title,images,owner){
 if(!images.length)return '';
 return `<section class="mc-gallery"><h3>${title}</h3>${images.map(r=>{
  const label=MaterialRecords.links(owner).find(e=>e.targetId===r.id)?.label;
  return `<figure>${r.file?`<a href="${mcImageUrl(r,'original')}" target="_blank" rel="noopener"><img loading="lazy" src="${mcImageUrl(r)}" alt="${esc(mcName(r))}"></a>`:'<p class="mc-warn">缺少图片原件</p>'}
  <figcaption><span>${esc([label,mcName(r)].filter(Boolean).join(' · '))}</span>${r.file?`<a target="_blank" rel="noopener" href="${mcImageUrl(r,'original')}">查看原图</a>`:''}
  ${r!==owner?btn('详情','mat-edit',`data-id="${esc(r.id)}"`):''}${mcImageAction(r)}</figcaption>${docSources(r)}</figure>`;
 }).join('')}</section>`;
}
function mcAlbum(card){
 const groups=[];
 for(const image of card.components){
  const heading=card.record.gallerySections?.[image.id];
  if(heading||!groups.length)groups.push({heading,images:[]});
  groups.at(-1).images.push(image);
 }
 const contents=groups.map(({heading,images})=>{
  const label=heading?heading+' · '+images.length+' 张':'共 '+images.length+' 张 · 点击图片查看原图';
  return mcGallery(esc(label),images,card.record);
 }).join('');
 return `<div class="mc-album">${contents||'<p>暂无图片</p>'}</div>`;
}
function mcDialog(title,body){
 const d=$('#modal');
 d.innerHTML=`<article class="mc-detail"><header><h2>${esc(title)}</h2>${btn('关闭','close')}</header>${body}</article>`;
 if(!d.open)d.showModal();d.scrollTop=0;
}
function mcDetails(c){
 const r=c.record,p=c.pdf;
 if(p){
  const link='/api/reference-pdf?'+new URLSearchParams({project:currentId(),assetId:p.assetId});
  const info=p.status==='ready'?`<div class="mc-origin"><p>${esc(p.path)}</p><a target="_blank" rel="noopener" href="${link}">打开 PDF 原件 ↗</a>　<button type="button" data-mc-copy>复制路径</button></div>`:
   p.status==='missing'?`<p class="mc-warn">原件缺失 · ${esc(p.reason||'当前项目未找到对应论文')}</p><label class="mc-upload">补充 PDF 原件<input data-mc-upload="${esc(p.id)}" type="file" accept=".pdf,application/pdf"></label><small>保存到 ${esc(mcPdf.folder||'项目参考资料目录')}</small><p role="status" id="mc-result"></p>`:'<p>请刷新文件，重新核对 PDF。</p>';
  mcDialog((p.number?'['+p.number+'] ':'')+c.title,`${p.citation&&p.citation!==c.title?'<p>'+esc(p.citation)+'</p>':''}${info}${docGallery(p.assetId)||docGallery(r?.assetId)}${r?btn('编辑材料信息','mat-edit',`data-id="${esc(r.id)}"`):''}`);
  $('#modal .mc-detail').dataset.materialDetail=c.id;
  const copy=$('#modal [data-mc-copy]');
  if(copy)copy.onclick=async()=>{try{await navigator.clipboard.writeText(p.path);toast('已复制 PDF 路径')}catch{toast('请选中上方路径复制')}};
  return;
 }
 const data=c.type==='数据',picture=c.type==='图片';
 const source=r.file?.path||r.file?.sourcePath||'';
 const charts=data&&c.previews.length===0&&r.file&&/\.(xlsx|csv|tsv)$/i.test(r.file.name)?mlPreview(r):'';
 const stale=MaterialRecords.packet(state,assetList,r.id).staleSources.length;
 const sections=[
  picture&&!c.album?mcGallery(c.category==='组合图'?'组合图':'原图',[r],r):'',
  docGallery(r.assetId),
  data&&mcPaper()?seriesCard(r):'',
  c.missingData?'<p class="mc-warn">源数据待关联</p>':'',
  stale?'<p class="mc-warn">关联来源已变更，请核对图表版本。</p>':'',
  mcGallery('生成图预览',c.previews,r),
  c.album?mcAlbum(c):mcGallery('组成原图',c.components,r),
  !c.previews.length&&data?(charts?'<h3>数据折线预览</h3>'+charts:'<p class="muted">尚未关联生成图</p>'):'',
  r.description?`<p class="mc-copy">${esc(r.description)}</p>`:'',
  r.shortCaption?`<p>${esc(r.shortCaption)}</p>`:'',
  r.writingNote?`<details><summary>配套说明</summary><p class="mc-copy">${esc(r.writingNote)}</p></details>`:'',
  r.recording.duration!=null?`<p>总时长 ${r.recording.duration} s · 有效时长 ${r.recording.validIntervals.length?r.recording.validIntervals.reduce((n,x)=>n+x.end-x.start,0)+' s':'尚未标定'}</p>`:'',
  r.file?`<div class="mc-origin">${source?'<p>'+esc(source)+'</p>':''}<div class="actions">${!['sqlite','material-sqlite'].includes(r.file.storage)?btn('打开原文件','asset-open',`data-id="${esc(r.assetId)}"`):''}${mcFileLink(r,'下载原文件')}</div></div>`:'',
  c.data.length?'<h3>源数据</h3>'+c.data.map(x=>mcFileRow(x)).join(''):'',
  c.scripts.length?'<h3>绘图脚本</h3>'+c.scripts.map(x=>mcFileRow(x,true)).join(''):'',
  r.uses.length?`<details><summary>章节用途</summary>${r.uses.map(u=>`<p>${esc(state.blueprint.nodes.find(n=>n.id===u.nodeId)?.part||u.nodeId)} · ${esc(u.purpose||'未填写用途')}</p>`).join('')}</details>`:'',
  `<div class="mc-options">${btn('编辑完整信息','mat-edit',`data-id="${esc(r.id)}"`)}${c.album?(page!=='assets'||r.lifecycle==='retired'?'':`<button type="button" class="primary" data-album-manage="${esc(c.id)}">整理图集</button>`):data||picture?`<button type="button" class="primary" data-mc-link="${esc(c.id)}">关联图件与来源</button>`:''}</div>`
 ];
 mcDialog(c.title,sections.join(''));$('#modal .mc-detail').dataset.materialDetail=c.id;if(charts)matCharts();
}
// Recheck changed files once on re-entry or after a batch import.
document.addEventListener('click',e=>{
 if(e.target.closest('[data-page="assets"]'))mcPdf=null;
},true);
document.addEventListener('submit',e=>{
 if(e.target.id==='asset-form'&&mcPaper()){mcPending=null;mcPdf=null;}
},true);
function mcRelationForm(r,assign=false){
 const others=mcView.rows.filter(x=>x.id!==r.id&&!['retired','superseded'].includes(x.lifecycle));
 const fields=assign?[['owner','所在图件或数据',['图片','数据']]]:r.type==='图片'?
 [['data','源数据',['数据']],['component','组成原图',['图片']],['script','绘图脚本',['绘图脚本']]]:
 [['preview','生成图预览',['图片']],['script','绘图脚本',['绘图脚本']]];
 const groups=fields.map(([kind,label,types])=>{
  const targets=others.filter(x=>types.includes(x.type));
  if(!targets.length)return '';
  return `<fieldset><legend>${label}</legend>${targets.map(x=>{
   const edge=MaterialRecords.links(r).some(e=>e.kind===kind&&e.targetId===x.id);
   const inverse={data:'preview',preview:'data'}[kind];
   const paired=inverse&&MaterialRecords.links(x).some(e=>e.kind===inverse&&e.targetId===r.id);
   return `<label><input type="${assign?'radio':'checkbox'}" name="${kind}" value="${esc(x.id)}" ${edge||paired?'checked':''} ${paired?'disabled':''}> ${esc(mcName(x))}${paired?'（已由对方关联）':''}</label>`;
  }).join('')}</fieldset>`;
 }).join('');
 mcDialog(mcName(r),groups?`<form id="mc-relations" data-unsaved="yes">${groups}<p role="status"></p><button type="submit" class="primary">保存关联</button></form>`:'<p>请先导入对应的图片、数据或绘图文件。</p>');
 const form=$('#mc-relations');
 if(!form)return;
 const project=currentId(),rows=mcView.rows;
 form.onsubmit=async e=>{
  e.preventDefault();const submit=form.querySelector('button');submit.disabled=true;
  try{
   if(project!==currentId())throw Error('项目已切换，请重新打开素材');
   const target=assign?rows.find(x=>x.id===form.elements.owner.value):r;
   if(!target)throw Error('请选择图件或数据');
   const links=MaterialRecords.links(target).map(e=>({...e}));
   const d={...target,links};
   function setLink(kind,targetId,checked){
    const idx=links.findIndex(x=>x.kind===kind&&x.targetId===targetId);
    if(checked&&idx<0)links.push({kind,targetId,label:''});
    if(!checked&&idx>=0){links.splice(idx,1);if(kind==='preview'&&d.coverId===targetId)d.coverId=''}
   }
   if(assign)setLink('script',r.id,true);
   else for(const el of form.querySelectorAll('input:enabled'))setLink(el.name,el.value,el.checked);
   MaterialRecords.save(state,assetList,d,MaterialRecords.version(target));save('更新图件与来源');await flushSaves();
   if(pending[project])throw Error('本地已保留修改，请处理顶部保存提示。');
   if(form.isConnected&&currentId()===project){$('#modal').close();const list=$('#mat-list');if(list)list.mcInputs=null;mcDraw();toast('关联已保存')}
  }catch(err){form.querySelector('[role=status]').textContent=err.message;submit.disabled=false}
 };
}
document.addEventListener('click',e=>{
 if(page!=='assets'||!mcPaper()||mcView?.project!==currentId())return;
 const b=e.target.closest('[data-mc-id],[data-mc-link],[data-mc-assign],[data-action="mat-refresh"]');if(!b)return;
 const c=mcView.cards.get(b.dataset.mcId||b.dataset.mcLink);
 if(b.dataset.mcId&&c)mcDetails(c);
 if(b.dataset.mcLink&&c)mcRelationForm(c.record);
 if(b.dataset.mcAssign){const r=mcView.rows.find(r=>r.id===b.dataset.mcAssign);if(r)mcRelationForm(r,true)}
 if(b.dataset.action==='mat-refresh')mcFetch(true);
});
document.addEventListener('input',e=>{if(e.target.id==='mc-keyword'){mcQuery=e.target.value;mcDraw()}});
document.addEventListener('change',async e=>{
 const input=e.target;if(!input.matches('[data-mc-upload]')||!input.files?.length)return;
 const project=currentId(),file=input.files[0],status=$('#mc-result');
 try{
  if(file.size>20*1024*1024)throw Error('PDF 大小上限为 20 MB');
  if(!file.size||!/\.pdf$/i.test(file.name))throw Error('请选择非空 PDF 文件');
  input.disabled=true;status.textContent='正在核对并保存原件…';
  const data=await readBase64(file);if(currentId()!==project||!input.isConnected)return;
  const result=await api('/api/reference-pdfs?'+new URLSearchParams({project}),{id:input.dataset.mcUpload,name:file.name,data});
  if(currentId()!==project)return;
  const source=result.items.find(item=>item.id===input.dataset.mcUpload&&item.status==='ready');
  if(source?.assetId){
   const app=$('#app');
   assetBusy=true;app.inert=true;
   try{
    await flushSaves();
    await extractDocuments(project,[{id:source.assetId,name:source.name||file.name}],status);
   }finally{assetBusy=false;app.inert=false;}
  }
  if(currentId()!==project)return;
  mcPending=null;mcPdf={...result,project,revision:versions[project]};
  if(input.isConnected)$('#modal').close();
  await matLoad(true);
  if(project===currentId()&&page==='assets')renderContent();
  toast('PDF 原件已保存');
 }catch(err){status.textContent=err.message;input.disabled=false;input.value=''}
});

// The button carries the displayed record's version. Never apply a stale
// dialog action to another project or to a replacement image.
function mcImageAction(r){
 if(page!=='assets'||!r.file||r.file.project!==currentId()||MaterialRecords.infer(r.file)!=='图片')return '';
 const restore=MaterialRecords.deletedImage(r);
 if(!restore&&['retired','superseded'].includes(r.lifecycle))return '';
 return `<button type="button" class="mc-image-action" data-image-action="${restore?'restore':'delete'}"
  data-image-id="${esc(r.id)}" data-image-project="${esc(currentId())}" data-image-base="${esc(MaterialRecords.version(r))}">${restore?'恢复图片':'删除图片'}</button>`;
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button[data-image-action]');
 if(!b||assetBusy||page!=='assets')return;
 const {imageId:id,imageProject:project,imageBase:base,imageAction:action}=b.dataset;
 const remove=action==='delete',modal=$('#modal'),detail=modal.querySelector('[data-material-detail]');
 const rows=matRows(),r=rows.find(x=>x.id===id);
 if(!r||!r.file||project!==currentId()||MaterialRecords.version(r)!==base)return toast('图片已变化，请重新打开');
 const name=mcName(r),history=mcPaper()?'含历史版本':'显示已停用';
 const owners=rows.filter(x=>!x.galleryCoverId&&!['retired','superseded'].includes(x.lifecycle)
  &&(x.relatedIds?.includes(id)||MaterialRecords.links(x).some(l=>l.targetId===id)));
 const impact=owners.length?'此图还关联到“'+mcName(owners[0])+'”'+(owners.length>1?'等 '+owners.length+' 份素材':'')+'。\n':'';
 if(remove&&!confirm('从当前项目的素材中删除“'+name+'”？\n'+impact+'图片会从图集和文档预览中移除，保留原件和正文引用。勾选“'+history+'”可恢复。'))return;
 const scroll=modal.scrollTop,owner=detail?.dataset.materialDetail;
 assetBusy=true;b.disabled=true;modal.inert=true;
 try{
  await flushSaves();
  docReadiness(project,versions[project]);
  if(!b.isConnected||page!=='assets'||b.closest('#modal')&&!modal.open)return;
  MaterialRecords.setImageDeleted(state,assetList,id,base,remove);
  const message=remove?'已删除图片，可在“'+history+'”中恢复。':'图片已恢复。';
  await albumPersist((remove?'删除素材图片 · ':'恢复素材图片 · ')+name.slice(0,140));
  if(currentId()!==project||page!=='assets')return;
  albumReceipt={project,message};docReceipt=null;
  const notice=$('#album-notice');
  if(notice)notice.textContent=message;
  $('#doc-figure-result')?.replaceChildren();
  matMount();
  if(modal.open&&modal.contains(b)){
   const card=mcPaper()?mcView?.cards.get(owner):null;
   if(owner&&owner!==id&&card&&(card.album||card.pdf||card.record?.file)){
    mcDetails(card);modal.scrollTop=scroll;
   }else if(owner&&owner!==id&&!mcPaper()&&matRows().some(x=>x.id===owner&&x.lifecycle!=='retired')){
    mlDetail(owner);modal.scrollTop=scroll;
   }else modal.close();
  }
  toast(message);
 }catch(err){
  if(modal.open&&modal.contains(b)){
   let msg=modal.querySelector('[data-image-error]');
   if(!msg){msg=document.createElement('p');msg.dataset.imageError='';msg.className='mc-warn';msg.setAttribute('role','alert');b.after(msg);}
   msg.textContent=err.message;
  }else toast(err.message);
 }finally{assetBusy=false;modal.inert=false;b.disabled=false;}
});
