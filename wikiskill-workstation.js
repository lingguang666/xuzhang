'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFile}=require('node:child_process');
const runtime=require('./runtime.cjs'), learning=require('./comment-learning');
const root=()=>process.env.XUZHANG_WIKI_ROOT||runtime.wikiRoot;
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
function key(id){return /^[\w-]{1,100}$/.test(id)?id:'id-'+hash(id);}
function folders(id){const home=path.join(root(),'项目',key(id));return {raw:path.join(home,'原始反馈'),studies:path.join(home,'研究')};}
const templates=require('./template-skill-catalog');
const factory=templates.factory;
const profile=(store,id)=>templates.forState(store.get(id).state);
function packetFamily(packet, fallback) {
  return packet.family || (templates.families.paper.skills.includes(packet.skill) ? 'paper' : fallback);
}
function effective(store,id,skill,family=profile(store,id).family){
  const shared=templates.describe(family).skills.some(s=>s.id===skill);
  const group=shared?key(family):'project-'+key(id),dir=path.join(root(),'采用版本',group,skill),file=path.join(dir,'current.json');
  const base=factory(skill);
  if(!shared&&skill!=='project'&&!fs.existsSync(file))throw Error('所选技能不属于目标模板');
  if(!fs.existsSync(file))return {file:base,skill,scope:group,version:0};
  const head=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!/^[a-f0-9]{64}$/.test(head.sha256))throw Error('采用版本指纹无效');
  return {...head,file:path.join(dir,head.sha256+'.md'),skill,scope:group};
}
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
function topics(id){const dir=folders(id).raw;
  if(!fs.existsSync(dir))return [];
  return fs.readdirSync(dir).filter(f=>/^[a-z0-9-]+\.json$/.test(f)).map(f=>{const p=packet(id,f.slice(0,-5));return {topic:f.slice(0,-5),name:p.name,skill:p.skill,family:packetFamily(p),count:p.feedback.length};});
}
function packet(id,topic){
  if(!/^[a-z0-9-]+$/.test(topic||''))throw Error('未知反馈主题');
  const p=json(path.join(folders(id).raw,topic+'.json'));
  if(p.projectId!==id)throw Error('反馈资料属于其他项目');
  return p;
}
function raw(id,topic,offset=0,limit=8){
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>30)throw Error('反馈分页无效');
  const p=packet(id,topic),{name,skill,feedback}=p;
  return {name,topic,skill,family:packetFamily(p),items:feedback.slice(offset,offset+limit),total:feedback.length,nextOffset:offset+limit<feedback.length?offset+limit:null};
}
function importFeedback(store,a){
  const here=profile(store,a.projectId),target=a.targetTemplateId?templates.forPreset(a.targetTemplateId):here;
  const {family}=target,skill=a.skill||target.defaultSkill;
  if(!target.skills.some(s=>s.id===skill))throw Error('请选择目标模板中的技能');
  if(typeof a.name!=='string'||!a.name.trim()||a.name.length>160||!Array.isArray(a.feedback)||!a.feedback.length||a.feedback.length>500)throw Error('请提供批次名称及 1 到 500 条反馈');
  const ids=new Set();
  const feedback=a.feedback.map(item=>{
    if(!item||typeof item.text!=='string'||!item.text.trim()||item.text.length>24000||typeof item.source!=='string'||!item.source.trim()||item.source.length>800)throw Error('每条反馈都需要来源编号和原话');
    const source=item.source.trim();if(ids.has(source))throw Error('同批来源编号重复：'+source);ids.add(source);
    return {source,text:item.text,origin:'source_record',learning_intent:'feedback'};
  });
  const value={projectId:a.projectId,name:a.name.trim(),family,skill,feedback},content=JSON.stringify(value,null,2)+'\n';
  const topic=a.topic||'notes-'+hash(content).slice(0,20);
  if(!/^[a-z0-9-]{1,100}$/.test(topic))throw Error('批次编号仅支持小写字母、数字和连字符');
  const dir=folders(a.projectId).raw, file=path.join(dir,topic+'.json');
  fs.mkdirSync(dir,{recursive:true});const temp=path.join(dir,crypto.randomUUID()+'.tmp');
  try{
    fs.writeFileSync(temp,content,{flag:'wx'});
    try{
      try{fs.linkSync(temp,file);}catch(err){
        if(!['EPERM','EACCES','ENOSYS','ENOTSUP','EXDEV'].includes(err.code))throw err;
        // Windows 沙箱和部分文件系统不支持硬链接。已有批次仍不可覆盖。
        fs.copyFileSync(temp,file,fs.constants.COPYFILE_EXCL);
      }
    }catch(err){
      if(err.code!=='EEXIST')throw err;
      if(fs.readFileSync(file,'utf8')!==content)throw Error('此批次已保存其他内容，请另建批次以保留原始反馈');
    }
  }finally{fs.rmSync(temp,{force:true});}
  return {topic,name:value.name,family,skill,count:feedback.length};
}
function history(id){
  const dir=folders(id).studies;
  if(!fs.existsSync(dir))return [];
  return fs.readdirSync(dir).filter(f=>/^[a-f0-9]{64}\.json$/.test(f)).map(f=>{
    const {skill,scope,subject,count}=json(path.join(dir,f)),batch=f.slice(0,-5);
    return {skill,scope,subject,count,batch,finished:fs.existsSync(path.join(dir,batch+'.decision.json'))};
  });
}
function bridge(a){
  return new Promise((resolve,reject)=>{
    const child=execFile(runtime.python,['-B',path.join(__dirname,'wikiskill-bridge.py')],{encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:24*1024*1024},(err,stdout,stderr)=>{
      try{const body=JSON.parse(stdout);if(body.error)throw Error(body.error);if(err)throw err;resolve(body);}
      catch(e){reject(Error(stdout?e.message:stderr||err?.message||'WikiSkill 无返回'));}
    });
    child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify(a),'utf8');
  });
}
function liveInputs(store,id,caseIds){return learning.inputs(store,id,caseIds).map(r=>({
  source:r.id,sourceFamily:r.data.templateFamily,revisionSignature:r.signature,origin:r.data.recordedInChat?'human':'annotation',learning_intent:'feedback',
  text:JSON.stringify({位置:r.data.location,原选句:r.data.quote,批注:r.data.feedback,对话补充:r.data.recordedInChat?.text,回复:r.data.replies,实际改稿:r.data.result},null,2)
}));}
async function start(store,a){
  const id=a.projectId,here=profile(store,id);let family=a.targetTemplateId?templates.forPreset(a.targetTemplateId).family:null,rows,skill=a.skill,subject;
  if(a.topic){
    if(!/^[a-z0-9-]+$/.test(a.topic)||a.caseIds?.length)throw Error('选择一个历史主题或一组批注编号');
    const p=packet(id,a.topic);
    rows=p.feedback;family||=packetFamily(p,here.family);
    skill||=templates.describe(family).skills.some(s=>s.id===p.skill)?p.skill:undefined;subject=a.topic;
  }else{
    rows=liveInputs(store,id,a.caseIds);subject='annotations';
    if(!a.caseIds?.length)rows=rows.filter(r=>(r.sourceFamily||here.family)===(family||here.family)).slice(0,30);
    const sources=[...new Set(rows.map(r=>r.sourceFamily||here.family))];
    if(!family&&sources.length>1)throw Error('所选批注来自不同模板，请按模板选批注或指定 targetTemplateId');
    family||=sources[0]||here.family;
  }
  if(!rows.length)return {phase:'idle',topics:topics(id),message:'没有待整理的批注。历史资料请按 topic 选择。'};
  const target=templates.describe(family);skill||=target.defaultSkill;
  if(skill!=='project'&&!target.skills.some(s=>s.id===skill))throw Error('所选技能不属于'+target.label+'模板');
  const current=effective(store,id,skill,family);
  return bridge({root:root(),project:key(id),action:'start',scope:current.scope,skill,base:current.file,subject,feedback:rows,retryOf:a.retryOf});
}
async function step(store,a){
  const dir=folders(a.projectId).studies;
  if(!/^[a-f0-9]{64}$/.test(a.batch))throw Error('无效的升级批次');
  const meta=json(path.join(dir,a.batch+'.json'));
  if(meta.project!==key(a.projectId))throw Error('项目与批次不一致');
  if(a.action==='finish'&&meta.subject==='annotations'&&!fs.existsSync(path.join(dir,a.batch+'.decision.json'))){
    const prior=json(path.join(dir,'.'+a.batch+'.feedback-init.json')).feedback;
    const current=liveInputs(store,a.projectId,prior.map(r=>r.source));
    const actual=new Map(current.map(r=>[r.source,r.text]));
    if(prior.some(r=>r.text!==actual.get(r.source)))throw Error('本轮批注已经修订，请以新反馈重开本轮');
  }
  const result=await bridge({...a,root:root(),project:key(a.projectId),factory:factory(meta.skill)});
  if(a.action==='finish'&&meta.subject==='annotations'&&(result.accepted||result.verdict==='NO_ACTION')){
    const rows=json(path.join(dir,'.'+a.batch+'.feedback-init.json')).feedback;
    learning.consumed(store,a.projectId,rows.map(r=>[r.source,r.revisionSignature]));
  }
  return result;
}
module.exports={start,step,effective,topics,history,folders,raw,profile,importFeedback};
