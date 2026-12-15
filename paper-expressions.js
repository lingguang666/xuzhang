'use strict';
// Only phrases explicitly shared by the author enter this local, cross-project library.
const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite');
function library(action){
 const dir=path.join(process.env.XUZHANG_WIKI_ROOT||require('./runtime.cjs').wikiRoot,'规则中心','论文');
 const file=path.join(dir,'常用表达.sqlite');
 if(!action&&!fs.existsSync(file))return [];
 if(action)fs.mkdirSync(dir,{recursive:true});
 const db=new DatabaseSync(file,{readOnly:!action,timeout:3000});
 try{
  if(action){
   const {section,task,text}=action.item||{};
   const row={section,task,text,source:'本机共用'};
   require('./paper-studio').validate({phrases:[row]});
   if(!['add','remove'].includes(action.op))throw Error('表达操作无效');
   db.exec('CREATE TABLE IF NOT EXISTS expressions(section TEXT,task TEXT,text TEXT,enabled INTEGER,at TEXT)');
   db.prepare('INSERT INTO expressions VALUES(?,?,?,?,?)').run(section,task,text.trim(),action.op==='add'?1:0,new Date().toISOString());
  }
  return db.prepare('SELECT section,task,text FROM expressions WHERE rowid IN (SELECT MAX(rowid) FROM expressions GROUP BY text) AND enabled=1 ORDER BY rowid DESC').all().map(x=>({...x,source:'本机共用'}));
 }finally{db.close()}
}
module.exports={library};
