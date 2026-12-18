// File roles and lifecycle are independent. Relations reference shared records.
const mlLabels={component:'组成原图',preview:'数据预览',data:'源数据',script:'生成脚本',replaces:'替代旧版'};
let mlHistory=false,mlSources=false;
const mlAssets=assetsView;
assetsView=function(){if(mcPaper())return mlAssets();return mlAssets().replace('<div id="mat-list">',`<div class="actions"><label><input id="ml-history" type="checkbox" ${mlHistory?'checked':''}>显示已停用</label><label><input id="ml-sources" type="checkbox" ${mlSources?'checked':''}>单独显示来源文件</label></div><div id="mat-list">`);};
const mlIsAlbum=r=>r.type==='图片'&&!r.assetId&&!!r.galleryCoverId;
// A chapter may use only one member of an album. Keep its cover reachable
// when filtering and avoid rebuilding the whole material list for every photo.
function mlMaterialCards(argument=false){
 const snapshot=MaterialRecords.snapshot(state,matLoaded===currentId()?assetList:[]);
 const rows=snapshot.records,chapter=argument?bpNode().id:matChapter;
 const all=argument?rows:MaterialRecords.visible(rows,{history:mlHistory,sources:mlSources});
 const albums=new Map(),members=new Set();
 if(rows.some(mlIsAlbum)){
  for(const card of MaterialCardGroups.build(rows,state).cards){
   if(!card.album)continue;
   albums.set(card.id,card);
   for(const r of card.components)members.add(r.id);
  }
 }
 return all.map(r=>{
  if(mlIsAlbum(r)&&r.lifecycle==='retired'&&!MaterialRecords.links(r).some(e=>e.kind==='component'))return '';
  if(argument){
   if(['retired','superseded'].includes(r.lifecycle)||(mcPaper()&&r.type==='绘图脚本'))return '';
   if(members.has(r.id)&&r.display!=='main')return '';
  }else if(matType&&r.type!==matType)return '';
  const card=albums.get(r.id),records=card?.records||[r];
  if(chapter&&(chapter==='unassigned'?records.some(x=>x.uses.length):!records.some(x=>x.uses.some(u=>u.nodeId===chapter))))return '';
  if(card)return `<div class="mc-grid" data-ml-album>${mcCard(card)}</div>`;
  return matCard(r,argument,snapshot);
 }).join('');
}
const mlCard=matCard;
matCard=function(r,argument=false,snapshot){return mlCard(r,argument,snapshot).replace('<div class="actions">',`<p>${MaterialRecords.deletedImage(r)?'已删除':r.lifecycle==='retired'?'已停用':r.lifecycle==='superseded'?'历史版本':'当前使用'}${MaterialRecords.links(r).length?' · '+MaterialRecords.links(r).length+' 个来源或关联产物':''}</p><div class="actions">${btn('查看素材 / 来源与组成','ml-detail',`data-id="${esc(r.id)}"`)}`);};
const mlPreview=matPreview;
matPreview=function(r){const previews=MaterialRecords.links(r).filter(e=>e.kind==='preview'),cover=r.type==='数据'&&matRows().find(x=>x.id===(r.coverId||previews[0]?.targetId));if(r.type==='数据'&&cover?.file&&!MaterialRecords.deletedImage(cover))return `<button data-action="ml-detail" data-id="${esc(r.id)}"><img loading="lazy" style="max-width:100%;max-height:260px" src="/api/image-preview?${new URLSearchParams({project:currentId(),id:cover.assetId,size:'thumb'})}" alt="${esc(r.title)}"><span>查看全部 ${previews.length} 张预览</span></button>`;if(r.type==='图片'&&r.file&&MaterialRecords.links(r).length)return `<button data-action="ml-detail" data-id="${esc(r.id)}"><img loading="lazy" style="max-width:100%;max-height:260px" src="/api/image-preview?${new URLSearchParams({project:currentId(),id:r.assetId,size:'thumb'})}" alt="${esc(r.title)}"><span>查看合成图与来源</span></button>`;return mlPreview(r);};
function mlDetail(id){
 const rows=matRows(),r=rows.find(x=>x.id===id);
 if(!r)return;
 if(mlIsAlbum(r)){
  const card=MaterialCardGroups.build(rows,state).byId.get(id);
  if(card?.album&&card.id===id)return mcDetails(card);
 }
 const modal=$('#modal');modal.innerHTML=`<h2 data-material-detail="${esc(r.id)}">${esc(r.title)}</h2>${r.type==='数据'&&MaterialRecords.links(r).some(e=>e.kind==='preview')?'':mlPreview(r)}${docSources(r)}${docGallery(r.assetId)}<p>${esc(r.description)}</p>${r.shortCaption?'<p>'+esc(r.shortCaption)+'</p>':''}${r.writingNote?'<details><summary>配套说明 · 供正文写作</summary><p style="white-space:pre-wrap">'+esc(r.writingNote)+'</p></details>':''}<div class="actions">${mcImageAction(r)}${btn('编辑完整信息','mat-edit',`data-id="${esc(id)}"`)}${btn('关闭','close')}</div>${Object.entries(mlLabels).map(([kind,label])=>{const edges=MaterialRecords.links(r).filter(e=>e.kind===kind);return edges.length?`<section><h3>${label}</h3><div class="ml-gallery">${edges.map(e=>{const child=rows.find(x=>x.id===e.targetId);return child&&!MaterialRecords.deletedImage(child)?`<article><h4>${esc(e.label||child.title)}</h4>${['preview','component'].includes(kind)?mlPreview(child):''}<p>${esc(child.title)}</p>${btn('打开来源详情','ml-detail',`data-id="${esc(child.id)}"`)}${child.file?(['sqlite','material-sqlite'].includes(child.file.storage)?`<a target="_blank" rel="noopener" href="/api/file?${new URLSearchParams({project:currentId(),id:child.assetId})}">打开原文件</a>`:btn('打开原文件','asset-open',`data-id="${esc(child.assetId)}"`)):''}</article>`:'';}).join('')}</div></section>`:'';}).join('')}<details><summary>章节用途</summary>${r.uses.map(u=>`<p>${esc(state.blueprint.nodes.find(n=>n.id===u.nodeId)?.part||u.nodeId)}：${esc(u.purpose)}</p>`).join('')}</details>`;if(!modal.open)modal.showModal();matCharts();}
