'use strict';
// Reading a reference document never opens it as the project's manuscript.
// Keep image bytes in the existing project image store and only small, stable
// occurrence records in the editable state. One picture can have many sources.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {execFile}=require('node:child_process');
const media=require('./paper-media'),albums=require('./image-albums');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const supported=file=>/\.(pdf|docx|docm|doc)$/i.test(file);
const shaPattern=/^[0-9a-f]{64}$/;
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
const extension=file=>path.extname(file).toLowerCase();
const clean=message=>String(message).replace(/[\r\n]+/g,' ').slice(0,320);
function project(store,id){
 const row=store.get(id),manifest=store.projects().find(m=>m.id===id);
 if(!row||!manifest||row.state.assetsProject&&row.state.assetsProject!==id)fail('请先选择拥有该文档的项目');
 if(['software','drama'].includes(require('./paper-presets').workspaceFamily(row.state)))fail('此模板不支持文档提图');
 return {row,manifest};
}
function read(source,limit=200){
 const stat=fs.statSync(source);
 if(!stat.isFile()||!stat.size||stat.size>limit*1024*1024)fail('原件为空或超过 '+limit+' MB');
 const bytes=fs.readFileSync(source);
 if(bytes.length>limit*1024*1024)fail('原件过大');
 return bytes;
}
function original(store,id,key){
 const {row,manifest}=project(store,id);
 if(key==='manuscript'){
  const sha=row.state.importedDocument?.sha256;
  if(!shaPattern.test(sha))fail('没有已导入的 Word 主稿原件');
  const file=require('./paper-docx').stored(store,id,sha,true);
  const bytes=Buffer.from(file.bytes);
  if(digest(bytes)!==sha)fail('Word 主稿原件指纹已变化');
  return {sourceId:key,sha256:sha,name:file.name,bytes,part:''};
 }
 if(!/^a-[a-f0-9]{16}$/.test(key))fail('无效的原件编号');
 const file=store.assets(id).find(r=>r.project===id&&r.id===key);
 if(!file||!supported(file.name))fail('未找到本项目内的 Word 或 PDF 原件',404);
 let bytes;
 if(file.storage==='material-sqlite')bytes=require('./material-files').get(store,id,key).bytes;
 else{
  try{bytes=read(require('./project-storage.cjs').within(manifest.root,file.path));}
  catch{fail('无法读取项目内的原件，请检查文件是否已移动或丢失。',404);}
 }
 if(digest(bytes)!==file.sha256)fail('文档已在工作站外修改，请将新版本重新导入。',409);
 return {sourceId:key,sha256:file.sha256,name:file.name,bytes,part:file.part||''};
}
// Also reuse a prior browser upload when its original is still intact.
// Distinct user notes and chapter associations are intentional separate records.
function existingUpload(store,id,fields,bytes){
 if(!supported(fields.name))return null;
 const hash=digest(bytes);
 const inactive=new Set(Object.values(store.get(id)?.state.materialRecords||{})
  .filter(r=>['retired','superseded'].includes(r.lifecycle)).map(r=>r.assetId||r.id));
 for(const a of store.assets(id)){
  if(a.name!==fields.name||a.sha256!==hash||inactive.has(a.id)||
    (a.part||'')!==(fields.part||'')||(a.note||'')!==(fields.note||''))continue;
  try{original(store,id,a.id);return a;}catch{ /* Replace missing or corrupt copies. */ }
 }
 return null;
}
function dispose(stage){
 const dir=stage?.dir;
 if(dir&&path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('xuzhang-figures-'))
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:2});
}
async function prepare({sourceId,name,sha256,part,bytes}){
 if(!supported(name))fail('请指定 Word 或 PDF 原件');
 if(extension(name)==='.doc')fail('旧版 .doc 无法直接提图，请另存为 .docx 后导入。');
 const dir=fs.mkdtempSync(path.join(path.resolve(os.tmpdir()),'xuzhang-figures-'));
 try{
  const input=path.join(dir,'original'+extension(name)),out=path.join(dir,'figures');
  fs.mkdirSync(out);fs.writeFileSync(input,bytes);
  await new Promise((yes,no)=>execFile(require('./runtime.cjs').python,
   ['-B',path.join(__dirname,'extract-document-figures.py'),input,out],
   {windowsHide:true,timeout:180000,maxBuffer:1024*1024,encoding:'utf8'},
   e=>e?no(Error(e.killed?'提图超时，请分卷后重试':'未能运行文档提图组件，请核对 Python 和图像依赖。')):yes()));
  const result=JSON.parse(fs.readFileSync(path.join(out,'manifest.json'),'utf8'));
  if(result.error)fail(clean(result.error));
  if(!Array.isArray(result.items)||result.items.some(x=>!shaPattern.test(x.sha)||!['jpg','png','webp','gif'].includes(result.files?.[x.sha]?.ext)))fail('文档图件清单无效');
  const warnings=[...new Set(result.warnings.map(clean))];
  if(warnings.length>35)warnings.splice(35,Infinity,'另有 '+(warnings.length-35)+' 项警告，请对照原文检查。');
  return {dir,out,sourceId,name,sha256,part,items:result.items,files:result.files,warnings};
 }catch(e){dispose({dir});throw e;}
}
function archive(store,{projectId,path:source,note}){
 if(!path.isAbsolute(source)||!supported(source))fail('请提供 Word 或 PDF 文件的绝对路径');
 project(store,projectId);
 if(extension(source)!=='.pdf'){
  const existing=existingUpload(store,projectId,{name:path.basename(source),note},read(fs.realpathSync(source),20));
  if(existing)return {assetId:existing.id,sha256:existing.sha256,reused:true};
 }
 return (extension(source)==='.pdf'?require('./reference-pdf'):require('./material-files')).importFile(store,{projectId,path:source,note});
}
async function fromPath(store,projectId,source,previewOnly,note){
 if(!path.isAbsolute(source)||!supported(source))fail('请提供 Word 或 PDF 文件的绝对路径');
 if(previewOnly){
  const bytes=read(fs.realpathSync(source),20);
  return prepare({name:path.basename(source),bytes,sha256:digest(bytes),sourceId:'preview'});
 }
 const file=archive(store,{projectId,path:source,note});
 return prepare(original(store,projectId,file.assetId));
}
function summarise(stage){
 return {name:stage.name,sourceId:stage.sourceId,found:stage.items.length,unique:new Set(stage.items.map(x=>x.sha)).size,
  warnings:stage.warnings,scans:stage.items.filter(x=>x.kind==='scan').length};
}
function priorImage(store,manifest,asset){
 try{
  if(asset.storage==='sqlite')return media.metadata(store,manifest.id,asset.id)?.sha256===asset.sha256;
  if(!asset.path||!/\.(png|jpe?g|webp|gif)$/i.test(asset.name))return false;
  const fp=require('./project-storage.cjs').within(manifest.root,asset.path);
  return digest(read(fp,50))===asset.sha256;
 }catch{return false;}
}
// Called inside store.mutate. The image, its thumbnail, source map and album
// become visible together, or are all rolled back on a version conflict.
function apply(store,projectId,state,stage){
 const details=summarise(stage),sourceId=stage.sourceId;
 const assets=store.assets(projectId),known=new Map(),hashes=new Set(stage.items.map(item=>item.sha));
 const manifest=store.projects().find(p=>p.id===projectId);
 media.init(store);
 for(const a of assets)if(hashes.has(a.sha256)&&priorImage(store,manifest,a))known.set(a.sha256,a.id);
 let added=0;
 const items=stage.items.map(({sha,...info},i)=>{
  let id=known.get(sha);
  if(!id){
   const raw=fs.readFileSync(path.join(stage.out,sha+'.raw')),thumb=fs.readFileSync(path.join(stage.out,sha+'.thumb'));
   if(digest(raw)!==sha||media.imageType(thumb)!=='image/jpeg')fail('文档图件校验失败');
   const mime=media.imageType(raw),ext=stage.files[sha].ext;
   id='a-'+crypto.randomBytes(8).toString('hex');
   const kind=info.kind==='scan'?'扫描页待核':'文内图';
   const name=kind+'_'+(info.page?'p'+info.page+'_':'')+String(i+1).padStart(3,'0')+'_'+stage.sha256.slice(0,7)+'.'+ext;
   const note=[stage.name,info.locator,info.caption].filter(Boolean).join(' · ').slice(0,1800);
   const asset={id,project:projectId,name,category:'图片',role:'文档图件',part:stage.part||'',note,
    size:raw.length,mime,sha256:sha,storage:'sqlite',createdAt:new Date().toISOString()};
   store.db.prepare('INSERT INTO paper_images VALUES(?,?,?,?,?,?)').run(projectId,id,sha,mime,raw,thumb);
   store.addAsset(asset);assets.push(asset);known.set(sha,id);added++;
  }
  return {...info,assetId:id};
 });
 const old=state.documentFigures?.[sourceId];
 const entry={name:stage.name,sha256:stage.sha256,items,warnings:stage.warnings};
 let changed=!!added||JSON.stringify(old)!==JSON.stringify(entry);
 const created=[];
 if(changed){
  state.documentFigures={...state.documentFigures,[sourceId]:entry};
  const previous=new Set(old?.items?.map(x=>x.assetId)||[]);
  const ids=[...new Set(items.map(x=>x.assetId))].filter(k=>!previous.has(k));
  if(ids.length>=3){
   const title='文内图 · '+path.parse(stage.name).name.slice(0,99);
   const eligible=new Set(albums.candidates(state,assets).map(r=>r.assetId));
   const members=ids.filter(k=>eligible.has(k));
   if(members.length>=3)created.push(...albums.create(state,assets,[{title,ids:members}]).created);
  }
 }
 const removed=new Set(Object.values(state.materialRecords||{}).filter(require('./material-records').deletedImage).map(r=>r.assetId));
 const visible=items.filter(item=>!removed.has(item.assetId));
 return {...details,changed,added,reused:visible.length-added,skippedDeleted:items.length-visible.length,albumCount:created.length,albums:created.slice(0,5),
  sample:visible.slice(0,4).map(({assetId,locator,page,caption})=>({assetId,locator,page,caption:caption?.slice(0,100)}))};
}
async function extract(store,{projectId,sourceId,baseRevision,requestId,previewOnly=false}){
 const {row}=project(store,projectId);
 const input={tool:'extract_document_figures',sourceId};
 if(!previewOnly){
  if(!Number.isSafeInteger(baseRevision)||typeof requestId!=='string')fail('请提供当前项目版本和请求编号');
  if(store.db.prepare('SELECT 1 FROM requests WHERE id=?').get('mcp:'+requestId))
   return store.mutate(projectId,baseRevision,requestId,input,()=>fail('请重试提取请求',409),true);
  if(row.revision!==baseRevision)fail('项目已有新版本，请更新后再次提取。',409);
 }
 const stage=await prepare(original(store,projectId,sourceId));
 try{
  if(previewOnly)return {...summarise(stage),revision:row.revision,previewOnly:true};
  return store.mutate(projectId,baseRevision,requestId,input,s=>apply(store,projectId,s,stage),true);
 }finally{dispose(stage);}
}
async function web(store,args){
 const r=await extract(store,args);
 const latest=store.get(args.projectId);
 if(latest.revision!==r.revision)fail('项目已更新，请重新载入。',409);
 return {...r,projectId:args.projectId,materialRecords:latest.state.materialRecords||{},
  documentFigures:latest.state.documentFigures||{},impacts:latest.state.impacts};
}
async function material(store,a){
 if(a.sourceId&&a.path)fail('请选择现有文档编号或新文件路径之一');
 if(a.sourceId)return extract(store,{...a,baseRevision:a.baseRevision??store.get(a.projectId)?.revision,requestId:a.requestId||crypto.randomUUID()});
 if(!a.path)fail('请指定要导入的原件');
 if(!supported(a.path)){
  if(a.previewOnly)fail('仅支持预览文档中的图片');
  return require('./material-files').importFile(store,a);
 }
 const {row}=project(store,a.projectId);
 if(a.previewOnly){
  const stage=await fromPath(store,a.projectId,a.path,true,a.note);
  try{return {...summarise(stage),revision:row.revision,previewOnly:true};}finally{dispose(stage);}
 }
 if(a.baseRevision!==undefined&&a.baseRevision!==row.revision&&!store.db.prepare('SELECT 1 FROM requests WHERE id=?').get('mcp:'+a.requestId))fail('项目版本已变化，请重新核对',409);
 const file=archive(store,a);
 if(a.extractFigures===false)return file;
 try{
  const figures=await extract(store,{projectId:a.projectId,sourceId:file.assetId,baseRevision:a.baseRevision??row.revision,requestId:a.requestId||crypto.randomUUID()});
  return {...file,revision:figures.revision,figures};
 }catch(e){
  return {...file,revision:store.get(a.projectId).revision,extractionFailed:true,warnings:['已保存原件，但文内图片未提取。'+clean(e.message)]};
 }
}
module.exports={web,existingUpload,material,supported,prepare,apply,dispose,extract,fromPath,summarise};
