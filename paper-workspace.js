// Presentation preferences stay local; opening the workspace never writes project content.
const pwKey=()=> 'xuzhang-paper-layout-'+(state.project?.id||state.project?.projectId||KEY);
function pwPrefs(){let p={};try{p=JSON.parse(localStorage.getItem(pwKey()))||{}}catch{}return {left:280,right:360,leftOpen:true,mine:true,mentor:true,ai:true,argumentOpen:true,manuscriptOpen:true,authors:{},view:'argument',readingOpen:true,...p}}
let pw=pwPrefs();
let pwBatch={key:null,active:false,ids:new Set()};
function pwBatchState(){if(pwBatch.key!==pwKey())pwBatch={key:pwKey(),active:false,ids:new Set()};const valid=new Set(allComments().map(c=>c.id));for(const id of pwBatch.ids)if(!valid.has(id))pwBatch.ids.delete(id);return pwBatch}
function pwBatchPanel(){const rail=$('#sidepanel'),top=rail?.scrollTop||0,y=window.scrollY;panel();if(rail)rail.scrollTop=top;window.scrollTo(window.scrollX,y)}

function pwSave(){try{localStorage.setItem(pwKey(),JSON.stringify(pw))}catch{}}
const pwRoleNames={mine:'我的批注',mentor:'导师批注',ai:'AI 批注'};
function pwRoles(){return PaperPresets.commentRoles(state)}
function pwVisibleRoles(){return pwRoles().filter(role=>pw[role])}
function pwRole(c){return PaperPresets.commentRole(state,c,pw.authors)}
// A routing hint belongs to the author's note. It never dispatches work.
const reviewHints=[
 ['analysis','一轮·分析'],['writing','二轮·写法'],['integration','合稿·衔接']
];
function reviewHintControls(hint='',id=''){
 if(TemplateFeatures.family(state)!=='paper')return '';
 return `<div class="review-hints" data-hint-thread="${esc(id)}" data-hint-project="${esc(currentId())}" role="group" aria-label="建议返工环节">
  <small>返工标记 · 可选　Alt + 1 / 2 / 3</small>
  ${reviewHints.map(([key,label],i)=>`<button type="button" data-review-hint="${key}" aria-pressed="${hint===key}" aria-keyshortcuts="Alt+${i+1}" title="${label} · Alt+${i+1} · 再次选择可取消">${label}</button>`).join('')}
 </div>`;
}
function reviewHintValue(form){
 const selected=form.querySelector('[data-review-hint][aria-pressed="true"]');
 return selected?{reviewHint:selected.dataset.reviewHint}:{};
}
function reviewHintBadge(c){
 const entry=reviewHints.find(([key])=>key===c.reviewHint);
 return entry&&TemplateFeatures.family(state)==='paper'?`<b class="review-hint-badge">${entry[1]}</b>`:'';
}
function applyReviewHint(group,key){
 if(!group?.isConnected||group.dataset.hintProject!==currentId()||TemplateFeatures.family(state)!=='paper')return;
 const id=group.dataset.hintThread,current=reviewHintValue(group).reviewHint;
 const next=current===key?null:key;
 if(id){
  if(selected!==id||!allComments().some(c=>c.id===id))return;
  // Keep an explicit null override when the original comment was born marked.
  state.overrides[id]={...state.overrides[id],reviewHint:next};
  save((next?'设置':'取消')+'返工标记 '+id);
 }else if(group.closest('#pw-reader-note-form')&&pwReaderNote){
  pwReaderNote.reviewHint=next;
 }
 for(const button of group.querySelectorAll('[data-review-hint]')){
  button.setAttribute('aria-pressed',String(button.dataset.reviewHint===next));
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-review-hint]');
 if(b?.dataset.reviewHint)applyReviewHint(b.closest('.review-hints'),b.dataset.reviewHint);
});
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||e.repeat||e.isComposing||!e.altKey||e.ctrlKey||e.shiftKey||e.metaKey||!['1','2','3'].includes(e.key))return;
 if(!e.target.matches?.('textarea:is(#reply,#pw-reader-note-text,#pw-note-text,#comment-input)'))return;
 const form=e.target.form;
 const group=form?.id==='reply-form'?form.previousElementSibling:form?.querySelector('.review-hints');
 if(!group?.classList.contains('review-hints'))return;
 e.preventDefault();
 applyReviewHint(group,reviewHints[Number(e.key)-1][0]);
});
function commentThread(c){
 const ai=c.authorRole==='ai';
 return (c.replies||[]).map(r=>{
  const text=r.text||r.body||'',name=r.author||r.actor||(text.startsWith('Codex：')?'Codex':'本页追加');
  return `<div class="reply"><small>${esc(name)} · ${esc(r.time||'')}</small><div style="white-space:pre-wrap">${esc(name==='Codex'?text.replace(/^Codex：/,''):text)}</div></div>`;
 }).join('')+(!c.workflowStage||c.workflowStage==='manuscript'?reviewHintControls(c.reviewHint,c.id):'')+`<form id="reply-form" data-thread="${esc(c.id)}"><label for="reply">${ai?'回复 AI':'继续记录'}</label>
 <textarea id="reply" required placeholder="${ai?'告诉 AI 你的判断，或继续追问':'补充意见或记录处理说明'}"></textarea><button type="submit">${ai?'保存回复':'保存补充'}</button></form>`;
}
function pwAiDetail(c){
 const note=(label,value)=>value?`<p><b>${label}</b><br>${esc(value)}</p>`:'';
 return `<section class="panelbody"><strong>AI 批注</strong>${c.anchorNeedsReview?'<p class="frame-warning">原文已变化，请重新定位</p>':''}
 <blockquote>${esc(c.quote)}</blockquote>${note('问题',c.problem)}${note('建议',c.solution)}
 ${c.basis||c.alternative?`<details><summary>依据与备选方案</summary>${note('依据',c.basis)}${note('备选',c.alternative)}</details>`:''}
 ${note('待你判断',c.question)}${commentThread(c)}</section>`;
}
function pwRoleButtons(){return pwRoles().map(role=>btn(pwRoleNames[role],'pw-toggle',`data-pw-toggle="${role}" aria-pressed="${!!pw[role]}"`)).join('')}
function pwLeft(){
 const host=$('#pw-left');if(!host)return;
 const nodes=(state.blueprint.nodes||[]).filter(n=>!n.mergedInto);
 const flow=PaperPresets.workflowState(state),n=bpNode();
 host.innerHTML=`<div class="pw-chapter-select" hidden></div><section class="pw-stage" data-pw-stage="argument" ${pw.argumentOpen?'':'hidden'}><div class="pw-left-body" id="pw-argument"></div></section><section class="pw-stage" data-pw-stage="manuscript" ${pw.manuscriptOpen?'':'hidden'}><div class="pw-left-body" id="pw-manuscript"></div></section>`;
 const center=$('.pw-control-center');if(center){center.querySelector('.pw-chapter-toolbar')?.remove();center.insertAdjacentHTML('beforeend',`<div class="pw-chapter-toolbar"><label for="pw-chapter">当前章节</label><select id="pw-chapter">${nodes.map(v=>`<option value="${esc(v.id)}" ${v.id===n?.id?'selected':''}>${esc([v.part?.trim(),v.title?.trim()].filter((x,i,a)=>x&&a.indexOf(x)===i).join(' · '))}</option>`).join('')}</select></div>`);}
 const body=host.querySelector('#pw-argument');
 if(nodes.length){
  const temp=document.createElement('div');temp.innerHTML=blueprintView();
  body.innerHTML=`<p>通过批注反复检查研究问题、主张、证据和推理，为成稿准备内容。</p><div class="actions">${btn('批注本节思路','pw-argument-comment')}${btn('增加章节','bp-add')}${btn('恢复章节','bp-restore')}</div>`;
  const editor=temp.querySelector('.bp-editor');if(editor)body.append(editor);const hint=body.querySelector('#bp-draft-state');if(hint&&!state.blueprint.drafts[n.id])hint.textContent='思路与正文分别保存';
  const related=allComments().filter(c=>c.workflowNode===n.id||n.comments.includes(c.id));
  body.insertAdjacentHTML('beforeend',`<h4>本节论证批注 · ${related.length}</h4>${related.map(c=>`<button class="case" data-action="comment" data-id="${esc(c.id)}"><small>${esc(c.author)} · ${statusName(c.status)}</small><strong>${esc(c.text)}</strong></button>`).join('')}`);
 }else body.innerHTML='<p>尚未建立章节思路。</p>'+btn('增加章节','bp-add');
 const d={...(flow.nodes[n?.id]||{}),...(pw.planDrafts?.[n?.id]||{})},changed=d.handoff&&JSON.stringify(d.handoff.snapshot)!==JSON.stringify(PaperPresets.argumentSnapshot(state,n.id));
 host.querySelector('#pw-manuscript').innerHTML=`<p>承接论证，安排段落、图表与检查。发现缺项可以补充，不必重建已有内容。</p><section class="pw-rules"><h3>本项目规则</h3>${state.knowledge.filter(k=>k.kind==='写作原则'&&k.lifecycle!=='superseded').map(k=>`<section class="pw-rule"><strong>${esc(k.title)}</strong><p>${esc(k.body===k.title?'':k.body)}</p><small>来源：${esc(k.source||'项目记录')}</small>${btn('编辑','edit-knowledge',`data-id="${esc(k.id)}"`)}</section>`).join('')||'<p>尚未记录项目规范。</p>'}${btn('新增规范','pw-new-rule')}${btn('论文设置','nav','data-page="paper"')}<h3>模板通用规则</h3><p class="muted">所有论文模板共用；按实际任务检查。</p>${PaperPresets.manuscriptRules.map(r=>`<section class="pw-rule"><strong>${esc(r.title)}</strong><p>${esc(r.body)}</p><small>检查：${esc(r.check)}</small></section>`).join('')}<h4>写作基础规范</h4><ul>${PaperPresets.rules.map(r=>`<li>${esc(r)}</li>`).join('')}</ul></section><div class="pw-handoff"><strong>${d.handoff?(changed?'论证已有变化，快照待同步':'已保存论证快照'):'尚未记录论证快照'}</strong>${d.handoff?`<details><summary>查看论证快照</summary>${Object.entries(d.handoff.snapshot).filter(([k])=>['question','claim','evidence','logic','expression'].includes(k)).map(([k,v])=>`<p><b>${esc(bpFields.find(f=>f[0]===k)?.[1]||k)}</b><br>${esc(v||'待补充')}</p>`).join('')}</details>`:''}${btn('同步本节论证快照','pw-sync-handoff')}</div><form id="pw-plan-form">${[['plan','成稿安排','读者问题 → 本段结论 → 必要证据 → 图文分工'],['gaps','待补内容','缺少什么、影响哪里、从哪里补充'],['checks','成稿检查','条目、通过/未通过/待事实核对、检查依据']].map(([k,label,ph])=>`<label for="pw-${k}">${label}</label><textarea id="pw-${k}" placeholder="${ph}">${esc(d[k]||'')}</textarea>`).join('')}<button type="submit">保存成稿安排</button></form><p class="muted">成稿技能：argument-to-manuscript。与论证打磨并列使用；快照用于对照，检查不替代作者验收。</p>`;
 host.querySelectorAll('details[data-pw-stage]').forEach(el=>el.addEventListener('toggle',()=>{pw[el.dataset.pwStage+'Open']=el.open;pwSave()}));
}
function pwApply(){
 const grid=$('.pw-grid');if(!grid)return;
 // Keep the review column stable so collapsing the directory gives its width to the manuscript.
 const budget=Math.max(300,grid.clientWidth-400),rightOpen=!!pwVisibleRoles().length;
 const sum=(pw.leftOpen||fmActive()?pw.left:0)+(rightOpen?pw.right:0);
 const scale=innerWidth>900?Math.min(1,budget/Math.max(1,sum)):1;
 grid.style.setProperty('--pw-left',Math.round(pw.left*scale)+'px');
 grid.style.setProperty('--pw-right',Math.round(pw.right*scale)+'px');
 grid.classList.toggle('pw-no-left',!pw.leftOpen);
 grid.classList.toggle('pw-no-right',!rightOpen);
 const directory=document.querySelector('[data-pw-toggle="leftOpen"]');
 if(directory){
  directory.setAttribute('aria-expanded',String(pw.leftOpen));
  directory.textContent=pw.leftOpen?'收起目录':'展开目录';
 }
 for(const k of [...pwRoles(),'readingOpen']){
  document.querySelector(`[data-pw-toggle="${k}"]`)?.setAttribute('aria-pressed',String(pw[k]));
 }
}
function pwPreparePage(){
 if(softwareProject()){document.body.classList.remove('paper-workspace');return;}
 if(page==='blueprint')page='review';
 document.body.classList.toggle('paper-workspace',page==='review');
}
function pwMountPage(){
 if(softwareProject())return;
 if(page!=='review')return;
 const grid=$('.review-grid');if(!grid)return;
 grid.classList.add('pw-grid');
 const left=document.createElement('aside');left.id='pw-left';left.className='pw-left';left.setAttribute('aria-label','论证思路与规范');grid.prepend(left);
 const handle=side=>{const b=document.createElement('button');b.className='pw-resizer pw-resizer-'+side;b.dataset.pwResize=side;b.setAttribute('aria-label',side==='left'?'调整思路栏宽度':'调整批注栏宽度');b.setAttribute('role','separator');b.setAttribute('aria-orientation','vertical');b.title='拖动调宽，方向键微调';return b};
 left.after(handle('left'));$('#sidepanel').before(handle('right'));
 const h=$('.pagehead h1');if(h)h.textContent='论文工作区';
 const controls=document.createElement('div');controls.className='pw-controls';controls.innerHTML=`<div class="pw-control-left">${btn('论证打磨','pw-view','data-view="argument"')}${btn('成稿编排','pw-view','data-view="manuscript"')}</div><div class="pw-control-center"><strong>论文正文</strong>${btn('专注阅读','pw-focus')}</div><div class="pw-control-right">${pwRoleButtons()}${PaperPresets.hasMentorComments(state)?btn('作者归属','pw-authors'):''}</div>`;$('.toolbar').before(controls);
 pwLeft();pwApply();panel();const hint=document.querySelector('#pw-left #bp-draft-state');if(hint&&!state.blueprint.drafts[bpNode()?.id])hint.textContent='思路与正文分别保存';
};
const pwOriginalShell=shell;
shell=function(){pwOriginalShell();if(softwareProject())return;const nav=$('aside.nav nav');if(!nav)return;const old=nav.querySelector('[data-page="review"]');if(old)old.remove();const entry=nav.querySelector('[data-page="blueprint"]');if(entry){entry.classList.toggle('active',page==='blueprint'||(page==='review'&&!fmActive()))}};
const pwOldLayout=layoutComments,pwOldAlign=alignComments;
layoutComments=function(){
 if(!$('.pw-grid'))return pwOldLayout();
 const rail=$('#sidepanel');let detail=rail.innerHTML;const current=allComments().find(c=>c.id===selected);
 if(current?.workflowNode&&!current.workflowTarget){const node=state.blueprint.nodes.find(n=>n.id===current.workflowNode);detail=detail.replace('原稿没有提供范围锚点，此批注保留在未定位批注区。','此批注属于论证思路，不是正文选区。');detail=`<p class="pw-comment-scope">论证打磨 · ${esc(node?.part||'已归档章节')}${node&&current.workflowField&&(current.proofCardId?ipCommentQuote(state,node,current.proofCardId):current.proofField!==undefined?(IntroProof.parse(IntroProof.source(state,node))?.[current.proofField]||''):node[current.workflowField])!==current.quote?' · 思路已变化，保留批注时原文':''}</p>`+detail}
 
 if(current?.authorRole==='ai'&&!composer)detail=pwAiDetail(current);
 else if(current?.workflowTarget){detail=`<p class="pw-comment-scope">${current.workflowStage==='review'?'待核查报告':current.workflowStage==='manuscript'?'成稿编排':'论证打磨'} · ${esc(current.workflowTarget.label)} · 保留批注时内容</p>`+detail}
 if(composer)pw.mine=true;
 rail.innerHTML=pwVisibleRoles().map(role=>{
 const cs=allComments().filter(c=>pwRole(c)===role),batch=pwBatchState();
 return `<section class="pw-comment-column" aria-label="${pwRoleNames[role]}"><h3>${pwRoleNames[role]} <small>${cs.length}</small></h3>${`<details class="pw-batch-tools" data-batch-role="${role}" ${pw.batchToolsOpen?.[role]?'open':''}><summary>${pwRoleNames[role]} ${cs.length}</summary><div class="pw-batch-actions">${btn(batch.active?'退出多选':'多选删除','pw-batch-toggle')}${batch.active?`${btn('全选本栏','pw-batch-all',`data-role="${role}"`)}${btn('清空','pw-batch-clear')}${btn('删除所选（'+batch.ids.size+'）','pw-batch-delete',batch.ids.size?'':'disabled')}`:''}</div></details>`}${composer&&role==='mine'?`<div data-rail="draft">${detail}</div>`:''}${cs.map(c=>`<div class="pw-comment ${c.id===selected?'is-selected':''}" data-rail="${esc(c.id)}">${TemplateFeatures.family(state)==='paper'?btn(c.learningMarked?'★ 已记录':'记录一下','mark-lesson',`data-id="${esc(c.id)}" aria-pressed="${!!c.learningMarked}"`):''}<button type="button" class="pw-quick-delete" data-action="pw-batch-single" data-id="${esc(c.id)}" aria-label="删除此条批注">删除</button>${batch.active?`<label class="pw-batch-check"><input type="checkbox" data-pw-batch-id="${esc(c.id)}" aria-label="选择批注 ${esc(c.id)}" ${batch.ids.has(c.id)?'checked':''}>选择</label>`:''}${!composer&&c.id===selected?detail:`<button class="rail-open" data-action="comment" data-id="${esc(c.id)}"><small>${esc(c.author||'未署名')}${role==='ai'?' 批注':' · '+statusName(c.status)}</small>${reviewHintBadge(c)}<strong>${esc(c.text)}</strong><span>${esc(c.quote?.slice(0,100)||'未提供原文选区')}</span></button>`}</div>`).join('')||(composer&&role==='mine'?'':'<p class="empty">暂无此类批注</p>')}</section>`;
 }).join('');
 document.querySelectorAll('.paper [data-comment]').forEach(el=>el.classList.toggle('focused',el.dataset.comment===selected));rail.classList.toggle('pw-dual',pwVisibleRoles().length>1);rail.style.height='';pwApply();
};
alignComments=function(){if($('.pw-grid'))return;pwOldAlign()};
document.addEventListener('click',e=>{
 const mark=e.target.closest('[data-comment]');const b=e.target.closest('[data-action]');if(!b&&!mark)return;const a=b?.dataset.action;
 if(a==='pw-view'){pw.view=b.dataset.view;pwSave();renderContent();return}
 if(a==='pw-toggle'){const k=b.dataset.pwToggle;pw[k]=!pw[k];if(['argumentOpen','manuscriptOpen'].includes(k)){pw.leftOpen=pw.argumentOpen||pw.manuscriptOpen;pwLeft()}pwSave();if(softwareProject()){renderContent()}else{pwApply();panel()}}
 if(a==='pw-new-rule'){editKnowledge();document.getElementById('kind').value='写作原则'}
if(a==='pw-tab'){pw.tab=b.dataset.tab;pwSave();pwLeft()}
 if(a==='pw-focus'){const collapsed=!pw.leftOpen&&!pwVisibleRoles().length&&!(pw.view==='manuscript'&&pw.readingOpen);if(collapsed){Object.assign(pw,pw.restore||{leftOpen:true,mine:true,mentor:true,ai:true})}else{pw.restore={leftOpen:pw.leftOpen,mine:pw.mine,mentor:pw.mentor,ai:pw.ai,readingOpen:pw.readingOpen};pw.leftOpen=pw.mine=pw.mentor=pw.ai=pw.readingOpen=false}pwSave();pwApply();panel()}
 if(a==='pw-authors'&&PaperPresets.hasMentorComments(state)){
 const authors=[...new Set(allComments().filter(c=>c.authorRole!=='ai').map(c=>c.author||'未署名'))];const d=$('#modal');d.innerHTML='<h2>批注作者归属</h2><p>只调整此浏览器的显示分栏，保留原作者姓名和批注内容。</p>'+authors.map((name,i)=>`<label for="pw-author-${i}">${esc(name)}</label><select id="pw-author-${i}" data-pw-author="${esc(name)}"><option value="mentor">导师批注</option><option value="mine">我的批注</option></select>`).join('')+btn('完成','close');d.showModal();d.querySelectorAll('[data-pw-author]').forEach(el=>{el.value=pw.authors[el.dataset.pwAuthor]||(el.dataset.pwAuthor==='我'?'mine':'mentor')});
 }
 if((a==='comment'||a==='annotate'||e.target.closest('[data-comment]'))&&$('.pw-grid')){const c=allComments().find(c=>c.id===selected);pw[composer?'mine':c?pwRole(c):'mine']=true;pwSave();pwApply();panel();document.querySelector(`[data-rail="${composer?'draft':selected}"]`)?.scrollIntoView({block:'nearest'});if(composer)$('#comment-input')?.focus()}
});
document.addEventListener('change',e=>{if(e.target.id==='pw-chapter'){activeBlueprint=e.target.value;rememberChapter();pwLeft();const n=bpNode();if(n.anchor)document.getElementById(n.anchor)?.scrollIntoView({block:'center'})}if(e.target.dataset.pwAuthor){pw.authors[e.target.dataset.pwAuthor]=e.target.value;pwSave();panel()}});
function pwResize(side,value){pw[side]=Math.round(Math.min(side==='left'?520:760,Math.max(side==='left'?220:260,value)));pwApply();const b=document.querySelector(`[data-pw-resize="${side}"]`);if(b)b.setAttribute('aria-valuenow',pw[side])}
document.addEventListener('pointerdown',e=>{const b=e.target.closest('[data-pw-resize]');if(!b)return;e.preventDefault();const side=b.dataset.pwResize,start=e.clientX,width=pw[side];b.setPointerCapture(e.pointerId);const move=ev=>pwResize(side,width+(ev.clientX-start)*(side==='left'?1:-1));const end=()=>{b.removeEventListener('pointermove',move);b.removeEventListener('pointerup',end);b.removeEventListener('pointercancel',end);pwSave()};b.addEventListener('pointermove',move);b.addEventListener('pointerup',end);b.addEventListener('pointercancel',end)});
document.addEventListener('keydown',e=>{const side=e.target.dataset.pwResize;if(side&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();pwResize(side,pw[side]+(e.key==='ArrowRight'?20:-20)*(side==='left'?1:-1));pwSave()}});
// Keep the chapter guidance aligned when the reader explicitly selects a paragraph.
document.addEventListener('click',e=>{const p=e.target.closest('.para');if(!p||!$('.pw-grid'))return;const index=PAPER.paragraphs.findIndex(v=>v.id===p.id);const nodes=state.blueprint.nodes.map(n=>({n,i:PAPER.paragraphs.findIndex(v=>v.id===n.anchor)})).filter(v=>v.i>=0&&v.i<=index).sort((a,b)=>b.i-a.i);if(nodes[0]&&activeBlueprint!==nodes[0].n.id){activeBlueprint=nodes[0].n.id;pwLeft()}});
window.addEventListener('resize',()=>requestAnimationFrame(pwApply));

