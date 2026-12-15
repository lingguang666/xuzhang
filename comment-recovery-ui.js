let recoveryPreview=null;
function recoveryDialog(text){
 const d=$('#modal');d.innerHTML='<h2>恢复本页新增批注</h2><p id="recovery-result" role="status">'+esc(text)+'</p><div id="recovery-notes"></div><label>也可以选择此前导出的恢复记录 <input type="file" accept=".json" id="recovery-file"></label><div class="actions">'+btn('关闭','close')+'</div>';
 if(!d.open)d.showModal();
}
async function previewRecovered(job){
 const id=currentId();
 if(!job||job.id!==id)throw Error('请选择本项目有待保存修改的恢复记录');
 const prepared=await prepareCommentRecovery(job);
 if(id!==currentId()||!$('#recovery-result'))return;
 const {result,...preview}=prepared;
 recoveryPreview=preview;
 $('#recovery-result').textContent='恢复记录来自第 '+job.baseRevision+' 版。数据库为第 '+preview.revision+' 版，'+(result.count?'可补入 '+result.count+' 条批注。':'批注均已保存。');
 $('#recovery-notes').innerHTML=result.notes.map(c=>'<p><strong>'+esc(c.workflowTarget?.sectionId||c.workflowNode||'批注')+'</strong>　'+esc(c.text)+'</p>').join('')+(result.count?btn('合并并保存 '+result.count+' 条批注','recover-comments-commit'):'');
}
async function openCommentRecovery(token){
 recoveryPreview=null;recoveryDialog('选择本页导出的 JSON 文件，可核对批注后合并。');
 if(!token||!/^[a-f0-9-]{36}$/i.test(token))return;
 try{
  const raw=localStorage.getItem(JOURNAL_PREFIX+token);
  if(raw){const parsed=JSON.parse(raw),id=currentId();
   if(parsed.entries)parsed.entries=Object.hasOwn(parsed.entries,id)?{[id]:parsed.entries[id]}:{};
   await previewRecovered((await decodeJournal(parsed))[id]);}
 }catch(err){if($('#recovery-result'))$('#recovery-result').textContent=err.message}
}
document.addEventListener('change',async e=>{
 if(e.target.id!=='recovery-file'||!e.target.files?.length)return;
 recoveryPreview=null;$('#recovery-notes').textContent='';
 try{const raw=JSON.parse(await e.target.files[0].text());
  if(raw.format!=='xuzhang-recovery-v1')throw Error('请选择工作站导出的本地恢复记录');
  await previewRecovered(raw.pending?.[currentId()]);
 }catch(err){if($('#recovery-result'))$('#recovery-result').textContent=err.message}
});
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-action]'),a=b?.dataset.action;
 if(a==='recover-comments-open')return openCommentRecovery();
 if(a!=='recover-comments-commit'||!recoveryPreview)return;
 b.disabled=true;
 const preview=recoveryPreview,{job,revision,ids}=preview,id=currentId();
 try{
  if(job.id!==id||syncBusy||pending[id])throw Error('请在一个没有待保存修改的新标签页中合并');
  const prepared=await prepareCommentRecovery(job,preview);
  if(preview!==recoveryPreview||id!==currentId()||!$('#recovery-result'))return;
  if(!prepared){await previewRecovered(job);return}
  const {result}=prepared;
  if(result.count)await api('/api/state',{id,baseRevision:revision,requestId:crypto.randomUUID(),state:{...result.state,importedDocument:undefined},compactResponse:true});
  const saved=await currentProjectRow(id);
  for(const note of result.notes){if(!saved.state.comments.some(c=>c.id===note.id&&deltaEqual(c,note)))throw Error('重新读取时批注已变化，请核对最新版本')}
  if(id!==currentId()||!$('#recovery-result'))return;
  versions[id]=saved.revision;state=structuredClone(saved.state);applyProjectSource();cacheProject();rememberRecoveryBase(id,saved.revision,saved.state);renderContent();syncStatus();
  recoveryPreview=null;recoveryDialog('已核对第 '+saved.revision+' 版，'+ids.length+' 条批注均已保存。');
 }catch(err){if($('#recovery-result'))$('#recovery-result').textContent=err.message;b.disabled=false}
});

