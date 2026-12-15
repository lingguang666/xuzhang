// The server is authoritative; local copies retain unsent edits and migration inputs.
const SYNC_KEY='xuzhang-sqlite-v1', JOURNAL_PREFIX='xuzhang-pending-v1-';
let clientId=localStorage.getItem(SYNC_KEY+'-client');
if(!clientId){clientId='browser-'+crypto.randomUUID();localStorage.setItem(SYNC_KEY+'-client',clientId)}
let tabId=sessionStorage.getItem(SYNC_KEY+'-tab');
if(!tabId){tabId=crypto.randomUUID();sessionStorage.setItem(SYNC_KEY+'-tab',tabId)}
const JOURNAL=JOURNAL_PREFIX+tabId;
let archiveReady=false;
let versions={},pending={},syncReady=false,syncBusy=false,syncError='',journalWarning='',syncTimer=null;

const currentId=()=>state.project?.id||'demo';
function syncStatus(){const el=$('#save-status');if(!el)return;el.textContent=(syncError||(!syncReady?'正在连接数据库…':Object.keys(pending).length?'有修改待保存…':'已保存到 SQLite · 版本 '+(versions[currentId()]||1)))+(journalWarning?' · '+journalWarning:'');if(syncError&&$('#bp-draft-state'))$('#bp-draft-state').textContent='保存尚未完成，草稿已保留在此浏览器';if(!$('#refresh-latest'))el.insertAdjacentHTML('afterend','<button id="refresh-latest" data-action="remote-load">更新并查看改动</button><button data-action="versions-open">修改阶段</button><button data-action="archive-open">项目归档</button>');let button=$('#storage-controls');if(!button){el.insertAdjacentHTML('afterend','<button id="storage-controls" data-action="storage-open">保存与恢复</button>')}}
// Durable journal contains changes only. Exact base versions stay in SQLite.
const recoveryBases=new Map();
let journalEpoch=0,loadedJournal=null,journalLoadError='';
function deltaEqual(a,b){return JSON.stringify(a)===JSON.stringify(b)}
function makeDelta(a,b,path=[],out=[]){
 if(deltaEqual(a,b))return out;
 if(typeof a==='string'&&typeof b==='string'){
  let start=0,end=0;
  while(start<Math.min(a.length,b.length)&&a[start]===b[start])start++;
  while(end<Math.min(a.length,b.length)-start&&a[a.length-1-end]===b[b.length-1-end])end++;
  out.push({op:'text',path,start,remove:a.length-start-end,value:b.slice(start,b.length-end)});return out;
 }
 if(Array.isArray(a)&&Array.isArray(b)){
  let start=0,end=0;
  while(start<Math.min(a.length,b.length)&&deltaEqual(a[start],b[start]))start++;
  while(end<Math.min(a.length,b.length)-start&&deltaEqual(a[a.length-1-end],b[b.length-1-end]))end++;
  if(a.length===b.length){for(let i=start;i<a.length-end;i++)makeDelta(a[i],b[i],[...path,i],out)}
  else out.push({op:'splice',path,start,remove:a.length-start-end,value:b.slice(start,b.length-end)});
  return out;
 }
 if(a&&b&&typeof a==='object'&&typeof b==='object'&&!Array.isArray(a)&&!Array.isArray(b)){
  for(const k of Object.keys(a))if(!Object.hasOwn(b,k))out.push({op:'delete',path:[...path,k]});
  for(const k of Object.keys(b)){if(!Object.hasOwn(a,k))out.push({op:'set',path:[...path,k],value:b[k]});else makeDelta(a[k],b[k],[...path,k],out)}
  return out;
 }
 out.push({op:'set',path,value:b});return out;
}
function applyDelta(base,ops){
 let value=structuredClone(base);
 if(!Array.isArray(ops))throw Error('恢复记录格式无效');
 for(const o of ops){
  if(!Array.isArray(o.path)||o.path.some(k=>['__proto__','prototype','constructor'].includes(String(k))))throw Error('恢复路径无效');
  let parent=null,key=null,target=value;
  for(const k of o.path){parent=target;key=k;target=target?.[k]}
  const put=v=>{if(parent===null)value=v;else Object.defineProperty(parent,key,{value:v,writable:true,enumerable:true,configurable:true})};
  if(o.op==='set')put(structuredClone(o.value));
  else if(o.op==='delete'){if(!parent)throw Error('恢复删除路径无效');delete parent[key]}
  else if(o.op==='text'||o.op==='splice'){
   if(!Number.isSafeInteger(o.start)||!Number.isSafeInteger(o.remove)||o.start<0||o.remove<0||target==null||o.start+o.remove>target.length)throw Error('恢复范围无效');
   if(o.op==='text'){if(typeof target!=='string'||typeof o.value!=='string')throw Error('恢复文本无效');put(target.slice(0,o.start)+o.value+target.slice(o.start+o.remove))}
   else{if(!Array.isArray(target)||!Array.isArray(o.value))throw Error('恢复数组无效');put([...target.slice(0,o.start),...structuredClone(o.value),...target.slice(o.start+o.remove)])}
  }else throw Error('未知恢复操作');
 }
 return value;
}
function rememberRecoveryBase(id,revision,s){recoveryBases.set(id+':'+revision,structuredClone(s))}
async function recoveryBase(id,revision,legacy=false){
 if(!archiveReady){
  if(recoveryBases.has(id+':'+revision))return recoveryBases.get(id+':'+revision);
  const r=await api('/api/version-history?project='+encodeURIComponent(id)+'&revision='+revision+'&from='+revision);
  return r.state;
 }
 if(legacy)return (await api('/api/project-archive?'+new URLSearchParams({project:id,revision,kind:'journal',format:'legacy'}))).contents;
 const key=id+':'+revision;
 if(!recoveryBases.has(key)){
  const r=await api('/api/project-archive?'+new URLSearchParams({project:id,revision,kind:'journal'}));
  if(r.revision!==revision||!r.contents)throw Error('未取得恢复所需的确切数据库版本');
  rememberRecoveryBase(id,revision,r.contents);
 }
 return recoveryBases.get(key);
}
async function encodeJournal(jobs){
 const entries={};
 for(const [id,j]of Object.entries(jobs)){
  const base=await recoveryBase(id,j.baseRevision);
  entries[id]={id,baseRevision:j.baseRevision,requestId:j.requestId,delta:makeDelta(base,j.state),...(j.legacyRequest?{legacyRequest:true}:{})};
  if(j.next)entries[id].nextDelta=makeDelta(j.state,j.next);
 }
 return {format:archiveReady?'xuzhang-delta-journal-v3':'xuzhang-delta-journal-v2',entries};
}
async function decodeJournal(raw){
 if(!raw)return {};
 if(!['xuzhang-delta-journal-v2','xuzhang-delta-journal-v3'].includes(raw.format)){
  if(raw.format)throw Error('恢复记录版本不受支持，原记录已保留');
  for(const [id,j]of Object.entries(raw))if(j.id!==id||!j.state||!Number.isSafeInteger(j.baseRevision)||!j.requestId)throw Error('旧恢复记录无效');
  for(const j of Object.values(raw))j.legacyRequest=true;
  return raw;
 }
 const jobs={};
 for(const [id,j]of Object.entries(raw.entries||{})){
  if(j.id!==id||!Number.isSafeInteger(j.baseRevision)||!j.requestId)throw Error('恢复记录无效');
  const state=applyDelta(await recoveryBase(id,j.baseRevision,raw.format==='xuzhang-delta-journal-v2'),j.delta);
  jobs[id]={id,baseRevision:j.baseRevision,requestId:j.requestId,state,legacyRequest:j.legacyRequest||raw.format==='xuzhang-delta-journal-v2'};
  if(j.nextDelta)jobs[id].next=applyDelta(state,j.nextDelta);
 }
 return jobs;
}
async function writeJournal(){
 const epoch=++journalEpoch,jobs=structuredClone(pending);
 try{
  if(!Object.keys(jobs).length)localStorage.removeItem(JOURNAL);
  else{
   const encoded=await encodeJournal(jobs);
   if(epoch!==journalEpoch)return false;
   localStorage.setItem(JOURNAL,JSON.stringify(encoded));
  }
  journalWarning='';return true;
 }catch{
  if(epoch!==journalEpoch)return false;
  journalWarning=Object.keys(pending).length?'未提交修改的浏览器恢复记录不可用；保存成功前请勿关闭页面':'临时恢复记录清理失败；数据库保存已完成';
  return false;
 }finally{if(epoch===journalEpoch)syncStatus()}
}