const pwApplyColumns=pwApply;
pwApply=function(){pwApplyColumns();const grid=$('.pw-grid'),controls=$('.pw-controls');if(!grid||!controls)return;controls.style.setProperty('--pw-left',grid.style.getPropertyValue('--pw-left'));controls.style.setProperty('--pw-right',grid.style.getPropertyValue('--pw-right'));controls.classList.toggle('pw-controls-left-closed',!pw.leftOpen);controls.classList.toggle('pw-controls-right-closed',!pwVisibleRoles().length)};
document.addEventListener('input',e=>{if(!e.target.closest('#pw-plan-form'))return;const key=e.target.id.slice(3);if(!['plan','gaps','checks'].includes(key))return;pw.planDrafts||={};pw.planDrafts[bpNode().id]||={};pw.planDrafts[bpNode().id][key]=e.target.value;pwSave()});
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action;
 try{
 if(a==='pw-sync-handoff'){PaperPresets.refreshWorkflowHandoff(state,bpNode().id);save('同步本节论证交接，保留已有成稿安排和旧快照');pwLeft()}
 if(a==='pw-argument-comment'){
 const n=bpNode(),draft=state.blueprint.drafts[n.id]||n;const d=$('#modal');d.innerHTML=`<h2>批注本节论证</h2><p>${esc(n.part)} · 针对思路，不在正文生成锚点。</p><form id="pw-argument-comment-form" data-node="${esc(n.id)}"><label for="pw-comment-field">批注对象</label><select id="pw-comment-field">${bpFields.filter(([k])=>!['part','title'].includes(k)).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select><label for="pw-comment-text">我的批注</label>${commentQuickActions("pw-comment-text")}<textarea id="pw-comment-text" required></textarea><button type="submit">保存论证批注</button></form>`;d.showModal();d.pwSnapshot=structuredClone(draft)
 }
 }catch(err){toast(err.message)}
});
document.addEventListener('submit',e=>{
 if(e.target.id==='pw-plan-form'){e.preventDefault();state.paperWorkflow||={version:1,active:'argument',nodes:{},history:[]};const w=state.paperWorkflow,n=bpNode();w.nodes[n.id]||={};for(const k of ['plan','gaps','checks'])w.nodes[n.id][k]=document.getElementById('pw-'+k)?.value??pw.planDrafts?.[n.id]?.[k]??w.nodes[n.id][k]??'';delete pw.planDrafts?.[n.id];pwSave();save('保存成稿安排：'+n.part);toast('成稿安排已记录，保存状态见顶部')}
 if(e.target.id==='pw-argument-comment-form'){e.preventDefault();const node=state.blueprint.nodes.find(n=>n.id===e.target.dataset.node),field=$('#pw-comment-field').value,text=$('#pw-comment-text').value.trim();if(!text||!node)return;const quote=$('#modal').pwSnapshot?.[field]||'';const c={id:'N-'+crypto.randomUUID(),author:'我',date:new Date().toISOString(),text,quote,segments:[],status:'todo',workflowNode:node.id,workflowStage:'argument',workflowField:field};state.comments.push(c);node.comments.push(c.id);selected=c.id;save('新增论证批注：'+node.part);$('#modal').close();pw.mine=true;pwSave();pwLeft();panel()}
});

