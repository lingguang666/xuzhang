'use strict';

// The bibliography remains editable text. PDF bindings use stable citation identities,
// never a row number, and live with this project's existing attachment collection.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const records=require('./material-records');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const key=(prefix,value)=>prefix+'-'+hash(value).slice(0,32);
const maxBytes=20*1024*1024;
function fail(message,status=400){throw Object.assign(Error(message),{status});}
function inside(base,target){
 const rel=path.relative(base,target);
 return !path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);
}
function checked(base,target){
 if(!path.isAbsolute(target)||!inside(base,target))fail('文件不在当前项目内');
 const real=fs.realpathSync(target);
 if(!inside(fs.realpathSync(base),real)||fs.lstatSync(target).isSymbolicLink())fail('文件位置不属于本项目');
 return real;
}
function context(store,id){
 const state=store.get(id)?.state;
 if(!state||state.project?.id!==id||!/^p-[a-f0-9]{16}$/.test(id))fail('项目不存在',404);
 const manifests=store.projects(),m=manifests.find(p=>p.id===id);
 if(!m?.root||!path.isAbsolute(m.root))fail('请先指定该项目的资料目录');
 const root=path.resolve(m.root),dbDir=path.dirname(path.resolve(store.dbPath));
 const standalone=m.storageLayout==='project-relative-v1';
 const projectDir=standalone&&path.basename(root)==='续章资料'?path.dirname(root):null;
 const legacyDir=m.projectDirectory&&path.resolve(m.projectDirectory,'续章资料',id);
 if(standalone?root!==dbDir:!(root===path.join(dbDir,id)||root===legacyDir||
    (inside(dbDir,root)&&manifests.every(p=>p.id===id||!p.root||!inside(root,path.resolve(p.root)))))){
  fail('请先核对该项目的独立资料目录');
 }
 if(store.redirect?.(id))fail('请在新项目位置打开文献',409);
 if(fs.existsSync(root))checked(root===legacyDir?m.projectDirectory:dbDir,root);
 const assets=store.assets(id).filter(a=>a.project===id);
 const retired=new Set();
 for(const r of Object.values(state.materialRecords||{})){
  if(['retired','superseded'].includes(r.lifecycle))retired.add(r.assetId||r.id);
  else for(const e of records.links(r))if(e.kind==='replaces')retired.add(e.targetId);
 }
 return {store,id,state,root,projectDir,folder:path.join(root,'02_参考资料'),assets,retired,collected:0};
}
function safeName(name){
 if(typeof name!=='string'||name.length>200||!/^.+\.pdf$/i.test(name)||/[\x00-\x1f<>:"/\\|?*]/.test(name)||
   /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))fail('请上传文件名有效的 PDF');
 return name;
}
function validate(bytes){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>maxBytes)fail('PDF 不能为空或超过 20 MB');
 if(!/^%PDF-(?:1\.[0-7]|2\.0)\s/.test(bytes.subarray(0,16).toString('latin1'))||
    !/\b\d+\s+\d+\s+obj\b/.test(bytes.subarray(0,65536).toString('latin1'))||
    !/%%EOF[\s\x00]*$/.test(bytes.subarray(-1024).toString('latin1')))fail('PDF 格式无效或文件不完整');
 return hash(bytes);
}
function read(base,file){
 const real=checked(base,file),stat=fs.statSync(real);
 if(!stat.isFile()||!stat.size||stat.size>maxBytes||path.extname(real).toLowerCase()!=='.pdf')fail('PDF 不可用');
 const bytes=fs.readFileSync(real);
 return {bytes,sha256:validate(bytes)};
}
function original(ctx,a){
 if(!a||a.project!==ctx.id||ctx.retired.has(a.id))fail('原件不属于当前项目',404);
 safeName(a.name);
 const data=a.storage==='material-sqlite'?require('./material-files').get(ctx.store,ctx.id,a.id):read(ctx.root,a.path);
 if(!data.sha256)data.sha256=validate(data.bytes);
 if(data.sha256!==a.sha256)fail('PDF 已变化，请重新核对',409);
 return data;
}
// A material page refresh should not read the full collection again. Always
// verify file bytes independently when opening or archiving an original.
const fingerprints=new Map();
function inspect(base,file,asset,load){
 if(!file||asset?.storage==='material-sqlite')return load().sha256;
 const real=checked(base,file),stat=fs.statSync(real,{bigint:true});
 const stamp=[stat.dev,stat.ino,stat.size,stat.ctimeNs,stat.mtimeNs].join('/');
 const known=fingerprints.get(real);
 if(known?.stamp===stamp){
  if(asset&&asset.sha256!==known.sha256)fail('PDF 指纹不匹配');
  return known.sha256;
 }
 const {sha256}=load();
 if(fingerprints.size>=512)fingerprints.delete(fingerprints.keys().next().value);
 fingerprints.set(real,{stamp,sha256});
 return sha256;
}
function open(store,projectId,assetId){
 const ctx=context(store,projectId),a=ctx.assets.find(x=>x.id===assetId);
 if(!a?.path||!inside(ctx.folder,a.path))fail('未找到该文献的 PDF',404);
 try{return {bytes:original(ctx,a).bytes,name:a.name,path:a.path};}
 catch(e){if(e.status)throw e;fail('原件缺失，请重新上传',404);}
}
function heading(s){return /^(?:参考文献|references|bibliography)\s*[:：]?$/i.test(s?.trim());}
function bibliography(s){
 if(typeof s.paperWorkflow?.references==='string')return s.paperWorkflow.references;
 const section=s.project?.input?.内容?.find(n=>heading(n.名称));
 if(section?.草稿)return section.草稿;
 const lines=[];let found=false;
 for(const p of s.importedDocument?.paragraphs||[]){
  if(!found){found=heading(p.text);continue;}
  if(p.type==='heading'&&!/^\s*(?:\[\d+\]|\d+[.)、])/.test(p.text))break;
  lines.push(p.text);
 }
 return lines.join('\n');
}
const normalize=s=>String(s||'').normalize('NFKC').trim().toLowerCase();
const compact=s=>normalize(s).replace(/[^\p{L}\p{N}]/gu,'');
const doi=s=>normalize(s).match(/\b10\.\d{4,9}\/[-._;()/:a-z0-9]+/i)?.[0].replace(/[.,;]+$/,'')||'';
const prefix=/^\s*(?:\[\s*(\d{1,5})\s*\]|【(\d{1,5})】|(\d{1,5})(?:[、)．]|\.(?!\d)))\s*/;
function citations(state){
 const out=[],lines=bibliography(state).split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!heading(s));
 const numbered=lines.some(s=>prefix.test(s));
 for(const raw of lines){
  const m=raw.match(prefix);
  if(numbered&&!m&&out.length){out.at(-1).citation+=' '+raw;continue;}
  out.push({number:m?Number(m[1]||m[2]||m[3]):out.length+1,citation:raw.replace(prefix,'').trim()});
 }
 return out.filter(r=>r.citation);
}
function titleOf(text){
 const head=text.split(/\[(?:J|M|D|C|R|S|EB|A|P|Z)(?:\/OL)?\]/i)[0];
 const fields=head.split(/\s*。\s*|\.\s+|\.(?=\p{Script=Han})/u).filter(Boolean);
 if(head!==text&&fields.length)return fields.at(-1).trim();
 const afterYear=head.match(/\((?:19|20)\d{2}[a-z]?\)\s*\.\s*(.+?)(?:\.\s+|$)/i);
 if(afterYear)return afterYear[1].trim();
 // Only use complete title fields. A generic author name, sequence number or
 // shared keyword cannot establish the identity of a document.
 return (fields.slice(1).find(x=>compact(x).length>4&&!/^doi\b|^https?:/i.test(x))||fields[0]||head).replace(/\.$/,'').trim()||text;
}
function entries(state){
 const rows=new Map();
 for(const {number,citation} of citations(state)){
  const id=key('ref',doi(citation)||normalize(citation));
  if(!rows.has(id))rows.set(id,{id,title:titleOf(citation),citation,number,materialId:''});
 }
 for(const r of records.visible(Object.values(state.materialRecords||{}),{sources:true})){
  if(r.type!=='文献')continue;
  const title=r.title.trim(),sm=normalize(path.basename(title)).replace(/\.pdf$/i,''),d=doi(title);
  const existing=[...rows.values()].filter(row=>!row.materialId&&(
    (d&&d===doi(row.citation))||normalize(row.title)===sm||normalize(row.citation)===sm));
  const row=existing.length===1?existing[0]:{id:key('material',r.id),title,citation:'',number:null};
  row.materialId=r.id;row.assetId=r.assetId||'';
  if(!row.citation)row.citation=title;
  rows.set(row.id,row);
 }
 return [...rows.values()];
}

