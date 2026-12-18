'use strict';
// Batch import reuses the single-image archive and the same grouping as the web UI.
// File names, not whole source paths or image bytes, appear in the receipt.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const documents=require('./document-figures');
const media=require('./paper-media'),plan=require('./image-album-plan'),albums=require('./image-albums');
const mime={'.png':'image/png','.jpeg':'image/jpeg','.jpg':'image/jpeg','.webp':'image/webp','.gif':'image/gif'};
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
const receiptLimit=12;
const conflict=msg=>Object.assign(Error(msg),{status:409});

function inspect(source){
 if(typeof source!=='string'||!path.isAbsolute(source))throw Error('请提供图片的完整本地路径');
 const ext=path.extname(source).toLowerCase();
 if(!mime[ext])throw Error('仅支持 PNG、JPEG、GIF、WebP');
 const file=fs.realpathSync(source),stat=fs.statSync(file);
 if(!stat.isFile()||!stat.size||stat.size>media.maxBytes)throw Error('须为非空图片文件，最大 50 MB');
 const bytes=fs.readFileSync(file);
 if(bytes.length>media.maxBytes||media.imageType(bytes)!==mime[ext])throw Error('图片大小或文件格式不符');
 return sha(bytes);
}

function existingIndex(store,projectId,root){
 const byHash=new Map();
 for(const asset of store.assets(projectId)){
  if(!asset.sha256||!mime[path.extname(asset.name||'').toLowerCase()])continue;
  if(!byHash.has(asset.sha256))byHash.set(asset.sha256,[]);
  byHash.get(asset.sha256).push(asset);
 }
 return hash=>(byHash.get(hash)||[]).find(a=>{
  try{
   if(a.storage==='sqlite'){
    const row=media.metadata(store,projectId,a.id);
    return row?.sha256===hash&&row.size>0&&row.thumbnailSize>0;
   }
   // A browser upload can be moved, deleted or replaced outside the workstation.
   if(!root||!a.path)return false;
   return inspect(require('./project-storage.cjs').within(root,a.path))===hash;
  }catch{return false}
 });
}

function group(items,albumTitle){
 if(!items.length)return {groups:[],loose:[]};
 let parent=path.dirname(items[0].source);
 for(const {source} of items){
  while(path.dirname(parent)!==parent){
   const rel=path.relative(parent,source);
   if(!path.isAbsolute(rel)&&!rel.startsWith('..'+path.sep))break;
   parent=path.dirname(parent);
  }
 }
 for(const item of items){
  const rel=path.relative(parent,item.source);
  // Paths on different drives must not coalesce into a single folder.
  item.relativePath=path.isAbsolute(rel)?rel:path.join(path.basename(parent),rel);
 }
 if(!albumTitle)return plan.suggest(items,{title:path.basename(parent)||'本批图片'});
 const eligible=items.filter(i=>i.eligible&&plan.eligibleName(i.name));
 if(eligible.length<2)return {groups:[],loose:items.map(i=>i.id)};
 eligible.sort((a,b)=>a.relativePath.localeCompare(b.relativePath,'zh-CN',{numeric:true}));
 const ids=eligible.map(i=>i.id),included=new Set(ids);
 return {groups:plan.split({title:albumTitle,ids}),loose:items.filter(i=>!included.has(i.id)).map(i=>i.id)};
}