// Distinct views share the unchanged manuscript, never copy argument edits into it.
const pwLeftBase=pwLeft;
pwLeft=function(){pw.argumentOpen=pw.view!=='manuscript';pw.manuscriptOpen=pw.view==='manuscript';pwLeftBase();if(pw.view!=='manuscript')return;const host=$('#pw-manuscript'),n=bpNode();if(!host||!n)return;const rules=host.querySelector('.pw-rules'),handoff=host.querySelector('.pw-handoff'),form=host.querySelector('#pw-plan-form');
 const section=(title,open=true)=>{const d=document.createElement('details');d.open=open;d.className='pw-material-section';d.innerHTML='<summary>'+title+'</summary>';return d};
 const material=section('论证材料'),arrangement=section('成稿安排'),norms=section('写作规范',false);
 const source=state.blueprint.drafts[n.id]||n,d=PaperPresets.workflowState(state).nodes[n.id]||{};
 material.innerHTML+=`<p class="muted">${state.blueprint.drafts[n.id]?'当前论证含未提交调整':'已保存论证'} · ${esc(n.part)}</p>${bpFields.filter(([k])=>!['part','title'].includes(k)).map(([k,label])=>`<details><summary>${esc(label)}</summary><p class="pw-material-text">${esc(source[k]||'待补充')}</p></details>`).join('')}<label for="pw-argument-draft">论证草稿</label><textarea id="pw-argument-draft" placeholder="列点、备选解释和推敲记录；与中间的论文正文分别保存">${esc(pw.argumentDrafts?.[n.id]??((/引言|绪论|introduction/i.test(n.part+' '+n.title)?n.logic:'')||d.argumentDraft||''))}</textarea>${btn('保存论证草稿','pw-save-argument-draft')}<p class="muted">不自动复制论文正文。原有论证字段及证据保留在上方。</p>${btn('回到论证打磨','pw-view','data-view="argument"')}`;
 if(handoff)material.append(handoff);
 if(form){const label=form.querySelector('label[for="pw-checks"]'),check=form.querySelector('#pw-checks');label?.remove();check?.remove();form.querySelector('label[for="pw-plan"]').textContent='读者问题与段落安排';form.querySelector('#pw-plan').placeholder='读者想知道什么 → 本段回答什么 → 必要证据 → 图文分工 → 如何接到下一段';arrangement.append(form)}
 if(rules)norms.append(rules);host.replaceChildren(material,arrangement,norms);document.querySelector('.pw-reading')?.remove();pwReading();
};
function pwReading(){const rail=$('#sidepanel');if(!rail||pw.view!=='manuscript'||!pw.readingOpen)return;const n=bpNode();if(!n)return;const d=PaperPresets.workflowState(state).nodes[n.id]||{};const box=document.createElement('section');box.className='pw-reading';box.innerHTML=`<h3>阅读检查</h3><p class="muted">${esc(n.part)} · 检查记录与批注分别保存</p><ul><li>首次出现的对象、条件和指标是否讲清？</li><li>每段是否回答一个读者问题，衔接是否自然？</li><li>图文是否一致，有无重复、跳步或打断？</li></ul><label for="pw-checks">位置、阅读问题与核查结果</label><textarea id="pw-checks" placeholder="例如：图5前一段｜指标尚未解释用途｜待检查。注明是我的意见还是AI建议。">${esc(pw.planDrafts?.[n.id]?.checks??d.checks??'')}</textarea>${btn('保存阅读检查','pw-save-reading')}<p class="muted">未执行检查时不标为通过；不自动确认导师批注。</p>`;finalReviewRail(box);if(composer||allComments().some(c=>c.id===selected)){const folded=document.createElement('details');folded.className='pw-reading-secondary';folded.innerHTML='<summary>展开阅读检查</summary>';folded.append(box);rail.append(folded)}else rail.append(box)}
const pwLayoutBase=layoutComments;layoutComments=function(){pwLayoutBase();pwReading()};
function pwMountViewTools(){if(!$('.pw-grid'))return;const mode=pw.view==='manuscript';$('.pagehead h1').textContent=mode?'成稿编排':'论文工作区';$('.pw-control-center strong').textContent=mode?'论文成稿':'论文正文';document.querySelectorAll('[data-action="pw-view"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===pw.view)));if(mode){$('.pw-control-right').insertAdjacentHTML('beforeend',btn('阅读检查','pw-toggle',`data-pw-toggle="readingOpen" aria-pressed="${pw.readingOpen}"`))}pwApply()};
const pwApplyViewBase=pwApply;pwApply=function(){pwApplyViewBase();if(!$('.pw-grid'))return;const show=pw.view==='manuscript'&&pw.readingOpen;if(show){$('.pw-grid').classList.remove('pw-no-right');$('.pw-controls').classList.remove('pw-controls-right-closed')}$('#sidepanel')?.classList.toggle('pw-with-reading',show)};
document.addEventListener('input',e=>{const n=bpNode();if(!n)return;if(e.target.id==='pw-argument-draft'){pw.argumentDrafts||={};pw.argumentDrafts[n.id]=e.target.value;pwSave()}if(e.target.id==='pw-checks'){pw.planDrafts||={};pw.planDrafts[n.id]||={};pw.planDrafts[n.id].checks=e.target.value;pwSave()}});
document.addEventListener('click',e=>{const a=e.target.closest('[data-action]')?.dataset.action;if(!['pw-save-argument-draft','pw-save-reading'].includes(a))return;const n=bpNode();state.paperWorkflow||={version:1,active:'argument',nodes:{},history:[]};const w=state.paperWorkflow;w.nodes[n.id]||={};if(a==='pw-save-argument-draft'){if(state.blueprint.drafts?.[n.id]){toast('本章有未提交的章节编辑，请先处理');return}w.nodes[n.id].argumentDraft=$('#pw-argument-draft').value;if(/引言|绪论|introduction/i.test(n.part+' '+n.title)){w.history.push({nodeId:n.id,kind:'intro-proof',at:new Date().toISOString(),logic:n.logic||''});n.logic=w.nodes[n.id].argumentDraft;}delete pw.argumentDrafts?.[n.id];save('保存独立论证草稿：'+n.part)}else{w.nodes[n.id].checks=$('#pw-checks').value;delete pw.planDrafts?.[n.id]?.checks;save('保存阅读检查：'+n.part)}pwSave();toast('已记录，保存状态见顶部')});

document.addEventListener('change',e=>{if(e.target.id==='pw-chapter'&&pw.view==='manuscript')panel()});

let fcView=null,fcRecipes=[],fcBusy=false;
async function fcOpen(){if(syncBusy||Object.keys(pending).length){toast('请等待当前编辑保存');return}[fcView,{recipes:fcRecipes}]=await Promise.all([api('/api/figure-cards?project='+encodeURIComponent(currentId())),api('/api/figure-recipes')]);fcRender()}
function fcRender(){const d=$('#modal');d.innerHTML=`<div id="fc-list"><h2>图表信息卡</h2><p id="fc-source-notice" role="status"></p></div><p>已关联文件的卡片直接读取数据与绘图入口；打开时及每30秒核对源文件。生成结果独立保存，不替换论文。</p>${pw.view==='manuscript'?'<p>成稿编排：按已保存信息卡重新生成并检查。</p>':btn('新建多子图信息卡','fc-new')}<div>${fcView.cards.map(c=>`<section class="pw-material-section"><h3>${esc(c.current.title)}</h3><small>${esc(c.id)} · 卡片版本 ${c.versions.length}</small><p>${esc(c.current.purpose)}</p><p><strong>${fcStatus(c)}</strong></p><details><summary>来源、方法与版本</summary><p>来源：${esc(c.current.source)}</p><p>方法：${esc(c.current.method)}</p><p>表达约定：${esc(c.current.conventions)}</p>${fcFiles(c)}${c.versions.map(v=>`<details><summary>版本 ${v.version} · ${esc(v.at)}</summary><pre>${esc(JSON.stringify(v.card,null,2))}</pre></details>`).join('')}</details>${pw.view!=='manuscript'?btn('编辑信息卡','fc-edit',`data-id="${c.id}"`):''}${btn('按当前卡片重新生成','fc-generate',`data-id="${c.id}" ${c.fileState&&!c.fileState.ready?'disabled':''}`)}${c.outputs.map(o=>`<details open><summary>输出 · 卡片v${o.cardVersion} · ${o.stale?'已失效，需重新生成':'版本一致'} · 数据${o.checks.data==='passed'?'已核查':o.checks.data==='failed'?'未通过':'待核查'} / 图像${o.checks.visual==='passed'?'已核查':o.checks.visual==='failed'?'未通过':'待核查'}</summary><img style="max-width:100%;background:white" alt="${esc(c.current.title)} 卡片版本${o.cardVersion}输出" src="/api/figure-output?project=${encodeURIComponent(currentId())}&card=${c.id}&output=${o.id}"><p>生成器：${esc(o.renderer)} · ${esc(o.at)}</p>${fcOutput(o,c)}<small>数据指纹 ${o.dataHash}；输出指纹 ${o.outputHash}</small><div>${o.stale?'旧版仅供对照':btn('记录检查','fc-review',`data-id="${c.id}" data-output="${o.id}"`)}</div>${o.reviews.map(r=>`<p>${esc(r.actor)} · ${r.check==='data'?'数据与计算':'实际图像'} · ${esc(r.status)}：${esc(r.note)}</p>`).join('')}</details>`).join('')||'<p>尚未生成</p>'}</section>`).join('')||'<p>尚无图表信息卡。在论证打磨中建立信息卡。</p>'}</div>${btn('关闭','close')}`;if(!d.open)d.showModal()}
function fcEdit(id){const c=fcView.cards.find(c=>c.id===id)?.current||{title:'',purpose:'',source:'',method:'直接绘制已核对的 x,y 数据；不自动平滑或插值',conventions:'各子图独立坐标范围；按数据行顺序连线',nodeId:bpNode().id,panels:[{title:'',xLabel:'',yLabel:'',csv:''},{title:'',xLabel:'',yLabel:'',csv:''}]};$('#modal').innerHTML=`<h2>${id?'编辑':'新建'}图表信息卡</h2><form id="fc-form" data-id="${id||''}">${[['title','图表标题'],['purpose','论证用途与各子图任务'],['source','数据来源与版本（文件、工作表、列、工况）'],['method','计算方法、时间零点与区间'],['conventions','术语、单位与表达约定']].map(([k,label])=>`<label for="fc-${k}">${label}</label><textarea id="fc-${k}" required>${esc(c[k])}</textarea>`).join('')}<label for="fc-recipe">数据读取与绘图入口</label><select id="fc-recipe"><option value="">手工数据快照（旧卡片兼容）</option>${fcRecipes.map(r=>`<option value="${esc(r.id)}" ${c.recipeId===r.id?'selected':''}>${esc(r.title)}</option>`).join('')}</select><p>文件联动入口自动读取已登记的原始数据、时间参数和脚本，不需要录入下方数据。修改来源配置后请重新核对信息卡说明。</p><label for="fc-node">关联章节</label><select id="fc-node">${state.blueprint.nodes.map(n=>`<option value="${esc(n.id)}" ${n.id===c.nodeId?'selected':''}>${esc(n.part)}</option>`).join('')}</select><p>下方仅用于手工快照卡片；文件联动卡片忽略这些字段。</p>${(c.panels||[]).map((p,i)=>`<fieldset><legend>子图 ${String.fromCharCode(97+i)}</legend>${[['title','子图标题'],['xLabel','横轴名称与单位'],['yLabel','纵轴名称与单位'],['csv','数据快照（x,y）']].map(([k,label])=>`<label for="fc-${i}-${k}">${label}</label><textarea id="fc-${i}-${k}" data-fc-panel="${i}" data-field="${k}">${esc(p[k])}</textarea>`).join('')}</fieldset>`).join('')}<button type="submit">保存信息卡新版本</button>${btn('取消','fc-back')}</form>`}
async function fcWrite(a){if(syncBusy||Object.keys(pending).length)throw Error('请等待当前编辑保存');const id=currentId();const r=await api('/api/figure-cards',{...a,projectId:id,baseRevision:fcView.revision,requestId:crypto.randomUUID()});if(id!==currentId())return;versions[id]=r.revision;state=r.project.state;projectCatalog[id]=structuredClone(state);renderContent();syncStatus();await fcOpen()}
const fcLeft=pwLeft;pwLeft=function(){fcLeft();const host=$('#pw-left');if(host){host.insertAdjacentHTML('afterbegin',`<div class="pw-material-section">${btn(pw.view==='manuscript'?'图表材料 · 生成与检查':'图表信息卡 · 维护','fc-open')}<small id="fc-source-badge">正在核对图表来源…</small></div>`);fcCheckBadge()}};
document.addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b)return;try{if(b.dataset.action==='fc-open'||b.dataset.action==='fc-back')await fcOpen();if(b.dataset.action==='fc-new')fcEdit();if(b.dataset.action==='fc-edit')fcEdit(b.dataset.id);if(b.dataset.action==='fc-generate'){b.disabled=true;fcBusy=true;b.textContent='正在读取来源并生成…';try{await fcWrite({action:'generate',id:b.dataset.id})}finally{fcBusy=false}}if(b.dataset.action==='fc-review'){$('#modal').innerHTML=`<h2>记录图表检查</h2><form id="fc-review-form" data-id="${b.dataset.id}" data-output="${b.dataset.output}"><label for="fc-check">检查对象</label><select id="fc-check"><option value="data">数据与计算</option><option value="visual">实际图像</option></select><label for="fc-status">检查结果</label><select id="fc-status"><option value="pending">待检查</option><option value="passed">通过</option><option value="failed">未通过</option></select><label for="fc-note">检查依据与问题</label>${commentQuickActions("fc-note")}<textarea id="fc-note" required></textarea><button>保存检查记录</button>${btn('取消','fc-back')}</form>`}}catch(err){toast(err.message);b.disabled=false}});
document.addEventListener('submit',async e=>{if(!['fc-form','fc-review-form'].includes(e.target.id))return;e.preventDefault();const f=e.target;try{if(f.id==='fc-form'){const card={nodeId:$('#fc-node').value,recipeId:$('#fc-recipe').value||undefined,panels:[]};for(const k of ['title','purpose','source','method','conventions'])card[k]=$('#fc-'+k).value;f.querySelectorAll('[data-fc-panel]').forEach(el=>{const i=Number(el.dataset.fcPanel);card.panels[i]||={};card.panels[i][el.dataset.field]=el.value});await fcWrite({action:'save',id:f.dataset.id||undefined,card})}else await fcWrite({action:'review',id:f.dataset.id,outputId:f.dataset.output,check:$('#fc-check').value,status:$('#fc-status').value,note:$('#fc-note').value})}catch(err){toast(err.message)}});

