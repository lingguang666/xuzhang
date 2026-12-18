// Document figures are requested only on an explicit upload or a checked
// set of existing documents. Rendering the library never starts extraction.
const docFile=f=>/\.(?:pdf|docx?|docm)$/i.test(f?.name||'');
const docLegacy=f=>/\.doc$/i.test(f?.name||'');
const docOldWord='旧版 .doc 请另存为 .docx 后再提取图片。';
let docReceipt=null;
function docImportOptions(form){
 const docs=[...form.querySelector('#asset-files').files].filter(docFile);
 const slot=form.querySelector('[data-doc-options]');
 slot.innerHTML=docs.length?`${docs.some(d=>!docLegacy(d))?'<label><input id="asset-extract-figures" type="checkbox" checked>提取文档中的图片</label><small>只提取正文和附录的研究图片，跳过封面、声明等页面。保留原件与图片出处。</small>':''}
  ${docs.some(docLegacy)?'<p class="mc-warn">'+docOldWord+'</p>':''}`:'';
}
function docExtractPanel(){
 return `<details id="doc-figures" hidden><summary>提取文档图片</summary>
  <section class="doc-select">
   <div class="doc-row"><label><input type="checkbox" data-doc-all>全选</label>
    <button type="button" class="primary" data-doc-extract disabled>提取所选图片</button></div>
   <div data-doc-list></div><p role="status" data-doc-progress></p>
  </section></details>`;
}
function docResults(){
 const entries=docReceipt?.project===currentId()?docReceipt.entries:[];
 return `<div id="doc-figure-result" role="status">${entries.map(item=>
  `<div data-doc-report><strong>${esc(item.name)}</strong>　${esc(item.text)}
   ${item.warnings?.length?`<p class="mc-warn">待核对　${esc(item.warnings.join('　'))}</p>`:''}</div>`).join('')}</div>`;
}
function docSelectUpdate(panel){
 const chosen=panel.querySelectorAll('[data-doc-source]:checked').length;
 const total=panel.querySelectorAll('[data-doc-source]').length;
 const all=panel.querySelector('[data-doc-all]'),button=panel.querySelector('[data-doc-extract]');
 all.checked=!!total&&chosen===total;
 all.indeterminate=chosen>0&&!all.checked;
 button.disabled=!chosen;
 button.textContent=chosen?'从 '+chosen+' 份文档提取图片':'提取文档图片';
}
function docPanelMount(){
 const host=$('#doc-figures');
 if(!host||matLoaded!==currentId())return;
 const refs=mcPaper()&&mcPdf?.project===currentId()?mcPdf.items:null;
 if(host.assets===assetList&&host.refs===refs&&host.docs===state.documentFigures&&host.records===state.materialRecords)return;
 host.assets=assetList;host.refs=refs;host.docs=state.documentFigures;host.records=state.materialRecords;
 const sources=new Map(),selected=new Set([...host.querySelectorAll('[data-doc-source]:checked')].map(b=>b.value));
 const main=state.importedDocument;
 if(main?.sha256)sources.set('manuscript','主文稿 · '+(main.source?.split(/[\\/]/).pop()||'Word 原文'));
 const retired=new Set(Object.values(state.materialRecords||{}).filter(r=>['retired','superseded'].includes(r.lifecycle)).map(r=>r.assetId));
 for(const f of assetList)if(docFile(f)&&!docLegacy(f)&&!retired.has(f.id))sources.set(f.id,f.name);
 for(const p of refs||[])if(p.status==='ready'&&p.assetId&&!sources.has(p.assetId))sources.set(p.assetId,p.name||p.title);
 host.hidden=!sources.size;
 host.querySelector('[data-doc-list]').innerHTML=[...sources].map(([id,name])=>{
  const found=state.documentFigures?.[id];
  const total=new Set((found?.items||[]).map(i=>i.assetId).filter(k=>!retired.has(k))).size;
  const note=found?(found.warnings?.length?'待核对 · ':'')+total+' 张':'未提取';
  return `<label><input type="checkbox" data-doc-source value="${esc(id)}" ${selected.has(id)?'checked':''}>
   <span>${esc(name)}</span><small>${esc(note)}</small></label>`;
 }).join('');
 docSelectUpdate(host);
}
function docSources(r){
 if(!r.figureSources?.length)return '';
 const project=currentId();
 return `<div class="doc-sources">${r.figureSources.map(source=>{
  const {sourceId,name,caption,locator,page,kind}=source;
  const position=[page&&!/页/.test(locator||'')?'第 '+page+' 页':'',locator].filter(Boolean).join(' · ');
  let url;
  if(sourceId==='manuscript'){
   if(state.importedDocument?.sha256)url='/api/paper-docx-original?'+new URLSearchParams({project,sha:state.importedDocument.sha256});
  }else if(/\.pdf$/i.test(name)){
   const lib=mcPdf?.project===project&&mcPdf.items?.some(p=>p.status==='ready'&&p.assetId===sourceId);
   url=(lib?'/api/reference-pdf?':'/api/asset-pdf?')+new URLSearchParams({project,assetId:sourceId})+(Number.isSafeInteger(page)&&page>0?'#page='+page:'');
  }else url='/api/file?'+new URLSearchParams({project,id:sourceId});
  const text=esc([name,position].filter(Boolean).join(' · ')||'查看原件');
  return `<div>${kind==='scan'?'<small class="mc-warn">扫描页 · 待核对</small> ':''}
   ${url?`<a href="${esc(url)}" target="_blank" rel="noopener" data-doc-origin>${text} ↗</a>`:text}
   ${caption?`<div class="doc-caption">${esc(caption)}</div>`:''}</div>`;
 }).join('')}</div>`;
}
function docGallery(id){
 if(!id||!state.documentFigures?.[id])return '';
 const entry=state.documentFigures[id],images=new Map();
 for(const r of matRows())if(r.file&&r.assetId&&!MaterialRecords.deletedImage(r))images.set(r.assetId,r);
 const related=[...new Set((entry.items||[]).map(x=>x.assetId))].map(k=>images.get(k)).filter(Boolean);
 const warning=entry.warnings?.length?`<p class="mc-warn">待核对　${esc(entry.warnings.join('　'))}</p>`:'';
 return warning+(related.length?`<div class="mc-album" data-doc-gallery>${mcGallery('文内图片 · '+related.length+' 张',related,{})}</div>`:'<p class="muted">暂无可预览的图片。</p>');
}
function docReadiness(id,base){
 if(id!==currentId()||!syncReady||syncBusy||syncError||Object.keys(pending).length||versions[id]!==base)
  throw Object.assign(Error('当前项目或保存状态已变化，核对版本后再提取。'),{status:409});
}
async function extractDocuments(project,docs,status){
 const entries=[];
 let stop='',found=0;
 for(const [index,{id,name}] of docs.entries()){
  if(stop){entries.push({name,text:'未提取。'+stop});continue;}
  if(docLegacy({name})){entries.push({name,text:docOldWord});continue;}
  const base=versions[project];
  try{
   docReadiness(project,base);
   status.textContent='正在提取文档图片 '+(index+1)+' / '+docs.length+'　'+name;
   const result=await api('/api/document-figures?'+new URLSearchParams({project}),
    {sourceId:id,baseRevision:base,requestId:crypto.randomUUID()});
   // No local or external edit may be replaced by a late extraction receipt.
   docReadiness(project,base);
   if(result.projectId!==project||result.sourceId!==id||!result.documentFigures||![base,base+1].includes(result.revision))
    throw Object.assign(Error('服务返回的项目或版本与当前页面不符，请刷新核对。'),{status:409});
   state.documentFigures=result.documentFigures;
   if(result.materialRecords)state.materialRecords=result.materialRecords;
   if(result.impacts)state.impacts=result.impacts;
   versions[project]=result.revision;
   cacheProject();rememberRecoveryBase(project,result.revision,state);syncStatus();showRemoteVersion();
   const scans=result.documentFigures?.[id]?.items?.some(i=>i.kind==='scan');
   const warnings=[...(result.warnings||[])];
   if(scans&&!warnings.some(x=>x.includes('扫描')))warnings.push('存在扫描页，请核对图片范围。');
   const text=result.found?'新增 '+result.added+' 张，复用 '+result.reused+' 张'+(result.skippedDeleted?'，跳过已删除的图片 '+result.skippedDeleted+' 张':'')+(result.albumCount?'，新建 '+result.albumCount+' 个图集':'')+'。':'未识别出正文或附录中的研究图片。';
   entries.push({name,text,warnings});found+=result.found-(result.skippedDeleted||0);
  }catch(err){
   if(err.status===405||err.status===404&&/页面不存在|接口|路由/.test(err.message)||/需要重新启动/.test(err.message))stop='当前服务尚未支持文档提图，保存编辑并重启工作站后可补提。';
   else if(err.status===409){stop='版本已变化，载入最新版本后再试。';void checkRemoteVersion();}
   entries.push({name,text:'未提取。'+(stop||err.message)});
  }
 }
 docReceipt={project,entries};
 return found;
}
document.addEventListener('change',e=>{
 const host=e.target.closest('#doc-figures');if(!host)return;
 if(e.target.matches('[data-doc-all]'))for(const box of host.querySelectorAll('[data-doc-source]'))box.checked=e.target.checked;
 docSelectUpdate(host);
});
document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-doc-extract]');if(!button||assetBusy)return;
 const host=button.closest('#doc-figures'),project=currentId(),app=$('#app'),status=host.querySelector('[data-doc-progress]');
 const docs=[...host.querySelectorAll('[data-doc-source]:checked')].map(b=>({id:b.value,name:b.closest('label').querySelector('span').textContent}));
 if(!docs.length)return;
 if($('#asset-files')?.files.length||$('#album-editor')&&!$('#album-editor').hidden){status.textContent='请先完成文件导入或图集调整。';return;}
 assetBusy=true;app.inert=true;
 try{
  docReceipt=null;$('#doc-figure-result')?.replaceChildren();
  await flushSaves();
  docReadiness(project,versions[project]);
  if(await extractDocuments(project,docs,status)){
   matType='图片';matChapter='';mcQuery='';
  }
  if(currentId()!==project)return;
  mcPdf=null;mcPending=null;albumReceipt=null;
  await matLoad(true);
  if(project===currentId()&&page==='assets'){assetBusy=false;renderContent();}
 }catch(err){status.textContent=err.message;}
 finally{assetBusy=false;app.inert=false;}
});
