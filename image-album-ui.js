// Only the active form holds the selected files. Group suggestions stay local
// until the user submits this form. A project never stores preview URLs.
const albumFile=file=>/\.(?:png|jpg|jpeg|gif|webp|bmp)$/i.test(file.name);
let albumReceipt=null;
function albumTools(){
 const message=albumReceipt?.project===currentId()?albumReceipt.message:'';
 return `<div class="album-tools"><div id="album-notice" role="status">${esc(message)}</div>
  <button type="button" data-album-existing hidden>整理已有图片</button></div><section id="album-editor" hidden></section>`;
}
function albumVisibility(){
 const button=document.querySelector('[data-album-existing]');
 if(!button||matLoaded!==currentId())return;
 if(button.albums===state.materialRecords&&button.assets===assetList)return;
 button.albums=state.materialRecords;button.assets=assetList;
 button.hidden=ImageAlbums.candidates(state,assetList).length<2;
}
function albumTitle(value){
 return `<input type="text" data-album-title aria-label="图集名称" maxlength="120" placeholder="图集名称" value="${esc(value)}">`;
}
function albumThumb(item){
 return `<img alt="" loading="lazy" ${item.file?'data-local="'+esc(item.id)+'"':'src="'+esc(item.url)+'"'}>`;
}
function albumLoadThumbs(host,items){
 for(const img of host.querySelectorAll('img[data-local]')){
  const item=items.get(img.dataset.local);
  const url=URL.createObjectURL(item.file);
  img.loading='eager';
  img.onload=img.onerror=()=>URL.revokeObjectURL(url);
  img.src=url;
 }
}
// A bounded page of thumbnails also limits the number of simultaneous decodes.
function albumTiles(host,items,group,changed){
 let start=0;
 const size=18;
 function draw(){
  const ids=group.pool.slice(start,start+size);
  host.innerHTML=`<div class="album-grid">${ids.map(id=>{
   const item=items.get(id),chosen=group.selected.has(id);
   return `<div class="album-cell ${chosen?'selected':''}">
    <label>${albumThumb(item)}<input type="checkbox" value="${esc(id)}" ${chosen?'checked':''}>
    <span title="${esc(item.name)}">${esc(item.name)}</span></label>
    <button type="button" data-album-cover="${esc(id)}" aria-pressed="${group.coverId===id}" ${chosen?'':'disabled'}>${group.coverId===id?'封面':'设为封面'}</button>
   </div>`;
  }).join('')}</div>${group.pool.length>size?`<div class="album-line album-pages">
   <button type="button" data-step="-1" ${!start?'disabled':''}>上一页</button>
   <span>${start+1}–${start+ids.length} / ${group.pool.length}</span>
   <button type="button" data-step="1" ${start+size>=group.pool.length?'disabled':''}>下一页</button></div>`:''}`;
  albumLoadThumbs(host,items);
 }
 function mark(){
  if(!group.selected.has(group.coverId))group.coverId=group.selected.values().next().value;
  for(const box of host.querySelectorAll('.album-cell')){
   const input=box.querySelector('input'),id=input.value,yes=group.selected.has(id);
   input.checked=yes;box.classList.toggle('selected',yes);
   const cover=box.querySelector('button');
   cover.disabled=!yes;cover.setAttribute('aria-pressed',String(group.coverId===id));
   cover.textContent=group.coverId===id?'封面':'设为封面';
  }
  changed();
 }
 host.onchange=e=>{
  const input=e.target;
  if(input.type!=='checkbox')return;
  if(input.checked)group.selected.add(input.value);else group.selected.delete(input.value);
  mark();
 };
 host.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.albumCover){group.coverId=b.dataset.albumCover;mark();}
  if(b.dataset.step){start+=Number(b.dataset.step)*size;draw();}
 };
 draw();mark();
 return mark;
}
const albumDigests=new WeakMap();
async function albumDigest(file){
 if(!albumDigests.has(file)){
  const bytes=await file.arrayBuffer();
  const sum=await crypto.subtle.digest('SHA-256',bytes);
  albumDigests.set(file,Array.from(new Uint8Array(sum),b=>b.toString(16).padStart(2,'0')).join(''));
 }
 return albumDigests.get(file);
}
async function albumPreview(form,token){
 const files=[...form.querySelector('#asset-files').files];
 const area=form.querySelector('#album-preview');
 const items=files.map((file,i)=>({id:String(i),name:file.name,file,relativePath:file.webkitRelativePath||file.name}));
 const photos=[],sizes=new Map(),seen=new Set(),duplicates=new Set();
 const candidates=items.filter(x=>ImageAlbumPlan.eligibleName(x.name));
 for(const item of candidates)sizes.set(item.file.size,(sizes.get(item.file.size)||0)+1);
 form.albums=null;area.replaceChildren();area.hidden=true;
 if(files.length&&files.every(albumFile))form.querySelector('#asset-category').value='图片';
 if(candidates.length<2)return;
 area.hidden=false;area.textContent='正在本地核对图片…';
 // Only files of the same size can be duplicates. Process sequentially so
 // a large selection cannot cause thousands of buffers to be held at once.
 for(const item of candidates){
  const file=item.file;
  if(sizes.get(file.size)>1&&file.size>0&&file.size<=20*1024*1024){
   const hash=await albumDigest(file).catch(()=>null);
   if(form.albumToken!==token||!form.isConnected)return;
   if(hash&&seen.has(hash)){duplicates.add(item.id);continue;}
   if(hash)seen.add(hash);
  }
  photos.push(item);
 }
 if(photos.length<2){area.textContent='仅有一张不同的图片，将保留单图。';return;}
 const index=new Map(photos.map(x=>[x.id,x])),suggested=ImageAlbumPlan.suggest(photos);
 area.hidden=false;
 area.innerHTML=`<div class="album-line"><strong>图集预览</strong><select id="album-mode" aria-label="图片整理方式">
  <option value="auto">按文件夹和文件名分组</option><option value="one">合为一个图集</option><option value="off">保留单图</option></select></div>
  <p class="muted" data-album-summary></p><div data-album-rows></div>`;
 const mode=area.querySelector('#album-mode'),rows=area.querySelector('[data-album-rows]');
 function update(){
  const valid=form.albums.filter(g=>g.selected.size>1);
  const count=valid.reduce((n,g)=>n+g.selected.size,0);
  area.querySelector('[data-album-summary]').textContent='预计 '+valid.length+' 个图集，收纳 '+count+' 张，另有 '+(files.length-count-duplicates.size)+' 份文件单独导入。'+(duplicates.size?'本批重复 '+duplicates.size+' 张，只保留一份。':'相同内容的图片只保存一次。');
 }
 function display(){
  const groups=mode.value==='one'?ImageAlbumPlan.split({title:'本批图片',ids:photos.map(p=>p.id).sort((a,b)=>index.get(a).relativePath.localeCompare(index.get(b).relativePath,'zh-CN',{numeric:true}))}):mode.value==='off'?[]:suggested.groups;
  rows.replaceChildren();form.albums=[];
  for(const g of groups){
   const section=document.createElement('section');section.className='album-box';
   const group={pool:g.ids,selected:new Set(g.ids),coverId:g.ids[0]};
   section.innerHTML=`<div class="album-line">${albumTitle(g.title)}<span class="muted" data-count></span></div>
    <details><summary>选择图片与封面</summary><small>取消勾选的图片会单独导入。每册至少 2 张。</small><div data-tiles></div></details>`;
   const details=section.querySelector('details');
   group.input=section.querySelector('[data-album-title]');form.albums.push(group);
   const changed=()=>{section.querySelector('[data-count]').textContent=group.selected.size+' / '+group.pool.length+' 张';update();};
   details.ontoggle=()=>{
    const block=details.querySelector('[data-tiles]');
    if(details.open&&!block.childElementCount)albumTiles(block,index,group,changed);
   };
   rows.append(section);changed();
   if(groups.length===1&&g.ids.length<=18)details.open=true;
  }
  update();
 }
 mode.onchange=display;display();
}
document.addEventListener('change',e=>{
 const input=e.target;
 if(!['album-folder','asset-files'].includes(input.id))return;
 const form=input.closest('#asset-form');if(!form||assetBusy)return;
 if(input.id==='album-folder'){
  const selection=new DataTransfer();
  for(const file of input.files)if(albumFile(file)||docFile(file))selection.items.add(file);
  form.querySelector('#asset-files').files=selection.files;
  form.querySelector('#asset-status').textContent=selection.files.length?'已选择 '+selection.files.length+' 份素材':'文件夹内没有可导入的图片、Word 或 PDF';
 }else{form.querySelector('#album-folder').value='';form.querySelector('#asset-status').textContent='';}
 docImportOptions(form);
 const token={};form.albumToken=token;
 const button=form.querySelector('button[type=submit]');button.disabled=true;
 albumPreview(form,token).catch(err=>{
  if(form.albumToken===token)form.querySelector('#album-preview').textContent='分组失败，可重新选择文件。'+err.message;
 }).finally(()=>{if(form.albumToken===token)button.disabled=false;});
});
function albumCommitGroups(form){
 return (form.albums||[]).filter(g=>g.selected.size>=2).map(g=>{
  const title=g.input.value.trim();
  if(!title){g.input.focus();throw Error('请先填写图集名称');}
  return {title,ids:g.pool.filter(id=>g.selected.has(id)),coverId:g.coverId};
 });
}
async function albumReuse(file,project,hashes){
 const hash=await albumDigest(file);
 const existing=hashes.get(hash);
 if(existing){
  // Validate that the original is still available in this project.
  const url='/api/image-preview?'+new URLSearchParams({project,id:existing.id,size:'original'});
  const response=await fetch(url,{headers:{'If-None-Match':(existing.storage==='sqlite'?'"db-original-':'"original-')+hash+'"'},cache:'no-store'});
  if(response.status===304||response.ok){if(response.body)await response.body.cancel();return existing;}
  if(![404,409,410,422,500].includes(response.status))throw Error('已有原图暂时无法核验');
 }
 const image=await createImageBitmap(file).catch(()=>null);
 if(!image)throw Error('图片无法解码');
 image.close();return null;
}
async function albumPersist(text){
 save(text);await flushSaves();
 if(syncError||Object.keys(pending).length)throw Error('资料尚未同步完成，请核对保存状态');
}
async function uploadAlbumFiles(form,files){
 const status=form.querySelector('#asset-status');
 let groups;
 try{groups=albumCommitGroups(form);}catch(err){status.textContent=err.message;return;}
 const id=currentId(),part=$('#asset-part').value,note=$('#asset-note').value,category=$('#asset-category').value;
 const imported=new Map(),completed=new Map(),failures=[],app=$('#app');
 const docs=[],extract=form.querySelector('#asset-extract-figures')?.checked;
 docReceipt=null;
 let uploaded=0,reused=0,removed=0,result=null;
 assetBusy=true;app.inert=true;
 try{
  const project=await ensureAssetProject();
  await flushSaves();
  if(syncError||syncBusy||Object.keys(pending).length)throw Error('请先保存当前项目的修改');
  const assets=await api('/api/assets?project='+encodeURIComponent(project));
  const deleted=new Set(Object.values(state.materialRecords||{}).filter(MaterialRecords.deletedImage).map(r=>r.assetId));
  const hashes=new Map(assets.filter(a=>albumFile(a)&&a.sha256).map(a=>[a.sha256,a]));
  for(const [i,file] of files.entries()){
   if(id!==currentId())throw Error('项目已切换，本次导入已停止');
   status.textContent='正在导入 '+(i+1)+' / '+files.length+'　'+file.name;
   try{
    if(!file.size||file.size>20*1024*1024)throw Error('文件为空或超过 20 MB');
    const picture=albumFile(file);
    const hash=picture?await albumDigest(file):null;
    let asset=picture&&(completed.get(hash)||await albumReuse(file,project,hashes));
    if(asset&&deleted.has(asset.id)){removed++;continue;}
    if(asset)reused++;
    else{
     asset=await api('/api/assets',{project,reuseDocument:docFile(file),category:picture?'图片':docFile(file)?'参考资料':category,part,note,name:file.name,data:await readBase64(file)});
     if(asset.reused)reused++;else{assets.push(asset);uploaded++;}
     if(picture)hashes.set(asset.sha256,asset);
    }
    if(hash)completed.set(hash,asset);
    imported.set(String(i),asset.id);
    if(docFile(file)&&(extract||docLegacy(file))&&!docs.some(d=>d.id===asset.id))docs.push({id:asset.id,name:file.name});
   }catch(err){failures.push(file.name+'（'+err.message+'）');}
  }
  if(id!==currentId())throw Error('项目已切换，未写入图集');
  assetList=assets;matLoaded=id;
  const plans=groups.map(g=>({title:g.title,ids:g.ids.map(k=>imported.get(k)).filter(Boolean),coverId:imported.get(g.coverId)}));
  result=ImageAlbums.create(state,assets,plans);
  if(uploaded||result.created.length)await albumPersist('导入素材并整理图片');
  const figureCount=docs.length?await extractDocuments(id,docs,status):0;
  const count=result.created.reduce((n,g)=>n+g.count,0);
  const msg='新增 '+uploaded+' 份文件。'+(reused?'复用 '+reused+' 份文件。':'')+(result.created.length?'已整理 '+result.created.length+' 个图集，共 '+count+' 张。':'')+
   (removed?'已跳过 '+removed+' 张已删除的图片，可在“'+(mcPaper()?'含历史版本':'显示已停用')+'”中恢复。':'')+
   (failures.length?'未导入 '+failures.length+' 份。'+failures.join('、'):'');
  albumReceipt={project:id,message:msg};
  if(result.created.length||figureCount){matType='图片';matChapter='';mcQuery='';}
 }catch(err){
  albumReceipt={project:id,message:'已保存 '+uploaded+' 份原文件。'+err.message+'。可从已有图片重新整理。'};
 }finally{
  assetBusy=false;app.inert=false;
  if(currentId()===id){
   mcPdf=null;mcPending=null;
   if(uploaded||docs.length)await refreshAssets();
   if(page==='assets'){renderContent();$('#album-notice')?.scrollIntoView({block:'nearest'});}
  }
 }
}

