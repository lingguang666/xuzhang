'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const filename='续章.sqlite';
function conflict(message){throw Object.assign(Error(message),{status:409})}
function catalog(local){
 const home=require('./runtime.cjs').catalogRoot;
 let db;try{fs.mkdirSync(home,{recursive:true});db=new DatabaseSync(path.join(home,'项目索引.sqlite'),{timeout:30000})}catch(e){throw require('./storage-diagnostics.cjs').openError(e,path.join(home,'项目索引.sqlite'),'项目索引数据库')}
 db.exec('PRAGMA busy_timeout=30000;CREATE TABLE IF NOT EXISTS dirs(id TEXT PRIMARY KEY,name TEXT,dir TEXT UNIQUE,request TEXT UNIQUE,digest TEXT)');
 db.exec('CREATE TABLE IF NOT EXISTS legacy_projects(id TEXT PRIMARY KEY,name TEXT,dir TEXT);CREATE TABLE IF NOT EXISTS preferences(id TEXT PRIMARY KEY,pinned INTEGER DEFAULT 0,last_opened TEXT)');
 // Read old per-project indexes once on startup; do not move project databases.
 const previous=path.join(path.dirname(local.dbPath),'项目索引.sqlite');
 if(path.resolve(previous)!==path.resolve(path.join(home,'项目索引.sqlite'))&&fs.existsSync(previous)){
  let reader;try{reader=new DatabaseSync(previous,{readOnly:true});for(const r of reader.prepare('SELECT id,name,dir FROM dirs').all())if(!db.prepare('SELECT id FROM dirs WHERE id=? OR dir=?').get(r.id,r.dir))db.prepare('INSERT INTO dirs(id,name,dir) VALUES(?,?,?)').run(r.id,r.name,r.dir)}finally{reader?.close()}
 }
 for(const p of local.projects?.()||[]){
  if(local.redirect?.(p.id))continue;
  if(p.storageLayout==='project-relative-v1'){
   const old=db.prepare('SELECT dir FROM dirs WHERE id=?').get(p.id),dir=path.dirname(local.dbPath);
   if(!old)db.prepare('INSERT INTO dirs(id,name,dir) VALUES(?,?,?)').run(p.id,p.name,dir);
  }else db.prepare('INSERT INTO legacy_projects VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name WHERE dir=excluded.dir').run(p.id,p.name,path.dirname(local.dbPath));
 }
 const list=()=>{const rows=db.prepare(`SELECT id,name,dir,'project-directory' AS storageMode FROM dirs UNION ALL SELECT id,name,dir,'legacy-central' AS storageMode FROM legacy_projects WHERE id NOT IN (SELECT id FROM dirs)`).all();for(const r of local.db.prepare('SELECT id,dir FROM project_redirects').all()){const old=rows.find(x=>x.id===r.id);if(old)old.dir=r.dir;else rows.push({...r,name:local.get(r.id)?.state.project?.name||r.id})}return rows};
 const lookup=id=>{const redirect=local.redirect?.(id);if(redirect)return {id,dir:redirect.dir,name:db.prepare('SELECT name FROM dirs WHERE id=?').get(id)?.name||local.get(id)?.state.project?.name||id};return db.prepare('SELECT * FROM dirs WHERE id=?').get(id)||db.prepare('SELECT * FROM legacy_projects WHERE id=?').get(id)};
 const remote=item=>!!item&&path.resolve(path.join(item.dir,filename)).toLowerCase()!==path.resolve(local.dbPath).toLowerCase();
 function registerMigration(id,name,dir){const old=db.prepare('SELECT * FROM dirs WHERE id=?').get(id);if(old&&path.resolve(old.dir)!==path.resolve(dir))conflict('项目索引指向其他位置，已保留迁移库');db.prepare('INSERT INTO dirs(id,name,dir) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,dir=excluded.dir').run(id,name,dir);return {id,name,dir};} 
 function check(item){
  const file=path.join(item.dir,filename);
  if(!fs.existsSync(file))conflict('项目目录已移动，请重新定位：'+item.name);
  const checkDb=new DatabaseSync(file,{readOnly:true});
  try{if(!checkDb.prepare('SELECT id FROM projects WHERE id=?').get(item.id))conflict('数据库与所选项目不一致')}finally{checkDb.close()}
  return file;
 }
 function summary(item){
  const base={name:item.name,storageRoot:item.dir,storageMode:item.storageMode||'project-directory'};
  let reader;
  try{reader=new DatabaseSync(path.join(item.dir,filename),{readOnly:true});
   const r=reader.prepare('SELECT revision,updated_at AS updatedAt FROM states WHERE id=?').get(item.id);
   return r?{...base,...r}:{...base,needsRelocation:true};
  }catch(error){return fs.existsSync(path.join(item.dir,filename))?{...base,storageStatus:'unreadable',storageError:{code:error.code,errcode:error.errcode,message:error.message},instruction:'数据库文件仍存在，但当前进程无法读取；请先使用正式MCP或运行doctor核对权限环境，不要据此重定位或重复迁移。'}:{...base,needsRelocation:true}}finally{reader?.close()}
 }
 function relocate(id,directory){
  const dir=path.join(require('./project-storage.cjs').directory(directory),'续章资料');
  const old=lookup(id);if(!old)conflict('找不到已登记项目');
  check({id,dir});if(fs.existsSync(path.join(old.dir,filename))&&fs.realpathSync(dir)!==fs.realpathSync(old.dir))conflict('原项目仍存在，不能将同编号副本登记为原项目');
  db.prepare('UPDATE dirs SET dir=? WHERE id=?').run(dir,id);if(local.redirect?.(id))local.db.prepare('UPDATE project_redirects SET dir=? WHERE id=?').run(dir,id);return {id,dir};
 }
 function attach(directory){
  const dir=path.join(require('./project-storage.cjs').directory(directory),'续章资料');
  const file=path.join(dir,filename);
  if(!fs.existsSync(file))conflict('所选目录没有独立项目数据库');
  const reader=new DatabaseSync(file,{readOnly:true});
  let item;
  try{
   const rows=reader.prepare('SELECT id,manifest FROM projects').all();
   if(rows.length!==1)conflict('此文件不是单项目数据库');
   const m=JSON.parse(rows[0].manifest);
   if(m.storageLayout!=='project-relative-v1'||!/^p-[a-f0-9]{16}$/.test(m.id)||m.id!==rows[0].id||m.root!=='.')conflict('项目数据库格式不匹配');
   item={id:m.id,name:m.name,dir};
  }finally{reader.close()}
  if(lookup(item.id))return {...item,...relocate(item.id,directory)};
  if(local.get(item.id)&&path.resolve(local.dbPath)!==path.resolve(file)&&!local.redirect?.(item.id))conflict('编号与已有项目冲突');
  db.prepare('INSERT INTO dirs(id,name,dir) VALUES(?,?,?)').run(item.id,item.name,item.dir);
  return item;
 }
 function create(input,request,allow,directory){
  directory=require('./project-storage.cjs').directory(directory);
  if(typeof request!=='string'||request.length<8||request.length>120)throw Error('创建请求需要8—120字的编号');
  input=require('./project-input').validateProject(input);
  const dir=path.join(directory,'续章资料'),file=path.join(dir,filename);
  const digest=crypto.createHash('sha256').update(JSON.stringify([input,directory,!!allow])).digest('hex');
  db.exec('BEGIN IMMEDIATE');
  let child,item,replayed=false;
  try{
   item=db.prepare('SELECT * FROM dirs WHERE request=?').get(request);
   if(item){if(item.digest!==digest)conflict('同一创建请求已用于其他内容');check(item);replayed=true}
   else{
    if(!allow&&[...list(),...local.projects()].some(x=>x.name===input.项目名称))conflict('已有同名项目');
    fs.mkdirSync(dir,{recursive:true});
    if(fs.existsSync(file)){
     // A crash may have published the project file just before the catalog commit.
     const existing=new DatabaseSync(file,{readOnly:true});
     try{
      const prior=existing.prepare('SELECT id,manifest FROM projects').all();
      const manifest=prior.length===1?JSON.parse(prior[0].manifest):{};
      if(manifest.creationRequest!==request||manifest.creationDigest!==digest)conflict('此目录已有项目，请从文件夹打开');
      item={id:prior[0].id,name:manifest.name,dir};replayed=true;
     }finally{existing.close()}
    }else{
     const staging=fs.mkdtempSync(path.join(dir,'.initializing-'));
     try{
      child=require('./store').openStore(staging,{skipLegacyImport:true});
      item={id:'p-'+crypto.randomBytes(8).toString('hex'),name:input.项目名称,dir};
      child.addProject({id:item.id,name:item.name,root:'.',storageLayout:'project-relative-v1',input,createdAt:new Date().toISOString(),creationRequest:request,creationDigest:digest});
      child.close();child=null;
      fs.copyFileSync(path.join(staging,filename),file,fs.constants.COPYFILE_EXCL);
     }finally{
      if(child){child.close();child=null}
      for(const entry of fs.readdirSync(staging))fs.unlinkSync(path.join(staging,entry));
      fs.rmdirSync(staging);
     }
    }
    db.prepare('INSERT INTO dirs VALUES(?,?,?,?,?)').run(item.id,item.name,dir,request,digest);
   }
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}finally{child?.close()}
  const project={id:item.id,name:item.name,root:item.dir,projectDirectory:path.dirname(item.dir),storageLayout:'project-relative-v1'};
  for(const category of ['02_参考资料','03_数据','04_图片','05_音视频','06_其他'])fs.mkdirSync(path.join(item.dir,category),{recursive:true});
  const workstationEntry=require('./project-entry.cjs').createEntry(project,item.dir,{catalogRoot:home});
  const database=path.join(item.dir,filename),reader=new DatabaseSync(database,{readOnly:true});
  try{return {project,database,revision:reader.prepare('SELECT revision FROM states WHERE id=?').get(item.id).revision,replayed,workstationEntry}}finally{reader.close()}
 }
 async function open(id){
  const item=lookup(id);if(!item)conflict('项目未登记');check(item);
  const out=await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,[path.join(__dirname,'launcher.cjs'),'start','--project',id],{env:{...process.env,XUZHANG_MCP_RELAY:'1',XUZHANG_DATA_ROOT:item.dir,XUZHANG_CATALOG_ROOT:home,XUZHANG_NO_BROWSER:'1'},windowsHide:true,timeout:30000});
  const url=out.stdout.match(/http:\/\/127\.0\.0\.1:\d+\/\?project=p-[0-9a-f]+/);if(!url)throw Error('无法读取项目启动地址');touch(id);return url[0];
 }
 
 async function relay(item,name,args){
  check(item);
  
   const connect=async()=>{const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
    const c=new Client({name:'project-directory',version:'1'});await c.connect(new StdioClientTransport({command:process.execPath,args:[path.join(__dirname,'mcp-server.js')],env:{...process.env,XUZHANG_MCP_RELAY:'1',XUZHANG_DATA_ROOT:item.dir,XUZHANG_CATALOG_ROOT:home},stderr:'ignore'}));
    const r=await c.callTool({name:'select_project',arguments:{projectId:item.id}});if(r.isError){await c.close();throw Error(r.content[0].text)}return c};
   const client=await connect();try{return await client.callTool({name,arguments:args})}finally{await client.close()}
 }
 function entries(){return list().map(item=>({...item,...summary(item),...db.prepare('SELECT pinned,last_opened AS lastOpened FROM preferences WHERE id=?').get(item.id)})).sort((a,b)=>(b.pinned||0)-(a.pinned||0)||(b.lastOpened||'').localeCompare(a.lastOpened||'')||a.name.localeCompare(b.name));}
 function preference(id,pinned){if(!lookup(id))conflict('找不到已登记项目');if(typeof pinned!=='boolean')throw Error('置顶设置无效');db.prepare('INSERT INTO preferences(id,pinned) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET pinned=excluded.pinned').run(id,Number(pinned));return {id,pinned};}
 function touch(id){db.prepare('INSERT INTO preferences(id,last_opened) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET last_opened=excluded.last_opened').run(id,new Date().toISOString());}
 return {home,lookup,list,entries,preference,touch,summary,create,attach,relocate,open,relay,check,remote,registerMigration};
}
module.exports={catalog};