function fcFiles(c){const f=c.fileState;if(!f)return '<p>手工数据快照</p>';return `<p><strong>${f.missing?'源文件缺失':f.scriptChanged?'脚本已变化，需核对新版本':c.outputs.some(o=>o.stale)?'来源或卡片已变更，旧输出已失效':'文件关联正常'}</strong></p><p>入口：${esc(c.current.recipeId)}。绘图参数以关联参数文件为准；卡片用途和结论仍需核查。</p>${(f.files||[]).map(x=>`<p>${esc(x.role)} · ${esc(x.path)}<br><small>${esc(x.error||x.sha256)}</small></p>`).join('')}`}
function fcOutput(o,c){if(!o.runDirectory)return '';const q=`project=${encodeURIComponent(currentId())}&card=${c.id}&output=${o.id}`;return `<p>独立生成目录：${esc(o.runDirectory)}</p><p><a href="/api/figure-output?${q}&format=png" target="_blank">PNG</a> · <a href="/api/figure-output?${q}&format=pdf" target="_blank">PDF</a> · <a href="/api/figure-output?${q}" target="_blank">SVG</a></p><details><summary>来源快照与计算检查（不代表作者验收）</summary><pre>${esc(JSON.stringify({sources:o.sourceFiles,checks:o.calculationChecks},null,2))}</pre></details>`}
setInterval(async()=>{if(document.hidden||fcBusy||!$('#modal')?.open||!$('#fc-list'))return;try{const next=await api('/api/figure-cards?project='+encodeURIComponent(currentId()));const changed=JSON.stringify(next.cards)!==JSON.stringify(fcView.cards);if(changed){fcView=next;const scroll=$('#modal').scrollTop;fcRender();$('#modal').scrollTop=scroll;$('#fc-source-notice').textContent='已重新核对：来源或卡片发生变化，请检查失效提示。'}}catch(e){const n=$('#fc-source-notice');if(n)n.textContent='来源核对暂不可用：'+e.message}},30000);

