function imJoinReferences(packet,j){return [['reality',j.realityIds],['experiments',j.experimentIds]].map(([lane,ids])=>ids.map(id=>{const x=packet.document[lane].find(x=>x.id===id);if(!x)return '<p>原关联已移除：'+esc(id)+'</p>';return '<h4>'+esc(x.title||id)+'</h4>'+DualArgument.fields[lane].filter(([k])=>k!=='title').map(([k,l])=>'<p>'+esc(l)+'：'+esc(x[k])+'</p>').join('')}).join('')).join('')}
function imActive(){return pw.view==='manuscript'&&IntroManuscript.isIntro(bpNode())}
function imDoc(){return pw.introDrafts?.[bpNode().id]?.doc||IntroManuscript.read(state,bpNode())}
function imEdit(){const n=bpNode();pw.introDrafts||={};return pw.introDrafts[n.id]||={doc:imDoc(),base:IntroManuscript.base(state,n)}}
function imField(k,label,v,id='',rows=3){return `<label>${esc(label)}<textarea data-im-key="${k}" data-im-id="${esc(id)}" rows="${rows}">${esc(v||'')}</textarea></label>`}
function imMount(){if(!imActive()||!$('.pw-grid'))return;const n=bpNode(),d=imDoc(),proof=IntroProof.parse(IntroManuscript.source(state,n),n),host=$('#pw-manuscript'),paper=$('.paper');if(!host||!paper)return;
 const convergence=DualArgument.packet(IntroManuscript.source(state,n));
 host.innerHTML=`<h3>引言成稿目标</h3>${imField('goal','读者读完应建立什么认识',d.goal)}<p>当前论证目标：${esc(proof.goal||'尚未记录')}</p><details><summary>当前起点与问题卡</summary>${ProblemOrigin.fields.map(([k,l])=>`<h4>${esc(l)}</h4><p>${esc(proof.origin[k])}</p>`).join('')}${proof.cards.map(c=>`<h4>${esc(c.title)}</h4><p>${esc(c.reasoning)}</p>`).join('')}</details><details><summary>论证未闭合项</summary><p>${esc(proof.gaps||'未记录')}</p></details>`;
 const layers=$('#pw-rule-layers');if(layers){const more=document.createElement('details');more.innerHTML='<summary>更多项目规则与设置</summary>';more.append(layers);host.append(more)}const left=$('#pw-left');left.querySelector('.pw-chapter-select')?.after(host.closest('.pw-stage'));
 $('.pw-grid').classList.add('ip-proof-grid');paper.classList.add('im-paper');paper.innerHTML=`<details open class="pw-reading"><summary>草稿阅读预览</summary><div class="im-preview mp-preview" data-manuscript-preview="intro">${pwColorPreview(d.draft||'',n.id)||ManuscriptPreview.render('尚未生成草稿')}</div></details><details><summary>成稿依据与操作</summary><h2>引言成稿编排</h2><p>双线汇合用于内部查漏；成稿呈现实质问题、发现与贡献，强度由证据决定。</p><p role="status">${d.sourceSnapshot?(d.sourceSnapshot===IntroManuscript.source(state,n)?'论证依据与已记录版本一致':'论证已变化，请核对受影响段落；草稿保留'):'尚未记录成稿依据版本'}</p>${btn('核对后同步依据','im-sync')}<section class="im-convergence"><h3>内部论证材料与汇合依据</h3><p>现实线 ${convergence.document.reality.length} 项 · 实验线 ${convergence.document.experiments.length} 项 · 汇合 ${convergence.joins.length} 项</p>${convergence.joins.map(j=>`<details><summary>${esc(j.title||'未命名汇合项')} · ${esc(j.check)}</summary><p>判断依据：${esc(j.reason)}</p><p>论证记录（供内部核查）：${esc(j.conclusion)}</p>${imJoinReferences(convergence,j)}<p>未解决事项：${esc(j.gaps)}</p></details>`).join('')||'<p>尚未形成汇合记录。请回到论证打磨核对，既有草稿仍保留。</p>'}<p>尚未关联：现实线 ${convergence.unlinked.reality.length} 项，实验线 ${convergence.unlinked.experiments.length} 项。未关联不自动判为无价值。</p>${btn('返回双线论证','pw-view','data-view="argument"')}</section></details><details><summary>待补依据与成稿检查</summary><p>逐项记录通过／未通过／待事实核对／不适用，注明段落、依据或理由；不自动验收。</p>${imField('gaps','待补依据及影响',d.gaps)}${imField('checks','检查结论与具体位置',d.checks)}</details><footer class="ip-actions">${btn('保存独立草稿','im-save')}${btn('导出成稿接续提示','im-export')}<span id="im-status">${pw.introDrafts?.[n.id]?'本地草稿待保存':'已读取项目记录'}</span></footer>`;
 $('.pw-control-center strong').textContent='独立引言草稿';const t=$('.toolbar');if(t){t.hidden=true;t.style.display='none'};pwNoteButton()
}
document.addEventListener('input',e=>{const k=e.target.dataset.imKey;if(!k)return;const d=imEdit().doc,p=e.target.dataset.imId?d.paragraphs.find(p=>p.id===e.target.dataset.imId):d;if(p)p[k]=e.target.value;pwSave();$('#im-status').textContent='本地草稿待保存';if(k==='draft'&&$('.im-preview'))$('.im-preview').innerHTML=ManuscriptPreview.render(e.target.value)});
document.addEventListener('click',e=>{const b=e.target.closest('[data-action]'),a=b?.dataset.action;if(!a?.startsWith('im-'))return;try{const n=bpNode(),edit=imEdit(),d=edit.doc;
 if(a==='im-sync'){if(edit.base!==IntroManuscript.base(state,n))throw Error('项目来源已更新，请先保留本地草稿并重新载入核对');d.sourceSnapshot=IntroManuscript.source(state,n)}
 if(a==='im-save'){IntroManuscript.save(state,n,d,edit.base);delete pw.introDrafts[n.id];delete pw.introUndo?.[n.id];save('保存独立引言草稿，论文正文未改');toast('已记录，数据库保存状态见顶部')}
 if(a==='im-export'){const text=IntroManuscript.rules.join('\n')+'\n\n引言推进检查：\n'+IntroManuscript.checks.join('\n')+'\n逐项记录检查结论、具体段落及依据，不能自动判为通过。\n\n请读取当前引言论证，读取两线汇合及依据，先通过read_chapter_composition整理并确认写作方案，再形成独立草稿，保存到save_intro_manuscript，不回填正文。\n当前论证：\n'+IntroManuscript.source(state,n)+'\n当前独立草稿：\n'+JSON.stringify({...d,paragraphs:undefined},null,2);const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download='引言成稿接续.txt';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}pwSave();imMount();}catch(err){toast(err.message)}});

