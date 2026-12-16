// Stored mark offsets refer to the source. Paper previews render Markdown;
// slide text and speaking notes use the original plain text.
function pwVisibleMarkOffset(source, visible, quote, start, plain) {
 if(source.slice(start,start+quote.length)!==quote)return -1;
 if(plain||source===visible)return start;
 // Bracket the literal source occurrence and render it to verify where it appears.
 let marker='\uE000';while(source.includes(marker))marker+='\uE001';
 const tagged=source.slice(0,start)+marker+quote+marker+source.slice(start+quote.length);
 const parts=ManuscriptPreview.visibleText(tagged).split(marker);
 return parts.length===3&&parts[1]===quote&&parts.join('')===visible?parts[0].length:-1;
}
function pwSourceMarkOffset(source, choice, plain){
 const {visible,start,quote}=choice;
 if((plain||source===visible)&&source.slice(start,start+quote.length)===quote)return start;
 let at=source.indexOf(quote);
 if(at<0)throw Error('选区跨越格式标记，请分段选择');
 if(source.indexOf(quote,at+1)>=0){
  let pos=visible.indexOf(quote);
  while(pos>=0&&pos<start&&at>=0){pos=visible.indexOf(quote,pos+1);at=source.indexOf(quote,at+1);}
 }
 if(at>=0&&pwVisibleMarkOffset(source,visible,quote,at,plain)===start)return at;
 throw Error('无法将选区对应到原文，请调整选区');
}
function pwPaintRange(box,start,end,style,flag){
 const walker=document.createTreeWalker(box,NodeFilter.SHOW_TEXT),nodes=[];let node,offset=0;
 while((node=walker.nextNode())){if(offset<end&&offset+node.length>start)nodes.push([node,offset]);offset+=node.length;}
 for(const [text,base] of nodes){
  const a=Math.max(0,start-base),b=Math.min(text.length,end-base);
  text.splitText(b);const part=text.splitText(a),span=document.createElement('span');
  Object.assign(span.style,style);if(flag)span.dataset[flag]='true';if(flag==='revisionUnresolved')span.title='本段有改动，具体字词请在版本对照中核对';part.replaceWith(span);span.append(part);
 }
}
// AI revisions are indexed in the clean preview's UTF-16 text. Deleted text
// exists only in a CSS ::before label, never in Text nodes, selection or export.
function pwRevision(text,nodeId,sectionId='',presentation=false,heading=''){
 const key=JSON.stringify(heading?[nodeId,sectionId,heading]:[nodeId,sectionId]);
 const record=(presentation?state.latestPresentationMarks:state.latestManuscriptMarks)?.[key];
 return record&&record.version===ResultsWorkspace.token(text)?record:null;
}
function pwDeletion({at,text}){
 const mark=document.createElement('span');
 mark.className='pn-removed-quote';mark.dataset.removedQuote=text;
 mark.dataset.latestDeletion='true';mark.dataset.revisionOffset=at;
 mark.setAttribute('role','note');mark.setAttribute('aria-label','AI 删除的原文：'+text);
 return mark;
}
function pwDrawRevisions(box,record){
 if(!record)return;
 const ranges=record.ranges||[],deletions=record.deletions||[];
 const walker=document.createTreeWalker(box,NodeFilter.SHOW_TEXT),nodes=[];
 let node,offset=0,ri=0,di=0;
 while((node=walker.nextNode()))if(node.length)nodes.push(node);
 // Split each text node once, retaining the Markdown elements around it.
 for(const n of nodes){
  const end=offset+n.length;
  const piece=document.createDocumentFragment();
  let at=offset;
  while(at<end){
   while(ri<ranges.length&&ranges[ri][1]<=at)ri++;
   while(di<deletions.length&&deletions[di].at<=at){
    const d=deletions[di++];
    if(d.at===at&&d.text)piece.append(pwDeletion(d));
   }
   const range=ranges[ri],added=range&&range[0]<=at;
   const stop=Math.min(end,deletions[di]?.at??end,range?.[added?1:0]??end);
   if(!(stop>at))break;
   if(at===offset&&stop===end&&!added&&!piece.childNodes.length)break;
   const str=n.data.slice(at-offset,stop-offset);
   if(added){
    const span=document.createElement('span');
    span.dataset.latestRevision='true';span.style.color='#dc2626';span.textContent=str;
    piece.append(span);
   }else piece.append(str);
   at=stop;
  }
  if(at===end)n.replaceWith(piece);
  offset=end;
 }
 // End-of-field and empty drafts have no following Text node.
 const last=nodes.length?box.lastElementChild:null;
 const tail=last?.matches('p,h1,h2,h3,h4,h5,h6')?last:box;
 for(const d of deletions.slice(di))if(d.at===offset&&d.text)tail.append(pwDeletion(d));
 for(const [a,b] of record.unresolved||[])pwPaintRange(box,a,b,{textDecoration:'underline dotted #8a9095'},'revisionUnresolved');
}
function pwPlainRevision(html,record){
 if(!record)return html;
 const box=document.createElement('div');box.innerHTML=html;
 pwDrawRevisions(box,record);
 return box.innerHTML.replace(/\r/g,'&#13;');
}
function pwHeadingPreview(text,nodeId,heading,sectionId=''){
 return pwPlainRevision(esc(text),pwRevision(text,nodeId,sectionId,false,heading));
}
function pwColorPreview(text,nodeId,sectionId='',plain=false){
 const html=plain?esc(text).replace(/\r/g,'&#13;'):ManuscriptPreview.render(text);
 const key=plain?TextStrikes.pptKey(nodeId,sectionId):TextStrikes.key(nodeId,sectionId);
 const latest=pwRevision(text,nodeId,sectionId,plain);
 const colors=state.textColors?.[key],strikes=state.textStrikes?.[key];
 if(!colors&&!strikes&&!latest)return html;
 const v=latest?.version||ResultsWorkspace.token(text),box=document.createElement('div');box.innerHTML=html;
 pwDrawRevisions(box,latest);
 const visible=box.textContent;
 for(const [record,strike] of [[colors,false],[strikes,true]]){
  if(record?.version!==v)continue;
  for(const mark of record.ranges){
   if(!/^#[a-f0-9]{6}$/i.test(mark.color))continue;
   const at=pwVisibleMarkOffset(text,visible,mark.quote,mark.start,plain);
   if(at<0)continue;
   pwPaintRange(box,at,at+mark.quote.length,strike?{textDecorationLine:'line-through',textDecorationColor:'#dc2626',textDecorationThickness:'2px'}:{color:mark.color},strike?'revisionStrike':null);
  }
 }
 return plain?box.innerHTML.replace(/\r/g,'&#13;'):box.innerHTML;
}
// Browsers omit generated content from plain text, but can still copy hidden
// attributes and inline red styles into HTML pasted into a rich editor.
document.addEventListener('copy',event=>{
 if(event.defaultPrevented||!event.clipboardData||event.target?.closest?.('input,textarea,[contenteditable]'))return;
 const selection=window.getSelection();
 if(!selection||selection.isCollapsed||selection.rangeCount!==1)return;
 const range=selection.getRangeAt(0),common=range.commonAncestorContainer;
 const parent=common.nodeType===1?common:common.parentElement;
 const selector='[data-latest-deletion],[data-latest-revision]';
 const inside=parent?.closest(selector);
 if(!inside&&!parent?.querySelector(selector))return;
 const clean=document.createElement('div');clean.append(range.cloneContents());
 if(!inside&&!clean.querySelector(selector))return;
 clean.querySelectorAll('.pn-removed-quote,[data-pn-marker],[data-inline-note]').forEach(el=>el.remove());
 clean.querySelectorAll('[data-latest-revision]').forEach(el=>el.replaceWith(...el.childNodes));
 event.clipboardData.setData('text/plain',selection.toString());
 event.clipboardData.setData('text/html',clean.innerHTML);
 event.preventDefault();
});
// Manual marks also support keyboard selections and repeated words on the same page.
let pwMarkSelection=null;
function pwSelectedRuns(host, start, end){
 const walker=document.createTreeWalker(host,NodeFilter.SHOW_TEXT),runs=[];let node,offset=0;
 while((node=walker.nextNode())&&offset<end){
  const a=Math.max(offset,start),b=Math.min(offset+node.length,end);
  if(b>a)runs.push({start:a,quote:node.data.slice(a-offset,b-offset)});
  offset+=node.length;
 }
 return runs;
}
function pwLiveMarkHost(d){
 if(!d||d.project!==currentId())return null;
 if(d.host.isConnected&&d.host.textContent===d.visible)return d.host;
 return [...document.querySelectorAll('[data-manuscript-preview]')].find(host=>
  host.dataset.manuscriptPreview===d.host.dataset.manuscriptPreview&&host.dataset.manuscriptNode===d.node&&
  (host.dataset.resultsSection||'')===d.section&&host.textContent===d.visible);
}
function pwRememberMarkSelection(){
 const sel=window.getSelection();if(!sel?.rangeCount||sel.isCollapsed)return;
 const range=sel.getRangeAt(0),el=range.startContainer;
 const host=(el.nodeType===1?el:el.parentElement)?.closest('[data-manuscript-preview]');
 if(!host||!host.contains(range.endContainer))return;
 const before=range.cloneRange();before.selectNodeContents(host);before.setEnd(range.startContainer,range.startOffset);
 const quote=range.cloneContents().textContent;
 const start=before.cloneContents().textContent.length;
 if(quote)pwMarkSelection={project:currentId(),host,node:host.dataset.manuscriptNode||bpNode().id,section:host.dataset.resultsSection||'',
  plain:host.dataset.manuscriptPreview==='presentation',quote,start,runs:pwSelectedRuns(host,start,start+quote.length),visible:host.textContent};
}
document.addEventListener('mouseup',pwRememberMarkSelection);
document.addEventListener('keyup',pwRememberMarkSelection);
function pwStrikeButtons(){
 const menu=document.querySelector('.wl-comment-actions');if(!menu)return;
 const old=menu.querySelector('[data-action="pw-mark-menu"]');
 if(!document.querySelector('[data-manuscript-preview]')){old?.remove();return;}
 if(!old)menu.insertAdjacentHTML('beforeend',btn('标记选中文字','pw-mark-menu'));
}
document.addEventListener('mousedown',e=>{
 if(e.target.closest('[data-action="color"],[data-action="pw-mark-menu"],.wl-comment-tools>summary')){
  pwRememberMarkSelection();
  if(e.target.closest('[data-action="color"]'))e.preventDefault();
 }
},true);
document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-action]'),action=button?.dataset.action;
 if(action==='pw-mark-menu'){
  const modal=document.querySelector('#modal');
  if(!pwLiveMarkHost(pwMarkSelection)){toast('先划选页面或讲稿中的文字，再打开文字标记');return;}
  if(typeof wlCloseCommentMenu==='function')wlCloseCommentMenu();
  modal.innerHTML='<h2>标记选中文字</h2><blockquote></blockquote><div class="actions">'+[['红色','B5463C'],['蓝色','346CBD'],['绿色','258567'],['黑色','273349'],['恢复原色','']].map(([label,color])=>btn(label,'pw-mark-color','data-color="'+color+'"')).join('')+'</div><div class="actions">'+btn('添加删除线','pw-mark-strike','data-enabled="true"')+btn('取消删除线','pw-mark-strike','data-enabled="false"')+btn('关闭','close')+'</div>';
  modal.querySelector('blockquote').textContent=pwMarkSelection.quote.slice(0,240);
  modal.showModal();return;
 }
 const isColor=action==='color'||action==='pw-mark-color',isStrike=action==='pw-mark-strike';
 if((!isColor&&!isStrike)||!document.querySelector('[data-manuscript-preview]'))return;
 e.stopImmediatePropagation();e.preventDefault();
 try{
  const d=pwMarkSelection;let host=pwLiveMarkHost(d);
  if(!host)throw Error('请在当前预览中重新选择文字');
  if(d.plain&&psEdits.has(d.project)){
   await psSaveCurrent();
   host=[...document.querySelectorAll('[data-manuscript-preview="presentation"]')].find(x=>x.dataset.manuscriptNode===d.node&&x.dataset.resultsSection===d.section);
   if(d.project!==currentId()||psEdits.has(d.project)||host?.textContent!==d.visible)throw Error('页面已变化，请重新选择文字');
  }
  const target={kind:'manuscript',nodeId:d.node,sectionId:d.section};
  const model=isColor?TextColors:TextStrikes,mark=model.read(state,null,target);
  if(d.plain&&d.visible!==mark.text)throw Error('页面文字尚未同步，请重新选择');

  const edit=isColor?{color:button.dataset.color?'#'+button.dataset.color.replace(/^#/,''):null}:{enabled:button.dataset.enabled==='true'};
  const reason=isColor?'用户调整选中文字颜色':'用户调整选中文字删除线';
  let edits;
  try{edits=[{...edit,quote:d.quote,start:pwSourceMarkOffset(mark.text,d,d.plain)}];}
  catch(error){
   if(d.plain||d.runs.length<2)throw error;
   edits=d.runs.map(run=>({...edit,quote:run.quote,start:pwSourceMarkOffset(mark.text,{...run,visible:d.visible},false)}));
  }
  model.apply(state,null,{...target,expectedVersion:mark.version,edits,actor:'用户',reason});
  if(action!=='color')document.querySelector('#modal').close();
  host.innerHTML=pwColorPreview(mark.text,d.node,d.section,d.plain);
  save(reason);window.getSelection().removeAllRanges();pwMarkSelection=null;
  if(typeof pwInlineNotes==='function')pwInlineNotes();
  toast('文字标记已记录，保存状态见顶部');
 }catch(err){toast(err.message);}
},true);
