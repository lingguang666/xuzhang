'use strict';
const wiki=require('./wikiskill-workstation'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function build(id){
 const entries=new Map();
 for(const {topic,count,family} of wiki.topics(id).sort((a,b)=>a.topic.localeCompare(b.topic))){
  if(family!=='paper')continue;
  for(let start=0;start<count;start+=30){
   const {items}=wiki.raw(id,topic,start,30);
   items.forEach(({source,text,origin,learning_intent},i)=>{
    const key=hash([source,text]);
    if(!entries.has(key))entries.set(key,{key,source,text,refs:[]});
    entries.get(key).refs.push({topic,position:start+i+1,training:topic.endsWith('-train'),origin,learning_intent});
   });
  }
 }
 const items=[...entries.values()];
 return {id,version:hash(items),items};
}
function migrate(id){
 if(!/^p-[a-f0-9]{16}$/.test(id))throw Error('项目编号无效');
 const packet=build(id);
 if(!packet.items.length)throw Error('没有历史反馈');
 const dir=path.join(wiki.folders(id).raw,'..','学习素材库');
 fs.mkdirSync(dir,{recursive:true});
 const file=path.join(dir,packet.version+'.json');
 if(!fs.existsSync(file)){
  const tmp=file+'.'+crypto.randomUUID()+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify(packet),{flag:'wx'});
  fs.renameSync(tmp,file);
 }
 const saved=JSON.parse(fs.readFileSync(file,'utf8'));
 if(saved.id!==id||hash(saved.items)!==packet.version)throw Error('迁移校验失败');
 return {file,count:saved.items.length,training:saved.items.filter(r=>r.refs.some(x=>x.training)).length};
}
function search(id,q='',offset=0){
 if(!Number.isSafeInteger(offset)||offset<0)throw Error('无效页码');
 const data=build(id);
 const file=path.join(wiki.folders(id).raw,'..','学习素材库',data.version+'.json');
 const snapshot=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):data;
 if(snapshot.id!==id||hash(snapshot.items)!==data.version)throw Error('素材快照不一致');
 const rows=snapshot.items.filter(r=>[r.source,r.text,...r.refs.map(x=>x.topic)].join(' ').toLowerCase().includes(q.trim().toLowerCase()));
 return {total:rows.length,items:rows.slice(offset,offset+10)};
}
module.exports={migrate,search,build};
if(require.main===module)console.log(migrate(process.argv[2]));
function audit(id){
 const data=build(id),folder=path.join(wiki.folders(id).raw,'..','学习素材库');
 const file=path.join(folder,'audit-'+data.version+'.json');
 if(!fs.existsSync(file))return null;
 const a=JSON.parse(fs.readFileSync(file,'utf8'));
 if(a.project!==id||a.version!==data.version)throw Error('案例校验版本不一致');
 const entries=new Map(data.items.map(x=>[x.source,x.text]));
 const evidence={};
 for(const p of a.proposals)for(const key of p.refs){
  const r=JSON.parse(entries.get(key));
  evidence[key]={before:r.修订前,after:r.修订后,note:r.note,source:r.出处,same:a.submitted.includes(key)};
 }
 const scan=require('./final-review');
 const samples=[
  ['R1-P239','修订前','order','无干预条件下的自然冷却过程'],
  ['R2-P207','修订前','figureIntro','首次介绍图8'],
  ['R1-P248','修订后','保留','初期降温快并不意味着长周期控温好'],
  ['R1-P235','修订后','保留','平均温度下降并不意味着热风险的完全解除']
 ];
 const tests=samples.map(([key,side,expected,context])=>{
  const text=(key==='R1-P235'?a.intro7+'\n\n':'')+JSON.parse(entries.get(key))[side];
  const plan=[{purpose:context}];
  const s={blueprint:{nodes:[{id:'test',writingBrief:{paragraphPlan:JSON.stringify(plan)}}]}};
  const rows=scan.sentences([{nodeId:'test',text}],s);
  const hit=rows.find(x=>expected==='保留'?x.quote.includes(context):x.code===expected);
  return {key,side,expected,context,pass:!!hit&&(expected!=='保留'||!hit.code),quote:hit?.quote||text.slice(0,120)};
 });
 return {docs:a.docs,counts:a.counts,submitted:a.submitted.length,tests,proposals:a.proposals,evidence};
}
module.exports.audit=audit;