try{loadedJournal=JSON.parse(localStorage.getItem(JOURNAL)||'null')}catch{journalLoadError='恢复记录读取失败；原记录保留，请导出后检查'}
function queueSave(){if(!syncReady){syncError='数据库尚未连接，请先重试连接';syncStatus();return}const id=currentId();const snapshot=structuredClone(state);const prior=pending[id];pending[id]=prior?{...prior,next:snapshot}:{id,baseRevision:versions[id],state:snapshot,requestId:crypto.randomUUID()};writeJournal();syncError='';syncStatus();clearTimeout(syncTimer);syncTimer=setTimeout(flushSaves,450)}
function applyArchiveResponse(s,response){
 if(!s||!response.archivedIds)return;
 if(response.commentUpdates)s.commentUpdates=structuredClone(response.commentUpdates);
 const ids=new Set(response.archivedIds);
 if(s.importedDocument?.comments)s.importedDocument.comments=s.importedDocument.comments.filter(c=>!ids.has(c.id));
 for(const field of ['comments','reviewOpinions'])if(s[field])s[field]=s[field].filter(c=>!ids.has(c.id));
 for(const id of ids){
  delete s.overrides[id];
  if(response.sourceDeleted[id])s.overrides[id]={deletedAt:response.sourceDeleted[id]};
  if(s.commentUpdates)delete s.commentUpdates[id];
 }
 for(const node of s.blueprint.nodes)node.comments=node.comments.filter(id=>!ids.has(id));
 if(response.history&&s.paperWorkflow)s.paperWorkflow.history.splice(0,response.history.length,...response.history);
}
async function prepareCommentRecovery(job,preview){
 const [base,row]=await Promise.all([savedCommentBase(job),currentProjectRow(job.id)]);
 if(preview&&row.revision!==preview.revision)return null;
 const result=CommentMerge.merge(base,job.next||job.state,row.state);
 const ids=result.notes.map(note=>note.id);
 if(preview&&(ids.length!==preview.ids.length||ids.some(id=>!preview.ids.includes(id))))return null;
 return {job,revision:row.revision,ids,result};
}
async function savedCommentBase(job){
 const r=await api('/api/project-archive?'+new URLSearchParams({kind:'journal',project:job.id,revision:job.baseRevision,...(job.legacyRequest?{format:'legacy'}:{})}));
 if(r.revision!==job.baseRevision||!r.contents)throw Error('未取得恢复记录的原版本');
 return r.contents;
}
async function currentProjectRow(id){
 const data=await api('/api/state'),row=data.projects.find(x=>x.id===id);
 if(!row)throw Error('当前项目不可用');
 return row;
}
async function rebaseNewComments(job){
 const [base,row]=await Promise.all([savedCommentBase(job),currentProjectRow(job.id)]);
 const active=pending[job.id],latest=active.next||active.state;
 const merged=CommentMerge.merge(base,latest,row.state);
 const screen=currentId()===job.id?(deltaEqual(state,latest)?merged:CommentMerge.merge(base,state,row.state)):null;
 rememberRecoveryBase(job.id,row.revision,row.state);
 versions[job.id]=row.revision;
 if(merged.count)pending[job.id]={id:job.id,baseRevision:row.revision,requestId:crypto.randomUUID(),state:merged.state};
 else delete pending[job.id];
 if(screen){state=structuredClone(screen.state);applyProjectSource();cacheProject();if(!hasOpenInputs()&&!composer)renderContent()}
 await writeJournal();
}
async function flushSaves(){if(syncBusy||!syncReady)return;syncBusy=true;try{for(const id of Object.keys(pending)){let rebases=0;while(pending[id]){const job=pending[id];let response;try{response=await api('/api/state',{id:job.id,baseRevision:job.baseRevision,state:archiveReady&&!job.legacyRequest?{...job.state,importedDocument:undefined}:job.state,requestId:job.requestId,...(archiveReady?{compactResponse:true}:{})});}catch(e){
 if(!archiveReady||e.status!==409||!e.message.includes('数据库中已有更新版本')||rebases>=3)throw e;
 try{await rebaseNewComments(job);rebases++;continue}catch(mergeError){throw Object.assign(Error(mergeError.message+'。本页恢复记录已保留'),{status:409})}
 }
 if(response.latestManuscriptMarks){
  for(const x of [job.state,pending[id]?.next,currentId()===id?state:null])if(x)x.latestManuscriptMarks=response.latestManuscriptMarks;
 }
 applyArchiveResponse(job.state,response);applyArchiveResponse(pending[id]?.next,response);if(currentId()===id)applyArchiveResponse(state,response);versions[id]=response.revision;rememberRecoveryBase(id,response.revision,{...job.state,...(response.impacts?{impacts:response.impacts}:{})});const next=pending[id]?.next;if(response.impacts){if(next)next.impacts=response.impacts;if(currentId()===id)state.impacts=response.impacts;}if(next){pending[id]={id,baseRevision:response.revision,state:next,requestId:crypto.randomUUID()}}else delete pending[id];await writeJournal();} }syncError='';if($('#bp-draft-state')&&state.blueprint.drafts[activeBlueprint])$('#bp-draft-state').textContent='编辑草稿已保存到数据库'}catch(e){syncError=(e.status===409?'版本冲突：':'保存未完成：')+e.message;toast(syncError)}finally{syncBusy=false;syncStatus();if(page==='relations')renderContent()}}
