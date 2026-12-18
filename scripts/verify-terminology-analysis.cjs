'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const service=require('../terminology-service'),Terms=require('../terminology'),Analysis=require('../terminology-analysis');
async function verify(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'term-analysis-'));
  const store=require('../store').openStore(root,{skipLegacyImport:true}),id='p-1254125412541254';
  try{
    store.addProject({id,name:'语义分析接口测试',input:{目标:'测试',内容:[{名称:'试验'}]}});
    const draft='本试验使用试验箱体。\n\n'+('记录现象。'.repeat(2200))+'\n\n前述装置在本章也称燃烧箱。';
    store.mutate(id,1,'analysis-fixture',{},s=>{s.paperWorkflow={version:1,active:'manuscript',nodes:{'I-0':{methodsManuscript:{draft}}},history:[]};s.terminology={groups:[],manual:['现象'],exceptions:[],confirmed:[{name:'现象'}]};});
    const first=service.read(store.get(id),{maxChars:1600}),items=[...first.items];
    let page=first;
    while(!page.complete){page=service.read(store.get(id),{offset:page.nextOffset,maxChars:1600,expectedVersion:first.sourceVersion});items.push(...page.items);}
    assert.throws(()=>service.read(store.get(id),{expectedVersion:'changed'}),/从第一页/);
    assert.equal(items.map(r=>r.text).join(''),Terms.blocks(store.get(id).state).map(r=>r.text).join(''));
    const args={projectId:id,baseRevision:2,expectedVersion:first.sourceVersion,requestId:'model-request-1'};
    let calls=0;
    const opts={settings:{key:async()=>'fixture',status:()=>({model:'fixture'})},fetch:async(url,request)=>{
      calls++;
      assert.equal(url,'https://api.openai.com/v1/responses');
      const body=JSON.parse(request.body),input=JSON.parse(body.input);
      assert.equal(body.store,false);assert.match(body.instructions,/同一对象/);
      const name=calls===1?'试验箱体':'燃烧箱',block=input.blocks.find(r=>r.text.includes(name));
      if(calls>1)assert(input.previous.some(c=>c.preferred==='试验箱体'));
      const c={preferred:'试验箱体',meaning:'本试验使用的箱体',reason:'前述装置在后文具有别称',names:[{name,scope:'document',evidence:[{blockId:block.blockId,quote:block.text}]}]};
      return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({concepts:[c]})}]}]})};
    }};
    const done=await service.run(store,args,opts);assert.equal(calls,2);assert.equal(done.revision,3);
    assert.deepEqual(done.analysis.concepts[0].names.map(n=>n.name),['试验箱体','燃烧箱']);
    assert.equal((await service.run(store,{...args,baseRevision:3,requestId:'model-cache-read'},opts)).revision,3);
    assert.equal(calls,2);assert.deepEqual(store.get(id).state.terminology.confirmed,[{name:'现象'}]);
    const rows=Terms.blocks(store.get(id).state),b=store.get(id).state.terminology;
    b.groups=[{id:'one',preferred:'试验箱体',terms:['试验箱体'],meaning:'',allowed:{}},{id:'two',preferred:'燃烧箱',terms:['燃烧箱'],meaning:'',allowed:{}}];
    assert(!Analysis.approvable(b,done.analysis.concepts[0]));assert.throws(()=>Analysis.approve(b,done.analysis.concepts[0]),/不同的确认组/);
    assert.throws(()=>service.save(store.get(id).state,{expectedVersion:'old',concepts:[]}),/已变化/);
    await assert.rejects(service.run(store,{...args,baseRevision:3,force:true},{settings:{key:async()=>null}}),/对话/);
    const invalid={...opts,fetch:async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:'{}'}]}]})})};
    await assert.rejects(service.run(store,{...args,baseRevision:3,force:true},invalid),/缺少术语记录/);
    assert.equal(store.get(id).revision,3);assert.equal(rows.find(r=>r.text.includes('前述装置')).text,'前述装置在本章也称燃烧箱。');
    console.log('PASS paged manuscript input, cross-page semantic analysis, author decisions, cache and failed-call rollback');
  }finally{store.close();}
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
