// Visible entry points for existing features; no project-data migration.
function whConnectionHelp(){return `<section class="wh-help"><h3>连接与更新：不用重启电脑</h3><ol><li><b>AI 已保存，网页没变化：</b>点击“更新并查看改动”。</li><li><b>页面还是旧界面：</b>先保存并关闭编辑框，再点击“重新加载页面”。</li><li><b>网页打不开：</b>运行程序目录中的 Start-Xuzhang.cmd；更新后端后使用 Restart-Xuzhang.cmd。项目数据保留。</li><li><b>AI 看不到新工具：</b>重新连接 AI 客户端中的“序章 / xuzhang”插件；若客户端没有重连入口，保存当前工作后完全退出并重新打开 AI 客户端。网页刷新和网页服务重启不会重启 AI 连接。</li></ol><p class="muted">“连接活跃”只说明最近收到心跳，不代表当前对话已经加载所有新接口。重连后让 AI 检查接口是否可用，再读取项目最新版本。</p><div class="actions">${btn('重启工作站','wh-restart')}${btn('检测连接','wh-check')}${btn('重新加载页面','wh-reload')}</div><p id="wh-status" role="status">点击检测，查看网页服务与当前项目的 AI 连接。</p></section>`}
function whOpen(){const d=$('#modal');d.innerHTML=`<h2>工具与连接</h2>${btn('项目归档','archive-open')}<button data-action="project-directory-list">打开或重新定位独立项目</button><p>${exportWorkflowRule}</p><div class="wh-grid"><section><h3>论文与批注</h3><div class="actions">${docxEntry()}${btn('全文预览 / 编辑','wh-preview')}${Presentation.active(state)?btn('生成 PPT','ps-export','data-format="pptx"')+btn('导出讲解稿','ps-export','data-format="docx"'):btn('导出 Word','fm-export-word')}${btn('素材与文件','nav','data-page="assets"')}</div><p>全文末尾编辑参考文献；选中文字后添加批注、文字颜色或红色删除线。批注支持单条与多选删除。</p></section><section><h3>版本与保存</h3><div class="actions">${btn('更新并查看改动','remote-load')}${btn('保存与恢复 / 备份','storage-open')}${PaperPresets.presetFamily(PaperPresets.effective(state)?.templateId)==='general'?btn('调整章节','general-outline'):''}${btn('初始化导入','init-open')}${btn('项目接续','handoff')}${btn('导出项目记录','export')}${btn('版本记录','nav','data-page="history"')}</div><p>导出文件用于提交和分享，项目记录和数据库备份可在“保存与恢复”中查找。</p></section></div><details><summary>已有 AI 接口 · 按任务查找</summary><table class="wh-api"><thead><tr><th>任务</th><th>接口</th></tr></thead><tbody><tr><td>按任务精简读取 · 已读内容去重</td><td>read_task_context（knownVersions）</td></tr><tr><td>共用写作方案</td><td>read_writing_brief / save_writing_brief</td></tr><tr><td>写作规则</td><td>update_paper_organization</td></tr><tr><td>材料共用记录与预览</td><td>import_material_file / read_materials / save_material / read_material_preview</td></tr><tr><td>章节讨论和成稿前检查</td><td>read_chapter_workflow / save_chapter_checks(mode=receipt)</td></tr><tr><td>选择已有项目</td><td>list_projects → select_project</td></tr><tr><td>打开工作站</td><td>open_workstation</td></tr><tr><td>读取参考文献和当前成稿</td><td>read_bibliography / read_manuscript_section</td></tr><tr><td>同步正文引用和文末书目</td><td>save_bibliography（同一事务）</td></tr><tr><td>读取批注</td><td>list_comments / read_comments</td></tr><tr><td>文字颜色与删除线</td><td>read_text_colors / set_text_colors<br>read_text_strikes / set_text_strikes</td></tr></tbody></table><p class="muted">Word、PPT 和讲解稿可以在对话中直接要求导出，也可在网页点击导出。新增接口需要 AI 连接加载后才能调用；写入前读取最新版本。</p></details>${whConnectionHelp()}<div class="actions">${btn('关闭','close')}</div>`;d.showModal();}
const whShellBase=shell;shell=function(){if(!softwareProject()&&page==='knowledge')page='review';whShellBase();if(softwareProject())return;const top=$('.main > header');if(top&&!top.nextElementSibling?.matches('.export-workflow-rule'))top.insertAdjacentHTML('afterend','<p class="export-workflow-rule">'+esc(exportWorkflowRule)+'</p>');const nav=$('aside.nav nav');nav?.querySelector('[data-page="knowledge"]')?.remove();if(nav&&!nav.querySelector('[data-action="wh-open"]'))nav.insertAdjacentHTML('beforeend',btn('⚙　工具与连接','wh-open'));const header=$('.main > header .actions');
 if(header&&TemplateFeatures.family(state)==='paper'&&!header.querySelector('[data-action="paper-flow"]')){
  header.insertAdjacentHTML('afterbegin',btn('论文写作流程','paper-flow','class="primary" aria-haspopup="dialog"'));
 }
 if(header&&!header.querySelector('[data-action="wh-open"]'))header.insertAdjacentHTML('afterbegin',btn('工具与连接','wh-open')+btn('重启工作站','wh-restart'));};
