async function psSaveCurrent(){await flushSaves();if(syncError||Object.keys(pending).length)throw Error('请先完成当前保存');const edit=psEdits.get(currentId());if(!edit)return;const id=currentId(),submitted=JSON.stringify(edit.document),result=await api('/api/presentation',{projectId:id,baseRevision:versions[id],expectedVersion:edit.base,document:JSON.parse(submitted),requestId:crypto.randomUUID(),reason:'保存汇报页面与讲稿'});if(id!==currentId())return;state.presentation=result.project.state.presentation;psReadSavedMarks(result.project.state);versions[id]=result.revision;projectCatalog[id]=structuredClone(state);rememberRecoveryBase(id,result.revision,result.project.state);if(JSON.stringify(edit.document)===submitted){psEdits.delete(id);localStorage.removeItem(psDraftKey())}else{edit.base=Presentation.base(state);psPersist()}syncStatus();presentationMount();return;}
function psReadSavedMarks(saved){
 state.latestPresentationMarks=saved.latestPresentationMarks||{};
 for(const name of ['textColors','textStrikes']){
  if(!state[name]&&!saved[name])continue;
  state[name]||={};
  for(const key of Object.keys(state[name]))if(key.startsWith('presentation:'))delete state[name][key];
  for(const [key,value] of Object.entries(saved[name]||{}))if(key.startsWith('presentation:'))state[name][key]=value;
 }
}
const psEdits=new Map();
function psDraftKey(){return 'xuzhang-presentation-draft-'+currentId()}
function psRestore(){if(psEdits.has(currentId()))return;try{const draft=JSON.parse(localStorage.getItem(psDraftKey()));if(draft?.document&&draft.base)psEdits.set(currentId(),draft)}catch{}}
function psDocument(){psRestore();return psEdits.get(currentId())?.document||Presentation.read(state)}
function psEdit(){psRestore();if(!psEdits.has(currentId()))psEdits.set(currentId(),{document:Presentation.read(state),base:Presentation.base(state)});return psEdits.get(currentId()).document}
function psPersist(){try{localStorage.setItem(psDraftKey(),JSON.stringify(psEdits.get(currentId())))}catch{toast('本机草稿未能暂存，请点击保存汇报')}}
function psImage(aid){return '/api/presentation-image?project='+encodeURIComponent(currentId())+'&asset='+encodeURIComponent(aid)}
async function psPickImages(slideId){const project=currentId(),rows=await api('/api/assets?project='+encodeURIComponent(project));if(project!==currentId())return;const selected=psDocument().slides.find(p=>p.id===slideId).assetIds,modal=$('#modal');modal.innerHTML='<h2>选择本页图片</h2><p>复用当前项目素材，图片仍保留原有来源和文件记录。</p><div class="ps-image-picker">'+rows.filter(a=>/\.(png|jpe?g|webp|gif|bmp)$/i.test(a.name)).map(a=>`<label><input type="checkbox" data-ps-asset="${esc(a.id)}" ${selected.includes(a.id)?'checked':''}><img loading="lazy" src="${psImage(a.id)}" alt="${esc(a.name)}"><span>${esc(a.name)}</span></label>`).join('')+'</div>'+btn('使用所选图片','ps-images-apply',`data-slide="${esc(slideId)}"`)+btn('取消','close');modal.showModal()}
function psAnchor(p,field){return `data-manuscript-preview="presentation" data-manuscript-node="${esc(p.nodeId)}" data-results-section="${esc(Presentation.section(p.id,field))}"`}
function psMarked(p,field){return pwColorPreview(p[field]||'',p.nodeId,Presentation.section(p.id,field),true)}
function psAnalysisSources(p){
 const entries=MaterialAnalysis.entries(state,p.nodeId);if(!entries.length)return '';
 const materials=new Map(matRows().map(m=>[m.id,m]));
 return '<details><summary>引用本章资料分析（'+entries.length+'）</summary>'+entries.map(item=>maResult(item,materials)+btn('引用到本页来源','ps-analysis','data-source="analysis.'+esc(item.id)+'"')).join('')+'</details>';
}
function psReview(){
 const review=PresentationReview.scan(psDocument()),modal=$('#modal');
 modal.innerHTML='<h2>PPT 终稿检查</h2><p>检查当前 '+review.pages+' 页'+(psEdits.has(currentId())?'，含本地待保存修改':'')+'。</p>'+
 (review.findings.map(f=>'<p>'+btn('第 '+f.page+' 页','ps-locate','data-slide="'+esc(f.slideId)+'"')+' '+esc(f.kind)+' · '+esc(f.message)+'</p>').join('')||'<p>'+ (review.pages?'自动扫描未发现需提示的条目。':'尚无汇报页面。')+'</p>')+
 '<p>请在对话中核对屏幕和讲稿是否讲同一对象、条件与结论。讲稿可以补充背景、解释和例子。</p>'+btn('复制到对话继续核对','ps-review-prompt')+btn('关闭','close');
 if(!modal.open)modal.showModal();
}
function psFrame(p){return `<div class="ps-slide ps-${p.layout}"><h2 ${psAnchor(p,'title')}>${psMarked(p,'title')}</h2><div class="ps-screen"><div class="ps-words" ${psAnchor(p,'screen')}>${psMarked(p,'screen')}</div><div class="ps-images">${p.assetIds.map(a=>`<img src="${psImage(a)}" alt="本页关联图片">`).join('')}</div></div>${p.claim||pwRevision('',p.nodeId,Presentation.section(p.id,'claim'),true)?.deletions?.length||allComments().some(c=>pwRole(c)==='mine'&&c.workflowNode===p.nodeId&&c.quote&&!c.deleted&&c.status!=='deleted'&&(c.workflowTarget?.sectionId===Presentation.section(p.id,'claim')||(c.workflowTarget?.location?.slideId===p.id&&c.workflowTarget.location.field==='claim')))?`<strong class="ps-claim" ${psAnchor(p,'claim')}>${psMarked(p,'claim')}</strong>`:''}</div>`}

