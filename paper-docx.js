'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function project(store,id){const r=store.get(id);if(!r||!require('./paper-presets').effective(r.state)||require('./drama-script').isDrama(r.state))throw Error('请选择论文项目');return r;}
async function parse(file,upload){
 if(!path.isAbsolute(file)||path.extname(file).toLowerCase()!=='.docx')throw Error('请提供 .docx 文件的完整本地路径；旧 .doc 请先另存为 .docx');
 const real=upload?file:fs.realpathSync(file),st=upload?{size:upload.length,isFile:()=>true}:fs.statSync(real);if(!st.isFile()||!st.size||st.size>200*1024*1024)throw Error('Word 文件须非空且不超过200MB');
 const bytes=upload||fs.readFileSync(real);if(bytes.length>200*1024*1024)throw Error('Word 文件超过200MB');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'xuzhang-docx-')),input=path.join(dir,'source.docx'),output=path.join(dir,'parsed.json');
 try{
  fs.writeFileSync(input,bytes);
  await new Promise((resolve,reject)=>require('node:child_process').execFile(require('./runtime.cjs').python,[path.join(__dirname,'parse-paper-docx.py'),input,output],{windowsHide:true,timeout:120000,maxBuffer:100000,encoding:'utf8'},(e,out,err)=>e?reject(Error('Word解析失败：'+(err||e.message).slice(-3000))):resolve()));
  if(fs.statSync(output).size>100*1024*1024)throw Error('解析结果过大，请拆分文档');
  const document=JSON.parse(fs.readFileSync(output,'utf8'));document.source=upload?path.basename(real):real;
  const files=new Map();
  for(const img of Object.values(document.images)){
   const sha=img.sha256;
   if(!/^[0-9a-f]{64}$/.test(sha))throw Error('图片指纹无效');
   if(files.has(sha))continue;
   const read=ext=>fs.readFileSync(path.join(dir,sha+ext));
   const raw=read('.raw');
   if(hash(raw)!==sha)throw Error('原图校验失败');
   files.set(sha,{raw,preview:read('.png'),thumb:read('.jpg')});
  }
  return {document,files,bytes,sha256:hash(bytes),name:path.basename(real)};
 }finally{const resolved=path.resolve(dir);if(path.dirname(resolved)===path.resolve(os.tmpdir())&&path.basename(resolved).startsWith('xuzhang-docx-'))fs.rmSync(resolved,{recursive:true,force:true});}
}
function token(id,revision,p){return hash(JSON.stringify([id,revision,p.sha256,hash(fs.readFileSync(path.join(__dirname,'parse-paper-docx.py'))),hash(fs.readFileSync(path.join(__dirname,'figure_scope.py')))]));}
function blockers(s,p){const b=[];
 if(s.importedDocument&&s.importedDocument.sha256!==p.sha256)b.push('项目已有另一份导入正文；请使用新项目，避免覆盖既有批注和关联');
 if(!s.importedDocument&&(Object.keys(s.manuscript?.edits||{}).length||s.comments?.length||Object.keys(s.overrides||{}).length||s.colors?.length||Object.keys(s.blueprint?.drafts||{}).length||s.project?.input?.内容?.some(n=>n.草稿?.trim())))b.push('项目已有正文或批注编辑，请使用空白论文项目');
 return b;
}
function summary(p){return {fileName:p.name,sha256:p.sha256,counts:p.document.counts,imageUses:p.document.imageUses.map(x=>({...x,caption:x.caption.slice(0,120)})),missingImages:p.document.missingImages,warnings:p.document.importWarnings,unanchoredComments:p.document.unanchoredComments,trackedChanges:p.document.trackedChanges};}
async function preview(store,a,upload){const r=project(store,a.projectId),p=await parse(a.path,upload),issues=blockers(r.state,p);return {projectId:a.projectId,revision:r.revision,...summary(p),ready:!issues.length,blockers:issues,alreadyImported:r.state.importedDocument?.sha256===p.sha256,previewToken:token(a.projectId,r.revision,p),instruction:'核对数量和警告后调用import_paper_docx，传回baseRevision、previewToken；有警告须明确acknowledgeWarnings。原Word修订不自动接受，批注不自动确认。'};}
async function commit(store,a,upload){
 project(store,a.projectId);const p=await parse(a.path,upload);
 if(a.previewToken!==token(a.projectId,a.baseRevision,p))throw Error('预检已失效或文件已变化，请重新预检');
 if(p.document.importWarnings.length&&!a.acknowledgeWarnings)throw Error('存在导入警告，请先核对预检结果并明确接受');
 const media=require('./paper-media');media.init(store);
 store.db.exec('CREATE TABLE IF NOT EXISTS paper_docx_images(project_id TEXT NOT NULL,sha256 TEXT NOT NULL,bytes BLOB NOT NULL,PRIMARY KEY(project_id,sha256))');
 store.db.exec('CREATE TABLE IF NOT EXISTS paper_docx_originals(project_id TEXT NOT NULL,sha256 TEXT NOT NULL,name TEXT NOT NULL,bytes BLOB NOT NULL,PRIMARY KEY(project_id,sha256))');
 const r=store.mutate(a.projectId,a.baseRevision,a.requestId,{tool:'import_paper_docx',...a},s=>{
  const issues=blockers(s,p);if(issues.length)throw Error(issues.join('；'));
  store.db.prepare('INSERT OR IGNORE INTO paper_docx_originals VALUES(?,?,?,?)').run(a.projectId,p.sha256,p.name,p.bytes);
  const old=s.importedDocument;
  if(old?.imageImportVersion===2)return;
  if(old&&p.document.imageUses.some(x=>!old.paragraphs.some(b=>b.id===x.paragraph&&b.text===p.document.paragraphs.find(y=>y.id===x.paragraph)?.text)))
   throw Error('旧稿段落已变化，无法安全补图，请在空白项目导入');
  for(const [key,image] of Object.entries(p.document.images)){
   const {raw,preview,thumb}=p.files.get(image.sha256),sha=hash(preview);
   store.db.prepare('INSERT OR IGNORE INTO paper_docx_images VALUES(?,?,?)').run(a.projectId,sha,preview);
   image.data='/api/paper-docx-image?'+new URLSearchParams({project:a.projectId,sha});
   const uses=p.document.imageUses.filter(x=>x.key===key);
   let id=store.db.prepare('SELECT asset_id FROM paper_images WHERE project_id=? AND sha256=?').get(a.projectId,image.sha256)?.asset_id;
   if(!id){
    id='a-'+crypto.randomBytes(8).toString('hex');
    let mime='application/octet-stream';
    try{mime=media.imageType(raw)}catch{}
    const first=uses[0],name=(first.figure?first.figure+'_':'')+path.posix.basename(key).replace(/[\\/:*?"<>|]/g,'_');
    store.db.prepare('INSERT INTO paper_images VALUES(?,?,?,?,?,?)').run(a.projectId,id,image.sha256,mime,raw,thumb);
    store.addAsset({id,project:a.projectId,name,category:'图片',role:'论文图件',note:[first.section,first.caption,first.subcaption,first.paragraph].filter(Boolean).join(' · ').slice(0,2000),part:'',size:raw.length,mime,sha256:image.sha256,storage:'sqlite',createdAt:new Date().toISOString()});
   }
   image.assetId=id;
   image.originalUrl='/api/file?'+new URLSearchParams({project:a.projectId,id});
   for(const x of uses)x.assetId=id;
  }
  if(old){
   const d=p.document;
   const byId=new Map(d.paragraphs.map(b=>[b.id,b.images]));
   function link(b){if(byId.has(b.id))b.images=byId.get(b.id);for(const row of b.rows||[])for(const cell of row)cell.blocks.forEach(link)}
   old.paragraphs.forEach(link);old.blocks.forEach(link);
   Object.assign(old.images,d.images);
   Object.assign(old,{imageUses:d.imageUses,missingImages:d.missingImages,imageImportVersion:2});
   for(const k of ['images','sourceImages','uniqueImages','missingImages','uncaptionedImages','figures'])old.counts[k]=d.counts[k];
  }else s.importedDocument=p.document;
  const uses=p.document.imageUses.filter(x=>x.assetId);
  if(uses.length){
   const order=new Map(p.document.paragraphs.map((b,i)=>[b.id,i+1]));
   const items=uses.map(x=>({assetId:x.assetId,kind:'image',
    locator:[x.section,order.has(x.paragraph)?'正文第 '+order.get(x.paragraph)+' 段':x.paragraph].filter(Boolean).join(' · '),
    caption:[x.caption||x.figure,x.subcaption].filter(Boolean).join(' · ')}));
   s.documentFigures={...s.documentFigures,manuscript:{name:p.name,sha256:p.sha256,items,warnings:p.document.importWarnings.slice(0,35)}};
   const ids=[...new Set(items.map(i=>i.assetId))];
   if(ids.length>=3)require('./image-albums').create(s,store.assets(a.projectId),[{title:'文内图 · '+path.parse(p.name).name.slice(0,99),ids}]);
  }
  s.events.unshift({time:new Date().toISOString(),text:'导入Word正文及导师批注：'+p.name+'；批注待处理，未代为确认'});
 });
 return {...r,...summary(p),originalPreserved:true,originalUrl:'/api/paper-docx-original?'+new URLSearchParams({project:a.projectId,sha:p.sha256}),message:'正文及原位批注已导入，刷新项目查看；正式分页与修订原貌以原Word为准'};
}
function stored(store,id,sha,original=false){
 project(store,id);if(!/^[a-f0-9]{64}$/.test(sha||''))throw Error('文件指纹无效');
 const table=original?'paper_docx_originals':'paper_docx_images';
 if(!store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table))throw Object.assign(Error('导入文件不存在'),{status:404});
 const r=store.db.prepare('SELECT * FROM '+table+' WHERE project_id=? AND sha256=?').get(id,sha);if(!r)throw Object.assign(Error('本项目不存在该文件'),{status:404});return r;
}
module.exports={preview,commit,parse,stored};
