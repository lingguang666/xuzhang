'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const store=require('./store').openStore(fs.mkdtempSync(path.join(os.tmpdir(),'xuzhang-approvals-'))),inbox=require('./approval-inbox'),context=require('./context-packet');
const pid='p-aabb112233445566',other='p-aabb112233445577';let seq=0;
function request(keys,action,note=''){const view=inbox.list(store,pid);return {projectId:pid,baseRevision:view.revision,requestId:'approval-test-'+ ++seq,items:keys.map(key=>{const r=view.items.find(r=>r.key===key);assert.ok(r,key);return {key,fingerprint:r.fingerprint}}),action,note}}
function commit(a){const p=inbox.preview(store,a);return inbox.apply(store,{...a,previewToken:p.token})}
(async()=>{try{
 for(const id of [pid,other])store.addProject({id,name:id,input:{项目名称:id,目标:'目标',内容:[{名称:'引言',草稿:'当前段落'}]}});
 store.mutate(pid,1,'fixture-inbox',{},s=>{s.knowledge=[{id:'old',kind:'决定',title:'旧决定',body:'原内容',lifecycle:'active',targets:[]},...['d1','d2'].map(id=>({id,kind:'决定',title:id,body:'建议内容',lifecycle:'candidate',targets:[],supersedes:'old'}))];s.comments=[{id:'c1',text:'补充条件',status:'review',segments:[{block:'import-0-0',start:0,end:2}],replies:[{text:'Codex：已修改'}]},{id:'c2',text:'核查证据',quote:'当前段落',status:'todo',segments:[]}];s.discussions=[{id:'t1',title:'本次成果',revision:2,operations:[],summary:'讨论结果'}];s.impacts=[{id:'a1',status:'open',target:{kind:'comment',id:'c2'},source:{kind:'blueprint',id:'I-0'},title:'提醒',reason:'变化'}];});
 const before=JSON.stringify(store.get(pid)),a=request(['decision:d1','decision:d2'],'positive');assert.equal(inbox.preview(store,a).count,2);assert.equal(JSON.stringify(store.get(pid)),before);
 assert.throws(()=>inbox.apply(store,a),/先查看/);assert.throws(()=>commit(a),/已被其他决定替代/);assert.equal(JSON.stringify(store.get(pid)),before,'all-or-nothing competing adoption');
 assert.throws(()=>inbox.preview(store,request(['decision:d1','comment:c1'],'positive')),/同类型/);
 assert.throws(()=>inbox.preview(store,request(['comment:c2'],'positive')),/尚不能确认/);
 const rejected=request(['decision:d1'],'reject');const p=inbox.preview(store,rejected);const saved=inbox.apply(store,{...rejected,previewToken:p.token});assert.equal(inbox.apply(store,{...rejected,previewToken:p.token}).revision,saved.revision);assert.equal(store.get(pid).state.knowledge[0].lifecycle,'active');assert.ok(inbox.list(store,pid).items.find(r=>r.key==='decision:d1').hidden);assert.ok(!context.build(store,pid,{detail:true}).packet.knowledge.some(k=>k.id==='d1'));
 commit(request(['decision:d1'],'reactivate'));assert.ok(context.build(store,pid,{detail:true}).packet.knowledge.some(k=>k.id==='d1'));
 commit(request(['comment:c1'],'defer'));assert.ok(!context.build(store,pid,{detail:true}).packet.pendingComments.some(c=>c.id==='c1'));
 let r=store.get(pid);store.mutate(pid,r.revision,'new-reply',{},s=>{s.overrides.c1={replies:[{text:'新反馈'}]}});assert.ok(context.build(store,pid,{detail:true}).packet.pendingComments.some(c=>c.id==='c1'));
 commit(request(['comment:c1'],'needs_changes','还缺温度范围'));assert.equal(store.get(pid).state.overrides.c1.status,'todo');assert.equal(context.build(store,pid,{detail:true}).packet.pendingAuthorRequests[0].note,'还缺温度范围');
 commit(request(['discussion:t1'],'needs_changes','补充比较理由'));assert.equal(store.get(pid).state.discussionReviews.at(-1).action,'needs_changes');
 commit(request(['discussion:t1'],'positive'));assert.equal(store.get(pid).state.discussionReviews.at(-1).action,'accepted');assert.equal(store.get(pid).state.overrides.c1.status,'todo');
 const stale=request(['decision:d2'],'positive');r=store.get(pid);store.mutate(pid,r.revision,'new-change',{},s=>{s.blueprint.goal='新目标'});assert.throws(()=>commit(stale),/新版本/);
 assert.throws(()=>inbox.preview(store,{...request(['decision:d2'],'positive'),projectId:other,baseRevision:1}),/事项已有变化/);
 commit(request(['decision:d2'],'positive'));assert.equal(store.get(pid).state.knowledge.find(k=>k.id==='d2').lifecycle,'active');assert.equal(store.get(pid).state.knowledge[0].lifecycle,'superseded');
 r=store.get(pid);r.state.approvalRules={};assert.throws(()=>store.save({id:pid,baseRevision:r.revision,requestId:'bypass-inbox',state:r.state}),/专用/);
 assert.ok(inbox.list(store,pid).completed.some(r=>r.key==='discussion:t1'));
 const impact=require('./impact-precheck'),group=impact.groups(store,pid)[0];
 await impact.precheck(store,{projectId:pid,groupIds:[group.id],confirmExternal:true},{settings:{key:async()=> 'mock-key'},fetch:async()=>({ok:true,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({recommendation:'needs_changes',reason:'应补充实验温度',quotes:['当前段落'],uncertainty:'模拟结果'})}]}],usage:{input_tokens:20,output_tokens:20}})})});
 commit(request(['impact:'+group.id],'positive'));assert.ok(impact.groups(store,pid).length);assert.equal(impact.summary(store,pid).items[0].note,'应补充实验温度');
 r=store.get(pid);store.mutate(pid,r.revision,'claim-fixture',{},s=>{s.evidence=[{id:'e1',title:'证据',sourceType:'paragraph',sourceId:'import-0-0',sourceText:'当前段落',sourceHash:'hash',quote:'当前段落',locator:'段落',purpose:'支持',targets:[]}];s.claimLinks={'I-0':{id:'I-0',support:['e1'],counter:[],nodes:['I-0'],paragraphs:[],conditions:'条件',boundary:'范围'}};});
 commit(request(['claim:I-0'],'positive'));assert.ok(inbox.list(store,pid).completed.some(r=>r.key==='claim:I-0'));
 r=store.get(pid);store.mutate(pid,r.revision,'changed-source',{},s=>{s.manuscript={edits:{'import-0-0':{text:'来源变化'}}}});assert.throws(()=>inbox.preview(store,request(['claim:I-0'],'positive')),/尚不能确认/);
 assert.equal(store.db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');console.log('PASS approvals: preview, mixed type rejection, atomic rollback, idempotency, project/revision guards, defer/wake, rejection, comment feedback, discussion acceptance and context filtering');
}finally{store.close()}})().catch(e=>{console.error(e);process.exitCode=1});