function fcStatus(c){return c.fileState?.missing?'源文件缺失，不能生成':c.fileState?.scriptChanged?'脚本已变化，需核对后生成':c.outputs.some(o=>o.stale)?'有失效输出，请重新生成或查看最新版本':c.fileState?'文件关联正常':'手工数据快照'}
async function fcCheckBadge(){const id=currentId();if(!syncReady||document.hidden||!$('#fc-source-badge'))return;try{const r=await api('/api/figure-cards?project='+encodeURIComponent(id));if(id!==currentId()||!$('#fc-source-badge'))return;const n=r.cards.filter(c=>c.fileState&&!c.fileState.ready||c.outputs.some(o=>o.stale)).length;$('#fc-source-badge').textContent=`${r.cards.length} 张图表卡 · ${n?n+' 张含来源问题或失效输出':'来源与版本已核对'}`;}catch{$('#fc-source-badge')?.replaceChildren(document.createTextNode('来源暂未核对，请打开图表信息卡重试'))}}
setInterval(fcCheckBadge,30000);

// Reader-oriented preparation: guidance and AI reports, no required input form.
const readerLeft=pwLeft;pwLeft=function(){readerLeft();const n=bpNode(),host=$(pw.view==='manuscript'?'#pw-manuscript':'#pw-argument');if(!host||!n)return;const g=PaperPresets.readerWorkflow,r=state.paperWorkflow?.nodes?.[n.id]?.readiness;host.insertAdjacentHTML('afterbegin',`<section class="pw-material-section"><h3>${pw.view==='manuscript'?'读者视角成稿':'材料准备与成稿条件'}</h3><p>AI按需读取已有思路、批注、数据和文献。无需重复填表；只补真正缺少的内容。</p>${btn(pw.view==='manuscript'?'复制AI成稿任务':'复制AI检查任务','reader-task')}<small>复制后在AI对话中发送；此按钮不自动运行检查。</small><details><summary>材料准备与判断依据</summary><ul>${g.preparation.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><p>检查：${g.criteria.map(esc).join('、')}。状态为具备条件、部分可写或继续论证；并非必须切换阶段。</p></details><details><summary>执行规则与常用句式</summary>${g.sections.map(x=>`<details><summary>${esc(x.title)}</summary><pre style="white-space:pre-wrap;font:inherit">${esc(x.body)}</pre></details>`).join('')}</details><details ${r?'open':''}><summary>最近一次AI核查</summary>${r?`<p>${esc(r.status)} · ${esc(r.actor)}<br>依据项目版本 ${r.checkedRevision}，${esc(r.at)}；材料变化后需重新核查。</p><p>${esc(r.evidence)}</p><p>缺口：${esc(r.gaps||'未记录')}</p><p>下一步：${esc(r.next||'未记录')}</p>`:'<p>尚未检查。没有记录不代表材料不足。</p>'}</details></section>`)};
document.addEventListener('click',async e=>{if(!e.target.closest('[data-action="reader-task"]'))return;const n=bpNode();const text=`请处理序章项目 ${currentId()} 的章节 ${n.id}（${n.part}）。先确认项目，再按需读取read_project_section的argument和rules（传当前nodeId，优先读取layered中的通用、类型、本章及有效项目规则和章节任务；paper.readerWorkflow为完整参考），以及相关批注、正文、素材、数据与文献；不要要求我重新填写已有资料。${pw.view==='manuscript'?'使用argument-to-manuscript技能：先判断材料充分性，再按读者理解顺序安排并完成本节成稿；遵循项目已有修改和审阅流程。':'检查材料准备与成稿条件，不修改论文。'}给出具备成稿条件／可以部分成稿／需要继续论证的判断、来源依据和具体缺口，并用save_paper_readiness保存核查结果（使用最新revision及唯一requestId），不替我验收。缺少材料不得编造；未读取不表示不存在。`;try{await navigator.clipboard.writeText(text);toast('已复制，请在AI对话中发送')}catch{$('#modal').innerHTML='<h2>AI任务</h2><pre style="white-space:pre-wrap">'+esc(text)+'</pre>'+btn('关闭','close');$('#modal').showModal()}});

