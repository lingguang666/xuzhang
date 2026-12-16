// A single navigation and chapter shell for every paper chapter.
const wlFields=[['recognition','本章要建立的具体认识'],['order','读者的理解顺序与段落安排'],['explanations','解释、推导与关键联系'],['materials','材料、图表及其作用'],['preserve','保留的导师表述与已有论证'],['numbers','数值概括与认识提炼'],['transitions','章节衔接与避免重复'],['feedback','根据成稿发现的方案调整']];
async function wlRuleSave(action){
 const id=currentId(),app=$('#app');
 app.inert=true;
 try{
  await flushSaves();
  if(id!==currentId()||syncBusy||syncError||Object.keys(pending).length)throw Error('请先完成当前修改的保存');
  const result=await api('/api/writing-rule',{...action,projectId:id,baseRevision:versions[id],requestId:crypto.randomUUID(),reason:'用户编辑写作规则'});
  if(id!==currentId())throw Error('项目已切换，请重新读取');
  state.knowledge=result.project.state.knowledge;
  state.paperOrganization=result.project.state.paperOrganization;
  versions[id]=result.revision;projectCatalog[id]=structuredClone(state);
  rememberRecoveryBase(id,result.revision,result.project.state);syncStatus();
 }finally{app.inert=false}
}
function renderProjectRules(panel,onSaved){
 const rules=state.knowledge.filter(r=>r.kind==='写作原则'&&r.lifecycle!=='superseded');
 const chapters=state.blueprint?.nodes||[];
 const names=new Map(chapters.map(n=>[n.id,n.part||n.title||n.id]));
 const scope=id=>id?(names.get(id)||id):'全文';
 panel.innerHTML=`<div class="rc-row"><h2>项目规则</h2>${btn('添加规则','wl-rule','class="primary"')}</div>
  <p class="muted">只在当前项目生效，可限定适用章节。停用后保留原文。</p>
  ${rules.map(r=>`<article><small>${esc(scope(r.nodeId))} · ${r.enabled===false?'已停用':'使用中'}</small>
    <p class="rc-text">${esc(r.body||r.title)}</p>
    ${btn('编辑','wl-rule',`data-id="${esc(r.id)}"`)}
    ${btn(r.enabled===false?'启用':'停用','wl-toggle-rule',`data-id="${esc(r.id)}"`)}
  </article>`).join('')||'<p>还没有项目规则。</p>'}`;
 async function commit(action){
  try{await wlRuleSave(action);if(panel.isConnected)onSaved()}
  catch(err){if(panel.isConnected)toast(err.message)}
 }
 panel.onclick=e=>{
  const button=e.target.closest('[data-action]'),action=button?.dataset.action;
  if(action==='rc-cancel')return renderProjectRules(panel,onSaved);
  if(!['wl-rule','wl-toggle-rule'].includes(action))return;
  const id=button.dataset.id,r=rules.find(x=>x.id===id);
  if(id&&!r)return toast('规则已变化，请重新打开项目规则');
  if(action==='wl-toggle-rule')return commit({action:'toggle',id,enabled:r.enabled===false});
  panel.innerHTML=`<h2>${r?'编辑':'添加'}项目规则</h2><form id="wl-rule-form" data-id="${esc(id)}">
   <label>适用范围<select name="scope"><option value="">全文</option>
    ${chapters.map(n=>`<option value="${esc(n.id)}" ${n.id===r?.nodeId?'selected':''}>${esc(n.part||n.title||n.id)}</option>`).join('')}
    ${r?.nodeId&&!chapters.some(n=>n.id===r.nodeId)?'<option value="" selected disabled>原章节已移除，请重新选择</option>':''}
   </select></label>
   <label>规则内容<textarea name="text" required maxlength="100000" rows="6">${esc(r?.body||r?.title||'')}</textarea></label>
   <button class="primary" type="submit">保存规则</button>${btn('取消','rc-cancel')}</form>`;
  const form=panel.querySelector('form');
  form.onsubmit=event=>{
   event.preventDefault();
   if(form.elements.scope.selectedOptions[0]?.disabled)return toast('请选择适用范围');
   commit({action:'rule',id,text:form.elements.text.value,nodeId:form.elements.scope.value,status:'已确认'});
  };
  form.elements.text.focus();
 };
}
const wlChapterViews=new Set(['materials','draft','plan','content']);
function wlTab(){if(wlChapterViews.has(pw.chapterView))return pw.chapterView;if(pw.view==='argument')return adOpen()?'draft':'materials';const saved=pw.workspaceTab?.[ccKey()];return wlChapterViews.has(saved)?saved:((ResultsWorkspace.config(state,bpNode())?rwStage()==='manuscript':pw.compositionTabs?.[ccKey()]==='content')?'content':'plan');}
// A project-wide view choice drives chapter-specific presentation adapters.
// Browsing another chapter does not write its content or start a writing task.
function wlApplyChapterView(){
 if(softwareProject()||page!=='review'||fmActive()||!bpNode())return;
 const tab=wlTab();pw.chapterView=tab;pw.view=['materials','draft'].includes(tab)?'argument':'manuscript';
 pw.workspaceTab||={};pw.workspaceTab[ccKey()]=tab;
 pw.explanationOpen||={};pw.explanationOpen[adKey()]=tab==='draft';
 pw.compositionTabs||={};pw.compositionTabs[ccKey()]=tab==='content'?'content':'plan';
 pw.resultsTab||={};pw.resultsTab['v2:'+currentId()+':'+bpNode().id+':manuscript']=tab==='content'?'manuscript':'plan';
 pwSave();
}
// The sidebar follows the same chapter order as the manuscript preview.
// Chapter IDs, storage order and per-chapter drafts remain untouched.
function wlNavigation(nav){
 const family=TemplateFeatures.family(state),paper=family==='paper',general=PaperPresets.generalWriting(state);
 const workspace=({presentation:'汇报工作区',general:'文稿工作区'})[family]||'论文工作区';
 const preview=btn('全文预览','wh-preview'),outline=btn('全文框架','org-outline'),references=btn('参考文献','wl-references');
 const chapters=paper?FullManuscript.entries(state):state.blueprint.nodes.filter(n=>!n.mergedInto);
 const currentNode=page==='review'&&!fmActive()?bpNode()?.id:null;
 const links=chapters.map(n=>{
  const id=paper?n.nodeId:n.id,name=n.part||n.title||id;
  const label=paper&&name==='参考文献'?'参考文献（章节）':name;
  return btn(esc(label),'wl-chapter',`data-node="${esc(id)}" aria-current="${id===currentNode?'page':'false'}"`);
 }).join('');
 nav.innerHTML=(!paper&&general?preview:'')
  +btn(workspace,'nav','data-page="blueprint"')
  +`<div class="wl-chapters" role="group" aria-label="${workspace}">${paper?preview:outline}${links}${paper?references:''}</div>`
  +(paper?outline+btn('术语与翻译','studio-language'):general?'':preview)
  +btn('素材管理','nav','data-page="assets"')+(paper?'':references)
  +btn(paper?'规则中心':'写作规则','wl-rules');
 const current=({outline:'[data-action=org-outline]','paper-language':'[data-action=studio-language]',rules:'[data-action=wl-rules]'})[page]||(fmActive()?'[data-action="wh-preview"]':page==='review'||page==='blueprint'?'[data-page="blueprint"]':page==='assets'?'[data-page="assets"]':null);
 if(current){const link=nav.querySelector(current);link?.classList.add('active');link?.setAttribute('aria-current','page');}
}
function wlMount(){if(softwareProject())return;const header=$('.main > header .actions');if(header&&!header.querySelector('[data-action="fm-export-word"]'))header.insertAdjacentHTML('afterbegin',btn('导出 Word','fm-export-word'));document.querySelectorAll('.workspace-tabs').forEach(x=>x.remove());const nav=$('aside.nav nav');if(nav)wlNavigation(nav);
 document.querySelectorAll('[data-action="wl-tab"]').forEach(x=>x.remove());
 if(page!=='review'||fmActive()||!bpNode()){document.body.classList.remove('wl-chapter');return;}document.body.classList.add('wl-chapter');const paper=$('.paper'),tab=wlTab();if(!paper)return;const controls=$('.pw-control-left');if(controls){controls.querySelectorAll('[data-action="wl-tab"]').forEach(x=>x.remove());controls.insertAdjacentHTML('afterbegin',[['materials','论证材料'],['draft',MaterialAnalysis.primary(state)?'资料分析':'论证草稿'],['plan','写作方案'],['content','成稿内容']].map(([id,label])=>btn(label,'wl-tab',`data-tab="${id}" aria-pressed="${tab===id}"`)).join(''));}$('.pagehead h1').textContent=bpNode().part||bpNode().title;$('.pagehead small')?.replaceChildren(document.createTextNode(MaterialAnalysis.primary(state)?'在对话中分析资料，在这里查阅依据、组织成稿。':'材料、论证、方案与成稿共用同一章节记录。'));if(tab==='content')pwNoteButton();
 if(tab==='plan'){const n=bpNode(),key=ccKey(),d=pw.briefEdits?.[key]?.document||WritingBrief.read(state,n.id);paper.innerHTML=`<h2>写作方案</h2><p>确定本章任务、论证顺序和材料的作用。</p>${(PaperPlan.applies(state)?[['task','章节任务'],...wlFields]:wlFields).map(([k,l])=>`<label>${l}<textarea rows="3" data-wl-brief="${k}">${esc(k==='task'?(d.task??PaperPlan.read(state).chapters.find(c=>c.id===n.id)?.task??''):d[k]||'')}</textarea></label>`).join('')}<div class="actions">${btn('保存写作方案','wl-save-brief')}${btn('读取已有编排方案','wl-legacy-plan')}</div><p role="status">${pw.briefEdits?.[key]?'本地修改尚未保存':'已读取共用写作方案'}</p>`;}
 if(tab==='plan'&&TemplateFeatures.family(state)==='paper')mountParagraphPlan(paper);
 if(tab==='content'){const c=FullManuscript.entries(state).find(c=>c.nodeId===bpNode().id);paper.innerHTML=`<h2>成稿内容</h2>${c?.rows.map(r=>`<section class="fm-section"><div class="fm-edit-tools">${btn('编辑本节','fm-edit')}<span role="status"></span></div><div class="mp-preview" data-manuscript-preview="chapter" data-manuscript-node="${esc(r.nodeId)}" data-results-section="${esc(r.sectionId)}">${pwColorPreview(r.text,r.nodeId,r.sectionId)}</div></section>`).join('')||'<p>本章尚无已保存成稿。可由 AI 根据写作方案生成并保存。</p>'}`;paper.querySelectorAll('.fm-edit-tools').forEach(bar=>bar.fmHost=bar.nextElementSibling);pwInlineNotes();if(TemplateFeatures.family(state)==='paper')mountOriginalProtection(paper,c);}
 if(TemplateFeatures.family(state)==='paper')studioPage(paper,tab);
}
const wlMat=matMount;matMount=function(){wlMat();wlMount();};
// Compact tools apply equally to chapter pages and the full manuscript.
let wlCommentGroup=null;
function wlCloseCommentMenu(group=wlCommentGroup){
 if(!group)return;group.open=false;group.querySelector('summary')?.setAttribute('aria-expanded','false');
 const menu=group.querySelector('.wl-comment-actions');if(typeof menu?.hidePopover==='function'&&menu.matches(':popover-open'))menu.hidePopover();
 if(wlCommentGroup===group)wlCommentGroup=null;
}
function wlPositionCommentMenu(){
 const group=wlCommentGroup,menu=group?.querySelector('.wl-comment-actions');
 if(!group?.isConnected||!group.open||typeof menu?.showPopover!=='function'||!menu.matches(':popover-open'))return;
 const anchor=group.querySelector('summary').getBoundingClientRect(),viewport=window.visualViewport;
 const edge=8,gap=6,leftEdge=(viewport?.offsetLeft||0)+edge,topEdge=(viewport?.offsetTop||0)+edge;
 const width=viewport?.width||window.innerWidth,height=viewport?.height||window.innerHeight;
 const rightEdge=leftEdge+width-edge*2,bottomEdge=topEdge+height-edge*2;
 if(anchor.bottom<topEdge||anchor.top>bottomEdge){wlCloseCommentMenu(group);return;}
 menu.style.maxWidth=Math.max(1,width-edge*2)+'px';menu.style.minWidth=Math.min(180,Math.max(1,width-edge*2))+'px';
 const naturalHeight=menu.scrollHeight+2,below=Math.max(0,bottomEdge-anchor.bottom-gap),above=Math.max(0,anchor.top-topEdge-gap);
 const upwards=below<Math.min(naturalHeight,180)&&above>below;
 let available=upwards?above:below,placement=upwards?'above':'below';
 if(available<Math.min(naturalHeight,360)){available=height-edge*2;placement='viewport';}
 menu.style.maxHeight=Math.max(1,Math.min(360,available))+'px';
 const rect=menu.getBoundingClientRect(),left=Math.min(Math.max(leftEdge,anchor.right-rect.width),Math.max(leftEdge,rightEdge-rect.width));
 let top=placement==='viewport'?topEdge:upwards?anchor.top-gap-rect.height:anchor.bottom+gap;
 top=Math.min(Math.max(topEdge,top),Math.max(topEdge,bottomEdge-rect.height));
 menu.style.left=left+'px';menu.style.top=top+'px';menu.dataset.placement=placement;
}
function wlSyncCommentMenu(group){
  const menu=group.querySelector('.wl-comment-actions');group.querySelector('summary')?.setAttribute('aria-expanded',String(group.open));
  if(!group.open){wlCloseCommentMenu(group);return;}
  if(!group.isConnected)return;
  if(wlCommentGroup&&wlCommentGroup!==group)wlCloseCommentMenu();wlCommentGroup=group;
  if(menu&&typeof menu.showPopover==='function'){if(!menu.matches(':popover-open'))menu.showPopover();wlPositionCommentMenu();}
}
document.addEventListener('toggle',e=>{
 if(e.target.matches?.('.wl-comment-tools'))wlSyncCommentMenu(e.target);
 else if(e.target.matches?.('.wl-comment-actions[popover]')&&e.newState==='closed'&&!e.target.matches(':popover-open'))wlCloseCommentMenu(e.target.closest('.wl-comment-tools'));
},true);
document.addEventListener('click',e=>{
 const summary=e.target.closest?.('.wl-comment-tools>summary');
 if(summary){e.preventDefault();const group=summary.parentElement;group.open=!group.open;wlSyncCommentMenu(group);return;}
 if(wlCommentGroup&&(!wlCommentGroup.contains(e.target)||e.target.closest?.('[data-action="pw-authors"]')))wlCloseCommentMenu();
},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&wlCommentGroup&&!document.querySelector('dialog[open]')){e.preventDefault();const summary=wlCommentGroup.querySelector('summary');wlCloseCommentMenu();summary?.focus();}});
window.addEventListener('resize',wlPositionCommentMenu);
window.addEventListener('scroll',e=>{if(!(e.target instanceof Node)||!wlCommentGroup?.querySelector('.wl-comment-actions')?.contains(e.target))wlPositionCommentMenu();},{capture:true,passive:true});
window.visualViewport?.addEventListener('resize',wlPositionCommentMenu);
window.visualViewport?.addEventListener('scroll',wlPositionCommentMenu);
function wlCompactTools(){if(wlCommentGroup&&!wlCommentGroup.isConnected)wlCommentGroup=null;const controls=$('.pw-controls');document.body.classList.toggle('wl-nav-hidden',!!controls&&!softwareProject()&&pw.navigationHidden===true);if(softwareProject()||!controls)return;
 controls.querySelectorAll('[data-action="fm-open"],[data-action="pw-strike-add"],[data-action="pw-strike-remove"],[data-pw-toggle="leftOpen"]').forEach(b=>b.remove());document.querySelectorAll('[data-action="evidence-selection"]').forEach(b=>b.remove());
 let top=$('.wl-upper-tools');if(!top){top=document.createElement('div');top.className='wl-upper-tools';controls.prepend(top);}top.innerHTML=btn('左栏','wl-navigation',`aria-pressed="${!pw.navigationHidden}" aria-label="展开或收起左栏"`);
 const right=$('.pw-control-right');if(right&&!right.querySelector('.wl-comment-tools')){const group=document.createElement('details');group.className='wl-comment-tools';group.innerHTML='<summary aria-controls="wl-comment-menu" aria-expanded="false">批注</summary><div id="wl-comment-menu" class="wl-comment-actions" role="group" aria-label="批注设置"></div>';const actions=group.lastElementChild;if(typeof actions.showPopover==='function')actions.setAttribute('popover','manual');while(right.firstChild)actions.append(right.firstChild);right.append(group);}
 pwStrikeButtons();
}
document.addEventListener('click',e=>{if(e.target.closest('[data-action="wl-navigation"]')){pw.navigationHidden=!pw.navigationHidden;pwSave();wlCompactTools();}});
document.addEventListener('click',e=>{const button=e.target.closest('[data-action="pw-view"]');if(!button)return;const tab=wlTab();pw.chapterView=button.dataset.view==='argument'?(tab==='draft'?'draft':'materials'):(tab==='content'?'content':'plan');pwSave();},true);
document.addEventListener('input',e=>{const key=e.target.dataset.wlBrief;if(!key)return;pw.briefEdits||={};const edit=pw.briefEdits[ccKey()]||={document:WritingBrief.read(state,bpNode().id),base:WritingBrief.base(state,bpNode().id)};edit.document[key]=e.target.value;pwSave();});
document.addEventListener('click',async e=>{const b=e.target.closest('[data-action]'),a=b?.dataset.action;if(!a?.startsWith('wl-')||['wl-rule','wl-rules','wl-toggle-rule'].includes(a))return;try{
 if(a==='wl-save-brief'){const edit=pw.briefEdits?.[ccKey()];if(!edit)return;if(WritingBrief.base(state,bpNode().id)!==edit.base)throw Error('写作方案已更新，本地编辑已保留，请核对后合并');const update={...edit.document};
 if(!edit.paragraphReviewed&&update.paragraphPlan===WritingBrief.read(state,bpNode().id).paragraphPlan)delete update.paragraphPlan;
 WritingBrief.save(state,bpNode().id,update,edit.base,{reviewed:!!edit.paragraphReviewed});edit.base=WritingBrief.base(state,bpNode().id);save('保存章节写作方案');await flushSaves();if(syncError||Object.keys(pending).length)throw Error('方案已保留在本地，数据库尚未确认保存');delete pw.briefEdits[ccKey()];pwSave();renderContent();return;}
 if(a==='wl-legacy-plan'){const n=bpNode(),old=ResultsWorkspace.config(state,n)?ResultsWorkspace.read(state,n,'chapter','plan'):ChapterComposition.read(state,n);const m=$('#modal');m.innerHTML='<h2>已有编排方案</h2><pre style="white-space:pre-wrap">'+esc(JSON.stringify(old,null,2))+'</pre>'+btn('关闭','close');m.showModal();return;}
 if(!fmFlush())return;
 if(a==='wl-references'){
  page='review';pw.view='manuscript';pw.fullPreview=true;pwSave();shell();
  $('aside.nav [data-action="wh-preview"]')?.classList.remove('active');
  $('aside.nav [data-action="wl-references"]')?.classList.add('active');
  // Measure after the preview has replaced the chapter controls. The dock
  // can wrap on narrow screens before its ResizeObserver runs.
  const dock=$('.pw-tools-dock');
  if(dock)$('#content')?.style.setProperty('--pw-tools-height',Math.ceil(dock.getBoundingClientRect().height)+'px');
  $('#fm-references')?.scrollIntoView();return;
 }
 if(a==='wl-chapter'){page='review';pw.fullPreview=false;pwSave();shell();const select=$('#pw-chapter');select.value=b.dataset.node;select.dispatchEvent(new Event('change',{bubbles:true}));return;}
 if(a==='wl-tab'){const t=b.dataset.tab;if(!wlChapterViews.has(t))return;pw.fullPreview=false;pw.chapterView=t;wlApplyChapterView();if(['plan','content'].includes(t)){state.chapterCheckRequests||={};if(!state.chapterCheckRequests[bpNode().id]){state.chapterCheckRequests[bpNode().id]={requestedAt:new Date().toISOString(),status:'pending'};save('准备成稿对话检查');}}renderContent();}
 }catch(err){toast(err.message);}});

