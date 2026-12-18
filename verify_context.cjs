'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openStore}=require('./store'),ctx=require('./context-packet');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'xuzhang-context-')),store=openStore(root);
try{
 const id='p-1212121212121212',other='p-3434343434343434';for(const pid of [id,other])store.addProject({id:pid,name:pid,input:{项目名称:pid,目标:'当前目标',内容:[{名称:'引言',草稿:'测试正文'},{名称:'方法',草稿:'实验条件'}]}});
 store.mutate(id,1,'fixture-context',{test:true},s=>{s.knowledge=[{id:'old',title:'旧决定',body:'废弃内容不进入上下文',kind:'决定',lifecycle:'superseded'},{id:'new',title:'新决定',body:'保留当前决定',kind:'决定',lifecycle:'active'},{id:'memo',kind:'备忘',title:'投稿说明',body:'投稿时补充数据声明'},{id:'candidate',kind:'决定',title:'尚未采用',body:'不要遗漏',lifecycle:'candidate'}];s.discussions=[{id:'T-old',title:'旧讨论',operations:[{secret:'不应默认输出'}],summary:'历史长篇',openQuestions:['旧问题'],nextSteps:[]},{id:'T-new',title:'当前讨论',summary:'尚未写入蓝图的重要讨论成果',operations:[],openQuestions:['还没解决'],nextSteps:['查找证据']}];s.discussionReviews=[{discussionId:'T-old',action:'needs_changes',note:'是二氧化碳论文，不是水合物',revision:2}];s.comments=[{id:'C',text:'未完成意见',status:'todo',segments:[]}];s.claimLinks={};});
 const before=JSON.stringify(store.get(id)),v=ctx.build(store,id,{detail:true});assert.equal(JSON.stringify(store.get(id)),before);assert.ok(!JSON.stringify(v.packet).includes('废弃内容'));assert.ok(!JSON.stringify(v.packet).includes('历史长篇'));assert.equal(v.packet.pendingReviews[0].note,'是二氧化碳论文，不是水合物');assert.equal(v.packet.claimLinks,undefined);assert.equal(v.packet.discussionReviews,undefined);assert.deepEqual(v.packet.latestDiscussion.openQuestions,['还没解决']);assert.equal(v.packet.latestDiscussion.summary,'尚未写入蓝图的重要讨论成果');
 let seq=0;const update=a=>{const r=store.get(id);return store.mutate(id,r.revision,'context-rule-'+ ++seq,a,s=>ctx.update(s,a))};
 update({key:'knowledge:memo',mode:'sleep',keywords:['投稿'],nodeIds:[],reason:'投稿阶段再用'});
 assert.ok(!ctx.build(store,id,{detail:true}).packet.knowledge.some(k=>k.id==='memo'));assert.ok(ctx.build(store,id,{detail:true,task:'准备投稿材料'}).packet.knowledge.some(k=>k.id==='memo'));assert.ok(!ctx.build(store,id,{detail:true}).packet.knowledge.some(k=>k.id==='memo'),'activation must be per request');
 assert.throws(()=>update({key:'knowledge:memo',mode:'sleep',reason:'无条件'}),/至少/);
 assert.throws(()=>update({key:'knowledge:old',mode:'always',reason:'错误重新启用'}),/失效/);
 assert.throws(()=>ctx.update(store.get(id).state,{key:'review:T-old',mode:'archive',reason:'AI猜测'},'Codex'),/只能由用户/);
 update({key:'review:T-old',mode:'archive',reason:'原文已修正，本条纠正已处理'});assert.equal(ctx.build(store,id,{detail:true}).packet.pendingReviews,undefined);assert.equal(store.get(id).state.discussionReviews[0].action,'needs_changes','context rule does not accept work');
 const r=store.get(id);store.mutate(id,r.revision,'new-review',{test:2},s=>{s.discussionReviews.push({discussionId:'T-old',action:'needs_changes',note:'还有新的问题',revision:r.revision+1})});assert.equal(ctx.build(store,id,{detail:true}).packet.pendingReviews[0].note,'还有新的问题','new correction invalidates archive');
 const r2=store.get(id);store.mutate(id,r2.revision,'accept-review',{test:3},s=>s.discussionReviews.push({discussionId:'T-old',action:'accepted',note:'确认落实'}));assert.equal(ctx.build(store,id,{detail:true}).packet.pendingReviews,undefined);
 update({key:'knowledge:memo',mode:'sleep',nodeIds:['I-1'],reason:'方法章节才用'});assert.ok(ctx.build(store,id,{detail:true,nodeIds:['I-1']}).packet.knowledge.some(k=>k.id==='memo'));assert.ok(!ctx.build(store,id,{detail:true,nodeIds:['I-0']}).packet.knowledge.some(k=>k.id==='memo'));
 const focus=ctx.build(store,id,{detail:true,nodeIds:['I-1']});assert.equal(focus.packet.nodes.length,1);assert.equal(focus.packet.pendingComments.length,1);assert.ok(focus.packet.knowledge.some(k=>k.id==='candidate'));
 assert.throws(()=>ctx.read(store,other,'knowledge:memo'),/不存在/);assert.equal(ctx.read(store,id,'knowledge:old').obsolete,true);
 const memoRevision=store.get(id).revision;store.mutate(id,memoRevision,'changed-memo',{test:4},s=>{s.knowledge.find(k=>k.id==='memo').body='新信息需重新判断';});assert.ok(ctx.build(store,id,{detail:true}).packet.knowledge.some(k=>k.id==='memo'));
 const latest=store.get(id);latest.state.contextRules={};assert.throws(()=>store.save({id,baseRevision:latest.revision,requestId:'bypass',state:latest.state}),/专用/);
 assert.throws(()=>store.mutate(id,1,'stale',{},s=>ctx.update(s,{key:'knowledge:memo',mode:'auto',reason:'过时'})),/冲突/);
 assert.equal(store.db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');console.log('PASS context: compact packet, pending correction, acceptance, supersession, task/section activation, no persistent wake, invalidation, read-only preview, isolation, conflict and bypass protection');
}finally{store.close()}
