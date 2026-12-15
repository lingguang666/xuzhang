'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),P=require('./presentation-workspace');
function image(store,id,aid){
 const asset=store.assets(id).find(x=>x.id===aid);
 if(!asset)throw Error('图片不属于此项目');
 if(asset.storage==='sqlite')return require('./paper-media').get(store,id,aid,'original');
 const ext=path.extname(asset.name).toLowerCase();
 if(!asset.path||!/^\.(png|jpe?g|gif|webp|bmp)$/.test(ext))throw Error('请使用已登记的图片素材');
 const file=require('./project-storage.cjs').within(store.projects().find(x=>x.id===id).root,asset.path);
 const bytes=fs.readFileSync(file);
 if(asset.sha256&&require('node:crypto').createHash('sha256').update(bytes).digest('hex')!==asset.sha256){
  throw Object.assign(Error('图片已变化，请在工作站导入新版本后重新确认'),{status:409});
 }
 return {bytes,type:'image/'+(ext==='.jpg'?'jpeg':ext.slice(1))};
}
const {exportSnapshot,savedVersion}=require('./export-confirmation.cjs');
async function exportFile(store,id,revision,format){
 if(!['pptx','docx'].includes(format))throw Object.assign(Error('导出格式无效'),{status:400});
 const row=exportSnapshot(store,id,revision,format==='pptx'?'pptx':'speaker-docx'),doc=P.read(row.state);
 P.validate(row.state,doc,store.assets(id));
 if(!doc.slides.length)throw Object.assign(Error('请先安排汇报页面'),{status:422});
 const issues=P.issues(doc);if(issues.items.some(x=>x.includes('缺少讲解稿')))throw Object.assign(Error('请先补齐每页讲解稿，再导出配套成果'),{status:422});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'presentation-export-'));
 try{const images={};if(format==='pptx')for(const aid of new Set(doc.slides.flatMap(x=>x.assetIds))){const value=image(store,id,aid),file=path.join(dir,aid+'.image');fs.writeFileSync(file,value.bytes);images[aid]=file;}
  fs.writeFileSync(path.join(dir,'input.json'),JSON.stringify({document:doc,images,format}));
  await new Promise((ok,no)=>cp.execFile(require('./runtime.cjs').python,[path.join(__dirname,'export-presentation.py'),path.join(dir,'input.json'),dir],{windowsHide:true,timeout:120000,maxBuffer:20000},(e,out,err)=>e?no(Error('汇报导出失败：'+err)):ok()));
  savedVersion(store,id,revision);
  return {bytes:fs.readFileSync(path.join(dir,'output.'+format)),name:(doc.title.replace(/[<>:"/\\|?*]/g,'_').slice(0,60)||'汇报')+(format==='docx'?'_讲解稿':'')+'.'+format,revision};
 }finally{const rel=path.relative(os.tmpdir(),dir);if(rel&&!rel.startsWith('..')&&!path.isAbsolute(rel)&&path.basename(dir).startsWith('presentation-export-'))fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports={image,exportFile};