function presentationMount(){
 const modeActions=$('.main>header .actions');if(modeActions&&!softwareProject()&&!modeActions.querySelector('[data-action="ps-mode"]'))modeActions.insertAdjacentHTML('afterbegin',btn(Presentation.active(state)?'PPT 模板 · 切回文稿':'切换为 PPT 模板','ps-mode'));
 const enabled=Presentation.active(state),modeButton=modeActions?.querySelector('[data-action="ps-mode"]');if(modeButton)modeButton.textContent=enabled?'PPT 模板 · 切回文稿':'切换为 PPT 模板';document.querySelectorAll('[data-action="ps-export"]').forEach(b=>b.hidden=!enabled);document.querySelectorAll('[data-action="fm-export-word"]').forEach(b=>b.hidden=enabled);
 document.body.classList.toggle('presentation-project',Presentation.active(state));if(!Presentation.active(state))return;
 document.querySelectorAll('[data-action="fm-export-word"]').forEach(b=>b.hidden=true);
 const actions=$('.main>header .actions');if(actions&&!actions.querySelector('[data-action="ps-export"]'))actions.insertAdjacentHTML('afterbegin',btn('生成 PPT','ps-export','data-format="pptx"')+btn('导出讲解稿','ps-export','data-format="docx"'));
 const names={plan:'汇报方案',content:'页面与讲稿'};document.querySelectorAll('[data-action="wl-tab"]').forEach(b=>{if(names[b.dataset.tab])b.textContent=names[b.dataset.tab]});
 const overview=document.querySelector('[data-action="wh-preview"]');if(overview)overview.textContent='汇报总览';
 if(page!=='review')return;const tab=wlTab(),all=fmActive();if(!all&&!['plan','content'].includes(tab))return;
 const heading=$('.pagehead h1');if(heading&&all)heading.textContent='汇报总览';const subtitle=$('.pagehead small');if(subtitle)subtitle.textContent='页面展示要点，讲稿承接解释；讨论在对话中完成。';
 const paper=$('.paper');if(!paper)return;const d=psDocument(),items=d.slides.filter(p=>all||p.nodeId===bpNode().id),review=Presentation.issues(d);
 paper.innerHTML=`<h2>${all?'汇报总览':tab==='plan'?'汇报方案':'页面与讲稿'}</h2><p class="muted">${pwColorPreview(d.title,'@title','',true)} · ${d.slides.length}页 · 预计${Math.round(review.seconds/60*10)/10}分钟 / 目标${d.duration}分钟。网页为排版示意。</p>
 <details class="ps-settings"><summary>汇报设置与按需检查</summary><label>汇报题目<input data-ps-global="title" value="${esc(d.title)}"></label><label>听众<input data-ps-global="audience" value="${esc(d.audience)}"></label><label>总时长（分钟）<input type="number" min="1" data-ps-global="duration" value="${d.duration}"></label>${review.items.map(x=>`<p>${esc(x)}</p>`).join('')||'<p>页面与讲稿已配套，正式时长请结合排练。</p>'}</details>
 <div class="actions">${btn('保存汇报','ps-save')}${btn('PPT 终稿检查','ps-review')}${!all?btn('增加一页','ps-add'):''}<span role="status">${psEdits.has(currentId())?'本地修改待保存':'已读取保存版本'}</span></div>
 ${items.map(p=>`<section class="ps-card" data-ps-id="${esc(p.id)}"><div class="ps-pagebar"><b>第${d.slides.indexOf(p)+1}页 · ${esc(p.title)}</b><span>${p.seconds}秒</span>${btn('上移','ps-up')}${btn('下移','ps-down')}${btn('本页 / 图片批注','ps-comment')}${btn('选择图片','ps-pick')}${btn('删除本页','ps-delete')}</div>${tab==='plan'&&!all?`<div class="ps-plan">${[['title','页标题'],['purpose','本页要让听众理解什么'],['visual','屏幕展示什么、使用哪些证据'],['transition','怎样承接与引出下一页']].map(([k,l])=>`<label>${l}<textarea data-ps-field="${k}">${esc(p[k])}</textarea></label>`).join('')}</div>`:`<div class="ps-pair">${psFrame(p)}<label class="ps-notes">对应讲解稿<div class="ps-note-preview" ${psAnchor(p,'notes')}>${psMarked(p,'notes')}</div><details><summary>编辑讲稿</summary><textarea data-ps-field="notes" rows="10">${esc(p.notes)}</textarea></details></label></div>`}
 <details><summary>编辑页面文字、图片与来源</summary><div class="ps-plan">${[['title','标题'],['screen','上屏文字（换行分点）'],['claim','关键判断'],['notes','完整讲解稿']].map(([k,l])=>`<label>${l}<textarea data-ps-field="${k}">${esc(p[k])}</textarea></label>`).join('')}<label>布局示意<select data-ps-field="layout">${[['text','文字页'],['split','左文右图'],['image','图片为主']].map(([v,l])=>`<option value="${v}" ${p.layout===v?'selected':''}>${l}</option>`).join('')}</select></label><label>预计秒数<input type="number" min="0" data-ps-field="seconds" value="${p.seconds}"></label><label>图片素材编号（每行一个）<textarea data-ps-field="assetIds">${esc(p.assetIds.join('\n'))}</textarea></label>${psAnalysisSources(p)}<label>材料及出处（每行一条）<textarea data-ps-field="sources">${esc(p.sources.join('\n'))}</textarea></label></div></details></section>`).join('')||'<p>本部分尚未安排页面，可增加一页；论证材料与草稿仍在原视图。</p>'}`;
 panel();pwStrikeButtons();
}
document.addEventListener('input',e=>{if(e.target.dataset.psGlobal){const k=e.target.dataset.psGlobal;psEdit()[k]=k==='duration'?Number(e.target.value):e.target.value}const k=e.target.dataset.psField;if(k){const p=psEdit().slides.find(p=>p.id===e.target.closest('[data-ps-id]').dataset.psId);p[k]=['assetIds','sources'].includes(k)?e.target.value.split('\n').map(x=>x.trim()).filter(Boolean):k==='seconds'?Number(e.target.value):e.target.value;const card=e.target.closest('.ps-card');if(k==='notes'&&card.querySelector('.ps-note-preview'))card.querySelector('.ps-note-preview').textContent=p.notes;card.querySelectorAll('[data-ps-field="'+k+'"]').forEach(input=>{if(input!==e.target)input.value=e.target.value});if(['title','screen','claim','layout','assetIds'].includes(k))card.querySelector('.ps-slide')?.replaceWith(document.createRange().createContextualFragment(psFrame(p)));}if(k||e.target.dataset.psGlobal){psPersist();const status=document.querySelector('.paper>.actions [role="status"]');if(status)status.textContent='本地修改待保存';}});
document.addEventListener('click',async e=>{const b=e.target.closest('[data-action]'),a=b?.dataset.action;if(!a?.startsWith('ps-'))return;try{
 if(a==='ps-review-prompt'){
  const prompt='请在工作站核对项目 '+currentId()+' 的已保存汇报。用 read_final_review 查看扫描发现，再用 read_presentation 读页面目录，按 slideIds 分批核对整份汇报。对照每页屏幕、讲稿及实际图表，检查跨页术语与编号，区分讲解补充和实质矛盾。在对话说明涉及页码、对应原句和修改建议。';
  try{await navigator.clipboard.writeText(prompt);toast('已复制核对提示');}catch{const el=document.createElement('textarea');el.readOnly=true;el.value=prompt;$('#modal').append(el);el.select();}return;
 }
 if(a==='ps-review'){psReview();return;}
 if(a==='ps-locate'){const id=b.dataset.slide;$('#modal').close();pw.fullPreview=true;pw.view='manuscript';pw.chapterView='content';pwSave();page='review';renderContent();const card=[...document.querySelectorAll('.ps-card')].find(el=>el.dataset.psId===id);card?.scrollIntoView({block:'center'});return;}
 if(a==='ps-analysis'){const card=b.closest('.ps-card'),field=card.querySelector('[data-ps-field="sources"]'),key=b.dataset.source;
  const sources=field.value.split('\n').map(x=>x.trim()).filter(Boolean);if(!sources.includes(key)){sources.push(key);field.value=sources.join('\n');field.dispatchEvent(new Event('input',{bubbles:true}));}return;}
 if(a==='ps-mode'){await flushSaves();if(syncBusy||syncError||Object.keys(pending).length)throw Error('请先完成当前修改的保存');const enabled=!Presentation.active(state);state.workspaceFormat=enabled?'presentation':'document';if(enabled&&!state.presentation)state.presentation=Presentation.empty(state);save('切换汇报与文稿模板');await flushSaves();if(syncError||Object.keys(pending).length)throw Error('切换尚未保存，请检查保存状态');pw.chapterView=enabled?'content':'plan';pw.view='manuscript';pw.fullPreview=false;pwSave();page='review';renderContent();toast(enabled?'已切换为 PPT 模板，原材料与文稿已保留':'已切回文稿模板，汇报页面与讲稿已保留');return;}
 if(a==='ps-comment'){const slideId=b.closest('[data-ps-id]').dataset.psId;await psSaveCurrent();const p=psDocument().slides.find(p=>p.id===slideId);if(!p)return;if(wlTab()==='plan'){pw.chapterView='content';pwSave();renderContent()}pwReaderMode=true;pwReaderNote={project:currentId(),node:p.nodeId,section:Presentation.section(p.id,'title'),quote:p.title,start:0,previewSnapshot:p.title,text:''};pwReaderNotePanel();return;}
 if(a==='ps-pick'){await psPickImages(b.closest('[data-ps-id]').dataset.psId);return;}
 if(a==='ps-images-apply'){const ids=[...$('#modal').querySelectorAll('[data-ps-asset]:checked')].map(x=>x.dataset.psAsset);if(ids.length>12)throw Error('一页最多使用12张图片');psEdit().slides.find(p=>p.id===b.dataset.slide).assetIds=ids;$('#modal').close();psPersist();presentationMount();return;}
 if(a==='ps-save'){await psSaveCurrent();return;}
 if(!['ps-add','ps-delete','ps-up','ps-down'].includes(a))return;
 const d=psEdit(),pid=b.closest('[data-ps-id]')?.dataset.psId,i=d.slides.findIndex(p=>p.id===pid);
 if(a==='ps-add')d.slides.push({id:'slide-'+crypto.randomUUID(),nodeId:bpNode().id,title:'新页面',claim:'',screen:'',notes:'',purpose:'',visual:'',transition:'',layout:'split',seconds:45,assetIds:[],sources:[]});
 if(a==='ps-delete'&&confirm('删除本页及对应讲稿？'))d.slides.splice(i,1);
 if(a==='ps-up'&&i>0)[d.slides[i-1],d.slides[i]]=[d.slides[i],d.slides[i-1]];
 if(a==='ps-down'&&i>=0&&i<d.slides.length-1)[d.slides[i+1],d.slides[i]]=[d.slides[i],d.slides[i+1]];
 psPersist();presentationMount();
 }catch(err){toast(err.message)}});
