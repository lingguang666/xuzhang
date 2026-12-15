function archiveRequest(kind,args={}){
 return api('/api/project-archive?'+new URLSearchParams({project:currentId(),kind,...args}));
}
function originalDocumentLink(){
 const doc=state.importedDocument;
 if(!doc||!/^[a-f0-9]{64}$/.test(doc.sha256))return '';
 return '<div>'+btn('查看导入原稿','archive-originals')+'</div>';
}
function workflowHistoryButton(h){
 return btn('查看历史内容','archive-workflow','data-key="'+esc(h.archiveKey)+'"');
}
function archivePanel(title,html){
 const modal=$('#modal');
 modal.innerHTML='<div class="actions"><h2>'+esc(title)+'</h2>'+btn('关闭','close')+'</div>'+html;
 if(!modal.open)modal.showModal();
}
function workflowRows(node){
 const history=state.paperWorkflow?.history||[];
 return history.filter(h=>!node||h.nodeId===node).map(h=>'<details><summary>'+esc([h.at,h.kind||'阶段切换'].filter(Boolean).join(' · '))+'</summary>'+
 (h.archiveKey?workflowHistoryButton(h):'<pre>'+esc(JSON.stringify(h,null,2))+'</pre>')+'</details>').reverse().join('');
}
function currentWorkflowFields(n){
 const fields=state.paperWorkflow.nodes[n.id]||{};
 const labels={plan:'写作方案',gaps:'材料缺口',checks:'阅读检查',handoff:'交接快照',materialAnalysis:'材料分析',researchJudgment:'研判讨论',explanationDraft:'论证草稿',argumentDraft:'论证草稿',methodsReview:'方法核查报告',methodsManuscript:'方法成稿',resultsSections:'结果与讨论各节',sectionManuscripts:'各节成稿',supplementNotes:'补充说明',chapterChecks:'章节核查',writingBrief:'写作方案',composition:'成稿编排',compositionWorkflow:'成稿编排与确认',introManuscript:'引言成稿'};
 return Object.entries(fields).map(([key,value])=>'<details><summary>'+esc(labels[key]||key)+'</summary><pre>'+esc(typeof value==='string'?value:JSON.stringify(value,null,2))+'</pre></details>').join('')||'尚无当前记录';
}
function projectArchiveHome(){
 const nodes=state.blueprint.nodes;
 archivePanel('项目归档','<div class="actions">'+btn('已删除批注','archive-deleted')+btn('本版本的归档提醒','archive-impacts','data-revision="'+versions[currentId()]+'"')+'</div>'+originalDocumentLink()+
 (state.paperWorkflow?'<h3>章节工作流程</h3>'+nodes.map(n=>'<details><summary>'+esc(n.part)+'</summary><h4>当前记录</h4>'+currentWorkflowFields(n)+'<h4>历史记录</h4>'+ (workflowRows(n.id)||'尚无历史记录')+'</details>').join('')+
 '<details><summary>阶段切换及其他无章节记录</summary>'+state.paperWorkflow.history.filter(h=>!h.nodeId).map(h=>h.archiveKey?workflowHistoryButton(h):esc(JSON.stringify(h))).join(' ')+'</details>':''));
}
document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-action]'),action=button?.dataset.action;
 if(!action?.startsWith('archive-'))return;
 if(!archiveReady){toast('请先保存页面输入，再重启工作站以打开项目归档');return}
 const pid=currentId(),modal=$('#modal');
 try{
  if(action==='archive-open'){projectArchiveHome();return}
  if(action==='archive-originals'){
   const {items}=await archiveRequest('originals');
   if(pid!==currentId()||!button.isConnected)return;
   const list=document.createElement('div');
   for(const item of items){const p=document.createElement('p'),a=document.createElement('a');a.href='/api/paper-docx-original?'+new URLSearchParams({project:pid,sha:item.sha256});a.textContent=item.name;p.append(a);list.append(p)}
   if(!items.length)list.textContent='此项目尚未保存原始 Word 文件';
   button.replaceWith(list);return;
  }
  if(action==='archive-workflow'){
   const record=await archiveRequest('workflow',{key:button.dataset.key});
   if(pid!==currentId()||!button.isConnected)return;
   const pre=document.createElement('pre');pre.textContent=JSON.stringify(record,null,2);button.replaceWith(pre);return;
  }
  if(action==='archive-deleted'){
   const q=modal.querySelector('#archive-query')?.value||'',{items}=await archiveRequest('deleted',{q});
   if(pid!==currentId())return;
   archivePanel('已删除批注','<label>搜索批注、原文或回复 <input id="archive-query" value="'+esc(q)+'"></label>'+btn('搜索','archive-deleted')+'<p>'+items.length+' 条</p>'+items.map(i=>'<p>'+btn(esc(i.title||i.id),'archive-comment','data-id="'+esc(i.id)+'"')+' '+esc(i.deletedAt)+'</p>').join(''));return;
  }
  if(action==='archive-comment'){
   const id=button.dataset.id,{record,impacts}=await archiveRequest('comment',{id,offset:button.dataset.offset||0});
   if(pid!==currentId())return;
   const c={...record.raw,...record.override};
   archivePanel('已删除批注','<p>'+esc(c.text||id)+'</p><blockquote>'+esc(c.quote||'')+'</blockquote><p>删除时间 '+esc(record.deletedAt)+'</p><details><summary>回复、位置和原始记录</summary><pre>'+esc(JSON.stringify(record,null,2))+'</pre></details><details><summary>关联提醒 · '+impacts.total+'</summary><pre>'+esc(JSON.stringify(impacts.items,null,2))+'</pre></details>'+(impacts.next!==null?btn('下一页关联提醒','archive-comment','data-id="'+esc(id)+'" data-offset="'+impacts.next+'"'):'')+btn('恢复批注','archive-restore','data-id="'+esc(id)+'"')+' <span id="archive-restore-status" role="status"></span>');return;
  }
  if(action==='archive-restore'){
   if(syncBusy||pending[pid]||composer||document.querySelector('form[data-unsaved="yes"],.fm-editor:not([hidden])'))throw Error('请先保存本页输入后恢复批注');
   const a={projectId:pid,commentId:button.dataset.id,baseRevision:versions[pid],requestId:crypto.randomUUID(),confirmAnchorReview:button.dataset.review==='yes'};
   let result;try{result=await api('/api/restore-archived-comment',a)}catch(err){
    if(err.message.includes('原位置需要重新核对')){button.dataset.review='yes';button.textContent='恢复并标记为待定位';$('#archive-restore-status').textContent=err.message;return}throw err;
   }
   if(pid!==currentId())return;
   versions[pid]=result.revision;projectCatalog[pid]=result.project.state;rememberRecoveryBase(pid,result.revision,result.project.state);
   modal.close();activateProject(structuredClone(result.project.state));syncStatus();toast('已恢复批注');return;
  }
  if(action==='archive-impacts'){
   const revision=button.dataset.revision,{items,total,next}=await archiveRequest('impacts',{revision,offset:button.dataset.offset||0});
   if(pid!==currentId())return;
   archivePanel('版本 '+revision+' 的归档提醒','<p>共 '+total+' 条</p>'+(next!==null?btn('下一页','archive-impacts','data-revision="'+revision+'" data-offset="'+next+'"'):'')+items.map(i=>'<details><summary>'+esc(i.title||i.target?.id||i.id)+'</summary><pre>'+esc(JSON.stringify(i,null,2))+'</pre></details>').join(''));return;
  }
 }catch(err){toast(err.message)}
});
