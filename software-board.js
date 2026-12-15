'use strict';
const crypto=require('node:crypto');
const statuses=['todo','doing','verify','done','blocked','later'];
const taskId=a=>a.id||'REQ-'+crypto.createHash('sha256').update(a.requestId).digest('hex').slice(0,12);
function fail(message){throw Object.assign(Error(message),{status:400})}
function isSoftware(s){return ['software-board','drama-board'].includes(s?.project?.input?.模板)}
function initial(input){return {version:1,goal:input.目标||'',decisions:[],tasks:[]}}
function board(s){if(!isSoftware(s))fail('此操作仅用于进度看板模板');return s.software||initial(s.project.input)}
function summary(s){const b=board(s),counts=Object.fromEntries(statuses.map(k=>[k,b.tasks.filter(t=>t.status===k).length]));return {counts,total:b.tasks.length,completed:counts.done,percent:b.tasks.length?Math.round(counts.done/b.tasks.length*100):0}}
function text(v,name,max=10000){if(typeof v!=='string'||v.length>max)fail(name+'格式无效');return v.trim()}
const designKinds = ['object', 'attribute', 'rule', 'feature'];
const designFields = ['description', 'initialValue', 'unit', 'minimum', 'maximum', 'trigger',
  'frequency', 'formula', 'transition', 'exception', 'impact', 'rationale'];

function designRecords(s) {
 if (s.project?.input?.模板 !== 'software-board') fail('设计说明仅用于编程模板');
 return board(s).designRecords || [];
}

function saveDesign(s, a, reason, time, actor) {
 const records = designRecords(s);
 const old = a.id ? records.find(record => record.id === a.id) : null;
 if (a.id && !old) fail('设计记录不存在');
 if (!old && records.length >= 1000) fail('单项目最多 1000 条设计记录');
 const record = {...old, id: old?.id || taskId(a).replace('REQ-', 'DES-')};
 for (const key of ['kind', 'status']) if (a[key] !== undefined) record[key] = a[key];
 if (!designKinds.includes(record.kind) || (old && old.kind !== record.kind)) fail('设计记录类型无效');
 if (!['confirmed', 'pending'].includes(record.status)) fail('确认状态无效');
 if (a.title !== undefined) record.title = text(a.title, '名称', 200);
 if (!record.title) fail('请填写名称');
 for (const key of designFields) if (a[key] !== undefined) record[key] = text(a[key], key, 3000);
 if (a.objectId !== undefined) record.objectId = text(a.objectId, '所属对象', 100);
 if (record.kind === 'object' && record.objectId) fail('对象不能归属于其他对象');
 if (record.objectId && !records.some(item => item.id === record.objectId && item.kind === 'object')) fail('所属对象不存在');
 if (record.kind === 'attribute' && !record.objectId) fail('请选择属性所属对象');
 if (a.relatedIds !== undefined) {
  if (!Array.isArray(a.relatedIds) || a.relatedIds.length > 30 ||
      a.relatedIds.some(id => id === record.id || !records.some(item => item.id === id))) fail('关联记录无效');
  record.relatedIds = [...new Set(a.relatedIds)];
 }
 record.updatedAt = time;
 s.software.designRecords = old ? records.map(item => item.id === old.id ? record : item) : [...records, record];
 s.events.unshift({time,text:actor+'更新设计说明：'+record.title+'；'+reason});
 return record;
}

