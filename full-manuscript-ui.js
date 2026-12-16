// Full preview shares the existing chapter records, renderer and annotation handlers.
document.addEventListener('click',e=>{
 if(!e.target.closest('[data-action="fm-edit-title"]'))return;
 const current=FullManuscript.title(state),input=window.prompt('文稿标题',current);
 if(input===null||input.trim()===current)return;
 if(!input.trim()){toast('请填写文稿标题');return;}
 state.paperWorkflow||={version:1,active:'manuscript',nodes:{},history:[]};
 state.paperWorkflow.manuscriptTitle=input.trim();save('修改文稿标题');renderContent();
});
function fmReferencesPreview(text){
 return pwColorPreview(text,'@references')||ManuscriptPreview.render('尚未添加参考文献。');
}
function fmChapterTitle(c){return !FullManuscript.chapterHeading(c)?'':`<h2 data-comment-heading="chapter" data-manuscript-node="${esc(c.nodeId)}">${pwHeadingPreview(c.title,c.nodeId,'chapter')}</h2>`}
function fmSectionTitle(r,c){const title=FullManuscript.sectionHeading(r,c);if(!title)return '';return `<h3 data-comment-heading="section" data-manuscript-node="${esc(r.nodeId)}" data-results-section="${esc(r.sectionId)}">${pwHeadingPreview(title,r.nodeId,'section',r.sectionId)}</h3>`}
function fmActive(){return page==='review'&&pw.view==='manuscript'&&pw.fullPreview}
function fmHostNode(host){return host?.dataset.manuscriptNode||bpNode()?.id}
function fmImportedChanges(){
 const changed=PAPER.paragraphs.filter(p=>{
  const current=P[p.id];
  return current&&pwRevision(current.text,'@input',p.id);
 });
 if(!changed.length)return '';
 // Imported text and chapter drafts can coexist. Never copy one into the other.
 const body=FullManuscript.entries(state).some(c=>c.rows.length)
  ?changed.map(paragraph).join(''):article();
 return '<section class="fm-chapter fm-imported"><h2>导入稿</h2>'+body+'</section>';
}
function fmMount(){if(page!=='review')return;const controls=$('.pw-control-left');if(controls&&!controls.querySelector('[data-action="fm-open"]'))controls.insertAdjacentHTML('beforeend',docxEntry()+btn('全文预览','fm-open',`aria-pressed="${!!fmActive()}"`));
 if(fmActive()&&!document.querySelector('[data-action="fm-export-word"]'))$('.pw-control-center')?.insertAdjacentHTML('beforeend',btn('导出 Word','fm-export-word'));
 if(fmActive()){const paper=$('.paper');if(!paper)return;$('.pagehead h1').textContent='全文成稿预览';paper.classList.add('fm-paper');paper.innerHTML=`<h1 data-comment-heading="title" data-manuscript-node="@title">${pwHeadingPreview(FullManuscript.title(state),'@title','title')}</h1>${btn('编辑文稿标题','fm-edit-title')}`+'<p class="muted">各章节共用同一份成稿。点击“编辑本节”修改，停止输入后自动保存。选中文字后，点击旁边的“＋ 批注”即可写意见。</p>'+fmImportedChanges()+FullManuscript.entries(state).map(c=>`<section class="fm-chapter" id="fm-${esc(c.nodeId)}">${fmChapterTitle(c)}${c.rows.map(r=>`<section class="fm-section">${fmSectionTitle(r,c)}<div class="mp-preview" data-manuscript-preview="full" data-manuscript-node="${esc(r.nodeId)}" data-results-section="${esc(r.sectionId)}">${pwColorPreview(r.text,r.nodeId,r.sectionId)}</div></section>`).join('')||'<p class="muted">本章尚无已保存成稿。</p>'}</section>`).join('');$('#pw-left').innerHTML='<h3>全文目录</h3>'+FullManuscript.entries(state).map(c=>`<p><a href="#fm-${esc(c.nodeId)}">${esc(c.title)}</a></p>`).join('');$('.pw-chapter-toolbar')?.setAttribute('hidden','');paper.insertAdjacentHTML('beforeend',`<section class="fm-chapter" id="fm-references"><h2 data-comment-heading="references" data-manuscript-node="@references">参考文献</h2><p class="muted">在这里添加或粘贴参考文献，按正文引用顺序整理。</p><div class="fm-edit-tools">${btn('编辑参考文献','fm-edit')}<span role="status"></span></div><div class="mp-preview" data-fm-references="true" data-manuscript-node="@references">${fmReferencesPreview(FullManuscript.references(state))}</div></section>`);const refs=paper.querySelector('[data-fm-references]');refs.previousElementSibling.fmHost=refs;$('#pw-left').insertAdjacentHTML('beforeend','<p><a href="#fm-references">参考文献</a></p>');}
 if(pw.view==='manuscript'){for(const host of document.querySelectorAll('[data-manuscript-preview]')){host.dataset.manuscriptNode||=bpNode().id;try{FullManuscript.find(state,host.dataset.manuscriptNode,host.dataset.resultsSection||'')}catch{continue}if(host.previousElementSibling?.classList.contains('fm-edit-tools'))continue;const bar=document.createElement('div');bar.className='fm-edit-tools';bar.innerHTML=btn('编辑本节','fm-edit')+'<span role="status"></span>';host.before(bar);bar.fmHost=host;}}
 pwStrikeButtons();panel();
}
let fmPending=null,fmTimer=null;
function fmFlush(){clearTimeout(fmTimer);const p=fmPending;if(!p)return true;if(p.project!==currentId()){toast('项目已切换，原输入保留，请返回原项目处理');return false}try{const changed=p.references?FullManuscript.reviseReferences(state,p.base,p.input.value):FullManuscript.revise(state,p.node,p.section,p.base,p.input.value);p.base=p.input.value;p.onSaved?.(p.base);if(changed){save(p.references?'编辑全文参考文献':'手动修订成稿：'+p.node+' '+p.section);p.host.innerHTML=p.references?fmReferencesPreview(p.base):pwColorPreview(p.base,p.node,p.section);if(!p.references)for(const host of document.querySelectorAll('[data-manuscript-preview]')){if(host===p.host)continue;const row=FullManuscript.entries(state).find(c=>c.nodeId===fmHostNode(host))?.rows.find(r=>r.sectionId===(host.dataset.resultsSection||''));if(row)host.innerHTML=pwColorPreview(row.text,row.nodeId,row.sectionId);}pwInlineNotes();if(typeof finalReviewSync==='function')finalReviewSync();}p.status.textContent='已同步，数据库保存状态见顶部';fmPending=null;return true;}catch(err){p.status.textContent=err.message;toast(err.message);return false;}}
// Flush before navigation or any action that could replace the editor.
 document.addEventListener('click',e=>{if(fmPending&&!fmFlush()){e.preventDefault();e.stopImmediatePropagation()}},true);
 document.addEventListener('change',e=>{if(e.target.id==='pw-chapter'&&fmPending&&!fmFlush()){e.preventDefault();e.stopImmediatePropagation()}},true);
 document.addEventListener('click',e=>{const b=e.target.closest('[data-action]'),a=b?.dataset.action;if(a==='pw-view'){pw.fullPreview=false;pwSave();renderContent();return}if(a==='fm-open'){pw.fullPreview=true;pw.view='manuscript';pwSave();renderContent();return}if(a!=='fm-edit')return;const bar=b.closest('.fm-edit-tools'),host=bar.fmHost;let input=bar.querySelector('textarea');if(input){input.hidden=!input.hidden;return}const node=fmHostNode(host),section=host.dataset.resultsSection||'',references=host.dataset.fmReferences==='true',r=references?{text:FullManuscript.references(state)}:FullManuscript.find(state,node,section);if(!references&&!section&&(pw.introDrafts?.[node]||pw.methodsDrafts?.[node+':manuscript']||pw.resultsEdits?.[currentId()+':'+node+':chapter:manuscript'])){toast('本章有未提交的编辑，请先在章节中保存或放弃本地修改');return}input=document.createElement('textarea');input.className='fm-editor';input.setAttribute('aria-label',references?'编辑参考文献':'编辑本节成稿（支持 Markdown）');input.value=r.text;bar.append(input);let base=r.text;const project=currentId();input.addEventListener('input',()=>{fmPending={project,node,section,references,base,input,host,onSaved:value=>base=value,status:bar.querySelector('[role="status"]')};fmPending.status.textContent='正在同步…';clearTimeout(fmTimer);fmTimer=setTimeout(()=>{if(fmFlush())base=input.value},600)});input.addEventListener('blur',()=>{if(fmFlush())base=input.value});input.focus();});
 window.addEventListener('beforeunload',e=>{if(!fmFlush()){e.preventDefault();e.returnValue=''}});