document.addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action;try{if(a==='wh-open')whOpen();if(a==='wh-check'){const output=$('#wh-status'),project=currentId();output.textContent='正在检测…';const results=await Promise.allSettled([api('/api/health'),api('/api/connection')]);if(!output.isConnected||project!==currentId())return;const service=results[0],connection=results[1];output.textContent=(service.status==='fulfilled'?'网页服务可用。':'网页服务未连通。')+(connection.status==='fulfilled'?` 当前项目 ${connection.value.clients.filter(c=>c.projectId===project).length} 个活跃 AI 连接；其他或未选择项目 ${connection.value.clients.filter(c=>c.projectId!==project).length} 个。`:' AI 连接状态暂不可读取。');}if(a==='wh-restart'){if(!fmFlush())return;await flushSaves();if(syncBusy||syncError||Object.keys(pending).length||hasOpenInputs()||composer){toast('请先保存并关闭编辑框，再重启。');return}await api('/api/runtime/restart',{});toast('工作站正在重启；AI插件连接不受此按钮控制。');let tries=0;const timer=setInterval(async()=>{if(++tries>30){clearInterval(timer);toast('尚未确认启动，请用 Start-Xuzhang.cmd 检查。');return}try{await api('/api/health');if(tries>=3){clearInterval(timer);location.reload()}}catch{}},1000);}if(a==='wh-reload'){if(!fmFlush())return;await flushSaves();if(syncBusy||syncError||Object.keys(pending).length||hasOpenInputs()||composer){toast('请先保存并关闭编辑框；未保存内容会保留。');return}location.reload();}if(a==='wh-preview'){if(hasOpenInputs()||composer){toast('请先保存并关闭当前编辑框。');return}$('#modal').close();page='review';pw.view='manuscript';pw.fullPreview=true;pwSave();shell();window.scrollTo(0,0);}if(['nav','export','fm-export-word','ps-export'].includes(a)&&b.closest('#modal'))$('#modal').close();}catch(err){toast(err.message)}});
// Close the non-editable tools dialog before existing actions check for open inputs.
document.addEventListener('click',e=>{const b=e.target.closest('[data-action]'),d=$('#modal');if(!b||!b.closest('#modal')||!d?.querySelector('.wh-help'))return;if(['nav','export','fm-export-word','ps-export','remote-load','storage-open','wh-preview','wh-reload','wh-restart'].includes(b.dataset.action))d.close();},true);

document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-action]');if(!b?.dataset.action.startsWith('project-directory-'))return;
 try{if(b.dataset.action==='project-directory-list'){
  const rows=await api('/api/project-directories');$('#modal').innerHTML='<h2>独立项目</h2>'+btn('从文件夹打开','project-directory-attach')+rows.map(r=>'<section><strong>'+esc(r.name)+'</strong><p>'+esc(r.dir)+'</p>'+btn('打开','project-directory-open','data-id="'+esc(r.id)+'"')+btn('重新定位','project-directory-relocate','data-id="'+esc(r.id)+'"')+'</section>').join('')+btn('关闭','close');return;
 }
 if(b.dataset.action==='project-directory-attach'){
  const folder=prompt('输入已有项目的文件夹路径（包含续章资料）');if(!folder)return;
  await flushSaves();if(syncError||Object.keys(pending).length)throw Error('请先完成当前保存');
  const item=await api('/api/project-directories/attach',{projectDirectory:folder});location.assign((await api('/api/project-directories/open',{id:item.id})).url);return;
 }
 if(b.dataset.action==='project-directory-relocate'){const folder=prompt('输入移动后的项目文件夹路径');if(folder){await api('/api/project-directories/relocate',{id:b.dataset.id,projectDirectory:folder});toast('已更新位置');$('#modal').close()}return}
 await flushSaves();if(syncError||Object.keys(pending).length)throw Error('请先完成当前保存');location.assign((await api('/api/project-directories/open',{id:b.dataset.id})).url);
 }catch(err){toast(err.message)}
});