async function switchProject(id){if(typeof psRestore==='function')psRestore();if(typeof psEdits!=='undefined'&&psEdits.has(currentId())){try{await psSaveCurrent()}catch(e){toast(e.message);return}}if(assetBusy){toast('文件正在保存，请完成后再切换项目');return}await flushSaves();if(syncError||syncBusy||Object.keys(pending).length){toast('仍有未保存修改，请在“保存与恢复”中处理');$('#project-picker').value=currentId();return}try{const data=await api('/api/state');for(const row of data.projects){projectCatalog[row.id]=row.state;versions[row.id]=row.revision;rememberRecoveryBase(row.id,row.revision,row.state)}const directories=await api('/api/project-directories');if(!data.projects.some(r=>r.id===id)&&directories.some(r=>r.id===id)){const opened=await api('/api/project-directories/open',{id});location.assign(opened.url);return;}const next=data.projects.find(r=>r.id===id)?.state;if(next){if(directories.some(r=>r.id===id))await api('/api/project-directories/recent',{id});activateProject(structuredClone(next))}syncStatus()}catch(e){toast(e.message);$('#project-picker').value=currentId()}}
function storageDialog(){const unresolved=Object.keys(pending);const other=Object.keys(localStorage).filter(k=>k.startsWith(JOURNAL_PREFIX)&&k!==JOURNAL&&localStorage.getItem(k)!=='{}');$('#modal').innerHTML=`<h2>保存与恢复</h2><p>${esc([syncError,journalWarning].filter(Boolean).join(' · ')||'当前工作保存在本机 SQLite 数据库。')}</p><p>${unresolved.length} 个项目有待保存修改。${other.length?'另有 '+other.length+' 份其他页面留下的恢复记录。':''}</p><p>正式内容与历史版本保存在 SQLite；浏览器只记录未提交的变更，保存成功后清除。仅新增批注时，重试保存会把它们合并到最新版本。其他改动冲突时，先导出恢复记录核对。</p><div class="actions">${btn('重试保存','storage-retry')}${btn('导出本地恢复记录','storage-export')}${btn('从恢复记录合并批注','recover-comments-open')}${btn('备份数据库','storage-backup')}${btn('载入数据库版本','storage-load',pending[currentId()]?'disabled':'')}${btn('关闭','close')}</div><div id="storage-message" role="status"></div>`;$('#modal').showModal()}
async function bootStorage(){
 syncReady=false;const app=$('#app');app.inert=true;syncStatus();
 try{
  const oldCurrent=currentId(),originalKey=localStorage.getItem(KEY),originalCatalog=localStorage.getItem(PROJECTS_KEY);
  let result=null;
  if(!localStorage.getItem(SYNC_KEY+'-migrated')){
   const catalog={...projectCatalog,[oldCurrent]:structuredClone(state)};
   // Preserve exact legacy values, including any pre-SQLite project cache.
   result=await api('/api/migrate',{client:clientId,catalog,legacy:{active:originalKey,catalog:originalCatalog}});
  }
  const data=await api('/api/state');archiveReady=data.archiveFormat===1;
  if(!archiveReady&&data.projects.some(row=>row.state?.archiveFormat===1)){
   const status=$('#save-status');
   if(status&&!document.querySelector('[data-action="storage-restart-upgraded"]'))status.insertAdjacentHTML('afterend',btn('重启工作站以加载项目','storage-restart-upgraded'));
   throw Error('项目已归档，网页服务仍为旧版。请重启工作站以载入当前正文');
  }
  projectCatalog={};versions={};for(const row of data.projects){projectCatalog[row.id]=row.state;versions[row.id]=row.revision;rememberRecoveryBase(row.id,row.revision,row.state)}
  if(!Object.keys(projectCatalog).length)throw Error('数据库没有可用项目，请保留浏览器记录并检查迁移');
  if(journalLoadError)throw Error(journalLoadError);
  if(loadedJournal){const recovered=await decodeJournal(loadedJournal);pending={...recovered,...pending};loadedJournal=null;}
  // Keep a failed request's original base version and request ID across reloads.
  for(const [id,job]of Object.entries(pending)){if(projectCatalog[id])projectCatalog[id]=job.next||job.state}
  const requestedProject=new URLSearchParams(location.search).get('project');
  if(requestedProject&&!data.projects.some(r=>r.id===requestedProject))throw Error('此入口对应的项目不存在，请核对数据库位置；没有自动切换到其他作品');
  state=structuredClone(projectCatalog[requestedProject||oldCurrent]||Object.values(projectCatalog)[0]);applyProjectSource();restoreChapter();
  localStorage.setItem(SYNC_KEY+'-migrated','yes');syncReady=true;cacheProject();syncProjectUrl();syncError='';shell();
  if(PaperPresets.generalWriting(state)&&!state.generalOutlineConfirmed&&/confirmOutline|initialized/.test(location.search))generalOutlineOpen();
  if(result?.recovered?.length){toast('已从浏览器恢复项目文字记录；相关原文件需在素材页核对')}
  if(result?.preserved.length){toast('数据库已有版本，浏览器旧内容已另存迁移备份，未覆盖数据库')}
  await writeJournal();
  await flushSaves();
  if(new URLSearchParams(location.search).has('recoverComments'))await openCommentRecovery(new URLSearchParams(location.search).get('recoverComments'));
  // Archive obsolete full-project browser caches before removing them.
  if(originalKey!==null||originalCatalog!==null){
   try{
    await api('/api/migrate',{client:'browser-cache-'+crypto.randomUUID(),catalog:{},legacy:{active:originalKey,catalog:originalCatalog},reason:'SQLite为正式存储：归档旧浏览器整项目缓存'});
    if(localStorage.getItem(KEY)===originalKey)localStorage.removeItem(KEY);
    if(localStorage.getItem(PROJECTS_KEY)===originalCatalog)localStorage.removeItem(PROJECTS_KEY);
   }catch{journalWarning='旧浏览器缓存尚未完成归档，已保留';syncStatus()}
  }
 }catch(e){syncError='连接或迁移未完成：'+e.message;syncStatus();const el=$('#save-status');if(el)el.insertAdjacentHTML('afterend','<button data-action="storage-reconnect">重试连接</button>');toast(syncError)}finally{$('#app').inert=!syncReady;if(!syncReady){$('#app').inert=false;document.querySelector('#content')?.setAttribute('inert','');}}
}
document.addEventListener('click',async e=>{const action=e.target.closest('[data-action]')?.dataset.action;if(action==='storage-restart-upgraded'){
  try{await api('/api/runtime/restart',{});toast('正在重启工作站');let attempts=0;
   const timer=setInterval(async()=>{if(++attempts>30){clearInterval(timer);toast('请通过项目文件夹入口重新打开工作站');return}
    try{const reply=await api('/api/health');if(reply.archiveFormat===1){clearInterval(timer);location.reload()}}catch{}
   },1000);
  }catch(err){toast(err.message)}return;
 }if(action==='storage-open')storageDialog();if(action==='storage-reconnect'){await bootStorage()}if(action==='storage-retry'){if(!syncReady)await bootStorage();else await flushSaves();storageDialog()}if(action==='storage-export'){const journals={};for(const key of Object.keys(localStorage).filter(k=>k.startsWith(JOURNAL_PREFIX)))journals[key]=localStorage.getItem(key);downloadJSON({format:'xuzhang-recovery-v1',state,versions,pending,journals},'续章_本地恢复记录.json')}if(action==='storage-backup'){try{await flushSaves();if(Object.keys(pending).length)throw Error('还有未保存修改，请先处理或导出本地恢复记录');const r=await api('/api/backup',{});$('#storage-message').textContent='数据库备份已保存：'+r.path+'。素材原文件仍在项目资料库。'}catch(err){$('#storage-message').textContent=err.message}}if(action==='storage-load'){
  if(syncBusy){toast('请等待当前保存完成');return}
  try{const id=currentId();if(pending[id])throw Error('本页还有待保存修改，请先合并或导出恢复记录');const data=await api('/api/state'),row=data.projects.find(r=>r.id===id);if(!row)throw Error('找不到项目');delete pending[id];await writeJournal();versions[id]=row.revision;rememberRecoveryBase(id,row.revision,row.state);activateProject(structuredClone(row.state));syncError='';syncStatus();$('#modal').close();toast('已载入数据库版本；冲突副本已保留') }catch(err){$('#storage-message').textContent=err.message}
 }});
