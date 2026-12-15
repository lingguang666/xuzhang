'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const storage=require('./project-storage.cjs');
const imageMimeByExtension={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp'};
const maxBytes=50*1024*1024;
function imageType(b){
 if(b.length>=24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
 if(b.length>=4&&b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
 if(b.length>=10&&/^GIF8[79]a$/.test(b.toString('ascii',0,6)))return 'image/gif';
 if(b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'image/webp';
 throw Error('仅支持 PNG、JPEG、GIF、WebP 图片，文件内容必须匹配格式');
}
function result(a,reused){const url='/api/file?'+new URLSearchParams({project:a.project,id:a.id});return {assetId:a.id,projectId:a.project,name:a.name,mime:a.mime,sha256:a.sha256,size:a.size,url,markdown:'!['+a.name.replace(/[\[\]\r\n]/g,'')+']('+url+')',reused};}
async function importImage(store,args){
 const row=store.get(args.projectId),manifest=store.projects().find(p=>p.id===args.projectId);
 if(!row||!manifest||!require('./paper-presets').effective(row.state)||require('./drama-script').isDrama(row.state))throw Error('请选择论文项目');
 if(!path.isAbsolute(args.path))throw Error('图片需要完整本地路径');
 if((args.note||'').length>2000)throw Error('图片说明过长');
 const source=fs.realpathSync(args.path),stat=fs.statSync(source);
 if(!stat.isFile()||!stat.size||stat.size>maxBytes)throw Error('图片须为非空文件且不超过50MB');
 const bytes=fs.readFileSync(source);if(bytes.length>maxBytes)throw Error('图片超过50MB');
 const mime=imageType(bytes),ext=path.extname(source).toLowerCase();
 if(imageMimeByExtension[ext]!==mime)throw Error('图片扩展名与文件内容不符');
 const sha256=crypto.createHash('sha256').update(bytes).digest('hex');
 init(store);
 const existing=store.db.prepare('SELECT asset_id FROM paper_images WHERE project_id=? AND sha256=?').get(args.projectId,sha256);
 if(existing){const a=store.assets(args.projectId).find(x=>x.id===existing.asset_id);if(!a)throw Error('图片元数据缺失');return result(a,true);}
 const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'xuzhang-image-'));
 let thumb;
 try{const input=path.join(temp,'input'+ext),output=path.join(temp,'thumb.jpg');fs.writeFileSync(input,bytes);await new Promise((ok,no)=>require('node:child_process').execFile(require('./runtime.cjs').python,[path.join(__dirname,'image-thumbnail.py'),input,output],{windowsHide:true,timeout:30000,maxBuffer:20000},e=>e?no(Error('图片解码或缩略图生成失败')):ok()));thumb=fs.readFileSync(output);}finally{fs.rmSync(temp,{recursive:true,force:true});}
 const id='a-'+crypto.randomBytes(8).toString('hex');
 const a={id,project:args.projectId,name:path.basename(source),category:'图片',role:'论文图件',note:args.note||'',size:bytes.length,mime,part:'',sha256,storage:'sqlite',createdAt:new Date().toISOString()};
 store.db.exec('BEGIN IMMEDIATE');try{
 const duplicate=store.db.prepare('SELECT asset_id FROM paper_images WHERE project_id=? AND sha256=?').get(args.projectId,sha256);
 if(duplicate){store.db.exec('ROLLBACK');return result(store.assets(args.projectId).find(x=>x.id===duplicate.asset_id),true);}
 const portable=store.projects().find(p=>p.id===a.project&&p.storageLayout==='project-relative-v1');
 if(portable){const folder=path.join(portable.root,'04_图片',id);fs.mkdirSync(folder,{recursive:true});a.path=path.join(folder,a.name);fs.writeFileSync(a.path,bytes,{flag:'wx'});}
 store.db.prepare('INSERT INTO paper_images VALUES(?,?,?,?,?,?)').run(args.projectId,id,sha256,mime,bytes,thumb);store.addAsset(a);store.db.exec('COMMIT');
 }catch(e){store.db.exec('ROLLBACK');throw e;}

 return result(a,false);
}
function init(store){store.db.exec('CREATE TABLE IF NOT EXISTS paper_images(project_id TEXT NOT NULL,asset_id TEXT NOT NULL,sha256 TEXT NOT NULL,mime TEXT NOT NULL,original BLOB NOT NULL,thumbnail BLOB NOT NULL,PRIMARY KEY(project_id,asset_id),UNIQUE(project_id,sha256))');}
function metadata(store,pid,id){return store.db.prepare('SELECT sha256,mime,length(original) AS size,length(thumbnail) AS thumbnailSize FROM paper_images WHERE project_id=? AND asset_id=?').get(pid,id);}
function get(store,pid,id,size='thumb',etag){if(!['thumb','original'].includes(size))throw Error('图片尺寸参数无效');const m=metadata(store,pid,id);if(!m)throw Object.assign(Error('找不到本项目图片'),{status:404});const tag='"db-'+size+'-'+m.sha256+'"',type=size==='thumb'?'image/jpeg':m.mime;if(etag===tag)return {etag:tag,type,notModified:true};const row=store.db.prepare('SELECT '+(size==='thumb'?'thumbnail':'original')+' AS bytes FROM paper_images WHERE project_id=? AND asset_id=?').get(pid,id);return {etag:tag,type,bytes:Buffer.from(row.bytes)};}
module.exports={importImage,imageType,maxBytes,init,metadata,get};