// Layered writing rules and chapter responsibilities share the AI read model.
const organizedLeft=pwLeft;pwLeft=function(){organizedLeft();const n=bpNode(),host=$('#pw-left');if(!n||!host)return;const o=PaperPresets.organization(state,n.id),c=o.chapters[0];host.querySelector('.pw-rules')?.remove();host.querySelectorAll('details').forEach(d=>{if(d.querySelector(':scope > summary')?.textContent==='执行规则与常用句式')d.remove()});const groups=(xs)=>xs.map(x=>`<details><summary>${esc(x.title)}</summary><div style="white-space:pre-wrap">${esc(x.body)}</div></details>`).join('');const rules=state.knowledge.filter(k=>k.kind==='写作原则'&&k.lifecycle!=='superseded'&&(!k.nodeId||k.nodeId===n.id));const box=document.createElement('section');box.className='pw-material-section';box.id='pw-rule-layers';box.innerHTML=`<h3>章节任务与规则 · ${esc(n.part)}</h3><details><summary>本章任务安排</summary><small>${esc(c.taskSource)} · ${esc(c.status)}</small><p style="white-space:pre-wrap">${esc(c.task||'AI可先读取现有正文、论证与批注整理任务，无需先填表。')}</p>${btn('调整本章任务','org-task')}${btn('查看全文分工','org-outline')}${btn('复制AI整理任务','org-copy')}</details><details><summary>本章规则 · ${esc(c.chapterRules.name)}</summary><ul>${c.chapterRules.rules.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>${c.chapterRules.details.map(t=>`<details><summary>${esc(t.split('\n')[0].replace('### ',''))}</summary><p style="white-space:pre-wrap">${esc(t.split('\n').slice(1).join('\n'))}</p></details>`).join('')}<small>章节类型可在“调整本章任务”中修改。</small></details><details><summary>通用规则</summary><ul></ul></details><details><summary>论文类型规则 · ${esc(o.type.name)}</summary>${groups(o.type.rules)}${PaperPresets.manuscriptRules.map(r=>`<details><summary>${esc(r.title)}</summary><p>${esc(r.body)}</p></details>`).join('')}</details><details open><summary>本项目规则 · 全文与本章</summary><p>写一句要求即可；停用后保留记录，AI不再按它执行。</p>${btn('添加项目规则','org-rule')}${rules.map(r=>`<section><p>${esc(r.body||r.title)}</p><small>${r.nodeId?'本章':'全文'} · ${r.enabled===false?'已停用':'使用中'}</small>${btn('修改','org-rule',`data-id="${esc(r.id)}"`)}${btn(r.enabled===false?'启用':'停用','org-toggle',`data-id="${esc(r.id)}"`)}</section>`).join('')||'<p>暂无规则。</p>'}</details>`;host.querySelector('.pw-chapter-select').after(box);};
document.addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b||!b.dataset.action.startsWith('org-'))return;const n=bpNode(),a=b.dataset.action;try{if(a==='org-toggle'){const r=state.knowledge.find(k=>k.id===b.dataset.id);PaperPresets.organize(state,{action:'toggle',id:r.id,enabled:r.enabled===false,reason:'用户切换规则状态'});save('调整项目规则启用状态');pwLeft();return;}if(a==='org-copy'){const text=`请读取项目 ${currentId()} 的read_project_section rules（nodeId=${n.id}）和argument，以及必要的正文、批注和素材。按layered中的通用、论文类型、本章及有效项目规则，先整理全文章节任务与本章分工，复用已有材料，只提出真正缺口；用update_paper_organization保存task，status为待讨论，不修改论文，不自动确认。`;try{await navigator.clipboard.writeText(text);toast('已复制AI整理任务')}catch{$('#modal').innerHTML='<pre style="white-space:pre-wrap">'+esc(text)+'</pre>'+btn('关闭','close');$('#modal').showModal()}return;}if(a==='org-outline')return;const r=state.knowledge.find(k=>k.id===b.dataset.id),c=PaperPresets.organization(state,n.id).chapters[0],task=a==='org-task';$('#modal').innerHTML=`<h2>${task?'调整本章任务':'项目规则'}</h2><form id="org-form" data-mode="${task?'task':'rule'}" data-id="${esc(r?.id||'')}" data-node="${esc(n.id)}"><label>${task?'章节类型':'适用范围'}<select name="scope">${task?Object.entries(PaperPresets.chapterKinds).map(([k,v])=>`<option value="${k}" ${c.kind===k?'selected':''}>${esc(v.name)}</option>`).join(''):'<option value="">全文</option>'+state.blueprint.nodes.map(v=>`<option value="${esc(v.id)}" ${r?.nodeId===v.id?'selected':''}>${esc(v.part)}</option>`).join('')}</select></label><label>${task?'任务安排（可直接修改已有内容）':'规则内容'}<textarea name="text" rows="8" required maxlength="100000">${esc(task?c.task:r?.body||r?.title||'')}</textarea></label><button type="submit">保存</button>${btn('取消','close')}</form>`;$('#modal').showModal();}catch(err){toast(err.message)}});
document.addEventListener('submit',e=>{if(e.target.id!=='org-form')return;e.preventDefault();const f=e.target,d=new FormData(f),task=f.dataset.mode==='task';try{PaperPresets.organize(state,{action:f.dataset.mode,id:f.dataset.id||undefined,nodeId:task?f.dataset.node:String(d.get('scope')),kind:task?String(d.get('scope')):undefined,text:String(d.get('text')),status:'已确认',requestId:crypto.randomUUID(),reason:'用户编辑'+(task?'章节任务':'项目规则')});save(task?'保存章节任务安排':'保存项目规则');$('#modal').close();pwLeft();}catch(err){toast(err.message)}});

