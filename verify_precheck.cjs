'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const store=require('./store').openStore(fs.mkdtempSync(path.join(os.tmpdir(),'xuzhang-precheck-'))),ai=require('./impact-precheck');
const pid='p-1111222233334444',other='p-5555666677778888';
(async()=>{try{
 for(const id of [pid,other])store.addProject({id,name:id,input:{项目名称:id,目标:'限定实验条件',内容:[{名称:'引言',草稿:'只讨论限定实验条件下的效果'}]}});
 store.mutate(pid,1,'fixture-ai',{},s=>{s.comments=[{id:'c1',text:'只讨论限定实验条件下的效果',segments:[]}];s.impacts=Array.from({length:12},(_,n)=>({id:'A-'+n,revision:n,source:{kind:'blueprint',id:'I-'+n},target:{kind:'comment',id:'c1'},title:'旧标题',reason:'发生变化',status:'open'}))});
 const g=ai.groups(store,pid)[0];assert.equal(g.count,12);assert.equal(ai.summary(store,pid).items.length,1);assert.equal(ai.groups(store,other).length,0);
 const opts={settings:{key:async()=> 'mock-secret-never-save'},fetch:async(url,a)=>{assert.equal(url,'https://api.openai.com/v1/responses');const b=JSON.parse(a.body);assert.equal(b.model,'gpt-5.6-luna');assert.equal(b.store,false);assert.ok(!b.input.includes('A-11'));return {ok:true,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({recommendation:'consistent',reason:'限定范围一致',quotes:['只讨论限定实验条件下的效果'],uncertainty:'未检查外部实验证据'})}]}],usage:{input_tokens:100,output_tokens:40}})}}};
 await assert.rejects(ai.precheck(store,{projectId:pid,groupIds:[g.id]},opts),/同意/);
 await assert.rejects(ai.precheck(store,{projectId:other,groupIds:[g.id],confirmExternal:true},opts),/不存在/);
 const a={projectId:pid,groupIds:[g.id],confirmExternal:true};const result=await ai.precheck(store,a,opts);assert.equal(result.results[0].cached,false);assert.equal(store.get(pid).state.impacts[0].status,'open');
 const cached=await ai.precheck(store,a,{...opts,fetch:()=>{throw Error('must not call')}});assert.equal(cached.results[0].cached,true);assert.ok(ai.read(store,pid).groups[0].suggestion);
 let seq=0;function resolve(action,note){const r=store.get(pid),group=ai.groups(store,pid)[0],v={projectId:pid,items:[{id:group.id,fingerprint:group.fingerprint,action,note}]};return store.mutate(pid,r.revision,'resolve-'+ ++seq,v,s=>ai.apply(store,s,v))}
 resolve('sleep','稍后检查，内容变化时唤醒');assert.equal(ai.summary(store,pid).pendingGroups,0);assert.equal(ai.summary(store,pid).sleepingGroups,1);
 let r=store.get(pid);store.mutate(pid,r.revision,'new-text',{},s=>{s.comments[0].text='更换后的实验范围';s.manuscript={edits:{'import-0-0':{text:'更换后的实验范围'}}}});assert.equal(ai.summary(store,pid).pendingGroups,1);assert.equal(ai.read(store,pid).groups[0].suggestion,null);
 await assert.rejects(ai.precheck(store,a,{...opts,fetch:async()=>{throw Error('mock-secret-never-save')}}),e=>!e.message.includes('mock-secret'));
 await assert.rejects(ai.precheck(store,a,opts),/上次请求/);
 const ungrounded=await ai.precheck(store,{...a,retryFailed:true},opts);assert.equal(ungrounded.results[0].recommendation,'uncertain');
 resolve('needs_changes','需要补充适用范围');assert.equal(ai.summary(store,pid).items[0].note,'需要补充适用范围');
 r=store.get(pid);assert.throws(()=>ai.apply(store,r.state,{projectId:pid,items:[{id:g.id,fingerprint:g.fingerprint,action:'resolved',note:'旧内容'}]}),/新变化/);
 resolve('resolved','已核对修改后的范围');assert.equal(ai.groups(store,pid).length,0);assert.equal(store.get(pid).state.impactTriageHistory.length,3);assert.equal(store.get(pid).state.impacts.length,12);
 assert.ok(!JSON.stringify(ai.read(store,pid)).includes('mock-secret'));console.log('PASS precheck: grouping, explicit consent, model routing, cache, isolation, no auto acceptance, sleep/wake, stale protection, failure retry, quote validation and history');
 }finally{store.close()}})().catch(e=>{console.error(e);process.exitCode=1});