// Structured argument and independent draft comments never create manuscript anchors.
let pwNoteSelection=null;
function pwNoteButton(){
 const controls=$('.pw-control-center');if(!controls)return;
 const chapter=controls.querySelector('.pw-chapter-toolbar');
 if(fmActive()&&!Presentation.active(state)){
  if(controls.querySelector('.fm-review-tools'))return;
  const annotate=$('.pw-tools-dock .toolbar [data-action="annotate"]');
  if(!annotate)return;
  const group=document.createElement('span');group.className='fm-review-tools';
  controls.insertBefore(group,chapter);
  group.append(annotate);
  group.insertAdjacentHTML('beforeend','<button type="button" data-open-terms>术语表</button>');
  return;
 }
 if(controls.querySelector('[data-action="pw-note"]'))return;
 if(chapter)chapter.insertAdjacentHTML('beforebegin',btn('＋ 添加批注','pw-note'));
 else controls.insertAdjacentHTML('beforeend',btn('＋ 添加批注','pw-note'));
}
function pwNoteFields(){return [...document.querySelectorAll('[data-proof-key],[data-dl-key],[data-im-key],[data-mw-key],[data-rw-field],[data-cq-field],#mr-report,#mr-title')].filter(el=>['TEXTAREA','INPUT','SELECT'].includes(el.tagName)).map(el=>{const d=el.dataset,check=el.closest('[data-cq-id]');let location;
if(d.mwKey)location={kind:'methods',cardId:d.mwCard||'',field:d.mwKey,stage:pw.view};
if(d.rwField)location={kind:'results',sectionId:el.closest('[data-rw-section]')?.dataset.rwSection||rwId(),stage:rwStage(),field:d.rwField};
if(d.cqField)location={kind:'check',itemId:check?.dataset.cqId,field:d.cqField};
if(el.id==='mr-report'||el.id==='mr-title')location={kind:'report',field:el.id==='mr-report'?'report':'title'};
const label=(check?'完成检查 · '+check.querySelector('legend')?.textContent+' · ':'')+(d.mwCard?'论证材料 · '+(el.closest('section')?.querySelector('[data-mw-key="title"]')?.value||'未命名')+' · ':'')+([...(el.closest('label')?.childNodes||[])].filter(x=>x.nodeType===3).map(x=>x.textContent).join('').trim()||'当前内容');
return {el,key:location?JSON.stringify(location):JSON.stringify([d.proofCard||'',d.proofKey||'',d.dlLane||'',d.dlId||'',d.dlKey||'',d.imId||'',d.imKey||'']),location,label,quote:el.value}})}
function pwNoteCapture(e){const field=pwNoteFields().find(x=>x.el===e.target);if(!field)return;const start=field.el.selectionStart,end=field.el.selectionEnd;pwNoteSelection=end>start?{node:bpNode().id,project:currentId(),stage:pw.view,key:field.key,start,end,quote:field.quote.slice(start,end)}:null}
for(const type of ['select','mouseup','keyup'])document.addEventListener(type,pwNoteCapture);
document.addEventListener('click',e=>{if(e.target.closest('[data-action]')?.dataset.action!=='pw-note')return;if(typeof mwActive==='function'&&mwActive()&&mrOpen()&&e.target.closest('[data-action]')?.dataset.noteCheck===undefined&&e.target.closest('[data-action]')?.dataset.noteField===undefined){mrNote(null);return}const n=bpNode(),stage=pw.view,fields=pwNoteFields(),sel=pwNoteSelection;const targets=[{label:'本节整体',key:'section',quote:''},...fields.map(({el,...x})=>x)];if(sel?.project===currentId()&&sel.node===n.id&&sel.stage===stage){const f=fields.find(x=>x.key===sel.key);if(f&&f.quote.slice(sel.start,sel.end)===sel.quote)targets.unshift({label:'所选文字 · '+f.label,key:f.key,location:f.location,quote:sel.quote,start:sel.start,end:sel.end})}const trigger=e.target.closest('[data-action]');if(trigger.dataset.noteCheck){const item=ChapterChecks.packet(state,n).items.find(x=>x.id===trigger.dataset.noteCheck);if(item)targets.unshift({label:'完成检查 · '+item.text,key:'check:'+item.id,quote:item.text,location:{kind:'check',itemId:item.id,field:'text'}})}const local=targets.findIndex(t=>trigger.dataset.noteCheck?t.location?.itemId===trigger.dataset.noteCheck:trigger.dataset.noteField&&t.location?.field===trigger.dataset.noteField&&(!trigger.closest('[data-rw-section]')||t.location?.sectionId===trigger.closest('[data-rw-section]').dataset.rwSection)&&(trigger.dataset.noteCard===undefined||t.location?.cardId===trigger.dataset.noteCard));if(local>0)targets.unshift(targets.splice(local,1)[0]);const modal=$('#modal');modal.pwNote={project:currentId(),node:n.id,stage,targets};modal.innerHTML=`<h2>添加${stage==='manuscript'?'草稿':'论证'}批注</h2><form id="pw-note-form"><label for="pw-note-target">批注对象</label><select id="pw-note-target">${targets.map((x,i)=>`<option value="${i}">${esc(x.label)}</option>`).join('')}</select><label for="pw-note-text">我的批注</label>${commentQuickActions("pw-note-text")}${stage==='manuscript'&&trigger.dataset.noteCheck===undefined?reviewHintControls():''}<textarea id="pw-note-text" required></textarea><div class="actions"><button type="submit">保存批注</button>${btn('取消','close')}</div></form>`;modal.showModal();$('#pw-note-text').focus()});
document.addEventListener('submit',e=>{if(e.target.id!=='pw-note-form')return;e.preventDefault();const modal=$('#modal'),draft=modal.pwNote,text=$('#pw-note-text').value.trim(),node=state.blueprint.nodes.find(x=>x.id===draft?.node),target=draft?.targets[Number($('#pw-note-target').value)];if(!node||!text||!target)return;if(draft.project!==currentId()||draft.node!==bpNode().id){toast('项目或章节已切换，请重新添加批注');return}const c={id:'N-'+crypto.randomUUID(),author:'我',date:new Date().toISOString(),text,...reviewHintValue(e.target),quote:target.quote,segments:[],status:'todo',workflowNode:node.id,workflowStage:target.location?.kind==='report'?'review':draft.stage,workflowTarget:{location:target.location,key:target.key,label:target.label,start:target.start,end:target.end}};state.comments.push(c);node.comments||=[];node.comments.push(c.id);selected=c.id;composer=false;save('新增'+(draft.stage==='manuscript'?'草稿':'论证')+'批注');modal.close();pw.mine=true;pwSave();pwApply();panel();toast('批注已记录，保存状态见顶部')});