// Optional task guide: no persisted stage or mandatory intake.
const thesisGuideLeft=pwLeft;pwLeft=function(){thesisGuideLeft();const host=$('#pw-left');if(!host||host.querySelector('#pw-thesis-guide'))return;const g=PaperPresets.projectGuide;const box=document.createElement('section');box.id='pw-thesis-guide';box.className='pw-material-section';box.innerHTML=`<details><summary>新项目引导 · ${esc(g.title)}</summary><p>${esc(g.intro)}</p><p>按钮复制任务，发送给AI后执行；不会自动改稿。</p>${g.items.map(x=>`<details><summary>${esc(x.title)}</summary><p>${esc(x.task)}</p><small>按需技能：${esc(x.skills)}</small><p>${btn('复制这项AI任务','thesis-task',`data-guide="${esc(x.id)}"`)}</p></details>`).join('')}</details>`;host.prepend(box);};
document.addEventListener('click',async e=>{const b=e.target.closest('[data-action="thesis-task"]');if(!b)return;const g=PaperPresets.projectGuide,x=g.items.find(x=>x.id===b.dataset.guide);if(!x)return;const text=`请处理序章项目 ${currentId()} 的“${x.title}”。先核对项目身份，读取read_project_section rules中的paper.projectGuide及当前有效规则，再按需读取已有论文、论证、批注、文件与数据。${x.task}
按需使用：${x.skills}，先读对应SKILL.md，遵循用户语言和项目规则。${g.policy}
本次先在对话展示结果供讨论，不修改论文或自动保存项目状态。`;try{await navigator.clipboard.writeText(text);toast('任务已复制，请发送给AI')}catch{$('#modal').innerHTML='<h2>AI任务</h2><pre style="white-space:pre-wrap">'+esc(text)+'</pre>'+btn('关闭','close');$('#modal').showModal()}});

