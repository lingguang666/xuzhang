// Keep side notes next to their manuscript anchors; shadow labels do not enter text offsets.
let pnTargets=new Map(),pnFrame=0,pnObserver=null,pnFocusedMarker=null;
function pnRange(host,start,end){const walker=document.createTreeWalker(host,NodeFilter.SHOW_TEXT);let node,last,offset=0,a,b;while((node=walker.nextNode())){last=node;const next=offset+node.textContent.length;if(!a&&start<next)a=[node,start-offset];if(a&&end<=next){b=[node,end-offset];break}offset=next}if(!a&&start===offset){const range=document.createRange();range.selectNodeContents(last||host);range.collapse(false);return range;}if(!a||!b)return null;const range=document.createRange();range.setStart(...a);range.setEnd(...b);return range}
function pnHosts(paper){
 return [...paper.querySelectorAll(pwReaderHostSelector+',[data-fm-references]')].filter(el=>el.getClientRects().length).map((el,index)=>({
  el,index,heading:el.dataset.commentHeading,node:el.dataset.manuscriptNode||bpNode().id,section:el.dataset.resultsSection||'',text:el.textContent
 }));
}
function pnShowRemovedQuotes(comments,hosts){
 const seen=new Set();
 for(const c of comments){
  if(pwRole(c)!=='mine'||!c.quote||c.segments?.length||
     (c.workflowTarget?.key!=='rendered-draft'&&!c.currentAnchor&&!CommentAnchors.hasSavedSelection(c)))continue;
  const hit=CommentAnchors.resolve(c,hosts);
  if(!hit||!['deleted','replaced'].includes(hit.change)||
     hit.host.text.slice(hit.start,hit.end)===c.quote)continue;
  // A comment may cover more words than the actual edit. Do not append
  // its entire quote a second time next to the latest AI deletion.
  if([...hit.host.el.querySelectorAll('[data-latest-deletion]')].some(mark=>{
   const at=Number(mark.dataset.revisionOffset);
   return at>=hit.start&&at<=hit.end||mark.dataset.removedQuote.includes(c.quote);
  }))continue;
  const key=JSON.stringify([hit.host.index,hit.start,hit.end,c.quote]);
  if(seen.has(key))continue;
  const insertion=pnRange(hit.host.el,hit.start,hit.start);
  if(!insertion)continue;
  seen.add(key);
  const mark=document.createElement('span');
  mark.className='pn-removed-quote';mark.dataset.removedQuote=c.quote;mark.dataset.pnTrace='true';
  if(hit.approximate)mark.title='批注原句已移除，此处为大致位置';
  mark.setAttribute('role','note');mark.setAttribute('aria-label','批注原文：'+c.quote);
  insertion.insertNode(mark);
 }
}
function pnSelect(id){
 const comment=allComments().find(c=>c.id===id);if(!comment)return;
 const openPreview=comment.workflowStage==='manuscript'&&!fmActive()&&!pnTargets.get(id)?.marker.isConnected;
 if(composer||pwReaderNote?.text||openPreview&&(hasOpenInputs()||pwReaderNote?.quote)){toast('请先保存或关闭当前编辑框，再定位批注。');return}
 selected=id;side='comments';pw[pwRole(comment)]=true;
 if(openPreview){page='review';pw.view='manuscript';pw.fullPreview=true;pwSave();shell()}
 else{pwSave();pwApply();panel()}
 const item=pnTargets.get(id);
 if(item?.marker.isConnected){
  pnFocusedMarker=item.marker;item.marker.scrollIntoView({block:'center',behavior:'instant'});pnLayout();return;
 }
 const card=document.querySelector('[data-rail="'+CSS.escape(id)+'"]');
 const loose=card?.closest('details');if(loose)loose.open=true;
 card?.scrollIntoView({block:'center'});
 toast('当前预览无法唯一定位这条批注，原引用仍保留');
}
function pnLayout(){const rail=$('#sidepanel');if(!rail?.classList.contains('pn-rail'))return;const rr=rail.getBoundingClientRect(),header=rail.querySelector('.pn-tools'),top=header?header.getBoundingClientRect().bottom-rr.top+12:12;const placed=CommentAnchors.place([...pnTargets.values()].map((x,i)=>({...x,anchor:x.marker.getBoundingClientRect().top-rr.top,order:i,height:x.card.getBoundingClientRect().height})),top);const focus=placed.find(x=>x.card.classList.contains('pn-selected'));if(focus){focus.top=Math.max(top,focus.anchor);let cursor=top;for(const x of placed){if(x===focus)continue;x.top=Math.max(cursor,x.anchor);if(x.top<focus.top+focus.height+12&&x.top+x.height+12>focus.top)x.top=focus.top+focus.height+12;cursor=x.top+x.height+12;}}let bottom=top;for(const x of placed){x.card.style.top=Math.round(x.top)+'px';bottom=Math.max(bottom,x.top+x.height+12);}const loose=rail.querySelector('.pn-unlocated');if(loose){loose.style.top=Math.round(bottom)+'px';bottom+=loose.getBoundingClientRect().height+12;}rail.style.minHeight=Math.ceil(bottom)+'px';}
// Images above a selection can finish loading after a cross-chapter jump.
function pnSchedule(){
 cancelAnimationFrame(pnFrame);
 pnFrame=requestAnimationFrame(()=>{
  pnLayout();
  if(!pnFocusedMarker?.isConnected){pnFocusedMarker=null;return}
  const box=pnFocusedMarker.getBoundingClientRect();
  if(Math.abs(box.top+box.height/2-innerHeight/2)>8)pnFocusedMarker.scrollIntoView({block:'center',behavior:'instant'});
 });
}
for(const type of ['wheel','pointerdown','touchstart','keydown'])document.addEventListener(type,()=>{pnFocusedMarker=null},{capture:true,passive:true});
window.addEventListener('blur',()=>{pnFocusedMarker=null});
pwInlineNotes=function(){
 if($('#sidepanel')?.querySelector(':scope > .pn-tools')){panel();return;}pnObserver?.disconnect();
 document.querySelectorAll('[data-inline-note],[data-pn-marker],[data-pn-trace]').forEach(x=>x.remove());
 const rail=$('#sidepanel');pnTargets=new Map();if(rail){rail.classList.remove('pn-rail');rail.style.minHeight='';}
 if(globalThis.CSS?.highlights){CSS.highlights.delete('pn-ranges');CSS.highlights.delete('pn-selected');}
 const paper=document.querySelector('.paper');
 if(pw.view!=='manuscript'||!paper)return;
 const hosts=pnHosts(paper);
 if(!hosts.length)return;
 pnShowRemovedQuotes(allComments(),hosts);
 if(!rail)return;
 const comments=allComments().filter(c=>pw[pwRole(c)]),cards=new Map([...rail.querySelectorAll('.pw-comment[data-rail]')].map(el=>[el.dataset.rail,el]));if(!cards.size)return;
 const dock=document.createElement('div');dock.className='pn-batch-dock';dock.setAttribute('aria-label','批注删除工具');const tools=document.createElement('div');tools.className='pn-tools';tools.innerHTML='<strong>批注与原文对应</strong><p>点击原文编号或“定位原文”，查看同号批注。</p>';for(const column of rail.querySelectorAll('.pw-comment-column')){const heading=column.querySelector('h3'),batch=column.querySelector('.pw-batch-tools');if(heading)tools.append(heading);if(batch){batch.setAttribute('aria-label',heading?.textContent||'批注批量操作');dock.append(batch);}}
 // Preserve reading-check forms and an unfinished original-text composer.
 for(const el of [...rail.children])if(!el.classList.contains('pw-comment-column'))tools.append(el);
 const draft=rail.querySelector('[data-rail="draft"]');if(draft)tools.append(draft);
 for(const card of cards.values()){card.querySelector('.pn-link')?.remove();card.style.top='';card.classList.remove('pn-card','pn-selected');}
 rail.replaceChildren(dock,tools);rail.classList.add('pn-rail');const loose=document.createElement('details');loose.className='pn-unlocated';const summary=document.createElement('summary');loose.append(summary);let unmapped=0,number=0;const ranges=[],active=[];
 const resolved=comments.map(c=>({c,match:CommentAnchors.resolve(c,hosts)})).sort((a,b)=>(a.match?.host.index??Infinity)-(b.match?.host.index??Infinity)||(a.match?.start??Infinity)-(b.match?.start??Infinity));
 for(const {c,match} of resolved){const card=cards.get(c.id);if(!card)continue;let range=match?pnRange(match.host.el,match.start,match.end):null;
  if(!range){unmapped++;const node=state.blueprint.nodes.find(n=>n.id===c.workflowNode),info=document.createElement('p');info.className='pn-link';info.textContent='未在当前预览定位'+(node?' · '+(node.title||node.part):'')+(c.workflowTarget?.sectionId?' · '+c.workflowTarget.sectionId:'')+' · 原引用保留在卡片中';if(c.workflowStage==='manuscript'&&!fmActive()){const locate=document.createElement('button');locate.type='button';locate.textContent='到全文定位原文';locate.addEventListener('click',()=>pnSelect(c.id));info.append(' ',locate)}card.prepend(info);loose.append(card);if(c.id===selected)loose.open=true;continue;}
  for(const hint of card.querySelectorAll('.muted'))if(hint.textContent.includes('原稿没有提供范围锚点'))hint.textContent=match.relocated?'原句已改，按批注时保留的前后文定位到附近；原引用保留如下。':'已定位到正文中的同号标记。';number++;const label='批注 '+number,link=document.createElement('button');link.className='pn-link';link.type='button';link.textContent=label+(match.relocated||match.approximate?' · 大致位置':match.change==='deleted'?' · 已删除，定位删除处':match.change==='replaced'?' · 已替换，定位新内容':' · 定位原文');link.addEventListener('click',e=>{e.stopPropagation();pnSelect(c.id)});card.querySelector('.pn-current-content')?.remove();if(match.change){const current=document.createElement('p');current.className='pn-current-content';current.textContent=match.change==='deleted'?'修改后：所选内容已删除，原文保留在批注中。':'修改后：'+match.host.text.slice(match.start,match.end);card.append(current);}card.prepend(link);card.classList.add('pn-card');if(c.id===selected)card.classList.add('pn-selected');rail.append(card);
  const marker=document.createElement('span');marker.dataset.pnMarker=c.id;const shadow=marker.attachShadow({mode:'open'});shadow.innerHTML=`<style>:host{display:inline-block;vertical-align:super;line-height:1;margin-left:3px}button{font:11px sans-serif;border:1px solid #bd9141;border-radius:9px;background:${c.id===selected?'#ffe18b':'#fff4ce'};color:#644400;padding:1px 5px;cursor:pointer}</style><button type="button" aria-label="${esc(label)}">${number}</button>`;shadow.querySelector('button').addEventListener('click',e=>{e.stopPropagation();pnSelect(c.id)});const at=range.cloneRange();at.collapse(true);at.insertNode(marker);
  // Recreate the range after insertion so it never includes another annotation badge.
  range=pnRange(match.host.el,match.start,match.end);ranges.push(range);if(c.id===selected)active.push(range);pnTargets.set(c.id,{range,marker,card});
 }
 summary.textContent='当前页未定位的批注（'+unmapped+'）';if(unmapped){rail.append(loose);loose.addEventListener('toggle',pnSchedule);}
 if(globalThis.CSS?.highlights&&globalThis.Highlight){CSS.highlights.set('pn-ranges',new Highlight(...ranges));CSS.highlights.set('pn-selected',new Highlight(...active));}pnLayout();pnSchedule();if(globalThis.ResizeObserver){pnObserver=new ResizeObserver(pnSchedule);for(const x of pnTargets.values())pnObserver.observe(x.card);}
};
const pnOldAlign=alignComments;alignComments=function(){if($('#sidepanel')?.classList.contains('pn-rail'))pnSchedule();else pnOldAlign()};
window.addEventListener('resize',pnSchedule);document.addEventListener('load',e=>{if(e.target.tagName==='IMG')pnSchedule()},true);document.addEventListener('toggle',pnSchedule,true);
document.addEventListener('click',e=>{const b=e.target.closest('[data-action="comment"]');if(!b||pw.view!=='manuscript')return;requestAnimationFrame(()=>{const item=pnTargets.get(b.dataset.id);if(item){item.marker.scrollIntoView({block:'center',behavior:'instant'});pnLayout();}})});
