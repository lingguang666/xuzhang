'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const relations=require('./relations');
const archive=require('./project-archive');
const transitions=require('./state-transition');
const commentLearning=require('./comment-learning');
const paperPresets=require('./paper-presets');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const error=(message,status=400)=>Object.assign(new Error(message),{status});
function initialState(m){return {...(m.input.模板==='drama-board'?{drama:require('./drama-script').initial(m.input)}:{}),...(['software-board','drama-board'].includes(m.input.模板)?{software:require('./software-board').initial(m.input)}:{}),...(paperPresets.initial(m.input)?{paper:paperPresets.initial(m.input)}:{}),project:m,comments:[],overrides:{},colors:[],knowledge:[...(m.input.写作要求||[]).map((s,i)=>({id:'R'+i,kind:'写作原则',title:s,body:s,source:'初始化模板',anchor:'',status:'待核对'})),...(m.input.未决问题||[]).map((s,i)=>({id:'Q'+i,kind:'待讨论',title:s,body:s,source:'初始化模板',anchor:'',status:'待核对'}))],events:[],blueprint:{goal:m.input.目标,nodes:m.input.内容.map((n,i)=>({id:'I-'+i,part:n.名称,title:n.标题||n.名称,question:n.问题||'',claim:n.核心表达||'',evidence:n.依据||'',logic:n.推理||'',expression:n.表达方式||'',anchor:'import-'+i+'-0',comments:[]})),changes:[],drafts:{}}};}
function validateState(id,s){
 if(!/^(demo|p-[a-f0-9]{16})$/.test(id))throw error('无效项目标识');
 if(!s||!Array.isArray(s.comments)||!Array.isArray(s.colors)||!Array.isArray(s.knowledge)||!Array.isArray(s.events)||!s.overrides||!s.blueprint||!Array.isArray(s.blueprint.nodes)||!s.blueprint.nodes.length||typeof s.blueprint.goal!=='string')throw error('项目状态不完整');
 if(s.thoughtMap){require('./thought-map').validate(s.thoughtMap.document);if(!Array.isArray(s.thoughtMap.history)||!Array.isArray(s.thoughtMap.proposals))throw error('思路记录无效');for(const p of s.thoughtMap.proposals)require('./thought-map').validate(p.document);}
 for(const n of Object.values(s.paperWorkflow?.nodes||{}))if(n.researchJudgment){require('./research-judgment').validate(n.researchJudgment.document);if(!Array.isArray(n.researchJudgment.history))throw error('研判历史无效');}
 if(s.presentation)require('./presentation-workspace').validate(s,s.presentation);
 if(s.paperConclusions!==undefined){
  require('./paper-conclusions').validate(s.paperConclusions);
  if(s.paperConclusions.items.some(item=>item.runId&&!s.paperRuns?.some(run=>run.id===item.runId)))throw error('结论关联的计算版本无效');
 }
 if(s.paperDesign!==undefined)require('./paper-design').validate(s);
 if(s.paperStudio!==undefined)require('./paper-studio').validate(s.paperStudio);
 if(s.terminology!==undefined)require('./terminology').validate(s.terminology);
 if(s.paper)paperPresets.validate(s.paper);
 if(s.paperWorkflow){paperPresets.workflowValidate(s.paperWorkflow);for(const node of Object.values(s.paperWorkflow.nodes||{})){
   if(node.explanationDraft)require('./argument-draft').validate(node.explanationDraft);
   if(node.materialAnalysis!==undefined){
    if(!Array.isArray(node.materialAnalysis)||new Set(node.materialAnalysis.map(x=>x.id)).size!==node.materialAnalysis.length)throw Error('章节资料分析编号无效或重复');
    node.materialAnalysis.forEach(require('./material-analysis').validate);
   }
  }}
 paperPresets.validateOrganization(s);
 if((s.project?.id||'demo')!==id)throw error('项目身份不一致');
 if(s.blueprint.nodes.some(n=>!n||typeof n.id!=='string'||typeof n.part!=='string'||typeof n.title!=='string'||!Array.isArray(n.comments)))throw error('章节记录不完整');
 if(new Set(s.blueprint.nodes.map(n=>n.id)).size!==s.blueprint.nodes.length)throw error('章节编号重复');
 if(!Array.isArray(s.blueprint.changes)||!s.blueprint.drafts)throw error('蓝图记录不完整');

}
function openStore(root,{sourceFile,skipLegacyImport=false}={}){
 fs.mkdirSync(root,{recursive:true});
 const dbPath=path.join(root,'续章.sqlite');let db;try{db=new DatabaseSync(dbPath,{timeout:30000})}catch(e){throw require('./storage-diagnostics.cjs').openError(e,dbPath,'项目数据库')}
 db.exec(`PRAGMA busy_timeout=30000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,manifest TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS states(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,body TEXT NOT NULL,updated_at TEXT NOT NULL,origin TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS revisions(project_id TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(project_id,revision));
 CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY,digest TEXT NOT NULL,result TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY,project_id TEXT NOT NULL,body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS migrations(id TEXT PRIMARY KEY,body TEXT NOT NULL,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sources(id TEXT PRIMARY KEY,body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS project_redirects(id TEXT PRIMARY KEY,dir TEXT NOT NULL,created_at TEXT NOT NULL);
 PRAGMA user_version=1;`);
 commentLearning.init(db);
 archive.init(db);
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}};
 const redirect=id=>db.prepare('SELECT * FROM project_redirects WHERE id=?').get(id);
 const writable=id=>{if(redirect(id))throw error('项目已迁移，请重新连接工作站后读取独立库',409)};
 const resolvePortable=(value)=>{if(typeof value!=='string'||path.isAbsolute(value))throw Error('项目路径必须为相对路径');const file=path.resolve(root,value),rel=path.relative(path.resolve(root),file);if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('路径超出项目目录');return file};
 const statePaths=(state,toDisk)=>{if(state.project?.storageLayout!=='project-relative-v1')return state;
  if(toDisk){state.project={...state.project,root:'.'};delete state.project.projectDirectory;}
  for(const o of (state.figureCards||[]).flatMap(c=>c.outputs||[]))for(const [record,key] of [[o,'runDirectory'],...(o.sourceFiles||[]).map(sf=>[sf,'path'])])if(record.storageLayout==='project-relative-v1'&&record[key]){
   if(toDisk){const rel=path.relative(path.resolve(root),record[key]);if(path.isAbsolute(rel)||rel==='..'||rel.startsWith('..'+path.sep))throw Error('图件文件超出项目目录');record[key]=rel}else record[key]=resolvePortable(record[key]);
  }
  return state;
 };
 const row=id=>db.prepare('SELECT * FROM states WHERE id=?').get(id);
 function active(id){
  let r=row(id);
  if(!r)return null;
  let disk=JSON.parse(r.body);
  if(disk.archiveFormat!==1&&!redirect(id)){
   const compact=()=>{
    r=row(id);disk=JSON.parse(r.body);
    if(disk.archiveFormat===1)return;
    // A legacy demo can be listed before its separate manuscript source is available.
    if(!disk.project&&!disk.importedDocument&&db.prepare('SELECT count(*) AS n FROM sources').get().n!==1)return;
    const source=relations.sourceFor({db},disk);
    disk=archive.pack(db,id,disk,r.revision,source);
    db.prepare('INSERT OR IGNORE INTO project_archive_baselines VALUES(?,?,?)').run(id,r.revision,JSON.stringify(disk));
    db.prepare('UPDATE states SET body=? WHERE id=? AND revision=?').run(JSON.stringify(disk),id,r.revision);
   };
   if(db.isTransaction)compact();else tx(compact);
  }
  return {id:r.id,revision:r.revision,state:statePaths(archive.fromDisk(db,id,disk),false),updatedAt:r.updated_at};
 }
 const get=active;
 const validateMaterials=(id,s)=>{const assets=db.prepare('SELECT body FROM assets WHERE project_id=?').all(s.assetsProject||id).map(r=>JSON.parse(r.body));for(const [key,r] of Object.entries(s.materialRecords||{})){if(key!==r.id)throw error('材料编号与记录不一致');require('./material-records').validate(s,assets,r);}};
 const put=(id,s,revision,origin,batch)=>{const prior=get(id);
 if(prior&&origin==='mcp'&&batch)require('./paper-design').guardCitations(prior.state,s);
 if(prior)require('./writing-brief').guard(prior.state,s,origin==='edit');
 let beforeSource={},afterSource={};try{if(prior)beforeSource=relations.sourceFor({db},prior.state);afterSource=relations.sourceFor({db},s)}catch{}require('./comment-feed').stamp(prior?.state,s,beforeSource,afterSource,revision);
  if(prior)require("./paper-rule-trace").record(db,id,prior.state,s,revision,origin);
  if(prior)require('./paper-edits').update(prior.state,s,afterSource,revision,origin,batch,beforeSource);
  commentLearning.capture(db,id,prior?.state,s,beforeSource,afterSource,revision,undefined,origin);
  writable(id);const packed=archive.pack(db,id,statePaths(archive.copyForSave(s),true),revision,afterSource);
  s.impacts=packed.impacts;const body=JSON.stringify(packed);
  if(Buffer.byteLength(body)>15*1024*1024)throw error('当前工作内容超过15MB（历史归档和导入底本已单独保存）',413);
  const time=new Date().toISOString();db.prepare('INSERT INTO states VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,body=excluded.body,updated_at=excluded.updated_at,origin=excluded.origin').run(id,revision,body,time,origin);db.prepare('INSERT INTO revisions VALUES(?,?,?,?)').run(id,revision,body,time);return {id,revision,updatedAt:time}};
 function addProject(m){return tx(()=>{db.prepare('INSERT OR IGNORE INTO projects VALUES(?,?)').run(m.id,JSON.stringify(m));if(!get(m.id))put(m.id,initialState(m),1,'initial');return get(m.id).revision})}
 function createProject(input,requestId,allowSameName=false,projectDirectory=null){
  if(projectDirectory!==null)projectDirectory=require('./project-storage.cjs').directory(projectDirectory);
  if(typeof requestId!=='string'||requestId.length<8||requestId.length>120)throw error('创建项目需要8—120字的唯一请求编号');
  input=require('./project-input').validateProject(input);
  const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
  const digest=hash(JSON.stringify(stable({input,allowSameName,...(projectDirectory?{projectDirectory}:{})}))),key='create-project:'+requestId;
  const result=tx(()=>{const prior=db.prepare('SELECT * FROM requests WHERE id=?').get(key);if(prior){if(prior.digest!==digest)throw error('创建请求编号已用于其他内容',409);return {...JSON.parse(prior.result),replayed:true}}
   const nameKey=n=>n.normalize('NFKC').trim().toLowerCase();
   const existing=db.prepare('SELECT id,manifest FROM projects').all().filter(r=>nameKey(JSON.parse(r.manifest).name)===nameKey(input.项目名称));
   if(existing.length&&!allowSameName)throw error('已有同名项目：'+existing.map(r=>r.id).join('、')+'。请选择已有项目；确需独立同名项目时显式设置allowSameName。',409);
   const id='p-'+crypto.randomBytes(8).toString('hex'),m={id,name:input.项目名称,createdAt:new Date().toISOString(),root:projectDirectory?path.join(projectDirectory,'续章资料',id):path.join(root,id),...(projectDirectory?{projectDirectory,storageConfirmedAt:new Date().toISOString()}:{}),sha256:hash(JSON.stringify(input)),input};
   const s=initialState(m);validateState(id,s);db.prepare('INSERT INTO projects VALUES(?,?)').run(id,JSON.stringify(m));put(id,s,1,'created');
   const r={project:m,revision:1,replayed:false};db.prepare('INSERT INTO requests VALUES(?,?,?)').run(key,digest,JSON.stringify(r));return r;
  });
  // Database commit is authoritative. A retry repairs missing initial files after an interrupted export.
  const m=result.project;for(const dir of ['00_项目','01_草稿','02_参考资料','03_数据','04_图片','05_音视频','06_其他'])fs.mkdirSync(path.join(m.root,dir),{recursive:true});
  for(const [file,body]of [['00_项目/项目.json',JSON.stringify(m,null,2)],['01_草稿/导入草稿.md',m.input.内容.map(n=>'# '+n.名称+'\n\n'+(n.草稿||'')).join('\n\n')]]){const target=path.join(m.root,file);if(!fs.existsSync(target)){const tmp=target+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(tmp,body,{flag:'wx'});fs.renameSync(tmp,target)}}
  const workstationEntry=require('./project-entry.cjs').createEntry(m,root);
  return {...result,workstationEntry,revision:get(m.id).revision};
 }
 function addAsset(a){
  writable(a.project);
  if(a.path&&path.isAbsolute(a.path)){
   const manifest=db.prepare('SELECT manifest FROM projects WHERE id=?').get(a.project);
   if(manifest&&JSON.parse(manifest.manifest).storageLayout==='project-relative-v1'){
    const rel=path.relative(root,a.path);if(path.isAbsolute(rel)||rel.startsWith('..'+path.sep)||rel==='..')throw error('附件必须位于项目目录中');
    a={...a,path:rel,storageLayout:'project-relative-v1'};
   }
  }
  db.prepare('INSERT OR IGNORE INTO assets VALUES(?,?,?)').run(a.id,a.project,JSON.stringify(a))}
 // Import legacy files once; original files remain untouched.
 if(skipLegacyImport)db.prepare('INSERT OR IGNORE INTO migrations VALUES(?,?,?)').run('filesystem-v1','{}',new Date().toISOString());
 if(!db.prepare('SELECT id FROM migrations WHERE id=?').get('filesystem-v1')){
  const report={projects:0,assets:0,errors:[]};
  tx(()=>{for(const name of fs.readdirSync(root).filter(n=>/^p-[a-f0-9]{16}$/.test(n))){
   try{const dir=path.join(root,name),m=JSON.parse(fs.readFileSync(path.join(dir,'00_项目','项目.json'),'utf8'));if(m.id!==name)throw Error('项目身份不一致');m.root=dir;db.prepare('INSERT OR IGNORE INTO projects VALUES(?,?)').run(name,JSON.stringify(m));if(!get(name))put(name,initialState(m),1,'initial');report.projects++;
    for(const cat of ['02_参考资料','03_数据','04_图片','05_音视频','06_其他']){const folder=path.join(dir,cat);if(!fs.existsSync(folder))continue;for(const aid of fs.readdirSync(folder).filter(n=>/^a-[a-f0-9]{16}$/.test(n))){try{const a=JSON.parse(fs.readFileSync(path.join(folder,aid,'_资产记录.json'),'utf8'));if(a.project!==name||a.id!==aid)throw Error('素材身份不一致');addAsset(a);report.assets++}catch(e){report.errors.push(name+'/'+aid+': '+e.message)}}}
   }catch(e){report.errors.push(name+': '+e.message)}
  }db.prepare('INSERT INTO migrations VALUES(?,?,?)').run('filesystem-v1',JSON.stringify(report),new Date().toISOString());});
  fs.writeFileSync(path.join(root,'文件迁移核查.json'),JSON.stringify(report,null,2));
 }
 if(sourceFile&&fs.existsSync(sourceFile)){const body=fs.readFileSync(sourceFile,'utf8'),p=JSON.parse(body);db.prepare('INSERT OR IGNORE INTO sources VALUES(?,?)').run(p.sha256,body)}
 function migrate(b){
  if(db.prepare("SELECT 1 FROM projects WHERE json_extract(manifest,'$.storageLayout')='project-relative-v1'").get())return {recovered:[],preserved:[]};
  if(!b||typeof b.client!=='string'||!/^browser-[a-zA-Z0-9-]{8,80}$/.test(b.client)||!b.catalog||typeof b.catalog!=='object'||Array.isArray(b.catalog))throw error('迁移内容无效');
  for(const [id,s]of Object.entries(b.catalog))validateState(id,s);
  const migrationId='browser:'+b.client+':'+hash(JSON.stringify(b.catalog));
  const prior=db.prepare('SELECT body FROM migrations WHERE id=?').get(migrationId);if(prior)return JSON.parse(prior.body);
  const folder=path.join(root,'迁移备份');fs.mkdirSync(folder,{recursive:true});const backup=path.join(folder,hash(migrationId)+'.json');if(!fs.existsSync(backup))fs.writeFileSync(backup,JSON.stringify(b,null,2),{flag:'wx'});
  return tx(()=>{const result={backup,imported:[],preserved:[],recovered:[]};for(const [id,raw]of Object.entries(b.catalog)){const s=structuredClone(raw);const old=db.prepare('SELECT origin FROM states WHERE id=?').get(id);if(!old||old.origin==='initial'){
   if(s.project&&!db.prepare('SELECT id FROM projects WHERE id=?').get(id)){
    const m=s.project;if(!m.input||!Array.isArray(m.input.内容)||!m.input.内容.length)throw error('浏览器项目缺少初始化来源，备份已保留');
    m.legacyRoot=m.root;m.root=path.join(root,id);m.recoveredFromBrowser=true;
    for(const d of ['00_项目','01_草稿','02_参考资料','03_数据','04_图片','05_音视频','06_其他'])fs.mkdirSync(path.join(m.root,d),{recursive:true});
    const file=path.join(m.root,'00_项目','项目.json');if(!fs.existsSync(file))fs.writeFileSync(file,JSON.stringify(m,null,2),{flag:'wx'});
    const draft=path.join(m.root,'01_草稿','导入草稿.md');if(!fs.existsSync(draft))fs.writeFileSync(draft,m.input.内容.map(n=>'# '+n.名称+'\n\n'+(n.草稿||'')).join('\n\n'),{flag:'wx'});
    db.prepare('INSERT INTO projects VALUES(?,?)').run(id,JSON.stringify(m));result.recovered.push(id);
   }
   put(id,s,(get(id)?.revision||0)+1,'browser');result.imported.push(id);
  }else if(JSON.stringify(get(id).state)!==JSON.stringify(s)){result.preserved.push(id)}}db.prepare('INSERT INTO migrations VALUES(?,?,?)').run(migrationId,JSON.stringify(result),new Date().toISOString());return result});
 }
 function commitRevision({id,baseRevision,key,digest,mode,batch},prepare){
  const browser=mode==='browser';
  return tx(()=>{
   const prior=db.prepare('SELECT * FROM requests WHERE id=?').get(key);
   if(prior){
    if(prior.digest!==digest)throw error(browser?'请求编号已用于其他内容':'请求编号已用于其他操作',409);
    return JSON.parse(prior.result);
   }
   const old=get(id);
   if(!old)throw error(browser?'项目尚未迁移':'找不到项目',404);
   if(old.revision!==baseRevision)throw error(browser?'数据库中已有更新版本。本次修改保留在此浏览器，请先核对。':'版本冲突，请重新读取当前项目并核对后再提交',409);
   const {state,outcome}=prepare(old.state);
   let result;
   if(outcome&&!outcome.changed){
    result={id,revision:old.revision,updatedAt:old.updatedAt,...outcome};
   }else{
    const revision=old.revision+1;
    transitions.validate({id,before:old.state,after:state,mode,validateState,validateMaterials});
    relations.reconcile(old.state,state,revision,relations.sourceFor({db},state));
    result=put(id,state,revision,browser?'edit':'mcp',batch);
    if(batch&&state.latestAIEdit?.revision===revision)result.editBatchId=state.latestAIEdit.editBatchId;
    if(browser)result={...result,impacts:state.impacts};
    if(outcome)Object.assign(result,outcome);
   }
   db.prepare('INSERT INTO requests VALUES(?,?,?)').run(key,digest,JSON.stringify(result));
   return result;
  });
 }
 function save(b){
  if(!b)throw error('保存请求无效');
  writable(b.id);transitions.validateRequest(b.baseRevision,b.requestId);validateState(b.id,b.state);
  const {compactResponse,...payload}=b;
  return commitRevision({id:b.id,baseRevision:b.baseRevision,key:b.requestId,digest:hash(JSON.stringify(payload)),mode:'browser'},before=>{
   const state=structuredClone(b.state);
   archive.browserInput(before,state);
   return {state};
  });
 }
 function mutate(id,baseRevision,requestId,input,change,withOutcome=false){
  writable(id);transitions.validateRequest(baseRevision,requestId);
  const batch=input?.tool==='web-presentation'||input?.tool==='import_paper_docx'?null:(input?.editBatchId||requestId);
  return commitRevision({id,baseRevision,batch,key:'mcp:'+requestId,digest:hash(JSON.stringify({id,baseRevision,input})),mode:'command'},before=>{
   require('./comment-feed').guard(before,relations.sourceFor({db},before),input||{});
   const state=archive.copyForSave(before);
   const outcome=change(state);
   return {state,outcome:withOutcome?outcome:undefined};
  });
 }
 function fromPortableRecord(record,field){
  if(record.storageLayout!=='project-relative-v1')return record;
  const base=path.resolve(root),value=record[field];
  if(typeof value!=='string'||path.isAbsolute(value))throw Error('项目路径必须为相对路径');
  const target=path.resolve(base,value),relative=path.relative(base,target);
  if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('路径超出项目目录');
  return {...record,[field]:target};
 }
 return {db,dbPath,get,readSnapshot:(id,state)=>statePaths(archive.fromDisk(db,id,state),false),redirect,migrate,save,mutate,addProject,createProject,addAsset,list:()=>db.prepare('SELECT id FROM states').all().map(r=>get(r.id)),projects:()=>db.prepare('SELECT manifest FROM projects').all().map(r=>fromPortableRecord(JSON.parse(r.manifest),"root")),assets:pid=>db.prepare('SELECT body FROM assets WHERE project_id=?').all(pid).map(r=>fromPortableRecord(JSON.parse(r.body),"path")),backup:()=>{const dir=path.join(root,'数据库备份');fs.mkdirSync(dir,{recursive:true});const target=path.join(dir,'续章-'+Date.now()+'-'+crypto.randomBytes(3).toString('hex')+'.sqlite');db.exec("VACUUM INTO '"+target.replace(/'/g,"''")+"'");return {path:target}},close:()=>db.close()};
}
module.exports={openStore,validateState,initialState};