window.addEventListener('beforeunload',e=>{if(Object.keys(pending).length){e.preventDefault();e.returnValue=''}});

document.addEventListener('click',e=>{if(syncReady)return;const a=e.target.closest('[data-action]')?.dataset.action;if(a&&!a.startsWith('storage-')&&!['close','export'].includes(a)){e.preventDefault();e.stopImmediatePropagation();toast('请先连接数据库，原记录仍保留在此浏览器')}},true);


// Poll only version numbers. Never replace a form or local edits without an explicit load.
let remoteVersion=0,versionChecking=false;
function hasOpenInputs(){return Boolean(document.querySelector('form[data-unsaved="yes"],.fm-editor:not([hidden])'))||$('#modal')?.open;}
document.addEventListener('input',e=>{const f=e.target.closest('form');if(f)f.dataset.unsaved='yes'});
document.addEventListener('change',e=>{const f=e.target.closest('form');if(f)f.dataset.unsaved='yes'});
function showRemoteVersion(){let el=$('#remote-version');if(!el){$('#save-status')?.parentElement.insertAdjacentHTML('afterend','<div id="remote-version" class="notice" hidden></div>');el=$('#remote-version')}if(!el)return;el.hidden=remoteVersion<=(versions[currentId()]||0);el.innerHTML=`<span>项目已有新版本 ${remoteVersion}，当前显示版本 ${versions[currentId()]||0}。本页输入保持不动。</span>${btn('载入新版本','remote-load')}`;}
async function checkRemoteVersion(){if(!syncReady||versionChecking)return;versionChecking=true;const id=currentId();try{const r=await api('/api/versions');if(id!==currentId())return;remoteVersion=r.projects.find(p=>p.id===id)?.revision||0;showRemoteVersion()}catch{}finally{versionChecking=false}}
async function loadRemoteVersion(){if(syncBusy||Object.keys(pending).length||hasOpenInputs()||composer){toast('本页有输入或待保存修改，请先保存、关闭编辑窗口，或在“保存与恢复”中处理冲突。');return}const id=currentId(),base=versions[id];const button=$('#refresh-latest');if(button)button.disabled=true;try{let view=await api('/api/version-history?project='+encodeURIComponent(id)+'&revision=latest&from='+base);if(view.revision===base)view=await api('/api/version-history?project='+encodeURIComponent(id)+'&revision='+base);if(id!==currentId()||base!==versions[id]||syncBusy||Object.keys(pending).length||hasOpenInputs()||composer){toast('本页内容已变化，已保留输入，请处理后再载入。');return}versions[id]=view.revision;rememberRecoveryBase(id,view.revision,view.state);projectCatalog[id]=view.state;const oldPage=page;activateProject(structuredClone(view.state));page=oldPage;renderContent();remoteVersion=0;showRemoteVersion();await openVersions(view);toast(view.revision===base?'已是最新版本；正在显示最近一次保存的改动':'已更新，正在显示从上次所见版本到当前版本的改动')}catch(e){toast(e.message)}finally{if($('#refresh-latest'))$('#refresh-latest').disabled=false}}

document.addEventListener('click',async e=>{const a=e.target.closest('[data-action]')?.dataset.action;if(a==='remote-load')await loadRemoteVersion();if(a==='discussion-refresh')await loadRemoteVersion()});
setInterval(checkRemoteVersion,10000);
window.addEventListener('focus',checkRemoteVersion);
