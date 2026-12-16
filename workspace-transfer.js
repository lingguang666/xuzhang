// MCP transport projection; stored documents and browser contracts remain unchanged.
const crypto=require('node:crypto');
const token=s=>/^sha256:[a-f0-9]{64}$/.test(s)?s:'sha256:'+crypto.createHash('sha256').update(s).digest('hex');
function compact(v,k=''){
 if(typeof v==='string')return ['expectedBase','sourceSnapshot','planSourceSnapshot'].includes(k)&&v?token(v):v;
 if(Array.isArray(v))return v.map(x=>compact(x));
 if(!v||typeof v!=='object')return v;
 const out={};for(const [key,x] of Object.entries(v)){
  if(key==='history'&&Array.isArray(x)){out.historySummary={count:x.length,lookup:'list_workspace_history'};continue;}
  out[key]=key==='source'&&typeof x==='string'&&('expectedBase' in v)?token(x):compact(x,key);
 }return out;
}
function prepare(name,s,a){
 const types={save_argument_draft:'argument-draft',save_supplement_notes:'supplement-notes',save_methods_workspace:'methods-workspace',save_methods_review:'methods-workspace'};
 if(!types[name])return a;
 // A whole-paper patch has no chapter snapshot to unpack. The reducer still
 // validates its scope and the store checks the project's baseRevision.
 if(name==='save_argument_draft'&&a.nodeId===undefined&&a.document===undefined&&a.expectedBase===undefined)return a;
 const n=s.blueprint.nodes.find(n=>n.id===a.nodeId);if(!n)throw Error('章节不存在');const m=require('./'+types[name]);
 const raw=name==='save_methods_review'?m.reviewBase(s,n):m.base(s,n,a.stage);
 if(a.expectedBase!==raw&&a.expectedBase!==token(raw))throw Error('记录已变化，请重新读取；未覆盖');
 const out={...a,expectedBase:raw};
 if(a.document){const d=JSON.parse(a.document);if(d.sourceSnapshot?.startsWith('sha256:')){const src=m.source(s,n),old=m.read(s,n,a.stage)?.sourceSnapshot;const match=[src,old].find(x=>typeof x==='string'&&token(x)===d.sourceSnapshot);if(match===undefined)throw Error('来源已变化，请重新核对');d.sourceSnapshot=match;}out.document=JSON.stringify(d);}
 return out;
}
const kinds=['explanation-draft','supplement-notes','methods-argument','methods-manuscript','methods-review','chapter-checks'];
function rows(s){const a=(s.paperWorkflow?.history||[]).map((h,i)=>({...h,id:'w-'+i}));for(const [nodeId,w]of Object.entries(s.paperWorkflow?.nodes||{}))for(const [i,h]of (w.chapterChecks?.history||[]).entries())a.push({...h,id:'c-'+i,nodeId,kind:'chapter-checks'});return a;}
function history(s,nodeId,{kind,offset=0,limit=10}={}){if(!s.blueprint.nodes.some(n=>n.id===nodeId))throw Error('章节不存在');const all=rows(s).filter(h=>h.nodeId===nodeId&&kinds.includes(h.kind)&&(!kind||h.kind===kind)).reverse();return {total:all.length,offset,nextOffset:offset+limit<all.length?offset+limit:null,items:all.slice(offset,offset+limit).map(h=>({id:h.id,kind:h.kind,at:h.at,fields:Object.keys(h).filter(k=>!['id','kind','at','nodeId'].includes(k))}))};}
function entry(s,nodeId,id,field,offset=0,limit=6000){if(!/^[wc]-\d+$/.test(id))throw Error('历史编号无效');const h=rows(s).find(x=>x.id===id&&x.nodeId===nodeId);if(!h||h.nodeId!==nodeId||!kinds.includes(h.kind))throw Error('历史不存在');const fields=Object.keys(h).filter(k=>!['kind','at','nodeId'].includes(k));if(!field)return {id,fields};if(!fields.includes(field))throw Error('字段不存在');const value=compact(h[field]),text=typeof value==='string'?value:JSON.stringify(value);return {id,field,offset,totalChars:text.length,text:text.slice(offset,offset+limit),nextOffset:offset+limit<text.length?offset+limit:null};}
module.exports={token,compact,prepare,history,entry};