// Persistent rendered-manuscript annotation mode. No manuscript text is mutated.
// Single-shot interaction: selection alone never opens an editor.
let pwReaderMode=false,pwReaderNote=null,pwReaderSelecting=false;
const pwReaderHostSelector='[data-manuscript-preview],[data-comment-heading]';
function pwReaderHost(draft=pwReaderNote){
 const hosts=[...document.querySelectorAll(pwReaderHostSelector)];
 if(!draft)return hosts[0];
 return hosts.find(h=>(h.dataset.manuscriptNode||bpNode().id)===draft.node&&
  (h.dataset.resultsSection||'')===draft.section&&(h.dataset.commentHeading||'')===(draft.heading||''));
}
function pwReaderSame(d){return !!d&&d.project===currentId()&&!!pwReaderHost(d)}
function pwReaderMatchesSnapshot(d){return !!d&&d.project===currentId()&&pwReaderHost(d)?.textContent===d.previewSnapshot}
function pwReaderEmpty(host=pwReaderHost()){return {project:currentId(),node:host?.dataset.manuscriptNode||bpNode().id,section:host?.dataset.resultsSection||'',heading:host?.dataset.commentHeading||'',quote:'',text:''}}
function pwReaderHighlights(){
 if(!globalThis.CSS?.highlights||!globalThis.Highlight)return;
 const ranges=[],paper=document.querySelector('.paper'),hosts=paper?pnHosts(paper):[];
 for(const c of allComments()){
  if(c.segments?.length||(!c.currentAnchor&&c.workflowTarget?.key!=='rendered-draft'&&!CommentAnchors.hasSavedSelection(c)))continue;
  const hit=CommentAnchors.resolve(c,hosts);
  if(!hit||hit.change||hit.relocated||hit.host.text.slice(hit.start,hit.end)!==c.quote)continue;
  const range=pnRange(hit.host.el,hit.start,hit.end);if(range)ranges.push(range);
 }
 if(pwReaderNote?.quote&&pwReaderMatchesSnapshot(pwReaderNote)){
  const range=pnRange(pwReaderHost(pwReaderNote),pwReaderNote.start,pwReaderNote.end);if(range)ranges.push(range);
 }
 CSS.highlights.set('pw-comment-lines',new Highlight(...ranges));
}
function pwReaderNotePanel(){
 const button=document.querySelector('.pw-control-center [data-action="annotate"],.pw-control-center [data-action="pw-note"]');
 if(button){
  const label=button.dataset.action==='annotate'?'＋ 批注':'＋ 添加批注';
  button.textContent=pwReaderMode&&!pwReaderNote?'请划选批注范围':label;
  button.setAttribute('aria-pressed',String(pwReaderMode));
 }
 for(const host of document.querySelectorAll(pwReaderHostSelector))host.classList.toggle('pw-annotating',pwReaderMode);
 // Highlighting is optional; its browser support must not block the editor.
 try{pwReaderHighlights()}catch(err){console.warn('Annotation highlight unavailable',err)}
 const rail=$('#sidepanel');if(!rail)return;rail.querySelector('#pw-reader-note')?.remove();if(!pwReaderMode||pw.view!=='manuscript'||!pwReaderHost())return;
 const d=pwReaderSame(pwReaderNote)?pwReaderNote:null;
 if(!d?.quote)return;
 const editor=`<section id="pw-reader-note"><h3>添加批注</h3>${d?.quote?`<blockquote>${esc(d.quote)}</blockquote>`:'<p>批注对象：当前小节整体。选中文字后再点击按钮，可批注具体句子。</p>'}<form id="pw-reader-note-form"><label for="pw-reader-note-text">修改意见</label>${commentQuickActions("pw-reader-note-text")}${reviewHintControls(d.reviewHint)}<textarea id="pw-reader-note-text" required>${esc(d?.text||'')}</textarea><div class="actions"><button type="submit">保存批注</button>${btn('取消本条','pw-reader-cancel')}</div></form></section>`;
 const modal=$('#modal');
 // A dialog makes the editor immediately visible even when the rail is collapsed or below the paper.
 if(modal){modal.innerHTML=editor;if(!modal.open)modal.showModal()}else rail.insertAdjacentHTML('afterbegin',editor);

}
document.addEventListener('mousedown',e=>{
 pwReaderSelecting=pwReaderMode&&!!e.target.closest(pwReaderHostSelector);
 const b=e.target.closest('[data-action]');
 if(['pw-note','annotate'].includes(b?.dataset.action)&&b.dataset.noteField===undefined&&b.dataset.noteCheck===undefined&&pw.view==='manuscript'&&pwReaderHost())e.preventDefault();
},true);
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-action]'),a=b?.dataset.action;
 if(a==='pw-reader-cancel'){pwReaderNote=null;pwReaderMode=false;$('#modal')?.close();pwReaderNotePanel();return}
 if(b?.dataset.noteField!==undefined||b?.dataset.noteCheck!==undefined||!['pw-note','annotate'].includes(a)||pw.view!=='manuscript'||!pwReaderHost())return;
 e.preventDefault();e.stopImmediatePropagation();
 if(typeof Presentation!=='undefined'&&Presentation.active(state)&&psEdits.has(currentId())){try{await psSaveCurrent()}catch(err){toast(err.message);return}}
 if(pwReaderNote?.text?.trim()){pwReaderMode=true;pwReaderNotePanel();$('#pw-reader-note-text')?.focus();toast('请先保存或取消当前批注');return}
 pwReaderMode=true;pwReaderNote=null;pwReaderNotePanel();toast('请拖动选中要批注的文字，松开鼠标后填写意见')
},true);
function pwReaderSelection(range){
 if(!range||range.collapsed)return null;
 const el=range.startContainer.nodeType===1?range.startContainer:range.startContainer.parentElement;
 const host=el?.closest(pwReaderHostSelector);
 if(!host||!host.contains(range.endContainer))return null;
 // DOM ranges and textContent use the same offsets across bold runs, paragraphs and table cells.
 const raw=range.toString(),quote=raw.trim();
 if(!quote)return null;
 const pre=range.cloneRange();pre.selectNodeContents(host);pre.setEnd(range.startContainer,range.startOffset);
 const start=pre.toString().length+raw.indexOf(quote),previewSnapshot=host.textContent;
 if(previewSnapshot.slice(start,start+quote.length)!==quote)return null;
 return {...pwReaderEmpty(host),quote,start,previewSnapshot};
}
function pwReaderOpenSelection(draft){
 if(!draft)return;
 if(pw.view!=='manuscript'||!pwReaderMatchesSnapshot(draft)){toast('原文位置已变化，请重新划选');return}
 if(pwReaderNote?.text?.trim()){toast('请先保存或取消当前批注，再划选下一处');return}
 pwReaderMode=true;pwReaderNote=draft;
 pw.mine=true;pwApply();pwReaderNotePanel();$('#pw-reader-note')?.scrollIntoView({block:'nearest'});$('#pw-reader-note-text')?.focus({preventScroll:true});
}
function pwReaderCapture(e){
 if(!pwReaderMode||pw.view!=='manuscript'||(!pwReaderSelecting&&!e.target?.closest?.(pwReaderHostSelector)))return;
 const sel=window.getSelection();
 if(sel?.rangeCount&&!sel.isCollapsed)pwReaderOpenSelection(pwReaderSelection(sel.getRangeAt(0)));
}
document.addEventListener('mouseup',e=>{if(pwReaderSelecting)pwReaderCapture(e);pwReaderSelecting=false},true);
document.addEventListener('keyup',e=>{if(e.key==='Shift')pwReaderCapture(e)});
document.addEventListener('cancel',e=>{
 if(e.target.id==='modal'&&e.target.querySelector('#pw-reader-note-form')){pwReaderNote=null;pwReaderMode=false;pwReaderNotePanel();}
},true);
document.addEventListener('input',e=>{if(e.target.id==='pw-reader-note-text'&&pwReaderSame(pwReaderNote))pwReaderNote.text=e.target.value});
document.addEventListener('submit',e=>{
 if(e.target.id!=='pw-reader-note-form')return;e.preventDefault();
 const d=pwReaderNote,text=$('#pw-reader-note-text')?.value.trim(),node=state.blueprint.nodes.find(n=>n.id===d?.node);
 if(!d||!text||(!node&&!['title','references'].includes(d.heading)))return;
 if(!pwReaderMatchesSnapshot(d)){toast('章节或草稿已变化，请重新划选后添加批注');return}
 const c={id:'N-'+crypto.randomUUID(),author:'我',date:new Date().toISOString(),text,...reviewHintValue(e.target),quote:d.quote,segments:[],status:'todo',workflowNode:d.node,workflowStage:'manuscript',workflowTarget:d.quote?{key:'rendered-draft',sectionId:d.section||'',label:'论文预览所选文字',start:d.start,end:d.start+d.quote.length,previewSnapshot:d.previewSnapshot}:{key:'section',sectionId:d.section||'',label:'当前小节整体'}};
 if(d.heading){c.workflowTarget.location={kind:'manuscript-heading',field:d.heading};c.workflowTarget.label='标题所选文字';}
 if(d.section?.startsWith('ppt:')){const [,slideId,field]=d.section.split(':');const p=state.presentation?.slides.find(p=>p.id===slideId);if(!p||p.nodeId!==d.node||p[field]!==d.previewSnapshot){toast('页面已变化，请重新选择批注范围');return}c.workflowTarget.location={kind:'presentation',slideId,field};c.workflowTarget.label='PPT · '+p.title+' · '+({title:'整页 / 图片',screen:'上屏文字',claim:'关键判断',notes:'讲解稿'}[field]||field);}
 state.comments.push(c);if(node){node.comments||=[];node.comments.push(c.id);}pwReaderNote=null;pwReaderMode=false;selected=c.id;composer=false;save('保存论文修改批注');$('#modal')?.close();panel();pwReaderNotePanel();toast('批注已保存');
});
const pwReaderPanelBase=panel;panel=function(){pwReaderPanelBase();pwReaderNotePanel();pwInlineNotes()};

