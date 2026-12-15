'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
const {openStore}=require('../store'), presets=require('../paper-presets'), features=require('../template-features');
const learning=require('../comment-learning'), service=require('../comment-learning-service'), sourceFor=require('../relations').sourceFor;

async function verify(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'xuzhang-learning-'));
  process.env.XUZHANG_WIKI_ROOT=path.join(root,'wiki');
  const store=openStore(root,{skipLegacyImport:true}), client=new Client({name:'manual-skill-upgrade',version:'1'});
  const cases=[], text='先说明比较对象，再引出证据。', paragraph='这句话过于笼统。下一句提供实验条件。';
  const call=async(name,args,expectedError)=>{
    const result=await client.callTool({name,arguments:args});
    const value=JSON.parse(result.content[0].text);
    if(expectedError){assert(result.isError,JSON.stringify(value));assert.match(value.error,expectedError);}
    else assert(!result.isError,JSON.stringify(value));
    return value;
  };
  const change=(id,why,fn)=>store.mutate(id,store.get(id).revision,crypto.randomUUID(),{why},fn);
  try{
    for(const [i,p] of presets.presets.entries()){
      const id='p-'+(320+i).toString(16).padStart(16,'0');
      store.addProject({id,name:p.name,root,input:{...presets.template(p.id),内容:[{名称:'首章',草稿:paragraph}]}});
      const s=store.get(id).state,src=sourceFor(store,s),block=src.paragraphs.find(p=>p.text===paragraph).id;
      const note=(cid,body)=>({id:cid,text:body,quote:'这句话',status:'todo',author:'我',workflowNode:'I-0',segments:[{block,start:0,end:3}]});
      change(id,'添加意见',s=>{s.comments.push(note('C','这里需要记录。先交代比较内容。'),note('D','记录一下温度，再补充数据。'),note('N','这里不需要记录。'));});
      assert(features.supports(s,'comment-learning'));
      assert.equal(learning.status(store,id).phase,'ready');
      assert.equal(learning.status(store,id).markedCount,1);
      assert.equal(learning.history(store,id).versions.length,0);
      assert.equal(learning.status(store,id).batch,null);
      cases.push({id,p,block,note});
    }
    await client.connect(new StdioClientTransport({command:process.execPath,args:[path.join(process.env.XUZHANG_TEST_APP||path.resolve(__dirname,'..'),'mcp-server.js')],
      env:{...process.env,XUZHANG_DATA_ROOT:root,XUZHANG_CATALOG_ROOT:root},stderr:'pipe'}));
    for(const {id,p,note} of cases){
      await call('select_project',{projectId:id});await call('read_template_capabilities',{view:'interfaces',groups:['learning']});
      const generic=await call('read_project',{projectId:id});
      const status=()=>call('read_skill_learning',{projectId:id});
      assert.equal((await status()).engine,'WikiSkill');
      const req={projectId:id,requestId:'record-this-'+id,text:'本项目所有比较先交代对象。'};
      const saved=await call('record_skill_feedback',req);
      assert.deepEqual(await call('record_skill_feedback',req),saved);
      await call('record_skill_feedback',{...req,text:'不同内容'},/编号/);
      const template=(await status()).template,skill=template.defaultSkill;
      assert(generic.wikiSkills.some(entry=>entry.skill===skill&&entry.scope===template.family));
      const incoming={projectId:id,name:'导师反馈',topic:'source-notes',feedback:[{source:'Word #4',text:'把处理过程和验收结果写清楚。'}]};
      const imported=await call('import_skill_feedback',incoming);
      assert.equal(imported.skill,skill);assert.equal(imported.family,presets.workspaceFamily(store.get(id).state));
      assert.deepEqual(await call('import_skill_feedback',incoming),imported);
      await call('import_skill_feedback',{...incoming,feedback:[{source:'Word #4',text:'另一条'}]},/其他内容/);
      assert.equal((await call('read_skill_learning',{projectId:id,view:'raw',topic:imported.topic})).items[0].text,incoming.feedback[0].text);
      assert.equal((await status()).studies.length,0);
      const opts={projectId:id,caseIds:['C',saved.caseId]};
      const study=await call('start_skill_upgrade',opts);
      assert.equal((await call('start_skill_upgrade',opts)).batch,study.batch);
      const base={projectId:id,batch:study.batch};
      const step=(a,error)=>call('complete_skill_learning',{...base,...a},error);
      const read=part=>call('read_skill_learning',{...base,view:'study',part});
      const feedback=await read('feedback');
      assert.equal(feedback.items.length,2);assert(feedback.items.some(f=>f.source==='C'));
      await step({action:'learn',request:study.request,patterns:[{name:'无来源',content:'无',sources:['假的']} ]},/Cite/);
      const proposal=await step({action:'learn',request:study.request,patterns:[{name:'比较对象',content:text,sources:[feedback.items[0].id]}]});
      assert.equal(proposal.phase,'proposer');assert((await read('patterns')).patterns['比较对象']);
      change(id,'升级时新增批注',s=>s.comments.push(note('E','记录一下，后续用同一名称。')));
      const markdown='# 测试技能\n'+p.id+' '+text;
      let evaluation=await step({action:'propose',request:proposal.request,markdown,reason:'讨论具体写法'});
      assert.equal(evaluation.phase,'validation');assert((await read('candidate')).diff.includes(p.id));
      const accepted=await step({action:'finish',reason:'同一输入的真实对照',pairs:[{case_id:'示例',before:'图1表明。',after:'图1比较两种工况。',verdict:'better',regressions:[]}]});
      assert(accepted.accepted);
      const readback=await call('read_skill_learning',{projectId:id,view:'skill',skill});
      assert.equal(readback.markdown,markdown);
      assert.equal(readback.scope,template.family);
      const peerId='p-'+(parseInt(id.slice(2),16)+4000).toString(16).padStart(16,'0');
      store.addProject({id:peerId,name:'同模板新项目',root,input:presets.template(p.id)});
      await call('select_project',{projectId:peerId});await call('read_template_capabilities',{view:'interfaces',groups:['learning']});
      const peer=await call('read_skill_learning',{projectId:peerId,view:'skill'});
      assert.equal(peer.markdown,markdown);assert.equal(peer.skill,skill);
      if(['general','presentation'].includes(template.family)){
        const review=await call('read_final_review',{projectId:peerId,includeSkill:true});
        assert.equal(review.skill,markdown);
        assert((await call('read_final_review',{projectId:peerId,includeSkill:true,knownVersion:review.readVersion})).unchanged);
      }
      assert.deepEqual((await call('read_skill_learning',{projectId:peerId})).topics,[]);
      await call('select_project',{projectId:id});await call('read_template_capabilities',{view:'interfaces',groups:['learning']});
      const remembered=await call('start_skill_upgrade',{projectId:id,topic:imported.topic});
      assert.equal(remembered.skill,skill);assert.equal(remembered.scope,template.family);
      if(template.family!=='paper')await call('start_skill_upgrade',{projectId:id,topic:imported.topic,skill:'manuscript-final-review'},/不属于/);
      assert((await status()).studies.some(h=>h.batch===study.batch&&h.finished));
      const src=await call('start_skill_upgrade',{projectId:id,caseIds:['E'],skill:'project'});
      change(id,'本轮批注发生变化',s=>{s.overrides.E={text:'记录一下。调整规则。'};});
      await call('complete_skill_learning',{projectId:id,batch:src.batch,action:'finish',reason:'旧批次',pairs:[]},/修订/);
      assert(!(await call('read_comments',{mode:'list',projectId:id})).skillLearning);
    }
    const general=cases.find(c=>c.p.id==='writing-general');
    await call('select_project',{projectId:general.id});await call('read_template_capabilities',{view:'interfaces',groups:['learning']});
    change(general.id,'切到汇报视图',s=>{s.workspaceFormat='presentation';});
    const oldBatch=await call('start_skill_upgrade',{projectId:general.id,topic:'source-notes'});
    assert.equal(oldBatch.scope,'general');assert.equal(oldBatch.skill,'general-writing');
    const oldNote=await call('start_skill_upgrade',{projectId:general.id,caseIds:['C']});
    assert.equal(oldNote.scope,'general');
    const newNote=await call('record_skill_feedback',{projectId:general.id,requestId:'ppt-format-feedback',text:'讲稿写明比较对象'});
    const mixed={projectId:general.id,caseIds:['C',newNote.caseId]};
    await call('start_skill_upgrade',mixed,/不同模板/);
    const specified=await call('start_skill_upgrade',{...mixed,targetTemplateId:'presentation'});
    assert.equal(specified.scope,'presentation');
    const freshId='p-fedcba9876543210';
    store.addProject({id:freshId,name:'全新论文',root,input:presets.template('paper-research')});
    await call('select_project',{projectId:freshId});await call('read_template_capabilities',{view:'interfaces',groups:['learning']});
    const shared=await call('read_skill_learning',{projectId:freshId,view:'skill',skill:'argument-to-manuscript'});
    assert(shared.version>=1);assert.equal(shared.scope,'paper');assert(shared.markdown.includes(text));
    const packet=await call('read_chapter_workflow',{projectId:freshId,nodeId:'I-0',trigger:'compose'});
    assert(packet.wikiSkills.some(h=>h.sha256&&h.version===shared.version));
    assert.equal((await call('read_skill_learning',{projectId:freshId})).studies.length,0);
    // Collect a writing-related external note in a paper project; only the
    // adopted method crosses over to a general-writing project.
    const generalTarget='writing-general';
    const importedNote={name:'外部反馈',topic:'external-note',targetTemplateId:generalTarget,
      feedback:[{source:'评阅表 #8',text:'章节开头写清本节所用材料。'}]};
    const importing={projectId:freshId,...importedNote};
    const keep=await call('import_skill_feedback',importing);
    assert.equal(keep.family,'general');
    const open=await call('start_skill_upgrade',{projectId:freshId,topic:keep.topic});
    const args={projectId:freshId,batch:open.batch};
    const feedback=await call('read_skill_learning',{...args,view:'study',part:'feedback'});
    const proposal=await call('complete_skill_learning',{...args,action:'learn',request:open.request,
      patterns:[{name:'章节与材料',content:'标出本节所依据的材料。',sources:[feedback.items[0].id]}]});
    const baselineSkill=await call('read_skill_learning',{projectId:freshId,view:'skill',targetTemplateId:generalTarget});
    const candidate=baselineSkill.markdown+'\n列明本节所依据的材料。';
    await call('complete_skill_learning',{...args,action:'propose',request:proposal.request,markdown:candidate,reason:'保留原方法并补入材料出处'});
    assert((await call('read_skill_learning',{...args,view:'study',part:'candidate'})).diff.includes('列明本节'));
    const adopted=await call('complete_skill_learning',{...args,action:'finish',reason:'同一段落说明了证据来源',
      pairs:[{case_id:'样段',before:'本节说明进度。',after:'本节根据试验记录说明进度。',verdict:'better',regressions:[]}]});
    assert(adopted.accepted);
    assert.deepEqual(await call('read_skill_learning',{projectId:freshId,view:'skill',skill:'argument-to-manuscript'}),shared);
    const generalPeer='p-9999999999999901';
    store.addProject({id:generalPeer,name:'通用模板独立回读',root,input:presets.template(generalTarget)});
    await call('select_project',{projectId:generalPeer});await call('read_template_capabilities',{view:'interfaces',groups:['learning']});
    const effectiveReview=await call('read_final_review',{projectId:generalPeer,includeSkill:true});
    assert.equal(effectiveReview.skill,candidate);
    assert.deepEqual((await call('read_skill_learning',{projectId:generalPeer})).topics,[]);
    await call('import_skill_feedback',{projectId:generalPeer,...importedNote});
    const copy=await call('start_skill_upgrade',{projectId:generalPeer,topic:keep.topic});
    assert.notEqual(copy.batch,open.batch);
    const {id,block}=cases[0];
    const baseline=store.get(id).state;
    const source=sourceFor(store,baseline);
    const caseNote=(key,body)=>({id:key,text:body,quote:'这句话',author:'我',status:'todo',workflowNode:'I-0',segments:[{block,start:0,end:3}]});
    change(id,'区分作者要求与 AI 回复',s=>s.comments.push(
      {...caseNote('user-reply','补充图注。'),replies:[{text:'这里需要记录。'}]},
      {...caseNote('model-reply','补充图注。'),replies:[{text:'Codex：记录一下。'}]},
      caseNote('measure','这里需要记录温度。'),
      caseNote('quoted','请把“记录一下”改为“记录”。')));
    const waiting=learning.cases(store,id,{history:true}).items;
    assert.equal(waiting.find(c=>c.id==='user-reply').marked,true);
    for(const k of ['model-reply','measure','quoted'])assert.equal(waiting.find(c=>c.id===k).marked,false);
    assert(source.paragraphs.some(p=>p.id===block));
    change(id,'已改原选句',s=>{s.manuscript||={};s.manuscript.edits||={};s.manuscript.edits[block]={text:'换成比较对象。下一句提供实验条件。'};});
    change(id,'手工移出批注栏',s=>{s.overrides.C={...s.overrides.C,deletedAt:new Date().toISOString()};});
    const changed=learning.cases(store,id,{history:true}).items.find(c=>c.id==='C');
    assert.equal(changed.status,'removed');assert.equal(changed.quote,'这句话');
    assert.equal(changed.result.text,'换成比较对象');assert.equal(changed.originalLocation.paragraphs[0].id,block);

    assert.equal(learning.activeRules(store,id).length,0);
    const old=cases[1];
    change(old.id,'静默修稿',s=>{s.comments.push(old.note('LEGACY','记录一下，案例随项目。'));});
    store.db.prepare('DELETE FROM skill_learning_cases WHERE project_id=? AND comment_id=?').run(old.id,'LEGACY');
    assert(learning.inputs(store,old.id).some(c=>c.id==='LEGACY'&&c.marked));
    const fresh=openStore(root,{skipLegacyImport:true});
    try{assert(learning.inputs(fresh,old.id).some(c=>c.id==='LEGACY'));}finally{fresh.close();}
    const future={...presets.get('writing-general'),id:'future-learning-template',workspaceFamily:'future'};
    presets.presets.push(future);
    try{assert(features.supports({paper:{templateId:future.id}},'comment-learning'));}finally{presets.presets.pop();}
    assert(!service.present(store,'list_comments',{projectId:id},{}).skillLearning);
    console.log('PASS all seven templates and custom template capability, WikiSkill journal, feedback sources, candidate diff, adoption, project privacy, new paper inheritance and changed feedback');
  }finally{
    await client.close();store.close();
    if(path.dirname(root)===path.resolve(os.tmpdir())&&path.basename(root).startsWith('xuzhang-learning-'))fs.rmSync(root,{recursive:true,force:true});
  }
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
