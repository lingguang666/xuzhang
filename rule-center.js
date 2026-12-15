'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const wiki=require('./wikiskill-workstation');
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
// Stable topic names connect local review evidence to the approved generic rules.
const adopted={
 '原文保护':'保护指定原文。发现疑点只提批注，用户单独解除保护后才可替换。',
 '段落终点':'每段只完成当前任务。核对末句与下段首句，把后续问题留到对应段落，届时再引用已建立的认识。',
 '限定与转折':'必要条件融入判断，用准确的动词体现证据强度。保留引出下一组证据的转折，移出作者内部顾虑及针对未提出断言的防御性说明。',
 '首次引图':'首次引图先交代比较对象和观察指标，再分析结果。上文已交代时直接承接。',
 '数据口径':'数据来源、处理方法和统计口径在方法部分集中说明。特殊条件只在首次影响判断时补充。',
 '引言主线':'从实际结果倒推引言中的研究问题。让每个背景段指向后文的指标或任务，合并重复开头并保留必要文献。',
 '术语与口径':'先确认对象、测点与统计定义相同，再统一名称、工况与单位。具体术语服从当前项目约定。',
 '图表信息取舍':'图例、表头与正文各有分工，删去重复信息，同时保留辨认工况、物理量与单位所需的信息。'
};
const defaults={
 common:['依据原始数据和可核实来源写作，区分观察、推断和假说。',adopted['原文保护'],'不得代替用户确认尚未解决的批注。'],
 paper:[adopted['引言主线'],adopted['段落终点'],adopted['限定与转折'],adopted['首次引图'],adopted['图表信息取舍'],adopted['数据口径'],adopted['术语与口径'],'逐句核对作用、位置和必要性，删除不增加认识的重复句。']
};
const repo=()=>path.join(process.env.XUZHANG_WIKI_ROOT||require('./runtime.cjs').wikiRoot,'规则中心','论文');
function git(...args){
 return require('node:child_process').execFileSync('git',['-C',repo(),'-c','user.name=Xuzhang','-c','user.email=local@xuzhang.invalid',...args],{windowsHide:true,encoding:'utf8',timeout:8000,stdio:['ignore','pipe','pipe']}).trim();
}
function log(){
 if(!fs.existsSync(path.join(repo(),'.git','refs','heads','rules'))&&!fs.existsSync(path.join(repo(),'.git','packed-refs')))return [];
 return git('log','rules','--format=%H %aI %s').split('\n').map(line=>{const [id,date,...msg]=line.split(' ');return {id,date,message:msg.join(' ')}});
}
function compare(id){
 if(!log().some(v=>v.id===id))throw Error('版本不存在');
 return {core:read(id)};
}
function read(id){return id?JSON.parse(git('show',id+':core.json')):defaults}
function commit(core,msg){
 fs.mkdirSync(repo(),{recursive:true});
 if(!fs.existsSync(path.join(repo(),'.git')))git('init','-b','rules');
 fs.writeFileSync(path.join(repo(),'core.json'),JSON.stringify(core,null,2)+'\n');
 git('add','--','core.json');git('commit','-m',msg,'--','core.json');
}
function change(a,baseline){
 const versions=log(),head=versions[0]?.id||'base';
 if(a.base!==head)throw Error('版本已更新，请重新打开规则中心');
 if(a.restore&&!versions.some(x=>x.id===a.restore))throw Error('未知版本');
 const old=(!versions.length&&baseline)||read(versions[0]?.id),core=a.restore?read(a.restore):a.core;
 if(!core||!['common','paper'].every(k=>Array.isArray(core[k])&&core[k].length&&core[k].length<=40&&core[k].every(t=>typeof t==='string'&&t.trim()&&t.length<=500)))throw Error('每组须有 1 至 40 条规则，每条最多 500 字');
 const clean=Object.fromEntries(['common','paper'].map(k=>[k,[...new Set(core[k].map(t=>t.trim()))]]));
 if(JSON.stringify(old)===JSON.stringify(clean))return;
 if(!versions.length)commit(old,'初始核心规则');
 commit(clean,baseline?'采用八项论文写作规则并合并重复要求':a.restore?'恢复 '+a.restore.slice(0,10):'手动更新论文核心规则');
}
function compile(core,phases,project){
 const map=new Map();
 function add(text,scope,ref){
  const value=text.trim();
  if(!value)return;
  const key=digest(value.replace(/\s+/g,' '));
  if(!map.has(key))map.set(key,{id:key.slice(0,16),text:value,refs:[]});
  map.get(key).refs.push({scope,...ref});
 }
 for(const [scope,rows] of Object.entries(core))rows.forEach((t,i)=>add(t,scope,{line:i+1}));
 for(const phase of phases){
  let section='',meta=false;
  phase.body.split(/\r?\n/).forEach((line,i)=>{
   if(line==='---'&&(i===0||meta)){meta=!meta;return}
   if(meta)return;
   if(/^#+ /.test(line)){section=line.replace(/^#+ /,'');return}
   add(line,'stage',{stage:phase.key,section,line:i+1});
  });
 }
 project.forEach(r=>add(r.text,'project',{source:r.id,nodeId:r.nodeId}));
 return [...map.values()];
}
function resolve(store,id,stage,nodeId){
 if(wiki.profile(store,id).family!=='paper')throw Error('请选择论文模板');
 const history=log(),head=history[0]?.id||'base',core=read(history[0]?.id);
 const phases=['argument-refinement','argument-to-manuscript','manuscript-final-review'].map(key=>{
  const h=wiki.effective(store,id,key,'paper'),body=fs.readFileSync(h.file,'utf8'),hash=digest(body);
  if(h.sha256&&hash!==h.sha256)throw Error('采用版本校验失败 '+key);
  return {key,version:h.version,hash,body};
 });
 const project=(store.get(id).state.knowledge||[]).filter(r=>r.kind==='写作原则'&&r.lifecycle!=='superseded'&&r.enabled!==false).map(r=>({id:r.id,text:r.body||r.title,nodeId:r.nodeId}));
 const rules=compile(core,phases,project),skill='paper-writing';
 const version=digest(JSON.stringify({skill,rules,hashes:phases.map(p=>p.hash)}));
 if(stage){
  const selected=phases.find(p=>p.key===stage);
  const filtered=rules.filter(r=>r.refs.some(x=>x.scope==='stage'&&x.stage===stage)&&r.refs.every(x=>x.scope!=='common'&&x.scope!=='paper'));
  let section='';
  const body=filtered.map(r=>{
   const ref=r.refs.find(x=>x.stage===stage);
   const title=section===ref.section?'':'## '+ref.section+'\n';
   section=ref.section;return title+r.text;
  }).join('\n');
  return {skill,version,head,core,project:project.filter(r=>!r.nodeId||r.nodeId===nodeId),stage:selected&&{...selected,body}};
 }
 const activeTopics=Object.fromEntries(Object.entries(adopted).filter(([,rule])=>[...core.common,...core.paper].includes(rule)));
 return {skill,rules,version,head,core,activeTopics,project,phases,history,topics:wiki.topics(id),studies:wiki.history(id)};
}
function adopt(previous){
 if(log().length)throw Error('现有版本已变化，请先对照，未覆盖');
 change({base:'base',core:defaults},previous);
}
module.exports={resolve,change,compare,compile,adopt,adopted};