// Search only the explicitly selected project, never the catalogue's parent
// or arbitrary paths found in citations. Only strong matches are copied.
function discover(ctx){
 const candidates=[],seen=new Set();
 function add(base,file,asset){
  const name=asset?.name||(file&&path.basename(file))||'';
  if(!/\.pdf$/i.test(name))return;
  if(file)seen.add(path.resolve(file));
  if(asset&&ctx.retired.has(asset.id))return;
  const inLibrary=!!file&&inside(ctx.folder,file);
  const reference=inLibrary||!!asset;
  const load=()=>asset?original(ctx,asset):read(base,file);
  let verified;
  candidates.push({name,file,asset,inLibrary,reference,load,check(){
   if(verified===undefined){
    try{safeName(name);verified=inspect(base,file,asset,load);}catch{verified='';}
   }
   return verified;
  }});
 }
 for(const a of ctx.assets)add(ctx.root,a.path,a);
 const names=/^(?:\d+[_ -]?)?(?:参考资料|文献|参考文献|文献原件|论文原文|references|pdfs?)$/i;
 function walk(base,dir,depth,top=false){
  let files;
  try{checked(base,dir);files=fs.readdirSync(dir,{withFileTypes:true});}catch{return;}
  for(const entry of files){
   if(entry.isSymbolicLink()||entry.name.startsWith('.'))continue;
   const file=path.join(dir,entry.name);
   if(entry.isFile()&&!seen.has(file))add(base,file);
   else if(depth&&entry.isDirectory()&&(!top||names.test(entry.name))&&
      !/^a-[0-9a-f]{16}$/.test(entry.name)&&!fs.existsSync(path.join(file,'续章.sqlite'))&&
      !fs.existsSync(path.join(file,'续章资料')))walk(base,file,depth-1);
  }
 }
 walk(ctx.root,ctx.root,5,true);
 if(ctx.projectDir)walk(ctx.projectDir,ctx.projectDir,5,true);
 return candidates;
}
function matches(row,candidate){
 const name=normalize(candidate.name).slice(0,-4).replace(/%2f/gi,'/');
 const id=doi(row.citation);
 if(id&&[id,id.replaceAll('/','_'),id.replaceAll('/','-')].includes(name))return true;
 const title=compact(path.basename(row.title).replace(/\.pdf$/i,''));
 if(!title||title!==compact(name.replace(prefix,'')))return false;
 return title.length>=14||(title.match(/\p{Script=Han}/gu)||[]).length>=6||
    (/\.pdf$/i.test(row.title)&&normalize(path.basename(row.title))===normalize(candidate.name));
}
function bindings(ctx){
 const {db}=ctx.store;
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='reference_pdf_links'").get())return new Map();
 return new Map(db.prepare('SELECT * FROM reference_pdf_links WHERE project_id=?').all(ctx.id).map(r=>[r.card_id,r]));
}
function persist(ctx,candidate,cardId){
 const name=safeName(candidate.name),{bytes}=candidate.load(),sha256=validate(bytes);
 if(candidate.check&&candidate.check()!==sha256)fail('文件已变化，请刷新',409);
 const {store,id,folder}=ctx,{db}=store;
 db.exec('BEGIN IMMEDIATE');
 try{
  let asset=store.assets(id).find(a=>{
   if(a.project!==id||a.sha256!==sha256||!a.path||!inside(folder,a.path))return false;
   try{return original(ctx,a).sha256===sha256;}catch{return false;}
  });
  if(!asset){
   const aid='a-'+crypto.randomBytes(8).toString('hex');
   let file=candidate.file;
   if(!candidate.inLibrary){
    fs.mkdirSync(folder,{recursive:true});checked(ctx.root,folder);
    const group=path.join(folder,aid),source=path.join(group,'原文件');
    fs.mkdirSync(group);fs.mkdirSync(source);
    file=path.join(source,name);
    fs.writeFileSync(file,bytes,{flag:'wx'});
   }
   checked(ctx.root,file);
   asset={id:aid,project:id,name,category:'参考资料',size:bytes.length,sha256,path:file,part:'',note:candidate.note||'',createdAt:new Date().toISOString()};
   store.addAsset(asset);
   if(!candidate.inLibrary){
    const metadata=ctx.state.project.storageLayout==='project-relative-v1'?
     {...asset,path:path.relative(ctx.root,file),storageLayout:'project-relative-v1'}:asset;
    fs.writeFileSync(path.join(folder,aid,'_资产记录.json'),JSON.stringify(metadata,null,2),{flag:'wx'});
   }
   ctx.collected++;
  }
  if(cardId){
   db.exec('CREATE TABLE IF NOT EXISTS reference_pdf_links(project_id TEXT NOT NULL,card_id TEXT NOT NULL,asset_id TEXT NOT NULL,sha256 TEXT NOT NULL,PRIMARY KEY(project_id,card_id))');
   db.prepare('INSERT INTO reference_pdf_links VALUES(?,?,?,?) ON CONFLICT(project_id,card_id) DO UPDATE SET asset_id=excluded.asset_id,sha256=excluded.sha256').run(id,cardId,asset.id,sha256);
  }
  db.exec('COMMIT');
  return asset;
 }catch(e){db.exec('ROLLBACK');throw e;}
}
function catalog(store,projectId,{collect=false}={}){
 const ctx=context(store,projectId),rows=entries(ctx.state),links=bindings(ctx);
 const candidates=discover(ctx),byAsset=new Map(candidates.filter(c=>c.asset).map(c=>[c.asset.id,c]));
 const taken=new Set(),seen=new Set(),items=[];
 const byHash=new Map();
 for(const c of candidates)if(c.asset&&c.inLibrary&&c.check())byHash.set(c.check(),c.asset);
 const matchesByCard=new Map(),owners=new Map();
 const assigned=new Set(rows.map(row=>links.get(row.id)?.sha256||byAsset.get(row.assetId)?.asset?.sha256).filter(Boolean));
 for(const row of rows){
  if(links.has(row.id)||byAsset.has(row.assetId))continue;
  const material=ctx.state.materialRecords?.[row.materialId];
  const hints=[material?.title,material?.description,row.citation]
   .filter(s=>typeof s==='string'&&/\.pdf$/i.test(s.trim())&&!/[\r\n]/.test(s))
   .map(s=>s.trim().replace(/^(?:PDF|路径|原件)\s*[:：]\s*/i,''));
  const exact=candidates.filter(c=>c.file&&hints.some(h=>path.isAbsolute(h)?
    path.relative(h,c.file)==='':normalize(h)===normalize(c.name)));
  const exactOnly=hints.some(h=>path.isAbsolute(h));
  const possible=exact.length||exactOnly?exact:candidates.filter(c=>matches(row,c));
  const found=possible.filter(c=>!assigned.has(c.check()));
  for(const c of found)owners.set(c,1+(owners.get(c)||0));
  matchesByCard.set(row.id,found);
 }
 function add(row,candidate,reason=''){
  const link=links.get(row.id);
  if(link){
   candidate=byAsset.get(link.asset_id);
   if(collect&&!candidate?.check()){
    const copy=candidates.find(c=>(c.asset?.sha256===link.sha256||c.name===candidate?.name)&&c.check()===link.sha256);
    if(copy)candidate=copy;
   }
  }
  if(row.assetId)taken.add(row.assetId);
  if(candidate?.asset)taken.add(candidate.asset.id);
  const fingerprint=candidate?.check();
  let asset;
  if(fingerprint&&(!link||link.sha256===fingerprint)){
   if(candidate.inLibrary&&candidate.asset&&(!link||candidate.asset.id===link.asset_id))asset=candidate.asset;
   else if(!link&&byHash.has(fingerprint))asset=byHash.get(fingerprint);
   else if(collect){
    try{asset=persist(ctx,candidate,(row.number!==null||row.materialId&&!row.assetId)?row.id:null);}
    catch{reason='无法归档原件，请核对项目目录和写入权限';}
   }
  }
  if(asset)seen.add(asset.sha256);
  items.push({...row,materialId:row.materialId||candidate?.asset?.id||'',status:asset?'ready':'missing',assetId:asset?.id||'',name:asset?.name||'',path:asset?.path||'',
   url:asset?'/api/reference-pdf?project='+encodeURIComponent(projectId)+'&assetId='+encodeURIComponent(asset.id):'',
   reason:asset?'':reason||(candidate?'原件缺失、内容已变化或不是有效 PDF':'缺少 PDF 原件')});
 }
 for(const row of rows){
  const direct=links.get(row.id)?.asset_id||row.assetId;
  if(direct&&byAsset.has(direct)){add(row,byAsset.get(direct));continue;}
  const found=matchesByCard.get(row.id)||[],valid=new Map();
  for(const c of found)if(c.check()&&(!valid.has(c.check())||c.inLibrary&&c.asset))valid.set(c.check(),c);
  if(valid.size===1&&found.every(c=>owners.get(c)===1))add(row,[...valid.values()][0]);
  else add(row,null,valid.size?'多个可能匹配，请手动指定原件':'');
 }
 for(const c of candidates){
  if(!c.reference||taken.has(c.asset?.id)||(!c.asset&&!c.inLibrary))continue;
  const sha=c.check();
  if((!sha&&!c.asset)||seen.has(sha||c.asset?.sha256))continue;
  const id=key('pdf',c.asset?.sha256||sha||c.asset.id);
  if(items.some(r=>r.id===id))continue;
  add({id,title:c.name.replace(/\.pdf$/i,''),citation:'',number:null,materialId:c.asset?.id||''},c);
 }
 return {projectId,folder:ctx.folder,items,collected:ctx.collected};
}
function attach(store,projectId,{id,name,bytes}){
 safeName(name);const sha256=validate(bytes);
 if(id){
  const card=catalog(store,projectId).items.find(item=>item.id===id);
  if(!card)fail('文献条目已变化，请刷新后重新选择',409);
  if(card.status==='ready'){
   if(store.assets(projectId).find(a=>a.id===card.assetId)?.sha256===sha256)return catalog(store,projectId);
   fail('文献原件已经存在，请先刷新核对',409);
  }
 }
 const ctx=context(store,projectId);
 persist(ctx,{name,load:()=>({bytes})},id);
 const result=catalog(store,projectId,{collect:true});
 result.collected+=ctx.collected;
 return result;
}
// Called only for a local PDF that the author explicitly asks to import.
function importFile(store,{projectId,path:source,note}){
 if(!path.isAbsolute(source))fail('请提供完整的 PDF 路径');
 const name=safeName(path.basename(source));
 const ctx=context(store,projectId);
 const data=read(path.dirname(source),source);
 const asset=persist(ctx,{name,note:String(note||'').slice(0,2000),load:()=>data});
 return {assetId:asset.id,sha256:data.sha256,reused:!ctx.collected,path:asset.path};
}
module.exports={catalog,open,attach,importFile};
