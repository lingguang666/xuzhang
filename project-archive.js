'use strict';
const {createHash}=require('node:crypto');
const {sourceFor}=require('./relations');
const deleted=c=>Boolean(c?.deletedAt||c?.deleted||c?.status==='deleted');
const withoutFlags=c=>{
 const copy={...c};
 delete copy.deletedAt;delete copy.deleted;
 if(copy.status==='deleted')copy.status='review';
 return copy;
};
const fail=message=>{throw Object.assign(Error(message),{status:409})};
const markers=new WeakMap();
function init(db){
 db.exec(`CREATE TABLE IF NOT EXISTS project_parts(project_id TEXT NOT NULL,kind TEXT NOT NULL,hash TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(project_id,kind,hash));
 CREATE TABLE IF NOT EXISTS project_archive_baselines(project_id TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(project_id,revision));
 CREATE TABLE IF NOT EXISTS project_deleted_comments(project_id TEXT NOT NULL,comment_id TEXT NOT NULL,start_revision INTEGER NOT NULL,end_revision INTEGER,body TEXT NOT NULL,PRIMARY KEY(project_id,comment_id,start_revision));
 CREATE TABLE IF NOT EXISTS project_archived_impacts(project_id TEXT NOT NULL,revision INTEGER NOT NULL,impact_id TEXT NOT NULL,target_id TEXT,body TEXT NOT NULL,PRIMARY KEY(project_id,revision,impact_id));
 CREATE TRIGGER IF NOT EXISTS protect_project_archive BEFORE UPDATE OF body ON states
 WHEN json_extract(OLD.body,'$.archiveFormat')=1 AND (coalesce(json_extract(NEW.body,'$.archiveFormat'),0)<>1 OR coalesce(json_extract(NEW.body,'$.archiveRevision'),-1)<>NEW.revision)
 BEGIN SELECT RAISE(ABORT,'请重新启动工作站并连接新版插件后保存归档项目'); END;
 CREATE TRIGGER IF NOT EXISTS protect_project_archive_revision BEFORE UPDATE OF revision ON states
 WHEN NEW.revision<>OLD.revision AND json_extract(OLD.body,'$.archiveFormat')=1 AND coalesce(json_extract(NEW.body,'$.archiveRevision'),-1)<>NEW.revision
 BEGIN SELECT RAISE(ABORT,'请重新启动工作站并连接新版插件后保存归档项目'); END;
 CREATE INDEX IF NOT EXISTS project_archived_targets ON project_archived_impacts(project_id,target_id,revision);`);
}
function storePart(db,id,kind,value){
 const body=JSON.stringify(value),hash=createHash('sha256').update(body).digest('hex');
 db.prepare('INSERT OR IGNORE INTO project_parts VALUES(?,?,?,?)').run(id,kind,hash,body);
 return hash;
}
function loadPart(db,id,kind,hash){
 const row=db.prepare('SELECT body FROM project_parts WHERE project_id=? AND kind=? AND hash=?').get(id,kind,hash);
 if(!row)fail('项目归档缺少对应记录，请从数据库备份恢复');
 return JSON.parse(row.body);
}
function workflowMarker(item,hash){
 const marker={archiveKey:hash,fields:Object.keys(item)};
 for(const k of ['nodeId','sectionId','kind','at','from','to','actor'])if(k in item)marker[k]=item[k];
 return marker;
}
function fromDisk(db,id,state){
 if(state.archiveFormat!==1)return state;
 delete state.archiveFormat;delete state.archiveRevision;
 if(state.importedDocumentRef){
  state.importedDocument=loadPart(db,id,'document',state.importedDocumentRef);
  delete state.importedDocumentRef;
 }
 if(state.paperWorkflow)state.paperWorkflow.history=state.paperWorkflow.history.map(marker=>{
  const item={};let full;
  for(const k of marker.fields){
   if(['nodeId','sectionId','kind','at','from','to','actor'].includes(k))item[k]=marker[k];
   else Object.defineProperty(item,k,{enumerable:true,get(){full||=loadPart(db,id,'workflow',marker.archiveKey);return full[k]}});
  }
  markers.set(item,marker);
  return item;
 });
 return state;
}
function copyForSave(s){
 if(!s.paperWorkflow)return structuredClone(s);
 const {history,...workspace}=s.paperWorkflow;
 const copy=structuredClone({...s,paperWorkflow:workspace});
 copy.paperWorkflow.history=history.map(h=>markers.has(h)?h:structuredClone(h));
 return copy;
}
function wire(s){
 if(!s)return s;
 let state=s;
 if(s.importedDocument?.comments){
  const comments=s.importedDocument.comments.filter(c=>!deleted({...c,...s.overrides?.[c.id]}));
  state={...state,importedDocument:{...s.importedDocument,comments}};
 }
 if(s.paperWorkflow){
  const history=s.paperWorkflow.history.map(h=>markers.get(h)||h);
  state={...state,paperWorkflow:{...s.paperWorkflow,history}};
 }
 return state;
}
function browserInput(before,after){
 if(before.importedDocument){
  if(after.importedDocument&&JSON.stringify(after.importedDocument)!==JSON.stringify(before.importedDocument))fail('导入结构已变化，请重新读取项目');
  after.importedDocument=before.importedDocument;
 }else if(after.importedDocument)fail('请通过 Word 导入操作建立正文底本');
 if(before.paperWorkflow){
  const old=before.paperWorkflow.history,items=after.paperWorkflow?.history;
  if(!Array.isArray(items)||items.length<old.length)fail('章节历史不完整，请重新载入');
  for(let i=0;i<old.length;i++){
   const item=items[i];
   if(item?.archiveKey?item.archiveKey!==markers.get(old[i])?.archiveKey:JSON.stringify(item)!==JSON.stringify(old[i]))fail('章节历史与保存版本不一致');
   items[i]=old[i];
  }
 }
 if(after.paperWorkflow?.history.some((item,i)=>i>=(before.paperWorkflow?.history.length||0)&&item?.archiveKey))fail('新增章节历史需要完整内容');
}
function archiveComments(db,id,s,source,revision){
 const records=new Map(),archived=new Set(db.prepare('SELECT comment_id FROM project_deleted_comments WHERE project_id=? AND end_revision IS NULL').all(id).map(x=>x.comment_id));
 for(const [kind,items] of [['source',source.comments],['comments',s.comments],['reviewOpinions',s.reviewOpinions]]){
  for(const c of items||[])records.set(c.id,{kind,raw:c});
 }
 const sourceIds=new Set((source.comments||[]).map(c=>c.id));
 const links=new Map();
 for(const n of s.blueprint.nodes)for(const cid of n.comments){
  if(!links.has(cid))links.set(cid,[]);
  links.get(cid).push(n.id);
 }
 for(const cid of new Set([...records.keys(),...Object.keys(s.overrides)])){
  const {kind,raw}=records.get(cid)||{kind:'override',raw:{id:cid}};
  const override=s.overrides[cid]||{},merged={...raw,...override};
  if(!deleted(merged)&&!archived.has(cid))continue;
  if(!archived.has(cid)){
   const record={kind,raw,override,links:links.get(cid)||[],deletedAt:merged.deletedAt||new Date().toISOString()};
   db.prepare('INSERT INTO project_deleted_comments VALUES(?,?,?,NULL,?)').run(id,cid,revision,JSON.stringify(record));
   archived.add(cid);
  }
  if(sourceIds.has(cid))s.overrides[cid]={deletedAt:merged.deletedAt||true};
  else delete s.overrides[cid];
  if(s.commentUpdates)delete s.commentUpdates[cid];
 }
 s.comments=s.comments.filter(c=>!archived.has(c.id));
 if(s.reviewOpinions)s.reviewOpinions=s.reviewOpinions.filter(c=>!archived.has(c.id));
 for(const n of s.blueprint.nodes)n.comments=n.comments.filter(cid=>!archived.has(cid));
 return new Set([...records.keys()].filter(cid=>!archived.has(cid)));
}
function currentImpacts(impacts,live,save){
 const keep=new Map();
 for(const i of impacts){
  if(i.target?.kind!=='comment'||!live.has(i.target.id)){save(i);continue}
  const key=JSON.stringify([i.source?.kind,i.source?.id,i.target.id]);
  const previous=keep.get(key);
  if(previous&&(previous.revision||0)>(i.revision||0)){save(i);continue}
  if(previous)save(previous);
  keep.set(key,i);
 }
 return [...keep.values()];
}
function splitImpacts(db,id,s,live,revision){
 if(!s.impacts)return;
 const archive=db.prepare('INSERT OR IGNORE INTO project_archived_impacts VALUES(?,?,?,?,?)');
 s.impacts=currentImpacts(s.impacts,live,i=>archive.run(id,revision,i.id,i.target?.kind==='comment'?i.target.id:null,JSON.stringify(i)));
}
function pack(db,id,s,revision,source){
 const live=archiveComments(db,id,s,source,revision);
 splitImpacts(db,id,s,live,revision);
 const packed={...s,archiveFormat:1,archiveRevision:revision};
 delete packed.importedDocumentRef;
 if(s.importedDocument){
  packed.importedDocumentRef=storePart(db,id,'document',s.importedDocument);
  delete packed.importedDocument;
 }
 if(s.paperWorkflow){
  const history=s.paperWorkflow.history.map(item=>markers.get(item)||workflowMarker(item,storePart(db,id,'workflow',item)));
  packed.paperWorkflow={...s.paperWorkflow,history};
 }
 return packed;
}
function comments(db,id,query=''){
 return db.prepare(`SELECT comment_id AS id,json_extract(body,'$.deletedAt') AS deletedAt,
 substr(coalesce(json_extract(body,'$.override.text'),json_extract(body,'$.raw.text'),comment_id),1,120) AS title
 FROM project_deleted_comments WHERE project_id=? AND end_revision IS NULL AND instr(lower(body),lower(?))>0 ORDER BY start_revision DESC,deletedAt DESC,comment_id`).all(id,query);
}
function currentRecord(db,id,cid){
 const row=db.prepare('SELECT start_revision,body FROM project_deleted_comments WHERE project_id=? AND comment_id=? AND end_revision IS NULL').get(id,cid);
 if(!row)fail('该批注未归档或已恢复');
 return {...JSON.parse(row.body),revision:row.start_revision};
}
function anchorsMatch(s,source,c){
 if(c.segments?.length){
  const blocks=new Map(require('./draft-edit').currentParagraphs(source,s).map(p=>[p.id,p.text]));
  const selections=c.segments.map(seg=>blocks.get(seg.block)?.slice(seg.start,seg.end));
  return selections.every(x=>typeof x==='string'&&x.length)&&[selections.join(''),selections.join('\n')].includes(c.quote);
 }
 if(!c.quote)return !c.workflowNode||s.blueprint.nodes.some(n=>n.id===c.workflowNode);
 if(c.workflowNode&&c.workflowStage==='manuscript'){
  const hit=require('./comment-anchors').resolve(c,require('./comment-anchors').manuscriptHosts(s));
  return !!hit&&!hit.approximate&&!hit.change&&hit.host.text.slice(hit.start,hit.end)===c.quote;
 }
 return false;
}
function restore(store,a){
 return store.mutate(a.projectId,a.baseRevision,a.requestId,{tool:'restore-archived-comment',...a},s=>{
  const rec=currentRecord(store.db,a.projectId,a.commentId),raw=withoutFlags(rec.raw),override=withoutFlags(rec.override);
  const source=sourceFor(store,s),c={...raw,...override};
  if(rec.kind==='override'||(rec.kind==='source'&&!source.comments.some(x=>x.id===a.commentId)))fail('缺少原批注对象，当前可查看归档全文');
  if(!anchorsMatch(s,source,c)){
   if(!a.confirmAnchorReview)fail('原位置需要重新核对，请确认后以待定位状态恢复');
   Object.assign(override,{status:'review',anchorNeedsReview:true,segments:[],currentAnchor:null,workflowTarget:null});
  }
  if(rec.kind!=='source'){s[rec.kind]||=[];s[rec.kind].push(raw)}
  s.overrides[a.commentId]=override;
  for(const n of s.blueprint.nodes)if(rec.links.includes(n.id)&&!n.comments.includes(a.commentId))n.comments.push(a.commentId);
  store.db.prepare('UPDATE project_deleted_comments SET end_revision=? WHERE project_id=? AND comment_id=? AND end_revision IS NULL').run(a.baseRevision+1,a.projectId,a.commentId);
  s.events.unshift({time:new Date().toISOString(),text:'恢复归档批注 '+a.commentId});
 });
}
function impactPage(db,id,revision,commentId,offset){
 if(!Number.isSafeInteger(offset)||offset<0)fail('归档分页无效');
 if(!commentId&&!db.prepare('SELECT 1 FROM project_archive_baselines WHERE project_id=? AND revision=?').get(id,revision)){
  const row=db.prepare("SELECT body FROM revisions WHERE project_id=? AND revision=? AND json_extract(body,'$.archiveFormat') IS NULL").get(id,revision);
  if(row){
   const s=JSON.parse(row.body),source=sourceFor({db},s);
   const live=new Set(require('./comment-feed').collect(s,source).map(c=>c.id)),archived=[];
   currentImpacts(s.impacts||[],live,i=>archived.push(i));
   return {total:archived.length,items:archived.slice(offset,offset+30),offset,next:offset+30<archived.length?offset+30:null};
  }
 }
 const condition=commentId?'project_id=? AND target_id=? AND revision<=?':'project_id=? AND revision=?';
 const args=commentId?[id,commentId,revision]:[id,revision];
 const total=db.prepare('SELECT count(*) AS n FROM project_archived_impacts WHERE '+condition).get(...args).n;
 const items=db.prepare('SELECT body FROM project_archived_impacts WHERE '+condition+' ORDER BY revision DESC,rowid DESC LIMIT 30 OFFSET ?').all(...args,offset).map(x=>JSON.parse(x.body));
 return {total,items,offset,next:offset+items.length<total?offset+items.length:null};
}
function snapshotImpacts(db,id,revision){
 return db.prepare('SELECT body FROM project_archived_impacts WHERE project_id=? AND revision=? ORDER BY rowid').all(id,revision).map(r=>JSON.parse(r.body));
}
module.exports={init,fromDisk,copyForSave,wire,browserInput,pack,comments,currentRecord,anchorsMatch,restore,impactPage,snapshotImpacts,loadPart};