const exportWorkflowRule='在工作站修改并保存。点击导出或在对话中提出导出，即可生成文件。';
let workstationExportBusy=false;
function checkExportReady(projectId,presentation,revision){
  if(projectId!==currentId()||presentation!==Presentation.active(state)||softwareProject())throw Error('项目或模板已切换，请重新导出');
  if(!syncReady||syncBusy||pending[projectId]||syncError||fmPending)throw Error('请先完成工作站保存，再导出');
  if(versions[projectId]!==revision)throw Error('项目版本已变化，请核对新版本后再导出');
  if(presentation){
    psRestore();
    if(psEdits.has(projectId))throw Error('本地汇报有修改，请先点击“保存汇报”，再导出');
  }
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-action="fm-export-word"],[data-action="ps-export"]');
  if(!button||workstationExportBusy)return;
  const projectId=currentId(),presentation=button.dataset.action==='ps-export';
  const format=presentation?button.dataset.format:'docx';
  const label=presentation?(format==='pptx'?'汇报 PPT':'讲解稿 Word'):'文稿 Word';
  workstationExportBusy=true;
  button.disabled=true;
  try{
    if(!fmFlush())return;
    await flushSaves();
    if(presentation&&projectId===currentId()){psRestore();if(psEdits.has(projectId))await psSaveCurrent();}
    const revision=versions[projectId];
    checkExportReady(projectId,presentation,revision);
    const response=await fetch(presentation?'/api/presentation-export':'/api/export-word',{
      method:'POST',headers:{'Content-Type':'application/json','X-Xuzhang-Client':'local-ui'},
      body:JSON.stringify({projectId,revision,...(presentation?{format}:{})})
    });
    if(!response.ok){
      const error=await response.json().catch(()=>({}));
      throw Error(error.error||'导出失败，请核对工作站版本后重试');
    }
    const link=document.createElement('a'),url=URL.createObjectURL(await response.blob());
    link.href=url;
    const encoded=response.headers.get('content-disposition')?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
    link.download=encoded?decodeURIComponent(encoded):label+'.'+format;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    toast(label+' 已导出（版本 '+revision+'）');
  }catch(error){toast(error.message)}finally{workstationExportBusy=false;button.disabled=false}
});