function apply(s,a,actor='AI'){
 const b=board(s);s.software=b;
 const reason=text(a.reason,'修改理由',3000);if(!reason)fail('请记录修改理由');
 const time=new Date().toISOString();
 if(a.action==='design')return saveDesign(s,a,reason,time,actor);
 if(a.action==='settings'){
  b.goal=text(a.goal,'目标');
  if(!Array.isArray(a.decisions)||a.decisions.length>30)fail('关键决定最多30条');
  b.decisions=a.decisions.map(v=>text(v,'关键决定',2000)).filter(Boolean);
  if(a.styleGuide!==undefined)b.styleGuide=text(a.styleGuide,'角色与画风约定');
  s.events.unshift({time,text:actor+'更新目标与决定：'+reason});return;
 }
 if(a.action!=='task')fail('不支持的看板操作');
 let t=a.id?b.tasks.find(t=>t.id===a.id):null;
 if(a.id&&!t)fail('需求不存在于当前项目');
 const before=t?structuredClone(t):null;
 if(!t){if(b.tasks.length>=1000)fail('单项目最多1000条需求');t={id:taskId(a),title:'',request:'',criteria:[],status:'todo',next:'',checks:[],history:[],createdAt:time};b.tasks.push(t)}
 for(const key of ['title','request','next'])if(a[key]!==undefined)t[key]=text(a[key],key,key==='title'?200:10000);
 for(const key of ['episode','shot','stage','prompt'])if(a[key]!==undefined)t[key]=text(a[key],key,key==='prompt'?10000:200);
 if(a.assetIds!==undefined){if(!Array.isArray(a.assetIds)||a.assetIds.length>100||a.assetIds.some(id=>typeof id!=='string'))fail('素材关联格式无效');t.assetIds=[...new Set(a.assetIds)]}
 if(!t.title)fail('请填写需求名称');
 if(a.criteria!==undefined){if(!Array.isArray(a.criteria)||a.criteria.length>30)fail('验收条件最多30条');t.criteria=a.criteria.map(v=>text(v,'验收条件',2000)).filter(Boolean)}
 const definitionChanged=before&&['title','request','criteria','assetIds','prompt','episode','shot','stage'].some(k=>JSON.stringify(before[k])!==JSON.stringify(t[k]));
 if(definitionChanged){t.checks=[];delete t.completion;if(t.status==='done')t.status='verify'}
 if(a.status!==undefined){if(!statuses.includes(a.status))fail('需求状态无效');t.status=a.status}
 if(before?.status==='done'&&a.status&&a.status!=='done'){t.checks=[];delete t.completion}
 if(a.checks!==undefined){
  if(t.status==='done')t.status='verify';
  delete t.completion;
  if(!Array.isArray(a.checks)||a.checks.length>30)fail('验证记录格式无效');
  t.checks=a.checks.map(c=>{if(!Number.isInteger(c.criterion)||c.criterion<0||c.criterion>=t.criteria.length||!['pass','fail','pending'].includes(c.result))fail('验证记录必须对应有效验收条件');const evidence=text(c.evidence,'验证依据');if(c.result==='pass'&&!evidence)fail('通过的验证必须有依据');return {criterion:c.criterion,result:c.result,evidence,time,actor}});
  if(new Set(t.checks.map(c=>c.criterion)).size!==t.checks.length)fail('验收条件不能重复验证');
 }
 const verified=t.criteria.length>0&&t.criteria.every((_,i)=>t.checks.some(c=>c.criterion===i&&c.result==='pass'&&c.evidence));
 // A deliberate reopen wins over retained historical verification.
 if(a.checks!==undefined&&!['todo','doing','blocked','later'].includes(a.status)&&verified){t.status='done';t.completion={mode:'verified',actor,time}}
 if(a.status==='done'&&actor==='用户')t.completion={mode:'manual',actor,time};
 if(t.status==='done'&&!verified&&t.completion?.mode!=='manual')fail('尚未完成全部验收条件的验证，不能标为已完成；用户可在网页手动完成');
 t.updatedAt=time;t.history.push({time,actor,reason,before:before?{...before,history:undefined}:null,after:{...structuredClone(t),history:undefined}});
 s.events.unshift({time,text:actor+'更新需求 '+t.id+'：'+t.title+'；'+reason});
 return t;
}
function write(store,a,actor='AI'){
 if(!Number.isSafeInteger(a.baseRevision)||a.baseRevision<1||typeof a.requestId!=='string'||a.requestId.length<8||a.requestId.length>120)fail('版本或请求编号无效');
 const result=store.mutate(a.projectId,a.baseRevision,a.requestId,{tool:'software-board',actor,...a},s=>{if(a.assetIds!==undefined){const known=new Set(store.assets(a.projectId).map(x=>x.id));if(!Array.isArray(a.assetIds)||a.assetIds.some(id=>!known.has(id)))fail('素材不属于当前项目')}return apply(s,a,actor)});
 const snapshot=JSON.parse(store.db.prepare('SELECT body FROM revisions WHERE project_id=? AND revision=?').get(a.projectId,result.revision).body);
 const t=a.action==='task'?board(snapshot).tasks.find(t=>t.id===taskId(a)):null;
 if(a.action==='design')return {projectId:a.projectId,revision:result.revision,id:a.id||taskId(a).replace('REQ-', 'DES-'),message:'设计记录已保存'};
 return {projectId:a.projectId,revision:result.revision,...(t?{id:t.id,status:t.status}:{}),message:'进度已保存'};
}
function read(store,id,taskId){const row=store.get(id);if(!row)fail('项目不存在');const b=board(row.state);if(taskId){const t=b.tasks.find(t=>t.id===taskId);if(!t)fail('需求不存在');const {history,...task}=t;return {projectId:id,revision:row.revision,task}}return {projectId:id,revision:row.revision,...summary(row.state),message:'编程项目默认只返回进度计数。仅在任务需要时按需求编号读取；不加载全项目上下文。'}}
function search(store,id,query){query=text(query,'检索词',200);if(!query)fail('请提供检索词');const row=store.get(id);if(!row)fail('项目不存在');const matches=board(row.state).tasks.filter(t=>(t.title+' '+t.request+' '+t.id).toLocaleLowerCase().includes(query.toLocaleLowerCase()));return {projectId:id,revision:row.revision,total:matches.length,tasks:matches.slice(0,20).map(({id,title,status})=>({id,title,status})),truncated:matches.length>20}}
module.exports={designRecords,isSoftware,initial,board,summary,apply,write,read,search};
