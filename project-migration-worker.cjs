'use strict';
const fs=require('node:fs'),path=require('node:path');
async function main(){
 const [command,...argv]=process.argv.slice(2);let store;
 try{
  if(command==='doctor'){process.stdout.write(JSON.stringify(require('./storage-diagnostics.cjs').inspect(),null,2)+'\n');return}
  store=require('./store').openStore(require('./runtime.cjs').dataRoot);const catalog=require('./project-catalog.cjs').catalog(store),migration=require('./project-migration.cjs').create(store,catalog);
  if(command==='run-job'){
   const file=path.resolve(argv[0]),job=JSON.parse(fs.readFileSync(file,'utf8'));
   const home=catalog.home,relative=path.relative(path.join(home,'迁移任务'),file);
   if(!/^migration-[a-f0-9]{32}\.json$/.test(relative))throw Error('迁移任务位置无效');
   const lock=file+'.lock';let fd;
   try{fd=fs.openSync(lock,'wx')}catch(e){if(e.code!=='EEXIST')throw e;
    const pid=Number(fs.readFileSync(lock,'utf8'));
    if(Number.isSafeInteger(pid)&&pid>0){try{process.kill(pid,0);return}catch(check){if(check.code!=='ESRCH')throw check}}
    else if(Date.now()-fs.statSync(lock).mtimeMs<30000)return;
    fs.unlinkSync(lock);fd=fs.openSync(lock,'wx');
   }
   fs.writeFileSync(fd,String(process.pid));
   function update(status){job.status={...status,pid:process.pid,updatedAt:new Date().toISOString()};const temp=file+'.'+process.pid+'.tmp';fs.writeFileSync(temp,JSON.stringify(job));fs.renameSync(temp,file)}
   try{const result=migration.execute(job.args,phase=>update({status:'running',phase}));update({status:'completed',result})}
   catch(e){update({status:'failed',error:e.message});process.exitCode=1}
   finally{fs.closeSync(fd);fs.unlinkSync(lock)}
  }else{
   const flags={};for(let i=0;i<argv.length;i+=2){if(!argv[i]?.startsWith('--')||argv[i+1]===undefined)throw Error('参数必须为 --名称 值');flags[argv[i].slice(2)]=argv[i+1]}
   const a={projectId:flags.project,projectDirectory:flags.directory};
   let result;
   if(command==='preview')result=migration.preview(a);
   else if(command==='start')result=migration.start({...a,baseRevision:Number(flags.revision),previewToken:flags.token,requestId:flags.request});
   else if(command==='status')result=migration.readJob({projectId:flags.project,jobId:flags.job});
   else if(command==='verify')result=migration.verify(a);
   else throw Error('使用 doctor/preview/start/status/verify；先 preview --project 项目编号 --directory 项目目录，再 start 携带 revision/token/request；无需自行复制数据库');
   process.stdout.write(JSON.stringify(result,null,2)+'\n');
  }
 }finally{store?.close()}
}
main().catch(e=>{
 // Initialization errors must be observable through the same status tool.
 if(process.argv[2]==='run-job')try{
  const file=path.resolve(process.argv[3]),home=process.env.XUZHANG_CATALOG_ROOT||require('./runtime.cjs').dataRoot;
  if(path.dirname(file).toLowerCase()===path.resolve(home,'迁移任务').toLowerCase()&&/^migration-[a-f0-9]{32}\.json$/.test(path.basename(file))){
   const job=JSON.parse(fs.readFileSync(file,'utf8'));if(job.status.status==='queued'){job.status={status:'failed',error:e.message,updatedAt:new Date().toISOString()};fs.writeFileSync(file,JSON.stringify(job))}
  }
 }catch{}
 process.stderr.write(e.message+'\n');process.exitCode=1;
});