// Resolve only an explicitly selected folder. Ignore hidden entries and links,
// and never walk into the workstation's generated project storage.
function folderFiles(directory,recursive,includeDocuments){
 const root=fs.realpathSync(directory);
 if(path.dirname(root)===root||!fs.statSync(root).isDirectory())throw Error('请指定存放图片的具体文件夹');
 const files=[];
 function visit(folder){
  const entries=fs.readdirSync(folder,{withFileTypes:true})
   .sort((a,b)=>a.name.localeCompare(b.name,'zh-CN',{numeric:true}));
  for(const entry of entries){
   if(entry.name.startsWith('.')||entry.isSymbolicLink())continue;
   const target=path.join(folder,entry.name);
   if(entry.isDirectory()){
    if(recursive&&!['续章资料','node_modules'].includes(entry.name))visit(target);
   }else if(entry.isFile()&&(Object.hasOwn(mime,path.extname(entry.name).toLowerCase())||includeDocuments&&documents.supported(entry.name))){
    files.push(target);
    if(files.length>2000)throw Error('此文件夹的素材超过 2000 份，请分子文件夹导入');
   }
  }
 }
 visit(root);
 if(!files.length)throw Error('指定范围内没有可导入的图片或文档');
 return files;
}
async function importBatch(store,args){
 const folder=args.directory!==undefined;
 if(args.recursive!==undefined&&(!folder||typeof args.recursive!=='boolean'))throw Error('只有指定图片文件夹时才能包含子文件夹');
 if(folder&&(args.paths!==undefined||args.path!==undefined||typeof args.directory!=='string'||!path.isAbsolute(args.directory)))throw Error('请单独指定图片文件夹的绝对路径');
 if(!folder&&args.paths===undefined){
  if(args.path&&documents.supported(args.path)&&args.includeDocuments!==false)return documents.material(store,args);
  if(args.previewOnly||args.albumTitle!==undefined||!args.path)throw Error('预览或整理图集请用 paths 传入图片列表');
  return media.importImage(store,args);
 }
 const {projectId,includeDocuments=true,note='',previewOnly=false,baseRevision,requestId,reason}=args;
 let paths=args.paths;
 if(!folder&&(args.path!==undefined||!Array.isArray(paths)||!paths.length||paths.length>2000))throw Error('请单独用 paths 传入 1 至 2000 个图片路径');
 if(typeof note!=='string'||note.length>2000||typeof previewOnly!=='boolean')throw Error('请检查图片说明或预览选项');
 const title=args.albumTitle?.trim();
 if(args.albumTitle!==undefined&&(!title||title.length>120))throw Error('图集名称限 1 至 120 字');
 const row=store.get(projectId),manifest=store.projects().find(p=>p.id===projectId);
 if(!row||!manifest||!require('./paper-presets').effective(row.state)||require('./drama-script').isDrama(row.state))throw Error('请选择论文项目');
 const input={tool:'import_paper_image',batch:sha(JSON.stringify([includeDocuments,folder?{directory:args.directory,recursive:!!args.recursive}:paths,note,title,reason]))};
 if(!previewOnly){
  if(!Number.isSafeInteger(baseRevision)||baseRevision<1||typeof requestId!=='string'||requestId.length<8||requestId.length>120||
     typeof reason!=='string'||!reason.trim()||reason.length>3000)throw Error('批量导入前请提供 baseRevision、唯一 requestId 与 reason');
  // Let store.mutate check the digest and replay the original receipt before
  // opening any files. A retry must work even after the source was moved.
  if(store.db.prepare('SELECT 1 FROM requests WHERE id=?').get('mcp:'+requestId))
   return store.mutate(projectId,baseRevision,requestId,input,()=>{throw conflict('请重新核对批量导入请求')},true);
  if(row.revision!==baseRevision)throw conflict('项目版本已更新，请核对后再导入');
 }
 if(folder)paths=folderFiles(args.directory,args.recursive,includeDocuments);
 else if(!includeDocuments)paths=paths.filter(p=>typeof p!=='string'||!documents.supported(p));
 const documentPaths=includeDocuments?paths.filter(p=>typeof p==='string'&&documents.supported(p)):[];
 const existing=existingIndex(store,projectId,manifest.root),seen=new Set(),items=[];
 const removed=new Set(Object.values(row.state.materialRecords||{}).filter(require('./material-records').deletedImage).map(r=>r.assetId));
 const stats={previewOnly,requested:paths.length,imported:0,reused:0,duplicates:0,failed:0,errors:[]};
 for(const [index,source] of paths.entries()){
  const name=typeof source==='string'?path.basename(source):'';
  if(includeDocuments&&documents.supported(name))continue;
  try{
   const hash=inspect(source);
   if(seen.has(hash)){stats.duplicates++;continue;}
   const previous=existing(hash);
   let id=previous?.id;
   if(previous&&removed.has(id)){stats.skippedDeleted=(stats.skippedDeleted||0)+1;seen.add(hash);continue;}
   if(previous)stats.reused++;
   else if(previewOnly)id='preview-'+index;
   else{
    const image=await media.importImage(store,{projectId,path:source,note});
    id=image.assetId;
    if(image.reused)stats.reused++;else stats.imported++;
   }
   seen.add(hash);
   items.push({id,source,name,hash,index:index+1});
  }catch(err){
   stats.failed++;
   if(stats.errors.length<receiptLimit)stats.errors.push({index:index+1,name:name.slice(0,120),
    error:err.code?'无法读取或保存图片 ('+err.code+')':err.message.slice(0,120)});
  }
 }
 // Use the same eligibility check on both sides of the preview. In particular
 // a repeated import must not propose an album of already grouped images.
 const assets=store.assets(projectId);
 if(previewOnly)for(const i of items)if(i.id.startsWith('preview-'))
  assets.push({id:i.id,name:i.name,category:'图片',project:projectId});
 const available=new Set(albums.candidates(row.state,assets).map(r=>r.assetId));
 for(const i of items)i.eligible=available.has(i.id);
 const {groups,loose}=group(items,title);
 stats.loose=loose.length;
 const stages=[];
 // Each source has its own identity and page order, even when the same
 // picture also exists as a loose file. The final state is committed once.
 try{
  let stagedBytes=0;
  for(const source of documentPaths){
   try{
    if(stagedBytes>512*1024*1024)throw Error('本批图件已超过 512 MB，请分批选择剩余文档');
    const stage=await documents.fromPath(store,projectId,source,previewOnly,note);
    stages.push(stage);
    for(const sha of Object.keys(stage.files))stagedBytes+=fs.statSync(path.join(stage.out,sha+'.raw')).size;
   }catch(e){
    stats.failed++;
    if(stats.errors.length<receiptLimit)stats.errors.push({name:path.basename(source),index:paths.indexOf(source)+1,error:e.message.slice(0,260)});
   }
  }
  if(documentPaths.length){
   stats.documents=stages.length;
   stats.documentImages=stages.reduce((n,r)=>n+r.items.length,0);
   stats.documentReports=stages.slice(0,receiptLimit).map(stage=>{
    const summary=documents.summarise(stage);
    return {...summary,warnings:summary.warnings.slice(0,3)};
   });
  }
  if(previewOnly){
   const names=new Map(items.map(i=>[i.id,i.name]));
   const proposed=groups.map(g=>({title:g.title,count:g.ids.length,first:names.get(g.ids[0])}));
   const assigned=new Set(groups.flatMap(g=>g.ids)),reserved=new Set(items.filter(i=>assigned.has(i.id)).map(i=>i.hash));
   const previous=new Map();
   for(const doc of Object.values(row.state.documentFigures||{})){
    if(!previous.has(doc.sha256))previous.set(doc.sha256,new Set());
    for(const item of doc.items)previous.get(doc.sha256).add(item.assetId);
   }
   for(const stage of stages){
    const ids=Object.keys(stage.files).filter(hash=>{
     if(reserved.has(hash))return false;
     const asset=existing(hash);
     return !asset||available.has(asset.id)&&!previous.get(stage.sha256)?.has(asset.id);
    });
    if(ids.length<3)continue;
    for(const hash of ids)reserved.add(hash);
    const title='文内图 · '+path.parse(stage.name).name.slice(0,99);
    for(const g of plan.split({title,ids}))proposed.push({title:g.title,count:g.ids.length,source:stage.name});
   }
   return {projectId,revision:row.revision,...stats,planned:proposed.length,
    groups:proposed.slice(0,receiptLimit),
    note:'按文件名与目录整理散图，按来源和原文顺序提取文档图件。预览不写入项目，正式保存时按内容去重。'};
  }
  stats.files=items.slice(0,receiptLimit).map(i=>({index:i.index,assetId:i.id}));
  return store.mutate(projectId,baseRevision,requestId,input,state=>{
   const {created,skipped}=groups.length?albums.create(state,store.assets(projectId),groups):{created:[],skipped:0};
   let changed=created.length>0;
   for(const [i,stage] of stages.entries()){
    const report=documents.apply(store,projectId,state,stage);
    changed=changed||report.changed;
    if(report.skippedDeleted)stats.skippedDeleted=(stats.skippedDeleted||0)+report.skippedDeleted;
    created.push(...report.albums);stats.imported+=report.added;stats.reused+=report.reused;
    if(i<receiptLimit)Object.assign(stats.documentReports[i],{added:report.added,reused:report.reused,skippedDeleted:report.skippedDeleted,albumCount:report.albumCount});
   }
   return {...stats,changed,albumCount:created.length,created:created.slice(0,receiptLimit),skipped};
  },true);
 }catch(err){
  throw Object.assign(Error('未完成组册。已保存的原件将保留。请核对版本后重试，已归档图片将按内容复用。'+err.message),{status:err.status||400});
 }finally{for(const stage of stages)documents.dispose(stage);}
}
module.exports={importBatch};