const mlEditor=matEditor;
matEditor=function(id){mlEditor(id);const d=$('#modal').matEdit.d,f=$('#mat-form');
 if(mlIsAlbum(d)){
  // The generic relationship form rebuilds links in library order. Leave the
  // album's order, cover, section starts and membership to its own editor.
  for(const key of ['type','assetId']){
   const field=f.elements.namedItem(key);
   field.disabled=true;
   field.closest('label').hidden=true;
  }
  f.insertAdjacentHTML('afterbegin','<p class="muted">在图集详情的“整理图集”中调整封面和成员。此处可修改名称、说明和章节用途。</p>');
  return;
 }
 if(mcPaper()&&d.type==='数据')f.querySelector('[name=title]').closest('label').insertAdjacentHTML('afterend',`<label>数据分类<input name="dataCategory" maxlength="60" value="${esc(d.dataCategory||'')}" placeholder="如 顶面温度、CO 浓度，留空自动识别"></label>`);f.insertAdjacentHTML('afterbegin',`<fieldset><legend>素材状态与展示</legend><label>状态<select name="lifecycle">${[['active','当前使用'],['retired','已停用'],['superseded','历史版本']].map(([v,l])=>`<option value="${v}" ${v===(d.lifecycle||'active')?'selected':''}>${l}</option>`).join('')}</select></label><label>首页展示<select name="display">${[['auto','自动：来源收进详情'],['main','独立展示'],['nested','仅在关联详情展示']].map(([v,l])=>`<option value="${v}" ${v===(d.display||'auto')?'selected':''}>${l}</option>`).join('')}</select></label></fieldset><details open><summary>来源、组成与预览</summary><p>为目标文件选择关系；组合图可填写子图 a、b，数据可关联多张预览。修改关系不会删除文件。</p>${matRows().filter(r=>r.id!==d.id).map(r=>`<details class="ml-link" data-target="${esc(r.id)}"><summary>${esc(r.title)}</summary>${Object.entries(mlLabels).map(([kind,label])=>{const edge=MaterialRecords.links(d).find(e=>e.kind===kind&&e.targetId===r.id);return `<label><input type="checkbox" data-kind="${kind}" ${edge?'checked':''}>${label}<input aria-label="${label}说明" data-label="${kind}" value="${esc(edge?.label||'')}" placeholder="子图编号或用途"></label>`;}).join('')}</details>`).join('')}<label>数据封面<select name="coverId"><option value="">第一张预览</option>${matRows().filter(r=>r.id!==d.id&&r.type==='图片').map(r=>`<option value="${esc(r.id)}" ${r.id===d.coverId?'selected':''}>${esc(r.title)}</option>`).join('')}</select></label></details>`);};
document.addEventListener('submit',e=>{if(e.target.id!=='mat-form')return;const f=e.target,d=$('#modal').matEdit.d;if(mlIsAlbum(d))return;if(f.elements.dataCategory)d.dataCategory=f.elements.dataCategory.value.trim();d.lifecycle=f.elements.lifecycle.value;d.display=f.elements.display.value;d.coverId=f.elements.coverId.value;d.links=[...f.querySelectorAll('.ml-link')].flatMap(row=>[...row.querySelectorAll('[data-kind]:checked')].map(x=>({kind:x.dataset.kind,targetId:row.dataset.target,label:row.querySelector(`[data-label="${x.dataset.kind}"]`).value})));},true);
document.addEventListener('change',e=>{if(e.target.id==='ml-history'){mlHistory=e.target.checked;matMount();}if(e.target.id==='ml-sources'){mlSources=e.target.checked;matMount();}});
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-action="ml-detail"],[data-ml-album] [data-mc-id]');
 if(b)mlDetail(b.dataset.mcId||b.dataset.id);
});