// Keep mode switches and annotation tools in one sticky region.
let pwToolsObserver=null;
function pwMountToolsDock(){const controls=$('.pw-controls'),toolbar=$('#content > .toolbar');if(!controls||!toolbar)return;const dock=document.createElement('div');dock.className='pw-tools-dock';dock.setAttribute('aria-label','论文工作区工具');controls.before(dock);dock.append(controls,toolbar);const measure=()=>{const h=Math.ceil(dock.getBoundingClientRect().height);$('#content')?.style.setProperty('--pw-tools-height',h+'px')};measure();pwToolsObserver=new ResizeObserver(measure);pwToolsObserver.observe(dock);};


// Batch selection is transient and project-scoped; deletion retains source and history.
document.addEventListener('change',e=>{const id=e.target.dataset.pwBatchId;if(!id)return;const b=pwBatchState();if(e.target.checked)b.ids.add(id);else b.ids.delete(id);document.querySelectorAll('[data-action="pw-batch-delete"]').forEach(button=>{button.textContent='删除所选（'+b.ids.size+'）';button.disabled=!b.ids.size})});
document.addEventListener('click',e=>{const a=e.target.closest('[data-action]')?.dataset.action;if(!a?.startsWith('pw-batch-'))return;const b=pwBatchState();
 if(a==='pw-batch-single'){const id=e.target.closest('[data-action]').dataset.id;if(!allComments().some(c=>c.id===id))return;const d=$('#modal');d.pwBatchDelete={key:pwKey(),ids:[id]};d.innerHTML=`<h2>删除这条批注？</h2><p>带删除线的原句将从预览移除。删除表示满意。标过“记录一下”的批注和改文保留在学习库。</p><div class="actions">${btn('确认删除','pw-batch-confirm')}${btn('取消','close')}</div>`;d.showModal()}
 if(a==='pw-batch-toggle'){b.active=!b.active;b.ids.clear();pwBatchPanel()}
 if(a==='pw-batch-all'){allComments().filter(c=>pwRole(c)===e.target.closest('[data-action]').dataset.role).forEach(c=>b.ids.add(c.id));pwBatchPanel()}
 if(a==='pw-batch-clear'){b.ids.clear();pwBatchPanel()}
 if(a==='pw-batch-delete'&&b.ids.size){const d=$('#modal');d.pwBatchDelete={key:pwKey(),ids:[...b.ids]};d.innerHTML=`<h2>删除选中的 ${b.ids.size} 条批注？</h2><p>带删除线的原句将从预览移除。删除表示满意。标过“记录一下”的批注和改文保留在学习库。</p><div class="actions">${btn('确认删除','pw-batch-confirm')}${btn('取消','close')}</div>`;d.showModal()}
 if(a==='pw-batch-confirm'){const d=$('#modal'),pending=d.pwBatchDelete;d.pwBatchDelete=null;if(!pending||pending.key!==pwKey()){d.close();return}const valid=new Set(allComments().map(c=>c.id)),ids=pending.ids.filter(id=>valid.has(id));if(!ids.length){d.close();return}const blocks=new Set(allComments().filter(c=>ids.includes(c.id)).flatMap(c=>(c.segments||[]).map(s=>s.block)));
 const time=new Date().toISOString();for(const id of ids)state.overrides[id]={...state.overrides[id],deletedAt:time};if(ids.includes(selected))selected=null;b.ids.clear();d.close();save('批量删除批注 '+ids.join('、')+'；历史记录保留');for(const block of blocks){const el=document.querySelector('[data-pid="'+CSS.escape(block)+'"]');if(el&&P[block])el.innerHTML=rich(P[block])}if(softwareProject())renderContent();else pwBatchPanel();toast('已移出列表，正在保存；保存结果见页面状态')}
});

document.addEventListener('toggle',e=>{
 const el=e.target;if(!el.matches?.('details.pw-batch-tools[data-batch-role]')||!el.isConnected)return;
 pw.batchToolsOpen||={};pw.batchToolsOpen[el.dataset.batchRole]=el.open;pwSave();
 if(typeof pnSchedule==='function')pnSchedule();
},true);

document.addEventListener('click',event=>{
 const b=event.target.closest('[data-action="mark-lesson"]');
 if(!b)return;
 event.preventDefault();event.stopImmediatePropagation();
 const id=b.dataset.id,c=allComments().find(x=>x.id===id);
 if(!c||TemplateFeatures.family(state)!=='paper')return;
 const learningMarked=!c.learningMarked;
 state.overrides[id]={...state.overrides[id],learningMarked};
 b.textContent=learningMarked?'★ 已记录':'记录一下';
 b.setAttribute('aria-pressed',String(learningMarked));
 save((learningMarked?'记录批注案例 ':'取消记录批注案例 ')+id);
},true);
