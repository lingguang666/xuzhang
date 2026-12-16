// Reuse the same history and feedback controls inside Rules and in standalone tools.
const renderLearningRecords=(()=>{
  const labels={project:'项目工作方法','argument-refinement':'论证打磨','argument-to-manuscript':'论证到成稿','manuscript-final-review':'成稿检查'};
  const read=(id,query='')=>api('/api/comment-learning?project='+encodeURIComponent(id)+query);
  let viewSequence=0, pageSequence=0;
  function importForm(targets, current, inline) {
    const options=targets.map(t=>'<option value="'+esc(t.templateId)+'"'+(t.family===current.family?' selected':'')+'>'+esc(t.label)+'</option>').join('');
    const fields='<label>批次名称<input id="learning-title" maxlength="160"></label>'+
      '<label>原始出处<input id="learning-source" placeholder="例如：反馈稿第 3 页"></label>'+
      '<label>目标模板<select id="learning-template">'+options+'</select></label>'+
      '<label>目标技能<select id="learning-skill"></select></label>'+
      '<label>批注原话<textarea id="learning-text" rows="5" placeholder="多条批注可用单独一行 --- 分开"></textarea></label>'+
      btn('保存为原始反馈','learning-import');
    return '<details><summary>导入批注</summary>'+(inline?'<form id="learning-import-form">'+fields+'<button type="reset">清空</button></form>':fields)+'</details>';
  }
  function caseRow(c){
    const place=c.originalLocation, tag=place.chapter||place.nodeId||place.paragraphs?.[0]?.id||'项目';
    const where=[tag,place.sectionId||place.label].filter(Boolean).join(' · ');
    const status=c.accepted?(c.needsVerification?'已满意 · 改文位置待核对':'已满意 · 删除时留存'):c.needsVerification?'已留存 · 改文待核对':c.status==='note'?'对话记录':c.status==='removed'?'已移出批注栏':statusName(c.status);
    const result=c.accepted?(c.needsVerification?'邻近原文（位置待核对）':c.accepted.text?'满意时的原文':'满意时原句已删除'):c.result==null?'':c.result.approximate?'邻近原文（大致位置）':c.result.text===''?'原选区已删除':'改稿中的选区';
    const excerpt=c.quote?'<p><strong>原选句</strong> '+esc(c.quote)+'</p>':'';
    const extra=c.recordedInChat?.text;
    return '<details class="card"><summary>'+esc([c.marked?'明确记录':'',where,(c.feedback||c.quote).slice(0,52)].filter(Boolean).join(' · '))+'</summary>'+
      '<p>'+esc(status)+' · 稿件第 '+c.revision+' 版</p>'+excerpt+'<p>'+esc(c.feedback)+'</p>'+
      (extra&&extra!==c.feedback?'<p><strong>对话补充</strong> '+esc(extra)+'</p>':'')+
      (c.aiEdit&&!c.accepted?'<p><strong>AI 第 '+c.aiEdit.revision+' 版改文</strong> '+esc(c.aiEdit.text||'删除原句')+'</p>':'')+(result?'<p><strong>'+esc(result)+'</strong> '+esc(c.accepted?.text??c.result?.text??'')+'</p>':'')+'</details>';
  }
  async function records(host,id,offset=0,round){
    const target=host.querySelector('#learning-cases'), seq=++pageSequence;
    if(!target)return;
    const r=await read(id,'&view=cases&history=1&offset='+offset+(round?'&round='+round:''));
    if(id!==currentId()||!target.isConnected||seq!==pageSequence)return;
    if(!offset)target.replaceChildren();
    target.querySelector('[data-action="learning-more"]')?.remove();
    target.insertAdjacentHTML('beforeend',r.items.map(caseRow).join('')||'<p>暂无记录。</p>');
    if(r.nextOffset!==null)target.insertAdjacentHTML('beforeend',btn('更多记录','learning-more','data-offset="'+r.nextOffset+'" data-round="'+(round||'')+'"'));
  }
  async function open(host=$('#modal')){
    const id=currentId(),inline=host.matches('[data-learning-pane]'),seq=++viewSequence;
    const h=await read(id,'&view=history');
    if(id!==currentId()||seq!==viewSequence||!host.isConnected)return;
    if(!h.template||!Array.isArray(h.targets))throw Error('请保存网页编辑后，使用页顶“重启工作站”加载全模板批注学习。');
    const version=h.versions.at(-1)?.version||0;
    const template=h.template;
    const targets=h.targets.some(t=>t.family===template.family)?h.targets:[{...template,templateId:''},...h.targets];
    const names={...labels,...Object.fromEntries(Object.entries(h.skills||{})),...Object.fromEntries(template.skills.map(s=>[s.id,s.label]))};
    const options=[...new Set([0,...h.versions.map(v=>v.version)])].filter(v=>v<version);
    host.innerHTML='<h2>批注学习记录</h2><p>标记“记录一下”的批注会保留在这里。需要时可在对话中发起“升级技能”。</p><p>当前模板 · '+esc(template.label)+' · '+esc(template.skills.map(s=>s.label).join('、'))+'</p>'+(version?'<h3>历史项目规则 · 第 '+version+' 版</h3>':'')+''+
      (h.rules.map(r=>'<p><strong>'+esc(labels[r.skill]||r.skill)+'</strong> '+esc(r.nodeId?'['+r.nodeId+'] ':'')+esc(r.text)+'</p>').join('')||'')+
      (options.length?'<details><summary>恢复历史技能</summary><label>恢复到 <select id="learning-restore-version">'+options.map(v=>'<option value="'+v+'">第 '+v+' 版</option>').join('')+'</select></label>'+btn('采用所选版本','learning-restore','data-version="'+version+'"')+'</details>':'')+
      '<h3>WikiSkill 原始反馈</h3>'+importForm(targets,template,inline)+((h.topics||[]).map(t=>btn(esc(t.name+' · '+(names[t.skill]||t.skill)+' · '+t.count+' 条'),'learning-topic','data-topic="'+esc(t.topic)+'"')).join('')||'<p>可在对话中选取本项目批注。</p>')+
      (h.adopted||[]).map(v=>'<p>'+esc(names[v.skill]||v.skill)+' · '+(v.scope.startsWith('project-')?'本项目':template.label+'模板共用')+' · 第 '+v.version+' 版</p>').join('')+
      (h.studies||[]).map(v=>'<p>'+esc(v.subject)+' · '+esc(names[v.skill]||v.skill)+' · '+(v.finished?'已结束':'讨论中')+'</p>').join('')+
      '<h3>案例与位置</h3>'+btn('全部记录','learning-records')+
      h.versions.filter(x=>x.caseCount).map(v=>btn('第 '+v.round+' 轮 · '+v.caseCount+' 条','learning-records','data-round="'+v.round+'"')).join('')+
      '<div id="learning-cases"></div>'+(inline?'':btn('关闭','close'));
    const destination=host.querySelector('#learning-template');
    function showSkills(){
      const target=targets.find(t=>t.templateId===destination.value);
      host.querySelector('#learning-skill').replaceChildren(...target.skills.map(s=>new Option(s.label,s.id)));
    }
    destination.addEventListener('change',showSkills);
    showSkills();
    if(inline){
      const form=host.querySelector('#learning-import-form');
      form.onsubmit=e=>{e.preventDefault();form.querySelector('[data-action=learning-import]').click()};
      form.onreset=()=>{delete form.dataset.unsaved;queueMicrotask(showSkills)};
    }else if(!host.open)host.showModal();
    await records(host,id);
  }
  document.addEventListener('click',async e=>{
    const b=e.target.closest('[data-action]'),action=b?.dataset.action;
    if(!action?.startsWith('learning-'))return;
    if(action==='learning-open'&&b.closest('.rule-center-page'))return;
    const id=currentId(),host=b.closest('[data-learning-pane]')||$('#modal');
    const local=selector=>host.querySelector(selector);
    async function refresh(){
      if(id!==currentId()||!host.isConnected||!b.isConnected)return;
      host.dispatchEvent(new Event('learning-updated'));
      await open(host);
    }
    try{
      if(action==='learning-open')await open(host);
      if(action==='learning-import'){
        const name=local('#learning-title').value.trim(),source=local('#learning-source').value.trim(),skill=local('#learning-skill').value;
        const notes=local('#learning-text').value.split(/^\s*---\s*$/m).map(t=>t.trim()).filter(Boolean);
        if(!name||!source||!notes.length)throw Error('请填写批次名称、出处和批注原话');
        b.disabled=true;
        const targetTemplateId=local('#learning-template').value;
        await api('/api/comment-learning',{projectId:id,action:'import-feedback',name,skill,targetTemplateId,feedback:notes.map((text,i)=>({source:notes.length>1?source+' #'+(i+1):source,text}))});
        await refresh();
      }
      if(action==='learning-topic'){
        const target=local('#learning-cases'),seq=++pageSequence, offset=Number(b.dataset.offset||0);
        const page=await read(id,'&view=raw&topic='+encodeURIComponent(b.dataset.topic)+'&offset='+offset);
        if(id!==currentId()||!target?.isConnected||seq!==pageSequence)return;
        if(!offset)target.replaceChildren();
        target.querySelector('[data-offset]')?.remove();
        target.insertAdjacentHTML('beforeend',page.items.map(v=>'<details class="card"><summary>'+esc(v.source)+'</summary><pre style="white-space:pre-wrap">'+esc(v.text)+'</pre></details>').join('')+
          (page.nextOffset===null?'':btn('更多原始反馈','learning-topic','data-topic="'+esc(page.topic)+'" data-offset="'+page.nextOffset+'"')));
      }
      if(action==='learning-records'||action==='learning-more')await records(host,id,Number(b.dataset.offset||0),Number(b.dataset.round)||undefined);
      if(action==='learning-restore'){
        if(local('#learning-import-form[data-unsaved=yes]'))throw Error('请先保存或清空本次批注导入');
        b.disabled=true;
        await api('/api/comment-learning',{projectId:id,action:'restore',expectedVersion:Number(b.dataset.version),version:Number(local('#learning-restore-version').value)});
        await refresh();
      }
    }catch(err){if(id===currentId())toast(err.status===404?'当前网页服务尚未加载批注学习记录，请保存修改后使用页顶“重启工作站”。':err.message);}
    finally{if(b.isConnected)b.disabled=false;}
  });
  return open;
})();
