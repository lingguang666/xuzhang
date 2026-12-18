'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const memory=new Map(),ctx={URL,state:{project:{id:'one'},blueprint:{nodes:[{id:'intro'},{id:'methods'}]}},location:{href:'http://localhost/?project=one'},localStorage:{getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)},history:{replaceState(_a,_b,u){ctx.location.href=u}},activeBlueprint:'methods'};
vm.createContext(ctx);vm.runInContext(read('blueprint.js').split('function rememberChapter()')[1].split('const bpFields=')[0].replace(/^/,'function rememberChapter()'),ctx);
ctx.rememberChapter();ctx.activeBlueprint='intro';assert.equal(ctx.restoreChapter(),'methods');
ctx.state.project.id='two';ctx.location.href='http://localhost/?project=two';assert.equal(ctx.restoreChapter(),'intro');ctx.state.project.id='one';ctx.location.href='http://localhost/?project=one';assert.equal(ctx.restoreChapter(),'methods');
ctx.location.href='http://localhost/?project=one&chapter=intro';assert.equal(ctx.restoreChapter(),'intro');ctx.location.href='http://localhost/?project=one&chapter=missing';assert.equal(ctx.restoreChapter(),'intro');
ctx.state.blueprint.nodes[0].mergedInto='methods';assert.equal(ctx.restoreChapter(),'methods');
const dir=fs.mkdtempSync(path.join(process.env.TEMP,'annotation-locations-')),store=require('../store').openStore(dir),id='p-0123456789abcdef',MW=require('../methods-workspace'),CC=require('../chapter-checks');
store.addProject({id,name:'fixture',input:{workflowMode:'flexible',目标:'test',内容:[{名称:'材料与方法'}]}});
assert.equal(store.get(id).state.project.input.workflowMode,'flexible');
store.mutate(id,store.get(id).revision,'setup-locations',{},s=>{const n=s.blueprint.nodes[0],d=MW.read(s,n,'argument');d.notes='材料来源位置。参数需要核对。';MW.save(s,n,'argument',d,MW.base(s,n,'argument'));const item=CC.packet(s,n).items[0];assert(item);s.comments=[{id:'N-material',author:'我',text:'参数需要查证',quote:'参数需要核对',segments:[],workflowNode:n.id,workflowStage:'argument',workflowTarget:{location:{kind:'methods',stage:'argument',field:'notes'}}},{id:'N-check',text:'检查此项',quote:item.text,segments:[],workflowNode:n.id,workflowStage:'argument',workflowTarget:{location:{kind:'check',itemId:item.id,field:'text'}}}];});
const feed=require('../comment-feed').createReader(store);let r=feed.read({projectId:id,ids:['N-material','N-check'],context:'paragraph'});assert.equal(r.contexts.length,2);assert(r.contexts.some(x=>x.text.includes('材料来源位置')));assert(r.items.every(x=>!x.contextNeedsRelocation));
store.mutate(id,store.get(id).revision,'change-location',{},s=>{const n=s.blueprint.nodes[0],d=MW.read(s,n,'argument');d.notes='来源改变';MW.save(s,n,'argument',d,MW.base(s,n,'argument'))});
r=feed.read({projectId:id,ids:['N-material'],context:'paragraph'});assert(r.items[0].contextNeedsRelocation);assert.equal(r.contexts.length,0);store.close();
console.log('PASS chapter refresh/url/project isolation/merged fallback; workflow persisted; annotation context uses actual field/check, stale quote needs relocation');

const M=require('../methods-workspace'),I=require('../intro-manuscript');for(const title of ['材料与方法','引言']){const n={id:'N',title,part:title,logic:'已有材料',comments:[]},s={project:{input:{workflowMode:'flexible'}},blueprint:{nodes:[n],drafts:{}},paperWorkflow:{nodes:{N:{}},history:[]}};if(title==='引言'){const d=I.read(s,n);d.draft='按本次任务写作';I.save(s,n,d,I.base(s,n));assert.equal(I.read(s,n).draft,d.draft)}else{const d=M.read(s,n,'manuscript');d.draft='按本次任务写作';M.save(s,n,'manuscript',d,M.base(s,n,'manuscript'));assert.equal(M.read(s,n,'manuscript').draft,d.draft)}}
console.log('PASS flexible mode permits direct writing while guided regression remains covered');
