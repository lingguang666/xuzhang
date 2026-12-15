'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
function describe(root,name){
 const database=path.join(root,name),result={directory:root,database,directoryExists:fs.existsSync(root),databaseExists:fs.existsSync(database)};
 if(!result.directoryExists){result.directoryWritable=false;result.issue='目录不存在';return result}
 if(!fs.statSync(root).isDirectory()){result.directoryWritable=false;result.issue='配置指向文件，须填写数据库所在目录';return result}
 // access(W_OK) alone can succeed even when the current execution sandbox denies writes.
 const probe=path.join(root,'.xuzhang-write-probe-'+crypto.randomUUID());let fd,created=false;
 try{fd=fs.openSync(probe,'wx');created=true;fs.closeSync(fd);fd=undefined;result.directoryWritable=true}
 catch(e){result.directoryWritable=false;result.writeError={code:e.code,message:e.message}}
 finally{if(fd!==undefined)fs.closeSync(fd);if(created)try{fs.unlinkSync(probe)}catch(e){if(e.code!=='ENOENT'){result.probeCleanupError=e.code;result.directoryWritable=false}}}
 if(result.databaseExists){
  try{const fd=fs.openSync(database,'r+');fs.closeSync(fd);result.databaseWritable=true}catch(e){result.databaseWritable=false;result.databaseWriteError={code:e.code,message:e.message}}
  let db;try{db=new DatabaseSync(database,{readOnly:true});db.prepare('SELECT count(*) FROM sqlite_master').get();result.sqliteReadable=true}
  catch(e){result.sqliteReadable=false;result.sqliteError={code:e.code,errcode:e.errcode,message:e.message}}
  finally{db?.close()}}
 return result;
}
function inspect({dataRoot=require('./runtime.cjs').dataRoot,catalogRoot=process.env.XUZHANG_CATALOG_ROOT||dataRoot}={}){
 const source=describe(path.resolve(dataRoot),'续章.sqlite'),catalog=describe(path.resolve(catalogRoot),'项目索引.sqlite');
 return {source,catalog,ready:!!(source.sqliteReadable&&source.databaseWritable&&source.directoryWritable&&catalog.directoryWritable&&(!catalog.databaseExists||(catalog.databaseWritable&&catalog.sqliteReadable))),instruction:'诊断仅反映本进程。优先调用已挂载的序章MCP；受限终端中手动启动失败不代表正式连接不可用。不创建空库，不修改目录ACL。'};
}
function openError(error,file,label){
 const directory=path.dirname(file),message=`无法打开${label}：${file}；目录存在=${fs.existsSync(directory)}。请核对启动环境中的XUZHANG_DATA_ROOT/XUZHANG_CATALOG_ROOT，并运行配套doctor诊断；原始错误：${error.message}`;
 error.message=message;return error;
}
module.exports={inspect,openError};
