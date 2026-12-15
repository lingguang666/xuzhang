'use strict';
const full=require('./full-manuscript'),scan=require('./final-review');
const prepared=new WeakMap();
function note(store,id,nodeId,version,name){
 if(!nodeId)return;
 if(!prepared.has(store.db))prepared.set(store.db,new Map());
 prepared.get(store.db).set(JSON.stringify([id,nodeId]),{version,name,revision:store.get(id).revision});
}
function record(db,id,before,after,revision,origin){
 if(require('./paper-presets').workspaceFamily(after)!=='paper')return;
 const key=r=>JSON.stringify([r.nodeId,r.sectionId]);
 const prior=new Map(full.entries(before).flatMap(c=>c.rows).map(r=>[key(r),r]));
 const changed=full.entries(after).flatMap(c=>c.rows).filter(r=>prior.get(key(r))?.text!==r.text);
 if(!changed.length)return;
 const touched=new Set(changed.map(key));
 const old=scan.issues([...prior.values()],before).filter(r=>touched.has(key(r)));
 const current=scan.issues(full.entries(after).flatMap(c=>c.rows),after).filter(r=>touched.has(key(r)));
 const store={db,get:()=>({state:after})};
 let version;
 try{version=require('./rule-center').resolve(store,id,'core').version}catch{version='未能读取'}
 db.exec('CREATE TABLE IF NOT EXISTS paper_rule_trace(project TEXT,revision INTEGER,body TEXT,PRIMARY KEY(project,revision))');
 const tasks=changed.map(r=>{
  const last=prepared.get(db)?.get(JSON.stringify([id,r.nodeId]));
  const packet=origin==='mcp'&&last?.revision===revision-1?last:null;
  return {nodeId:r.nodeId,sectionId:r.sectionId,packet};
 });
 const entry={version,origin,tasks,old,current};
 db.prepare('INSERT INTO paper_rule_trace VALUES(?,?,?)').run(id,revision,JSON.stringify(entry));
}
function report(store,id){
 const db=store.db,s=store.get(id).state;
 const rows=full.entries(s).flatMap(c=>c.rows);
 const all=scan.sentences(rows,s);
 const events=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='paper_rule_trace'").get()?
 db.prepare('SELECT revision,body FROM paper_rule_trace WHERE project=? ORDER BY revision DESC LIMIT 30').all(id).map(r=>({revision:r.revision,...JSON.parse(r.body)})):[];
 const cases=[
 ['防御性说明','该结果不能直接推广至所有电池。','defense'],
 ['作者待办','此处待补原始数据。','author'],
 ['提前讨论','无干预时正面温度仍较高。因此灭火剂应具备持续冷却能力。','order'],
 ['重复解释','温度回升。温度回升。','repeat'],
 ['论证转折','然而，初期降温快并不意味着长周期控温好。',''],
 ['必要限定','在相同采样间隔下比较两组数据。','']
 ].map(([label,text,expected])=>{
  const codes=scan.issues([{nodeId:'test',text}],{}).map(x=>x.code);
  return {label,text,pass:expected?codes.length===1&&codes[0]===expected:!codes.length};
 });
 return {count:all.length,issues:all.filter(r=>r.code).map(r=>({quote:r.quote,message:r.message,nodeId:r.nodeId,sectionId:r.sectionId})),events,cases};
}
module.exports={note,record,report};