// Shadow text stays outside the manuscript text/offset model.
function pwInlineNotes(){
 document.querySelectorAll('[data-inline-note]').forEach(x=>x.remove());
 if(pw.view!=='manuscript')return;
 const comments=allComments();
 for(const host of document.querySelectorAll('[data-manuscript-preview]')){
  if(!host.getClientRects().length)continue;
  const text=host.textContent;
  for(const c of comments){
   if(c.deletedAt||c.deleted||c.status==='deleted'||!pw[pwRole(c)]||!c.quote||c.workflowNode&&c.workflowNode!==(host.dataset.manuscriptNode||bpNode().id))continue;
   if(c.workflowTarget?.sectionId&&(host.dataset.resultsSection||'')!==c.workflowTarget.sectionId)continue;
   const quote=c.quote.trim();if(!c.workflowNode&&[...document.querySelectorAll('[data-manuscript-preview]')].filter(h=>h.textContent.includes(quote)).length!==1)continue;let start=text.indexOf(quote);
   if(start<0)continue;
   if(text.indexOf(quote,start+1)>=0){const t=c.workflowTarget;if(t?.previewSnapshot!==text||text.slice(t.start,t.end)!==quote)continue;start=t.start}
   const walker=document.createTreeWalker(host,NodeFilter.SHOW_TEXT);let n,offset=0;
   while((n=walker.nextNode())){if(offset+n.textContent.length>start)break;offset+=n.textContent.length}
   if(!n)continue;
   const paragraph=n.parentElement.closest('p,li,h1,h2,h3,h4,blockquote,td');
   if(!paragraph||!host.contains(paragraph))continue;
   const card=document.createElement('aside');card.dataset.inlineNote=c.id;
   card.attachShadow({mode:'open'}).innerHTML=`<style>:host{display:block;margin:8px 0 14px 24px}details{border-left:3px solid #d4a64c;background:#fff9e9;padding:8px 12px;font:13px/1.6 sans-serif;color:#594627}summary{cursor:pointer}p{margin:6px 0;white-space:pre-wrap}</style><details open><summary>${esc(c.author||'批注')} · ${esc(statusName(c.status))}</summary><p>${esc(c.text)}</p></details>`;
   paragraph.after(card);
  }
 }
}
