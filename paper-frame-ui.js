// All views in the frame are projections. Edits go back to the plan, the
// confirmed conclusions or the existing graph review workflow.
const frameTabs=new Map(),frameExpanded=new Set();
function frameKey(){return currentId()+':'+TemplateFeatures.family(state)}
function frameTab(name){
 frameTabs.set(frameKey(),name);
 if(page==='outline')renderContent();else openWorkspacePage('outline');
}
const frameEdit=(id,label)=>`<button type="button" data-plan-edit="${esc(id)}">${label}</button>`;
const frameText=(label,text)=>text?`<section><h3>${esc(label)}</h3><p>${esc(text)}</p></section>`:'';
function frameOverview(){
 const {plan,chapters,conflicts}=PaperPlan.read(state),paper=PaperPlan.applies(state);
 const texts=Object.entries(plan).filter(([k,v])=>k!=='objective'&&v);
 const written=new Set(FullManuscript.entries(state).filter(c=>c.rows.some(r=>r.text.trim())).map(c=>c.nodeId));
 const jump=paper?frameEdit('whole','编辑全文方案'):'';
 const different=conflicts.length?`<details class="frame-compare">
  <summary>核对旧记录 · ${conflicts.length} 处与当前方案不同</summary>
  <p>总览与成稿使用当前值。旧记录保留，修改方案不会覆盖原件。</p>
  ${conflicts.map(r=>`<article><strong>${esc(r.nodeId?chapters.find(c=>c.id===r.nodeId)?.title+' · ':'')}${esc(r.label)}</strong>
  <div class="outline-detail">${frameText('当前方案',r.current||'已留空')}${frameText(r.source,r.legacy)}</div>
  ${frameEdit(r.nodeId||'whole','核对写作方案')}</article>`).join('')}</details>`:'';
 return `<section class="outline-goal">
  <div class="frame-row"><strong>全文目标</strong>${jump}</div><p>${esc(plan.objective||'尚未填写全文目标')}</p>
  ${texts.length?`<details><summary>全文主线与引言安排</summary><div class="outline-detail">${texts.map(([k,v])=>frameText(PaperStudio.labels[k],v)).join('')}</div></details>`:''}
 </section>${different}
 <div class="outline-map">${chapters.map(({id,title,task,brief:b},i)=>{
  const paragraphs=WritingBrief.paragraphs(b);
  return `<details class="outline-chapter" data-outline-node="${esc(id)}" ${frameExpanded.has(frameKey()+id)?'open':''}>
   <summary><span class="outline-number">${String(i+1).padStart(2,'0')}</span>
   <span><strong>${esc(title)}</strong><span class="outline-summary">${esc(task||b.recognition||'待明确本章任务')}</span></span>
   <small>${paragraphs.length?paragraphs.length+' 段 · ':''}${written.has(id)?'已有成稿':'尚无成稿'}</small></summary>
   <div class="outline-detail">${frameText('要建立的认识',b.recognition)}${frameText('展开顺序',b.order)}${frameText('材料与图表',b.materials)}${frameText('章节衔接',b.transitions)}
   ${paragraphs.map((p,j)=>`<section class="frame-paragraph"><h3>第 ${j+1} 段 · ${esc(p.purpose||'任务待定')}</h3>
    ${['claim','evidence','useRole','caseIds','sequence','stop','next'].map(k=>p[k]?`<p><b>${WritingBrief.paragraphFields[k]}</b>　${esc(p[k])}</p>`:'').join('')}
    ${PaperConclusions.ids(p.conclusionIds).map(k=>frameLink(k)).join('')}</section>`).join('')}
   <div class="actions">${frameEdit(id,'进入本章写作方案')}</div></div></details>`;
 }).join('')}</div>`;
}
function frameLink(id){
 return `<button type="button" data-frame-link="${esc(id)}">${esc(id)}</button>`;
}
function frameBadge(status){return `<span class="frame-state ${status}">${PaperConclusions.labels[status]}</span>`;}
function frameRelations(){
 const D=PaperConclusions,rows=D.graph(state),review=rows.filter(r=>r.status==='review'||r.uses.some(u=>u.status==='review')).length;
 const issues=D.audit(state);
 const related=list=>list.map(frameLink).join(' ');
 return `<div class="frame-row"><p>${rows.length} 条结论 · ${review} 条需复核</p>
  <button type="button" data-finding-edit="">添加结论</button></div>
  ${issues.length?`<details class="frame-card"><summary>跨章核对 · ${issues.length} 项</summary>${issues.map(x=>`<p>${esc(x.message)}</p>`).join('')}</details>`:''}
  <div data-findings>${rows.map(r=>`<article class="frame-card" data-finding="${esc(r.id)}">
   <div class="frame-row"><span><b>${esc(r.id)}</b>　${frameBadge(r.status)}</span><button type="button" data-finding-edit="${esc(r.id)}">核对与编辑</button></div>
   ${r.question?`<p class="muted">${esc(r.question)}</p>`:''}<h2>${esc(r.claim)}</h2>
   <div class="outline-detail">${frameText('证据与观察',r.evidence)}${frameText('图表安排',r.figures)}${seriesLink(r.runId)}
   ${r.materialIds?.length?frameText('素材记录',r.materialIds.map(id=>state.materialRecords?.[id]?.title||id).join('、')):''}
   ${r.dependsOn?.length?`<section><h3>依据的结论</h3>${related(r.dependsOn)}</section>`:''}
   ${r.downstream.length?`<section><h3>影响的结论</h3>${related(r.downstream)}</section>`:''}</div>
   <div class="frame-uses"><strong>用于</strong> ${r.uses.map(u=>`<button type="button" data-plan-edit="${esc(u.nodeId)}" data-plan-paragraph="${u.paragraph}">${esc(u.title)} · 第 ${u.paragraph} 段${u.status==='review'?' · 待复核':''}</button>`).join('')||'<span class="muted">尚未分配段落</span>'}</div>
   ${r.status==='review'?'<p class="frame-warning">依据或上游结论有变化。请先核对来源，再确认这条结论。</p>':''}
   ${r.status==='confirmed'&&r.uses.some(u=>u.status==='review')?'<p class="frame-warning">论证已更新，关联段落仍需核对。请进入对应段落，点击“已核对本章段落依据”后保存方案。</p>':''}
  </article>`).join('')||`<div class="frame-empty"><h2>从第一条结论开始</h2>
  <p>第一轮讨论确认后，同步结论与证据。第二轮在段落设计里填写结论编号，就能从这里追溯到写作位置。</p>
  <button type="button" data-frame-draft>查看全文论证草稿</button></div>`}</div>`;
}
function renderPaperFrame(host){
 const paper=PaperPlan.applies(state);
 const tabs=paper?{overview:'写作总览',links:'论证关系',map:'章节关系'}:{overview:'写作总览',map:'章节关系'};
 const tab=frameTabs.get(frameKey())||'overview';
 host.setAttribute('aria-labelledby','frame-title');
 host.innerHTML=`<div class="frame-head"><h1 id="frame-title">全文框架</h1>
  <div role="group" aria-label="全文框架视图" class="frame-tabs">${Object.entries(tabs).map(([k,label])=>`<button type="button" data-frame-tab="${k}" aria-pressed="${k===tab}">${label}</button>`).join('')}</div></div>
  <div class="frame-body">${({overview:frameOverview,links:frameRelations,map:tmView})[tab]()}</div>`;
 host.querySelectorAll('[data-outline-node]').forEach(el=>{
  const key=frameKey()+el.dataset.outlineNode;
  el.ontoggle=()=>el.open?frameExpanded.add(key):frameExpanded.delete(key);
 });
}
function frameForm(host,id){
 const D=PaperConclusions,fields=D.itemFields;
 const doc=D.graph(state).find(x=>x.id===id)||{};
 const form=document.createElement('form');form.className='frame-card frame-editor';
 form.innerHTML=`<h2>${id?'核对结论':'添加结论'}</h2>
  <label>结论编号<input name="id" maxlength="60" placeholder="如 C1" required value="${esc(id)}" ${id?'readonly':''}></label>
  ${Object.entries(fields).map(([k,t])=>{
   if(k==='status')return '';
   if(k==='runId')return seriesSelector(doc.runId);
   if(k==='dependsOn'||k==='materialIds')return `<label>${t}<input name="${k}" placeholder="${k==='dependsOn'?'如 C1, C2':'素材记录编号，多个用逗号分隔'}" value="${esc((doc[k]||[]).join(', '))}"></label>`;
   return `<label>${t}<textarea name="${k}" rows="2" maxlength="5000" ${k==='claim'?'required':''}>${esc(doc[k]||'')}</textarea></label>`;
  }).join('')}<p role="status"></p><div class="actions"><button type="submit" class="primary">确认并保存结论</button><button type="button" data-frame-cancel>取消</button></div>`;
 host.replaceChildren(form);
 form.oninput=()=>form.dataset.unsaved='yes';
 form.onsubmit=async e=>{
  e.preventDefault();
  const data=Object.fromEntries(new FormData(form));
  try{
   data.status='confirmed';
   data.id=data.id.trim();
   if(!id&&state.paperConclusions?.items.some(r=>r.id===data.id))throw Error('结论编号已存在，请打开原记录核对。');
   data.dependsOn=D.ids(data.dependsOn);data.materialIds=D.ids(data.materialIds);
   if(data.materialIds.length){
    const project=currentId(),files=await api('/api/assets?project='+encodeURIComponent(project));
    if(!form.isConnected||currentId()!==project)return;
    D.patch(state,[data],files);
   }else D.patch(state,[data]);
   delete form.dataset.unsaved;save('核对论文结论及依据');renderContent();
  }catch(err){form.querySelector('[role=status]').textContent=err.message;}
 };
 form.querySelector(id?'textarea[name=claim]':'input[name=id]').focus();
}
function frameChapter(node,paragraph,tab='plan'){
 const button=document.querySelector(`aside.nav [data-action="wl-chapter"][data-node="${CSS.escape(node)}"]`);
 if(!button)return toast('对应章节已不在工作区');
 button.click();
 document.querySelector(`[data-action=wl-tab][data-tab="${tab}"]`)?.click();
 if(paragraph){
  const row=document.querySelector(`[data-para="${Number(paragraph)-1}"]`)?.closest('details');
  if(row){row.open=true;row.scrollIntoView({block:'center'});}
 }
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 const d=b.dataset;
 if(d.frameTab){frameTab(d.frameTab);return;}
 if(d.frameLink){
  frameTab('links');
  const card=document.querySelector(`[data-finding="${CSS.escape(d.frameLink)}"]`);
  if(card){card.scrollIntoView({block:'center'});card.tabIndex=-1;card.focus({preventScroll:true});}
  else toast('未找到该结论，可能尚未保存。');
  return;
 }
 if(d.planEdit||b.hasAttribute('data-frame-draft')){
  const whole=d.planEdit==='whole';
  frameChapter(!d.planEdit||whole?bpNode()?.id||state.blueprint.nodes[0].id:d.planEdit,d.planParagraph,d.planEdit?'plan':'draft');
  if(whole){
   const field=document.querySelector('[data-studio-field=objective]');
   if(field){field.closest('details').open=true;field.focus();}
  }
  return;
 }
 if(page!=='outline')return;
 if(b.hasAttribute('data-frame-cancel'))return renderContent();
 if(b.hasAttribute('data-finding-edit'))return frameForm(document.querySelector('.frame-body'),d.findingEdit);
});
// Preserve unsaved form edits when using the common sidebar or a shortcut.
document.addEventListener('click',event=>{
 const form=document.querySelector('.ws-page form[data-unsaved=yes]');
 if(!form)return;
 const target=event.target.closest('aside.nav button,[data-action=project-switch],[data-frame-tab],[data-action=wh-preview]');
 if(!target)return;
 if(!confirm('当前表单还未保存，离开会丢弃这些修改。确定离开？')){
  event.preventDefault();event.stopImmediatePropagation();
 }
},true);
