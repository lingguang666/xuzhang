'use strict';
// Project-scoped snapshots; never move or delete the legacy database.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const filename='续章.sqlite',hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const fail=message=>{throw Object.assign(Error(message),{status:409})};
const quote=x=>'"'+x.replaceAll('"','""')+'"';
const exists=(db,name)=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
const globalTables=new Set(['requests','migrations','sources','mcp_connections','mcp_project_selection','project_redirects']);
function fileHash(file){const h=crypto.createHash('sha256'),fd=fs.openSync(file,'r'),b=Buffer.alloc(1024*1024);try{let n;while((n=fs.readSync(fd,b,0,b.length,null)))h.update(b.subarray(0,n));return h.digest('hex')}finally{fs.closeSync(fd)}}
function scopedTables(db){
 const out=[];
 for(const t of db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()){
  if(t.name.startsWith('asset_text_fts')||globalTables.has(t.name))continue;
  const cols=db.prepare('PRAGMA table_info('+quote(t.name)+')').all().map(x=>x.name);
  const key=['projects','states'].includes(t.name)?'id':cols.includes('project_id')?'project_id':cols.includes('project')?'project':null;
  if(!key)fail('存在尚不支持归属判定的数据表：'+t.name);
  out.push({...t,cols,key});
 }
 return out;
}
function figures(state){return (state.figureCards||[]).flatMap(c=>c.outputs||[])}
function create(local,catalog){
 const home=catalog.home||path.dirname(local.dbPath),jobs=path.join(home,'迁移任务');
 function target(id,requested){
  const row=local.db.prepare('SELECT manifest FROM projects WHERE id=?').get(id);if(!row)fail('旧总库中没有此项目，请先核对项目编号');
  const m=JSON.parse(row.manifest);if(m.storageLayout==='project-relative-v1')fail('本项目已经是独立库，无需拆库迁移');
  const directory=require('./project-storage.cjs').directory(requested||m.projectDirectory||'');
  return {m,directory,dir:path.join(directory,'续章资料')};
 }
 function inspect(id,requested){
  const t=target(id,requested),r=local.get(id);if(!r)fail('项目当前状态不存在');
  if(r.state.assetsProject&&r.state.assetsProject!==id)fail('项目仍共用其他项目的素材，请先整理素材归属，不能静默漏迁');
  const counts={},tables=scopedTables(local.db),issues=[],files=[];
  const registered=catalog.lookup(id);if(catalog.remote(registered)&&!local.redirect?.(id))issues.push('本机已有同编号独立库登记，需先核对哪份是当前项目，不能再从旧总库分叉');
  for(const x of tables)counts[x.name]=local.db.prepare('SELECT count(*) n FROM '+quote(x.name)+' WHERE '+quote(x.key)+'=?').get(id).n;
  if(counts.video_bindings)issues.push('此项目连接了外部视频执行目录，需先单独整理该目录；本工具不能宣称已搬迁外部执行服务');
  const assets=local.assets(id);
  for(const a of assets){
   if(a.storage==='sqlite'||a.storage==='material-sqlite'){
    const table=a.storage==='sqlite'?'paper_images':'material_files',key=a.storage==='sqlite'?'project_id':'project';
    const aid=a.storage==='sqlite'?'asset_id':'id';
    const blob=exists(local.db,table)&&local.db.prepare(`SELECT sha256 FROM ${table} WHERE ${key}=? AND ${aid}=?`).get(id,a.id);
    if(!blob||blob.sha256!==a.sha256)issues.push('数据库附件缺失或指纹不一致：'+a.id);
   }else if(a.path){
    try{const real=fs.realpathSync(a.path),s=fs.statSync(real);if(!s.isFile())throw Error();files.push({id:a.id,file:real,size:s.size,mtime:s.mtimeMs,sha256:a.sha256||null})}catch{issues.push('附件文件不可读：'+a.id+' '+a.path)}
   }else issues.push('附件没有可迁移内容：'+a.id);
  }
  const outputs=[];
  for(const [i,o] of figures(r.state).entries()){
   if(o.runDirectory){try{
    const directory=fs.realpathSync(o.runDirectory),entries=[];
    function scan(dir,relative=''){for(const e of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){const file=path.join(dir,e.name),rel=path.join(relative,e.name);if(e.isSymbolicLink())throw Error('含符号链接');if(e.isDirectory())scan(file,rel);else if(e.isFile()){const s=fs.statSync(file);entries.push({path:rel,size:s.size,mtime:s.mtimeMs})}}}
    if(!fs.statSync(directory).isDirectory())throw Error();scan(directory);outputs.push({i,directory,entries});
   }catch{issues.push('生成图件目录不可读或包含链接：'+o.runDirectory)}}
   for(const sf of o.sourceFiles||[])if(sf.path&&path.isAbsolute(sf.path)){
    try{const s=fs.statSync(sf.path);if(!s.isFile())throw Error();files.push({id:'figure-source-'+i+'-'+files.length,file:fs.realpathSync(sf.path),size:s.size,mtime:s.mtimeMs})}catch{issues.push('图件源文件不可读：'+sf.path)}
   }
  }
  const history=local.db.prepare('SELECT count(*) n,max(revision) latest,sum(length(CAST(body AS BLOB))) bytes FROM revisions WHERE project_id=?').get(id);
  const snapshot=hash(JSON.stringify({manifest:t.m,revision:r.revision,bodyHash:hash(JSON.stringify(r.state)),counts,history,assets,files,outputs,
    learning:exists(local.db,'skill_learning_cases')?require('./comment-learning').migrationFingerprint(local.db,id):undefined}));
  const token=hash(JSON.stringify([id,t.directory,snapshot]));
  const file=path.join(t.dir,filename),redirect=local.redirect?.(id);
  if(fs.existsSync(file)){
   try{const db=new DatabaseSync(file,{readOnly:true});try{const receipt=db.prepare("SELECT body FROM migrations WHERE id='project-split-v1'").get();if(!receipt||JSON.parse(receipt.body).previewToken!==token)issues.push('目标目录已有不同的数据库，不能覆盖')}finally{db.close()}}catch{issues.push('目标目录已有数据库，且不能确认属于本次迁移')}
  }
  if(redirect)issues.push('此项目已切换独立库，请读取迁移结果或打开已登记目录');
  return {t,r,counts,tables,files,outputs,snapshot,token,issues,public:{projectId:id,name:t.m.name,revision:r.revision,sourceDatabase:local.dbPath,projectDirectory:t.directory,database:file,counts,externalFiles:files.length,historyBytes:history.bytes||0,ready:!issues.length,issues:issues.slice(0,20),issueCount:issues.length,previewToken:token,retainsLegacy:true}};
 }
 function preview(a){
  const redirected=local.redirect?.(a.projectId);
  if(redirected){const item=catalog.lookup(a.projectId),summary=catalog.summary(item);return {projectId:a.projectId,...summary,database:path.join(item.dir,filename),ready:false,alreadyMigrated:true,issueCode:'already-migrated',instruction:'项目已经切换独立库，不要重复迁移；请读取原迁移任务或read_project核对当前版本。'}}
  const raw=local.db.prepare('SELECT manifest FROM projects WHERE id=?').get(a.projectId);
  if(raw){const m=JSON.parse(raw.manifest),directory=a.projectDirectory||m.projectDirectory;
   if(m.storageLayout==='project-relative-v1')return {projectId:a.projectId,name:m.name,revision:local.get(a.projectId)?.revision,database:local.dbPath,ready:false,alreadyMigrated:true,issueCode:'already-migrated',instruction:'这是独立项目库，无需重复拆库。移动或跨电脑打开时使用目录登记工具。'};
   if(typeof directory==='string'&&path.isAbsolute(directory)&&!fs.existsSync(directory))return {projectId:a.projectId,name:m.name,revision:local.get(a.projectId)?.revision,sourceDatabase:local.dbPath,registeredProjectDirectory:m.projectDirectory||null,projectDirectory:directory,ready:false,issueCode:'target-directory-missing',issues:['目标创作目录不存在：'+directory],issueCount:1,instruction:'旧项目与数据库仍保留。请确定是否恢复原目录，或传入一个已有的新创作目录重新预检；此时不需要修复或重建总库。'};
  }
  return inspect(a.projectId,a.projectDirectory).public;
 }
 function receipt(file){const db=new DatabaseSync(file,{readOnly:true});try{const r=db.prepare("SELECT body FROM migrations WHERE id='project-split-v1'").get();if(!r)fail('数据库没有本工具的迁移凭据');return JSON.parse(r.body)}finally{db.close()}}
 function fence(id,dir,snapshot){
  // Triggers also protect still-running older versions of the application.
  local.db.exec('BEGIN IMMEDIATE');
  try{
   if(local.redirect?.(id))fail('另一个请求已经迁移此项目，请读取已完成任务，不再建立第二份活动库');
   if(inspect(id,path.dirname(dir)).snapshot!==snapshot)fail('复制期间旧项目发生变化，请重新预检；没有切换旧库');
   for(const t of scopedTables(local.db))for(const op of ['INSERT','UPDATE','DELETE']){
    const ref=op==='DELETE'?'OLD':'NEW',name='project_split_guard_'+t.name+'_'+op;
    const predicate=`id=${ref}.${quote(t.key)}`+(op==='UPDATE'?` OR id=OLD.${quote(t.key)}`:'');
    local.db.exec(`CREATE TRIGGER IF NOT EXISTS ${quote(name)} BEFORE ${op} ON ${quote(t.name)} WHEN EXISTS(SELECT 1 FROM project_redirects WHERE ${predicate}) BEGIN SELECT RAISE(ABORT,'项目已迁移，请重新连接工作站后读取独立库');END;`);
   }
   local.db.prepare('INSERT INTO project_redirects(id,dir,created_at) VALUES(?,?,?)').run(id,dir,new Date().toISOString());
   local.db.exec('COMMIT');
  }catch(e){local.db.exec('ROLLBACK');throw e}
 }
 function verify(a){
  const item=catalog.lookup(a.projectId);if(!item)fail('本项目尚未登记独立库');
  const file=catalog.check(item),db=new DatabaseSync(file,{readOnly:true});
  try{const proof=receipt(file),state=db.prepare('SELECT revision FROM states WHERE id=?').get(a.projectId);if(proof.projectId!==a.projectId||!state)fail('迁移凭据与项目不一致');
   const result=db.prepare('PRAGMA quick_check').all();if(result.some(x=>x.quick_check!=='ok'))fail('独立库结构校验未通过');
   const files=db.prepare("SELECT body FROM migrations WHERE id='project-split-files-v1'").get(),issues=[];
   if(files)for(const f of JSON.parse(files.body)){
    const absolute=path.resolve(item.dir,f.path),rel=path.relative(path.resolve(item.dir),absolute);
    if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))fail('迁移文件凭据超出项目目录');
    try{if(fileHash(absolute)!==f.sha256)issues.push('文件已变化：'+f.path)}catch{issues.push('文件不可读：'+f.path)}
   }
   const backup=path.join(item.dir,proof.backup);if(!fs.existsSync(backup))issues.push('项目快照备份不可读');
   return {...proof,status:'completed',currentRevision:state.revision,database:file,backup,projectDirectory:path.dirname(item.dir),verified:!issues.length,issues:issues.slice(0,20),issueCount:issues.length};
  }finally{db.close()}
 }
 function finish(proof){
  const item=catalog.lookup(proof.projectId);if(!item)fail('项目迁移位置未登记');
  catalog.registerMigration(proof.projectId,proof.name,item.dir);
  const directory=path.dirname(item.dir),project={id:proof.projectId,name:proof.name,root:item.dir,projectDirectory:directory,storageLayout:'project-relative-v1'};
  const entry=path.join(directory,'打开续章工作站-迁移后-'+proof.projectId+'.cmd'),body=require('./project-entry.cjs').entryBody(project,item.dir,{catalogRoot:home});
  try{fs.writeFileSync(entry,body,{flag:'wx'})}catch(e){if(e.code!=='EEXIST')throw e;if(fs.readFileSync(entry,'utf8')!==body)fail('迁移后的入口已有不同内容，已保留，请使用open_workstation打开项目')}
  return {...proof,status:'completed',database:path.join(item.dir,filename),backup:path.isAbsolute(proof.backup)?proof.backup:path.join(item.dir,proof.backup),projectDirectory:directory,workstationEntry:entry,verified:proof.verified!==false};
 }
 function execute(a,progress=()=>{}){
  if(local.redirect?.(a.projectId)){
   const proof=verify(a);if(proof.requestId!==a.requestId)fail('项目已迁移，请读取已有结果，不要再次迁移');return {...finish(proof),replayed:true};
  }
  progress('checking');const p=inspect(a.projectId,a.projectDirectory);
  if(!p.public.ready)fail(p.issues.join('；'));
  if(a.baseRevision!==p.r.revision||a.previewToken!==p.token)fail('预检后项目或文件已有变化，请重新预检；没有切换旧库');
  const final=path.join(p.t.dir,filename);let proof;
  if(fs.existsSync(final)){
   proof=receipt(final);if(proof.requestId!==a.requestId||proof.sourceFingerprint!==p.snapshot)fail('目标库属于其他迁移请求，已保留原文件');
  }else{
   fs.mkdirSync(p.t.dir,{recursive:true});const nonce=crypto.randomUUID(),stage=fs.mkdtempSync(path.join(p.t.dir,'.migration-'));
   const dbFile=path.join(stage,filename),backupName=path.join('迁移备份',nonce+'.sqlite'),payload=path.join('迁移附件',nonce);
   let db;
   try{
    progress('snapshot');db=new DatabaseSync(dbFile);db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; BEGIN');
    local.db.exec('BEGIN');
    try{
     for(const t of p.tables){
      db.exec(t.sql);const q=quote(t.name),cols=t.cols.map(quote).join(',');const insert=db.prepare(`INSERT INTO ${q}(${cols}) VALUES(${t.cols.map(()=>'?').join(',')})`);
      for(const row of local.db.prepare(`SELECT * FROM ${q} WHERE ${quote(t.key)}=?`).iterate(a.projectId))insert.run(...t.cols.map(c=>row[c]));
     }
     db.exec('CREATE TABLE requests(id TEXT PRIMARY KEY,digest TEXT NOT NULL,result TEXT NOT NULL);CREATE TABLE migrations(id TEXT PRIMARY KEY,body TEXT NOT NULL,created_at TEXT NOT NULL);CREATE TABLE sources(id TEXT PRIMARY KEY,body TEXT NOT NULL)');
     const insert=db.prepare('INSERT INTO requests VALUES(?,?,?)');
     for(const r of local.db.prepare("SELECT * FROM requests WHERE json_valid(result) AND (json_extract(result,'$.id')=? OR json_extract(result,'$.projectId')=? OR json_extract(result,'$.project.id')=?)").iterate(a.projectId,a.projectId,a.projectId))insert.run(r.id,r.digest,r.result);
     local.db.exec('COMMIT');db.exec('COMMIT');
    }catch(e){try{local.db.exec('ROLLBACK')}catch{}try{db.exec('ROLLBACK')}catch{}throw e}
    // Save an exact project-only database snapshot before adapting paths.
    db.close();db=null;fs.mkdirSync(path.join(stage,'迁移备份'));fs.copyFileSync(dbFile,path.join(stage,backupName),fs.constants.COPYFILE_EXCL);
    db=new DatabaseSync(dbFile);db.exec('BEGIN');
    const pathMap=new Map(),checks=[];
    function copyFile(src,relative,expected){
     const real=fs.realpathSync(src),dest=path.join(stage,relative);fs.mkdirSync(path.dirname(dest),{recursive:true});
     fs.copyFileSync(real,dest,fs.constants.COPYFILE_EXCL);const actual=fileHash(dest);
     if(fileHash(real)!==actual||(expected&&expected!==actual))fail('文件指纹变化，停止迁移：'+src);
     pathMap.set(path.resolve(src),relative);checks.push({path:relative,sha256:actual});return relative;
    }
    progress('copying-files');
    for(const row of db.prepare('SELECT id,body FROM assets').all()){
     const asset=JSON.parse(row.body);
     if(asset.path){const rel=copyFile(asset.path,path.join(payload,asset.id,path.basename(asset.path)),asset.sha256);asset.path=rel;asset.storageLayout='project-relative-v1';db.prepare('UPDATE assets SET body=? WHERE id=?').run(JSON.stringify(asset),asset.id)}
    }
    for(const f of p.files)if(!pathMap.has(path.resolve(f.file)))copyFile(f.file,path.join(payload,f.id,path.basename(f.file)));
    for(const out of p.outputs){
     const relative=path.join(payload,'output-'+out.i);
     function walk(src,rel){for(const e of fs.readdirSync(src,{withFileTypes:true})){
      if(e.isSymbolicLink())fail('图件输出包含链接，请先整理为实际文件：'+path.join(src,e.name));
      if(e.isDirectory())walk(path.join(src,e.name),path.join(rel,e.name));else if(e.isFile())copyFile(path.join(src,e.name),path.join(rel,e.name));
     }}
     walk(out.directory,relative);pathMap.set(path.resolve(out.directory),relative);
    }
    const portable=m=>{const n={...m,root:'.',storageLayout:'project-relative-v1'};delete n.projectDirectory;return n};
    function adapt(state){
     state.project=portable(state.project||p.t.m);
     // Structured file locations only: never replace text in manuscript or comments.
     for(const o of figures(state)){
      if(o.runDirectory&&pathMap.has(path.resolve(o.runDirectory))){o.runDirectory=pathMap.get(path.resolve(o.runDirectory));o.storageLayout='project-relative-v1'}
      for(const sf of o.sourceFiles||[])if(sf.path&&pathMap.has(path.resolve(sf.path))){sf.path=pathMap.get(path.resolve(sf.path));sf.storageLayout='project-relative-v1'}
     }
     return state;
    }
    db.prepare('UPDATE projects SET manifest=? WHERE id=?').run(JSON.stringify(portable(p.t.m)),a.projectId);
    const current=db.prepare('SELECT body FROM states WHERE id=?').get(a.projectId);db.prepare('UPDATE states SET body=? WHERE id=?').run(JSON.stringify(adapt(JSON.parse(current.body))),a.projectId);
    const update=db.prepare('UPDATE revisions SET body=? WHERE project_id=? AND revision=?');
    for(const row of db.prepare('SELECT revision,body FROM revisions WHERE project_id=?').iterate(a.projectId))update.run(JSON.stringify(adapt(JSON.parse(row.body))),a.projectId,row.revision);
    if(exists(db,'project_archive_baselines')){
     const updateBase=db.prepare('UPDATE project_archive_baselines SET body=? WHERE project_id=? AND revision=?');
     for(const row of db.prepare('SELECT revision,body FROM project_archive_baselines WHERE project_id=?').iterate(a.projectId))updateBase.run(JSON.stringify(adapt(JSON.parse(row.body))),a.projectId,row.revision);
    }
    // Rebuild derived full-text index from the copied, project-scoped text chunks.
    if(exists(db,'asset_text_chunks'))db.exec("CREATE VIRTUAL TABLE asset_text_fts USING fts5(text,content='asset_text_chunks',content_rowid='id',tokenize='trigram'); INSERT INTO asset_text_fts(asset_text_fts) VALUES('rebuild')");
    for(const table of ['paper_images','material_files','paper_docx_images','paper_docx_originals'])if(exists(db,table)){
     const column=table==='paper_images'?'original':'bytes';for(const row of db.prepare(`SELECT sha256,${column} bytes FROM ${table}`).iterate())if(hash(row.bytes)!==row.sha256)fail('数据库文件指纹校验失败：'+table);
    }
    const now=new Date().toISOString();proof={projectId:a.projectId,name:p.t.m.name,requestId:a.requestId,previewToken:p.token,sourceFingerprint:p.snapshot,sourceDatabase:local.dbPath,revision:p.r.revision,counts:p.counts,copiedFiles:checks.length,backup:backupName,verifiedAt:now};
    db.prepare('INSERT INTO migrations VALUES(?,?,?)').run('filesystem-v1','{}',now);
    db.prepare('INSERT INTO migrations VALUES(?,?,?)').run('project-split-v1',JSON.stringify(proof),now);db.exec('COMMIT');
    db.prepare('INSERT INTO migrations VALUES(?,?,?)').run('project-split-files-v1',JSON.stringify(checks),now);
    if(db.prepare('PRAGMA quick_check').all().some(x=>x.quick_check!=='ok'))fail('迁移库结构检查未通过');
    if(db.prepare('PRAGMA foreign_key_check').all().length)fail('迁移库存在未保留的关联记录，停止切换');
    for(const t of p.tables)if(db.prepare('SELECT count(*) n FROM '+quote(t.name)).get().n!==p.counts[t.name])fail('迁移数据条数不一致：'+t.name);
    db.close();db=null;progress('publishing');
    // Every destination is new and created exclusively. Never overwrite old project files.
    for(const category of ['迁移附件','迁移备份'])if(fs.existsSync(path.join(stage,category))){
     fs.mkdirSync(path.join(p.t.dir,category),{recursive:true});for(const name of fs.readdirSync(path.join(stage,category))){const dest=path.join(p.t.dir,category,name);if(fs.existsSync(dest))fail('发布位置被占用');fs.renameSync(path.join(stage,category,name),dest)}
    }
    // The independent database becomes active only after the checked copy and
    // source fence; exclusive creation must never overwrite another project.
    fs.copyFileSync(dbFile,final,fs.constants.COPYFILE_EXCL);
   }finally{
    db?.close();
    const rel=path.relative(fs.realpathSync(p.t.dir),fs.realpathSync(stage));
    if(!rel.startsWith('..')&&!path.isAbsolute(rel)&&/^\.migration-[^\\/]+$/.test(rel))fs.rmSync(stage,{recursive:true,force:true});
   }
  }
  progress('activating');
  // Recheck after all copies, while writers are excluded from the final handoff.
  try{fence(a.projectId,p.t.dir,p.snapshot)}catch(e){
   // A stale copy has never been activated. Preserve it under a new backup name,
   // so a new preflight can proceed without overwriting it.
   if(!local.redirect?.(a.projectId)&&fs.existsSync(final)){
    const reader=new DatabaseSync(final,{readOnly:true});let unchanged;
    try{unchanged=reader.prepare('SELECT revision FROM states WHERE id=?').get(a.projectId)?.revision===a.baseRevision}finally{reader.close()}
    if(unchanged&&receipt(final).requestId===a.requestId){const archive=path.join(p.t.dir,'迁移备份','未激活-'+crypto.randomUUID()+'.sqlite');fs.renameSync(final,archive)}
   }
   throw e;
  }
  return finish(proof);
 }
 function jobFile(id){if(!/^migration-[a-f0-9]{32}$/.test(id))fail('无效迁移任务编号');return path.join(jobs,id+'.json')}
 function readJob(a){const j=JSON.parse(fs.readFileSync(jobFile(a.jobId),'utf8'));if(j.args.projectId!==a.projectId)fail('迁移任务不属于此项目');let status=j.status;
  if(status.status==='running'&&status.pid){try{process.kill(status.pid,0)}catch(e){if(e.code==='ESRCH')status={...status,status:'failed',error:'迁移进程中断；旧库保留，可用相同请求重试恢复'}}}
  if(status.status==='queued'&&Date.now()-Date.parse(status.updatedAt)>120000)status={...status,status:'failed',error:'任务未能启动，请用相同请求重试；旧库保留'};
  if(status.status==='completed'&&status.result){const route=catalog.lookup(a.projectId);if(route)status={...status,currentDatabase:path.join(route.dir,filename)}}
  return {jobId:a.jobId,projectId:a.projectId,...status};
 }
 function start(a){
  if(typeof a.requestId!=='string'||a.requestId.length<8||a.requestId.length>120)fail('需要8—120字的迁移请求编号');
  const jobId='migration-'+hash(a.projectId+'\n'+a.requestId).slice(0,32),file=jobFile(jobId),digest=hash(JSON.stringify(a));
  fs.mkdirSync(jobs,{recursive:true});
  if(fs.existsSync(file)){
   const old=JSON.parse(fs.readFileSync(file,'utf8'));if(old.digest!==digest)fail('同一请求编号已经用于其他迁移参数');
   const current=readJob({projectId:a.projectId,jobId});if(current.status!=='failed')return current;
   if(local.redirect?.(a.projectId)){const result=execute(a);old.status={status:'completed',result};fs.writeFileSync(file,JSON.stringify(old));return readJob({projectId:a.projectId,jobId})}
  }
  const p=inspect(a.projectId,a.projectDirectory);if(!p.public.ready||p.token!==a.previewToken||p.r.revision!==a.baseRevision)fail('迁移预检无效或项目已变，请重新预检');
  const job={args:{...a,projectDirectory:p.t.directory},digest,status:{status:'queued',phase:'queued',updatedAt:new Date().toISOString()}};
  // A failed job may be explicitly retried with exactly the same parameters.
  try{fs.writeFileSync(file,JSON.stringify(job),{flag:fs.existsSync(file)?'w':'wx'})}catch(e){
   if(e.code!=='EEXIST')throw e;const concurrent=JSON.parse(fs.readFileSync(file,'utf8'));if(concurrent.digest!==digest)fail('同一请求编号已经用于其他迁移参数');return readJob({projectId:a.projectId,jobId});
  }
  const child=require('node:child_process').spawn(process.execPath,[path.join(__dirname,'project-migration-worker.cjs'),'run-job',file],{env:{...process.env,XUZHANG_DATA_ROOT:path.dirname(local.dbPath),XUZHANG_CATALOG_ROOT:home},windowsHide:true,detached:true,stdio:'ignore'});
  child.on('error',e=>{const j=JSON.parse(fs.readFileSync(file,'utf8'));j.status={status:'failed',error:e.message};fs.writeFileSync(file,JSON.stringify(j))});child.unref();
  return {jobId,projectId:a.projectId,status:'queued',pollTool:'read_project_migration',instruction:'查询任务直到completed或failed；完成前不要宣称已迁移。'};
 }
 return {preview,start,readJob,execute,verify};
}
module.exports={create};
