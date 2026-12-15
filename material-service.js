'use strict';
const M=require('./material-records'),path=require('node:path'),{execFile}=require('node:child_process');
function create(store){
 const assets=id=>{const r=store.get(id);if(!r)throw Error('项目不存在');return store.assets(r.state.assetsProject||id)};
 const read=(id,materialId)=>{const r=store.get(id);if(!r)throw Error('项目不存在');const snapshot=M.snapshot(r.state,store.assets(r.state.assetsProject||id));return {revision:r.revision,...(materialId?snapshot.packet(materialId):{records:snapshot.records.map(r=>snapshot.packet(r.id))})};};
 let search;
 async function preview(id,materialId){search||=require('./asset-search').createSearch(store);const {record}=read(id,materialId);if(!record.assetId)throw Error('尚未关联原文件');const a=search.asset(id,record.assetId),file=search.check(a),p=record.preview;return new Promise((resolve,reject)=>execFile(require('./runtime.cjs').python,[path.join(__dirname,'material-preview.py'),file,String(p.xColumn),String(p.yColumn),p.sheet],{windowsHide:true,timeout:30000,maxBuffer:2000000,encoding:'utf8'},(err,out)=>{let data;try{data=JSON.parse(out)}catch{return reject(Error('预览程序未完成，请检查本机Python环境'))}if(err||data.error)return reject(Error(data.error||err.message));try{search.check(a);resolve({...data,sourceHash:a.sha256,recording:record.recording})}catch(e){reject(e)}}));}
 return {assets,read,preview};
}
module.exports={create};