function openAlbumEditor(id){
 const host=$('#album-editor'),project=currentId();
 if(!host||matLoaded!==project)return toast('请在素材管理中等待图片加载完成');
 const prior=id?MaterialRecords.packet(state,assetList,id):null;
 const pool=ImageAlbums.candidates(state,assetList,id).sort((a,b)=>mcName(a).localeCompare(mcName(b),'zh-CN',{numeric:true}));
 const saved=prior?MaterialRecords.links(prior.record).filter(e=>e.kind==='component').map(e=>e.targetId):[];
 const index=new Map(matRows().map(r=>[r.id,r]));
 const ids=[...new Set([...saved,...pool.map(r=>r.id)])];
 const items=new Map(ids.map(k=>{
  const r=index.get(k);
  return [k,{id:k,name:mcName(r),url:r.file?mcImageUrl(r):''}];
 }));
 const group={pool:ids,selected:new Set(saved),coverId:prior?.record.galleryCoverId};
 host.hidden=false;
 host.innerHTML=`<div class="album-line"><h3>${id?'整理图集':'用已有图片创建图集'}</h3>
  <button type="button" data-album-close>取消</button></div>
  <div class="album-line">${albumTitle(prior?.record.title||'')}<strong data-count></strong>
   <button type="button" data-album-save class="primary">${id?'保存调整':'创建图集'}</button></div>
   <div class="album-line"><input type="search" aria-label="筛选图片" placeholder="按名称筛选图片">
   <button type="button" data-album-all>全选</button><button type="button" data-album-none>取消选择</button>
   ${id?'<button type="button" data-album-dissolve>解散图集</button>':''}</div>
  <small>${id?'取消勾选的图片将恢复独立展示。':'照片按名称和编号排列，超过 300 张自动分册。'}原图不移动，正文引用保留。</small>
  <p role="status"></p><div data-tiles></div>`;
 const button=host.querySelector('[data-album-save]'),message=host.querySelector('[role=status]');
 function update(){
  const n=group.selected.size;
  button.disabled=n<2||!!(id&&n>300);
  host.querySelector('[data-count]').textContent='已选 '+n+' 张'+(n<2?'，至少 2 张':id&&n>300?'，至多 300 张':'');
 }
 const draw=()=>albumTiles(host.querySelector('[data-tiles]'),items,group,update);
 let mark=draw();
 host.querySelector('[type=search]').oninput=e=>{
  const term=e.target.value.toLowerCase().trim();
  group.pool=ids.filter(k=>items.get(k).name.toLowerCase().includes(term));mark=draw();
 };
 host.querySelector('[data-album-all]').onclick=()=>{group.pool.forEach(k=>group.selected.add(k));mark();};
 host.querySelector('[data-album-none]').onclick=()=>{group.pool.forEach(k=>group.selected.delete(k));mark();};
 host.querySelector('[data-album-close]').onclick=()=>{host.hidden=true;host.replaceChildren();};
 async function commit(dissolve){
  if(currentId()!==project||!host.isConnected||assetBusy)return;
  if(dissolve&&!confirm('解散后各张原图将恢复单独展示。确认解散这个图集？'))return;
  const data={title:host.querySelector('[data-album-title]').value.trim(),ids:ids.filter(k=>group.selected.has(k)),coverId:group.coverId,dissolve};
  host.inert=true;
  try{
   if(id)ImageAlbums.edit(state,assetList,id,data,prior.expectedBase);
   else if(!ImageAlbums.create(state,assetList,[data]).created.length)throw Error('至少需要两张不同的可用图片');
   const text=dissolve?'图集已解散，原图已保留':id?'图集已更新':'已用现有图片创建图集';
   await albumPersist(text);
   if(currentId()!==project)return;
   albumReceipt={project,message:text};matType='图片';mcQuery='';matChapter='';
   if(page==='assets')renderContent();
  }catch(err){message.textContent=err.message;host.inert=false;}
 }
 button.onclick=()=>commit(false);
 if(id)host.querySelector('[data-album-dissolve]').onclick=()=>commit(true);
 host.scrollIntoView({block:'start'});
 host.querySelector('[data-album-title]').focus({preventScroll:true});
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-album-existing],[data-album-manage]');if(!b)return;
 if($('#modal')?.open)$('#modal').close();
 openAlbumEditor(b.dataset.albumManage);
});
