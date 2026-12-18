'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const M=require('../material-records'),Service=require('../material-service');
const state={blueprint:{nodes:[]},materialRecords:{}};
for(let i=0;i<100;i++){const id='m-'+String(i).padStart(8,'0');state.materialRecords[id]={...M.empty(id),title:id};}
state.materialRecords['m-00000000'].relatedIds=['m-00000001'];
state.materialRecords['m-00000000'].sourceVersions={'m-00000001':M.version(state.materialRecords['m-00000001'])};
let gets=0,assets=0;
const service=Service.create({get:()=>{gets++;return {state,revision:7}},assets:()=>{assets++;return []}});
const read=service.read('synthetic');assert.equal(read.records.length,100);assert.equal(gets,1);assert.equal(assets,1);assert.equal(read.revision,7);
assert.deepEqual(read.records[0].staleSources,[]);
state.materialRecords['m-00000001'].description='changed';
assert.deepEqual(service.read('synthetic','m-00000000').staleSources,['m-00000001']);
assert.deepEqual(read.records[0].staleSources,[],'earlier snapshot stays stable');
assert.equal(read.records[1].record.description,'');
assert.throws(()=>service.read('synthetic','missing'),/材料不存在/);
console.log('PASS material snapshot: 100 records, one state read, one asset read, freshness, isolation');

// Exercise both public storage entry points; every rejected transition must roll back.
const store=require('../store').openStore(fs.mkdtempSync(path.join(os.tmpdir(),'architecture-')));
const id='p-1234567890abcdef';let seq=0;
try{
 store.addProject({id,name:'isolated',input:{目标:'test',内容:[{名称:'引言',草稿:'text'}]}});
 for(const mode of ['browser','command']){
  const change=fn=>{const r=store.get(id),requestId='arch-'+ ++seq;if(mode==='command')return store.mutate(id,r.revision,requestId,{},fn);const s=structuredClone(r.state);fn(s);return store.save({id,baseRevision:r.revision,requestId,state:s});};
  for(const bad of [s=>s.project.name='replace',s=>s.comments=null,s=>s.blueprint.nodes.push(s.blueprint.nodes[0])]){
   const before=store.get(id);assert.throws(()=>change(bad));assert.deepEqual(store.get(id),before);
  }
  const before=store.get(id);assert.throws(()=>mode==='browser'?store.save({id,baseRevision:before.revision,requestId:'',state:before.state}):store.mutate(id,before.revision,'',{},()=>{}),/请求无效/);
  change(s=>s.blueprint.goal=mode);assert.equal(store.get(id).state.blueprint.goal,mode);
 }
 const before=store.get(id),copy=structuredClone(before.state);copy.contextRules={x:{mode:'always'}};
 assert.throws(()=>store.save({id,baseRevision:before.revision,requestId:'protected-browser',state:copy}),/专用操作/);
 store.mutate(id,before.revision,'dedicated-command',{},s=>s.contextRules=copy.contextRules);
 assert.deepEqual(store.get(id).state.contextRules,copy.contextRules);
 console.log('PASS shared transition: identity, shape, request validation, rollback, explicit browser/command policy');
}finally{store.close();}

// The complete response interface, not an intermediate projection.
const responseState={project:{name:'fixture',input:{workflowMode:'flexible'}},blueprint:{nodes:[]},chapterCheckRequests:{A:{status:'pending'}}};
let rows=0,bounded=0;
const prepare=require('../workspace-response').create({row:()=>{rows++;return {state:responseState,revision:3}},loadAssets:()=>[],boundedRead:v=>{bounded++;return v}});
const response=prepare('read_project',{projectId:'P'},{revision:3});
assert.equal(rows,1);assert.equal(bounded,1);assert.equal(response.name,'fixture');assert.equal(response.workflowMode,'flexible');assert.equal(response.pendingConversationChecks[0].nodeId,'A');
const first=prepare('read_project_section',{projectId:'P',section:'rules'},{revision:3,content:{text:'a'}});
const unchanged=prepare('read_project_section',{projectId:'P',section:'rules',knownVersion:first.readVersion},{revision:3,content:{text:'a'}});
assert.equal(unchanged.unchanged,true);assert.equal(unchanged.content,undefined);
const changed=prepare('read_project_section',{projectId:'P',section:'rules',knownVersion:first.readVersion},{revision:3,content:{text:'b'}});
assert.equal(changed.unchanged,false);
console.log('PASS response composition: one snapshot, enrichment, conditional scope and complete final response');