function docxEntry(){
 return state.project&&PaperPresets.effective(state)&&!Presentation.active(state)
  ?btn(state.importedDocument?'正文图片与导入':'导入 Word','docx-open'):'';
}
function docxList(doc){
 const c=doc.counts,uses=doc.imageUses||[];
 return `<p>正文 ${c.paragraphs} 段 · 表格 ${c.tables} 张 · 公式 ${c.equations} 处 · 批注 ${c.comments} 条</p>
 <p><b>图片 ${c.images} 处 · 原图 ${c.uniqueImages} 张</b> · 已识别图注 ${c.figures} 条 · 待核对 ${c.uncaptionedImages} 处 · 缺失 ${c.missingImages} 处</p>
 <div style="max-height:38vh;overflow:auto">${uses.map((x,i)=>{
  const image=doc.images?.[x.key];
  const url='/api/file?'+new URLSearchParams({project:currentId(),id:x.assetId});
  return `<div style="display:flex;gap:12px;padding:10px 0;border-top:1px solid #ddd">
   ${image?`<a href="${esc(url)}" download="${esc(x.key.split('/').pop())}"><img loading="lazy" style="width:98px;height:65px;object-fit:contain" src="${esc(image.data)}" alt="图片 ${i+1}"><br>下载原图</a>`:i+1}
   <div><strong>${esc(x.figure||'图注待核对')} ${esc(x.subcaption)}</strong><br>${esc(x.caption.slice(0,120))}<br>
   <small>${esc([x.section,x.paragraph,x.key.split('/').pop()].filter(Boolean).join(' · '))}</small></div></div>`
 }).join('')}</div>`;
}
document.addEventListener('click',e=>{
 if(!e.target.closest('[data-action="docx-open"]'))return;
 const d=$('#modal'),pid=currentId(),old=state.importedDocument;
 d.innerHTML=`<h2>导入论文与正文图片</h2>
 ${old?.imageImportVersion===2?docxList(old):''}
 <p>${old?'选择同一份原稿可补齐旧版图片，不覆盖已有修改。':'请选择 .docx 文件。预检不会写入项目，确认后原图进入素材库。'}</p>
 <input type="file" accept=".docx" id="docx-file"><div id="docx-result"></div>
 <div class="actions"><button id="docx-save" class="primary" hidden>确认导入</button><button id="docx-close">关闭</button></div>`;
 if(!d.open)d.showModal();
 const picker=$('#docx-file'),out=$('#docx-result'),save=$('#docx-save'),close=$('#docx-close');
 close.onclick=()=>d.close();
 let file,report,requestId;
 async function send(mode,fields={}){
  if(currentId()!==pid||!syncReady||syncError||syncBusy||Object.keys(pending).length)throw Error('请等待项目保存完成，再重新预检');
  const res=await fetch('/api/paper-docx?'+new URLSearchParams({project:pid,name:file.name,mode,...fields}),{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Xuzhang-Client':'local-ui'},body:file});
  const r=await res.json();if(!res.ok)throw Error(r.error||'导入失败');return r;
 }
 picker.onchange=async()=>{
  file=picker.files[0];save.hidden=true;if(!file)return;
  picker.disabled=true;out.textContent='正在核对正文、图片和批注…';
  try{
   report=await send('preview');requestId=crypto.randomUUID();
   if(report.revision!==versions[pid])throw Error('项目已有更新，请刷新后重新预检');
   out.innerHTML=docxList(report)+[...report.blockers,...report.warnings].map(w=>'<p>'+esc(w)+'</p>').join('');
   save.hidden=!report.ready;save.textContent=report.warnings.length?'已核对警告，确认导入':'确认导入';
  }catch(err){out.textContent=err.message}finally{picker.disabled=false}
 };
 save.onclick=async()=>{
  picker.disabled=save.disabled=close.disabled=true;save.textContent='正在保存原图和正文…';
  const lock=e=>e.preventDefault();d.addEventListener('cancel',lock);
  try{
   await send('commit',{revision:report.revision,token:report.previewToken,requestId,ack:'1'});
   if(pid===currentId()&&!Object.keys(pending).length)location.reload();else toast('论文已保存，请刷新查看');
  }catch(err){out.textContent=err.message;save.hidden=true;picker.value=''}
  finally{d.removeEventListener('cancel',lock);picker.disabled=save.disabled=close.disabled=false}
 };
});

document.addEventListener('click',event=>{
 if(!event.target.closest('[data-action="paper-flow"]')||TemplateFeatures.family(state)!=='paper')return;
 const modal=$('#modal');
 modal.innerHTML=paperFlowDiagram();
 modal.showModal();
 modal.scrollTop=0;
});