function ruleCenterContent(d,index){
 if(index===0){
  const labels={common:'通用原则',paper:'论文模板'},phases=['论证打磨','论证到成稿','成稿检查'];
  return `<h2>核心规则</h2>
   <p class="muted">本机论文项目共用。每行一条，保存后从下一次写作起使用。</p>
   <form id="rc-core-form">
    ${Object.entries(d.core).map(([key,items])=>`<label>${labels[key]} · ${items.length} 条
     <textarea id="rc-${esc(key)}" required rows="${Math.min(15,items.length+1)}">${esc(items.join('\n'))}</textarea></label>`).join('')}
    <button class="primary" data-rc="save" type="submit">保存核心规则</button><button type="reset">撤销输入</button>
   </form>
   <details><summary>统一规则索引 · ${d.rules.length} 项</summary>
    <input id="rc-query" type="search" aria-label="按规则内容检索" placeholder="按规则内容检索">
    ${d.rules.map(r=>`<article><small>${esc(r.id)} · ${esc(r.refs.map(x=>x.section||({common:'通用',paper:'论文',project:'项目'})[x.scope]||x.stage).join(' / '))}</small><p>${esc(r.text)}</p></article>`).join('')}
   </details>
   <h2>阶段细则原文</h2>
   ${d.phases.map((p,i)=>`<details><summary>${phases[i]} · v${esc(p.version)} · ${esc(p.hash.slice(0,10))}</summary><p class="rc-text">${esc(p.body)}</p></details>`).join('')}
   <h2>当前项目 · ${d.project.length} 条生效</h2>
   ${d.project.map(p=>'<p class="rc-text">'+esc(p.text)+'</p>').join('')||'<p class="muted">可在项目规则中添加全文或章节要求。</p>'}`;
 }
 if(index===1)return '<h2>学习素材</h2>'+
  d.topics.filter(t=>!t.topic.endsWith('-train')).map(t=>'<p>'+esc(t.name||t.topic)+' · '+t.count+' 条</p>').join('')+
  '<div id="feedback-search" role="search"><input type="search" name="term" aria-label="检索历史素材" placeholder="搜索原话、出处、批次"><button type="button">检索历史素材</button></div><div id="feedback-results"></div>';
 if(index===2)return '<h2>升级建议</h2>'+
  d.studies.map(t=>'<p>'+esc(t.subject||t.skill)+' · '+t.count+' 条 · '+(t.finished?'已结束':'处理中')+'</p>').join('')+
  '<p>在对话中发起“升级技能”，核对修改前后的案例后再决定是否采用候选规则。</p>';
 if(index===3)return '<section id="rc-tests">正在读取成稿与测试结果…</section>';
 return '<h2>核心规则版本</h2><p class="muted">本地 Git 保留每次修改。恢复旧内容会新增版本，阶段细则与项目规则保持不变。</p>'+
  (d.history.map((h,i)=>`<article><b>${esc(h.message)}</b> · ${esc(h.id.slice(0,10))}<p>${esc(h.date)}</p>${i?'<button data-compare="'+esc(h.id)+'">对比当前</button><pre></pre><button data-rc="'+esc(h.id)+'">恢复此版本</button>':'当前版本'}</article>`).join('')||'正在使用内置核心规则。首次编辑保存时会自动保存初始版本。');
}
function renderRuleCenter(host){
 const pid=currentId(),paper=TemplateFeatures.family(state)==='paper'&&!!state.project;
 const url='/api/rule-center?project='+encodeURIComponent(pid);
 const tabs=[
  [0,'生效规则'],[5,'项目规则','rc-project'],[1,'学习素材'],[6,'批注学习记录','learning-open'],
  [2,'升级建议'],[3,'能力测试'],[4,'版本历史']
 ].filter(([i])=>paper||i>=5);
 host.setAttribute('aria-labelledby','rc-page-title');
 host.innerHTML=`<div class="rc-row"><h1 id="rc-page-title">${paper?'规则中心':'写作规则'}</h1><small class="rc-version"></small></div>
  <div class="rc-tabs" role="group" aria-label="规则分区">${tabs.map(([i,label,action])=>
   `<button type="button" data-tab-rc="${i}" ${action?'data-action="'+action+'"':''}>${label}</button>`).join('')}</div>
  <div class="rc-body"></div>`;
 const tabsBar=host.querySelector('.rc-tabs'),body=host.querySelector('.rc-body'),version=host.querySelector('.rc-version');
 let data,index=-1;
 function invalidate(){data=null;version.textContent=''}
 function remember(current){data=current;version.textContent='综合版本 · '+data.version.slice(0,12)}
 async function show(next){
  index=next;
  tabsBar.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.tabRc===index)));
  const panel=document.createElement('section');
  body.replaceChildren(panel);
  const active=()=>pid===currentId()&&panel.isConnected;
  if(index===5){
   renderProjectRules(panel,()=>{invalidate();show(5);toast('项目规则已保存')});
   return;
  }
  if(index===6){
   panel.dataset.learningPane='';
   panel.addEventListener('learning-updated',invalidate);
   panel.textContent='正在读取批注学习记录…';
   try{await renderLearningRecords(panel)}catch(err){if(active())panel.textContent=err.message}
   return;
  }
  if(!data){
   panel.textContent='正在读取规则…';
   try{
    const current=await api(url);
    if(!active())return;
    remember(current);
   }catch(err){
    if(!active())return;
    panel.innerHTML=`<p role="alert">${esc(err.message)}</p><button>重新读取</button>`;
    panel.querySelector('button').onclick=()=>show(next);
    return;
   }
  }
  const d=data;
  panel.innerHTML=ruleCenterContent(d,index);
  const query=panel.querySelector('#rc-query');
  if(query)query.oninput=()=>query.parentNode.querySelectorAll('article').forEach(row=>row.hidden=!row.textContent.includes(query.value.trim()));
  if(index===2||index===3){
   const mentor=document.createElement('div');
   panel.prepend(mentor);
   api(url+'&mentor=1').then(({audit:a})=>{
    if(!a||!active())return;
    const e=esc;
    if(index===3){
     mentor.innerHTML=`<h3>导师改稿回归 · ${a.tests.filter(t=>t.pass).length} / ${a.tests.length}</h3><p>已学习案例，用于检查重复错误。结果只覆盖所示句子与给定上下文。</p>`+
      a.tests.map(t=>`<details><summary>${e(t.key+' '+t.side+' · '+t.context)} · ${t.pass?'通过':'待核查'}</summary><p>${e(t.quote)}</p></details>`).join('');
     return;
    }
    mentor.innerHTML=`<h3>两轮导师改稿 · ${a.proposals.filter(c=>d.activeTopics?.[c.title]).length} / ${a.proposals.length} 条生效</h3><p>有 ${esc(a.submitted)} 处修订前文字与提交稿相同。展开可核对当前规则与原始依据。</p>`+
     a.proposals.map(c=>`<details><summary>${e(c.title)} · ${d.activeTopics?.[c.title]?'已采用':'待核对'} · ${e(c.action)}</summary><p>${e(c.text)}</p>
      <p>对应规则 · ${e(d.activeTopics?.[c.title]||'当前版本中未找到原规则，请重新核对')}</p>
      ${c.refs.map(k=>{const r=a.evidence[k];return `<details><summary>${e(k)} · ${r.note?'批注':r.same?'提交稿同文':'反馈稿修订'}</summary><small>${e(r.source)}</small>${[['原话',r.note],['修订前',r.before],['修订后',r.after]].filter(x=>x[1]).map(([label,t])=>'<p><b>'+label+'</b> '+e(t)+'</p>').join('')}</details>`}).join('')}</details>`).join('');
   }).catch(err=>mentor.textContent=err.message);
  }
  if(index===3){
   const tests=panel.querySelector('#rc-tests');
   api(url+'&trace=1').then(r=>{
    const item=x=>`<p>“${esc(x.quote)}”<br><small>${esc(x.message)}</small></p>`;
    tests.innerHTML=`<h3>当前成稿 · ${r.count} 句，${r.issues.length} 处待复核</h3>
     <p>按可见正文扫描。提示需结合上下文判断，未命中也需语义审阅。</p>
     ${r.issues.map(item).join('')}
     <h3>自动检查样例 · ${r.cases.filter(c=>c.pass).length} / ${r.cases.length} 通过</h3>
     ${r.cases.map(c=>'<p>'+esc(c.label)+' · '+(c.pass?'通过':'未通过')+'　'+esc(c.text)+'</p>').join('')}
     <h3>近期改稿记录</h3><p>列出最近 30 次成稿变动。接口生成过规则包，仍需核对正文是否遵守。</p>
     ${r.events.map(e=>`<details><summary>稿件 v${e.revision} · ${esc(e.origin)} · 规则 ${esc(e.version.slice(0,12))} · 修改前 ${e.old.length} 处 / 修改后 ${e.current.length} 处</summary>
      ${e.tasks.map(t=>'<p>'+esc([t.nodeId,t.sectionId,t.packet?t.packet.name+' · '+t.packet.version.slice(0,12):'无同版本任务记录'].filter(Boolean).join(' / '))+'</p>').join('')}
      <strong>修改前待复核</strong>${e.old.map(item).join('')}<strong>修改后待复核</strong>${e.current.map(item).join('')}</details>`).join('')||'暂无改稿记录'}`;
   }).catch(e=>tests.textContent=e.message);
  }
  if(index===1){
   const search=panel.querySelector('#feedback-search'),term=search.querySelector('input'),out=panel.querySelector('#feedback-results');
   let seq=0;
   async function list(offset){
    const n=++seq;
    try{
     const r=await api(url+'&feedback='+encodeURIComponent(term.value)+'&offset='+offset);
     if(n!==seq||!active())return;
     out.innerHTML=`<p>共 ${r.total} 条 · 第 ${1+offset/10} 页</p>
      <button data-step="-10" ${offset?'':'disabled'}>上一页</button>
      <button data-step="10" ${offset+10<r.total?'':'disabled'}>下一页</button>
      ${r.items.map(t=>`<details><summary>${esc(t.text.slice(0,55))} ${t.refs.some(x=>x.training)?'· 已用于训练':''}</summary><small>${esc(t.source)} · ${esc(t.refs.map(x=>x.topic+' #'+x.position).join(' / '))}</small><p style="white-space:pre-wrap">${esc(t.text)}</p></details>`).join('')}`;
     out.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>list(offset+Number(b.dataset.step)));
    }catch(e){if(n===seq&&active())out.textContent=e.message}
   }
   search.querySelector('button').onclick=()=>list(0);
   term.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)list(0)};list(0);
  }
  panel.querySelectorAll('[data-compare]').forEach(b=>b.onclick=async()=>{
   try{
    const old=(await api(url+'&compare='+b.dataset.compare)).core,lines=[];
    for(const k of ['common','paper']){
     const label=k==='common'?'通用':'论文';
     for(const t of old[k])if(!d.core[k].includes(t))lines.push('− '+label+' '+t);
     for(const t of d.core[k])if(!old[k].includes(t))lines.push('+ '+label+' '+t);
    }
    b.nextElementSibling.textContent=lines.join('\n')||'条目内容一致';
   }catch(e){toast(e.message)}
  });
  const form=panel.querySelector('#rc-core-form');
  if(form){
   form.onsubmit=e=>{e.preventDefault();saveCore(form.querySelector('[data-rc]'))};
   form.onreset=()=>delete form.dataset.unsaved;
  }
  async function saveCore(b){
   if(!active())return;
   const save=b.dataset.rc==='save';
   const payload=save?{core:Object.fromEntries(['common','paper'].map(k=>[k,panel.querySelector('#rc-'+k).value.split('\n').map(t=>t.trim()).filter(Boolean)]))}:{restore:b.dataset.rc};
   if(!save&&!confirm('恢复此版本的核心规则？'))return;
   host.inert=true;
   try{
    const current=await api(url,{...payload,base:d.head});
    if(active()){remember(current);show(index);toast('核心规则已更新')}
   }catch(err){if(active())toast(err.message)}
   finally{host.inert=false}
  }
  if(index===4)panel.querySelectorAll('[data-rc]').forEach(b=>b.onclick=()=>saveCore(b));
 }
 tabsBar.onclick=e=>{
  const button=e.target.closest('button');
  if(!button||+button.dataset.tabRc===index)return;
  if(body.querySelector('form[data-unsaved=yes]')&&!confirm('放弃未保存的输入并切换分区？'))return;
  show(+button.dataset.tabRc);
 };
 return show(paper?0:5);
}
function mountParagraphPlan(paper){
 const B=WritingBrief,key=ccKey(),id=bpNode().id;
 const rows=B.paragraphs(pw.briefEdits?.[key]?.document||B.read(state,id));
 const linked=PaperConclusions.graph(state);
 const review=linked.filter(r=>r.uses.some(u=>u.nodeId===id&&u.status==='review'));
 const hints=linked.map(r=>'<span>'+frameLink(r.id)+' '+esc(r.claim.slice(0,58))+' · '+PaperConclusions.labels[r.status]+'</span>').join(' ');
 const host=document.createElement('section');host.className='card';
 paper.querySelector('h2').after(host);
 function sync(){
  pw.briefEdits||={};
  const edit=pw.briefEdits[key]||={document:B.read(state,id),base:B.base(state,id)};
  edit.document.paragraphPlan=JSON.stringify(rows);pwSave();
  host.querySelector('small').textContent='段落设计已修改，请保存写作方案';
 }
 function draw(open){
  host.innerHTML='<h3>段落设计</h3><p>先确定读者要获得的认识，再安排证据与结束位置。</p>'+
   (hints?'<details><summary>可关联的结论 · '+linked.length+'</summary>'+hints+'</details>':'')+
   (review.length?'<p class="frame-warning">需核对依据的段落涉及 '+esc(review.map(r=>r.id).join('、'))+'。请逐段核对后确认。</p><button type="button" data-check-links>已核对本章段落依据</button>':'')+
   rows.map((row,i)=>`<details ${open===i?'open':''}><summary>第 ${i+1} 段 · ${esc(row.purpose||row.claim||'待设计')}</summary>
    ${Object.entries(B.paragraphFields).map(([k,v])=>`<label>${v}<textarea rows="2" data-para="${i}" data-prop="${k}">${esc(row[k]||'')}</textarea></label>`).join('')}
    <button data-shift="-1" data-index="${i}" ${i?'':'disabled'}>上移</button>
    <button data-shift="1" data-index="${i}" ${i===rows.length-1?'disabled':''}>下移</button>
    <button data-shift="0" data-index="${i}">删除段落设计</button></details>`).join('')+
   '<button data-para-add>新增段落</button>'+btn('保存写作方案','wl-save-brief')+'<small></small>';
 }
 host.oninput=e=>{
  const {para,prop}=e.target.dataset;if(!prop)return;
  rows[para][prop]=e.target.value;sync();
 };
 host.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-check-links')){sync();pw.briefEdits[key].paragraphReviewed=true;pwSave();host.querySelector('small').textContent='请保存写作方案以确认核对结果';}
  if(b.hasAttribute('data-para-add')){if(rows.length>=150)return toast('每章最多 150 段');rows.push({});draw(rows.length-1);sync()}
  if(b.hasAttribute('data-shift')){
   const i=Number(b.dataset.index),step=Number(b.dataset.shift);
   if(!step&&!confirm('删除本段设计？正文保持不变。'))return;
   const item=rows.splice(i,1)[0];if(step)rows.splice(i+step,0,item);
   draw(i+step);sync();
  }
 };
 draw(rows.length===1?0:-1);
}
function mountOriginalProtection(paper,chapter){
 const id=bpNode().id,options=(chapter?.rows||[]).map(r=>({nodeId:id,sectionId:r.sectionId,label:r.title||'本章成稿'}));
 for(const p of state.importedDocument?.paragraphs||[]){
  if(p.text?.trim())options.push({blockId:p.id,label:'Word '+p.id+' · '+p.text.slice(0,32)});
 }
 const host=document.createElement('details');host.className='card';paper.querySelector('h2').after(host);
 function draw(){
  const locks=state.originalLocks||[];
  host.innerHTML='<summary>原文保护 · 全文 '+locks.length+' 处</summary><p>选择本章成稿或 Word 段落，选中需要逐字保留的文字。未选中文字时保护整段。</p>'+
   (options.length?'<select aria-label="原文位置">'+options.map((r,i)=>`<option value="${i}">${esc(r.label)}</option>`).join('')+'</select><textarea readonly rows="6" style="width:100%" aria-label="待保护原文"></textarea><button data-lock>保护原文</button>':'暂无可保护的成稿。')+
   locks.map((r,i)=>`<p>${esc(r.label)} · ${esc(r.quote.slice(0,120))} <button data-unlock="${i}">解除保护</button></p>`).join('');
  const select=host.querySelector('select'),box=host.querySelector('textarea');
  if(select){select.onchange=()=>box.value=WritingBrief.lockedText(state,options[select.value]);select.onchange()}
  host.onclick=e=>{
   const b=e.target.closest('button');if(!b)return;
   const next=locks.slice();
   if(b.hasAttribute('data-lock')){
    const quote=box.value.slice(box.selectionStart,box.selectionEnd)||box.value;
    const r={...options[select.value],quote};
    if(next.some(x=>JSON.stringify(x)===JSON.stringify(r)))return toast('原文已保护');
    next.push(r);
   }else if(b.hasAttribute('data-unlock')){
    if(!confirm('解除保护后，后续编辑可以改写这段原文。确定解除？'))return;
    next.splice(Number(b.dataset.unlock),1);
   }else return;
   try{WritingBrief.guard(state,{...state,originalLocks:next},true)}catch(err){toast(err.message);return}
   state.originalLocks=next;save('更新原文保护');draw();
  };
 }
 draw();
}
