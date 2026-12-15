function softwareProject(){return PaperPresets.workspaceFamily(state)==='software'}
const softwareStatuses={todo:'待开始',doing:'进行中',verify:'待验证',done:'已完成',blocked:'遇到阻碍',later:'暂缓'};
let softwareSearch='',softwareBusy=false,softwareDrag=null;
function softwareTaskNotes(t){
 const notes=allComments().filter(c=>c.taskId===t.id&&pw[pwRole(c)]);
 return notes.map(c=>`<div class="card"><small>${pwRoleNames[pwRole(c)]}${c.aiTarget?' · '+esc(({title:'标题',request:'需求原话',criteria:'验收条件',next:'下一步'})[c.aiTarget.field]||'需求'):''}</small><blockquote>${esc(c.quote)}</blockquote><p style="white-space:pre-wrap">${esc(c.text)}</p>${btn('删除','pw-batch-single',`data-id="${esc(c.id)}"`)}</div>`).join('');
}
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-action="software-comment"]');if(!button)return;
 const task=state.software?.tasks.find(t=>t.id===button.dataset.id);if(!task)return;
 const dialog=$('#modal'),project=currentId();
 dialog.innerHTML=`<h2>我的批注</h2><blockquote>${esc(task.title)}</blockquote><form><label>批注内容<textarea name="note" required></textarea></label><button type="submit" class="primary">保存批注</button>${btn('取消','close')}</form>`;
 dialog.querySelector('form').onsubmit=event=>{
  event.preventDefault();const text=new FormData(event.target).get('note').trim();
  if(!text||project!==currentId())return;
  state.comments.push({id:'N-'+crypto.randomUUID(),author:'我',date:new Date().toISOString(),status:'todo',taskId:task.id,quote:task.title,text,segments:[],replies:[]});
  pw.mine=true;pwSave();save('添加需求批注');dialog.close();renderContent();
 };dialog.showModal();
});
function softwareBoardView(){
 const b=state.software||{goal:state.project.input.目标,decisions:[],tasks:[]},tasks=b.tasks,done=tasks.filter(t=>t.status==='done').length,percent=tasks.length?Math.round(done/tasks.length*100):0;
 const shown=tasks.filter(t=>(t.title+' '+t.request+' '+t.id).toLowerCase().includes(softwareSearch.toLowerCase()));
 return head('需求与进度','拖动卡片调整状态，或点击“标记完成”。点开卡片查看详情。',btn('＋ 记录需求','software-new','class="primary"'))+
 `<section class="card software-summary"><div><strong>${done} / ${tasks.length}</strong> 条需求已完成 <span class="tag green">${percent}%</span></div><div class="progress"><span style="width:${percent}%"></span></div><small>按需求条数计算，暂缓项仍计入总数；不代表工时比例。验证依据由提交者提供，系统检查是否齐全。</small></section>
 <details class="card software-goals"><summary>${'目标与关键决定'}</summary><p>${esc(b.goal||'尚未记录目标')}</p><ul>${b.decisions.map(d=>`<li>${esc(d)}</li>`).join('')}</ul>${btn('编辑目标与决定','software-settings')}</details>
 <div class="actions software-search">${pwRoleButtons()}<label for="software-query">查找要求</label><input id="software-query" value="${esc(softwareSearch)}" placeholder="输入名称、原话或编号">${btn('查找','software-search')}${btn('刷新进度','software-refresh')}<small id="software-fresh" role="status">当前版本 ${versions[currentId()]||1} · 每 10 秒检查更新</small></div>
 <div class="software-board">${Object.entries(softwareStatuses).map(([status,label])=>`<section class="software-column software-${status}" data-drop-status="${status}" aria-label="${label}列"><h2>${label} <span>${shown.filter(t=>t.status===status).length}</span></h2>${shown.filter(t=>t.status===status).map(t=>`<article class="software-task" draggable="true" data-task-id="${esc(t.id)}" title="拖到其他状态列"><div class="software-drag-handle" aria-hidden="true">⠿ 拖动</div><button class="software-task-body" data-action="software-edit" data-id="${esc(t.id)}"><small>${esc(t.id)} ${esc([t.episode,t.shot,t.stage].filter(Boolean).join(' · '))}</small><strong>${esc(t.title)}</strong><p>${esc((t.next||t.request||'点击查看需求').slice(0,100))}</p><small>${t.completion?.mode==='manual'?'由你手动完成':t.checks.filter(c=>c.result==='pass').length+'/'+t.criteria.length+' 项验证通过'}${t.assetIds?.length?' · '+t.assetIds.length+' 份素材':''}</small></button>${softwareTaskNotes(t)}<div class="software-card-actions">${btn('添加批注','software-comment',`data-id="${esc(t.id)}"`)}${t.status==='done'?btn('重新开始','software-move',`data-id="${esc(t.id)}" data-status="doing"`):btn('✓ 标记完成','software-move',`data-id="${esc(t.id)}" data-status="done"`)}</div></article>`).join('')||'<p class="muted software-empty">拖动卡片到这里</p>'}</section>`).join('')}</div>`;
}
function softwareNav(){if(!softwareProject())return;document.querySelector('.nav nav').innerHTML=btn('设计说明','nav',`data-page="blueprint" class="${page==='blueprint'?'active':''}"`)+btn('素材与文件','nav',`data-page="assets" class="${page==='assets'?'active':''}"`)+`<details class="nav-history"><summary>历史记录</summary>${btn('变更记录','nav','data-page="history"')}</details>`;document.title=state.project.name+' · 续章';document.querySelector('.eyebrow')?.replaceChildren(document.createTextNode('PROJECT WORKSPACE'));document.querySelector('.project small').textContent='当前项目 / 编程';document.querySelector('.project .tag').textContent='设计说明';document.querySelector('.notice>span').textContent='对象、属性、规则与功能';document.querySelector('[data-action="handoff"]')?.remove()}
function softwareEditor(id){
 const t=state.software?.tasks.find(t=>t.id===id);const d=$('#modal');
 d.innerHTML=`<h2>${t?'需求详情':'记录一条需求'}</h2><form id="software-form"><label>需求名称<input name="title" required maxlength="200" value="${esc(t?.title||'')}"></label><label>你的原始要求<textarea name="request">${esc(t?.request||'')}</textarea></label><label>验收条件（每行一条）<textarea name="criteria">${esc(t?.criteria.join('\n')||'')}</textarea></label><label>当前状态<select name="status">${Object.entries(softwareStatuses).map(([k,v])=>`<option value="${k}" ${t?.status===k?'selected':''}>${v}</option>`).join('')}</select></label><label>下一步 / 阻碍<input name="next" value="${esc(t?.next||'')}"></label><label>本次修改说明<input name="reason" required value="${t?'更新需求与进度':'记录用户要求'}"></label><p class="muted">你可手动选择已完成；AI 提交仍需验证依据。修改要求、素材或验收条件后，旧验证会失效。</p>${t?`<details><summary>验证依据与变更历史（${t.history.length} 次）</summary>${t.checks.map(c=>`<p>${esc(t.criteria[c.criterion])}：${esc(c.result)}<br>${esc(c.evidence)}<small> ${esc(c.actor)} · ${esc(c.time)}</small></p>`).join('')}${t.history.slice().reverse().map(h=>`<p><small>${esc(h.time)} · ${esc(h.actor)}</small><br>${esc(h.reason)} · ${esc(softwareStatuses[h.before?.status]||'新建')} → ${esc(softwareStatuses[h.after.status])}</p>`).join('')}</details>`:''}<p id="software-error" role="alert"></p><div class="actions"><button type="submit" class="primary">保存</button>${btn('关闭','close')}</div></form>`;d.showModal();
 const projectId=currentId(),baseRevision=versions[projectId],requestId=crypto.randomUUID();
 $('#software-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);await softwareSubmit({projectId,baseRevision,requestId,action:'task',...(id?{id}:{}),title:f.get('title'),request:f.get('request'),criteria:f.get('criteria').split('\n').map(v=>v.trim()).filter(Boolean),status:f.get('status'),next:f.get('next'),reason:f.get('reason')})};
}
async function softwareSubmit(payload){if(softwareBusy)return;softwareBusy=true;try{if(!syncReady||syncBusy||Object.keys(pending).length)throw Error('请先完成已有修改的保存');const r=await api('/api/software',payload);if(currentId()===payload.projectId){state=r.project.state;versions[payload.projectId]=r.project.revision;cacheProject();$('#modal').close();renderContent();syncStatus();toast(r.message||'已保存')}}catch(e){if($('#software-error'))$('#software-error').textContent=e.message;else toast(e.message)}finally{softwareBusy=false}}
async function softwareRefresh(manual=false){if(!softwareProject()||page!=='blueprint'||!syncReady||syncBusy||softwareBusy||softwareDrag||Object.keys(pending).length||$('#modal').open)return;const id=currentId(),base=versions[id];if(!manual&&['software-query','design-object'].includes(document.activeElement?.id))return;try{const r=await api('/api/software?project='+encodeURIComponent(id));if(id!==currentId()||base!==versions[id]||$('#modal').open||syncBusy||softwareBusy||softwareDrag||Object.keys(pending).length)return;if(r.revision!==versions[id]){state=r.state;versions[id]=r.revision;cacheProject();renderContent();syncStatus();if(manual)toast('已更新到最新进度')}else if(manual)toast('当前已是最新进度')}catch(e){if(manual)toast(e.message)}}
document.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action;if(a==='software-new')openSoftwareEditor();if(a==='software-edit')openSoftwareEditor(b.dataset.id);if(a==='software-move')softwareMove(b.dataset.id,b.dataset.status);if(a==='software-refresh')softwareRefresh(true);if(a==='software-search'){softwareSearch=$('#software-query').value;renderContent()}if(a==='software-settings'){const v=state.software||{goal:state.project.input.目标,decisions:[]},projectId=currentId(),baseRevision=versions[projectId],requestId=crypto.randomUUID();$('#modal').innerHTML=`<h2>目标与关键决定</h2><form id="software-settings-form"><label>设计目标<textarea name="goal">${esc(v.goal)}</textarea></label><label>有效决定（每行一条，历史保留在版本中）<textarea name="decisions">${esc(v.decisions.join('\n'))}</textarea></label><label>修改理由<input name="reason" required value="更新目标与决定"></label><p id="software-error" role="alert"></p><button type="submit" class="primary">保存</button></form>`;$('#modal').showModal();$('#software-settings-form').onsubmit=async ev=>{ev.preventDefault();const f=new FormData(ev.target);await softwareSubmit({projectId,baseRevision,requestId,action:'settings',goal:f.get('goal'),decisions:f.get('decisions').split('\n').map(x=>x.trim()).filter(Boolean),reason:f.get('reason')})}}});
setInterval(()=>softwareRefresh(),10000);
function openSoftwareEditor(id){softwareEditor(id)}
function softwareMove(id,status,snapshot){const t=state.software?.tasks.find(t=>t.id===id);if(!t||t.status===status)return;if($('#modal').open){toast('请先保存或关闭编辑窗口');return}if(snapshot&&(snapshot.projectId!==currentId()||snapshot.baseRevision!==versions[currentId()])){toast('进度已有变化，请刷新后再拖动');return}softwareSubmit({projectId:currentId(),baseRevision:versions[currentId()],requestId:crypto.randomUUID(),action:'task',id,status,reason:status==='done'?'用户手动标记完成':'用户调整状态为'+softwareStatuses[status]})}
document.addEventListener('dragstart',e=>{const card=e.target.closest('[data-task-id]');if(!card||softwareBusy||syncBusy||Object.keys(pending).length||!syncReady)return;softwareDrag={id:card.dataset.taskId,projectId:currentId(),baseRevision:versions[currentId()]};e.dataTransfer.setData('text/plain',softwareDrag.id);e.dataTransfer.effectAllowed='move';card.classList.add('dragging')});
document.addEventListener('dragover',e=>{const column=e.target.closest('[data-drop-status]');if(softwareDrag&&column){e.preventDefault();e.dataTransfer.dropEffect='move'}});
document.addEventListener('drop',e=>{const column=e.target.closest('[data-drop-status]'),drag=softwareDrag;if(!drag||!column)return;e.preventDefault();softwareDrag=null;softwareMove(drag.id,column.dataset.dropStatus,drag)});
document.addEventListener('dragend',()=>{softwareDrag=null;document.querySelectorAll('.dragging').forEach(x=>x.classList.remove('dragging'))});

const designKinds = {object:'对象', attribute:'属性', rule:'规则', feature:'功能'};
const designFieldLabels = {
 description:'说明', initialValue:'初始值', unit:'单位', minimum:'下限', maximum:'上限',
 trigger:'触发条件', frequency:'更新频率', formula:'公式或取值表', transition:'状态切换',
 exception:'例外', impact:'影响', rationale:'设计理由'
};
const designValues = ['initialValue','unit','minimum','maximum','trigger','frequency','formula','transition','exception','impact','rationale'];
let designView = 'overview', designObject = '', designProject = '';

function softwareDesignView() {
 if (designProject !== currentId()) {
  designProject = currentId();
  designView = 'overview';
  designObject = '';
 }
 const board = state.software || {goal:state.project.input.目标,decisions:[]};
 const records = board.designRecords || [];
 const objects = records.filter(record => record.kind === 'object');
 const selected = objects.find(record => record.id === designObject) || objects[0];
 const views = {overview:'设计总览',object:'对象详情',rules:'数值与规则'};
 const tabs = Object.entries(views).map(([id, label]) =>
  btn(label,'design-view','data-view="'+id+'" aria-pressed="'+(designView===id)+'"')).join('');
 const legacy = board.tasks?.length ? btn(designView==='legacy'?'返回设计总览':'历史需求与进度','design-view',
  'data-view="'+(designView==='legacy'?'overview':'legacy')+'"') : '';
 const header = head('设计说明','',btn('新增设计记录','design-edit','class="primary"'))+
  '<div class="actions design-tabs">'+tabs+legacy+'</div>';
 if (designView === 'legacy') return header+softwareBoardView();
 if (!records.length) return header+'<section class="card"><p>添加对象、属性、规则或功能，开始记录设计。</p>'+
  (board.goal ? '<p>'+esc(board.goal)+'</p>' : '')+btn('编辑目标与决定','software-settings')+'</section>';
 if (designView === 'object') {
  if (!selected) return header+'<p>添加对象后可查看它的属性和关联规则。</p>';
  const options = objects.map(record => '<option value="'+esc(record.id)+'"'+
   (selected.id===record.id?' selected':'')+'>'+esc(record.title)+'</option>').join('');
  const linked = records.filter(record => record.objectId===selected.id ||
   record.relatedIds?.includes(selected.id) || selected.relatedIds?.includes(record.id));
  return header+'<div class="actions"><label for="design-object">对象</label><select id="design-object">'+options+
   '</select>'+btn('添加属性','design-edit','data-kind="attribute" data-object="'+esc(selected.id)+'"')+
   '</div>'+designCards([selected,...linked],records,true);
 }
 if (designView === 'rules') return header+designRelations(records)+designCards(records.filter(record =>
  record.kind==='attribute'||record.kind==='rule'),records,true);
 return header+
  '<section class="card"><h2>设计目标</h2><p>'+esc(board.goal||'尚未记录目标')+'</p>'+
  (board.decisions?.length?'<ul>'+board.decisions.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul>':'')+
  btn('编辑目标与决定','software-settings')+'</section>'+
  Object.entries(designKinds).map(([kind,label])=>{
   const group = records.filter(record=>record.kind===kind);
   return group.length?'<h2>'+label+'</h2>'+designCards(group,records,false):'';
  }).join('');
}

function designRelations(records) {
 const byId = new Map(records.map(record=>[record.id,record]));
 const links = records.flatMap(source=>(source.relatedIds||[]).flatMap(id=>{
  const target=byId.get(id);
  return target?[[source,target]]:[];
 }));
 if (!links.length) return '';
 const entry = record=>btn(record.title,'design-edit','data-id="'+esc(record.id)+'"');
 return '<section class="card"><h2>记录之间的关联</h2><ul class="design-relations">'+
  links.map(([source,target])=>'<li class="actions">'+entry(source)+'<span aria-label="关联至">→</span>'+
   entry(target)+(source.impact?'<span class="design-text">'+esc(source.impact)+'</span>':'')+'</li>').join('')+
  '</ul></section>';
}

function designCards(records, all, detailed) {
 if (!records.length) return '<p class="muted">暂无属性或规则。</p>';
 const byId = new Map(all.map(record=>[record.id,record]));
 return '<div class="design-cards">'+records.map(record=>{
  const owner = byId.get(record.objectId);
  const relations = (record.relatedIds||[]).map(id=>byId.get(id)).filter(Boolean);
  const fields = detailed ? designValues.filter(key=>record[key]) : ['formula','impact'].filter(key=>record[key]);
  return '<article class="card"><div class="actions"><h3>'+esc(record.title)+'</h3><span class="tag">'+
   (record.status==='confirmed'?'已定':'待定')+'</span></div><small>'+designKinds[record.kind]+
   (owner?' · '+esc(owner.title):'')+'</small>'+
   (record.description?'<p class="design-text">'+esc(record.description)+'</p>':'')+
   (fields.length?'<dl>'+fields.map(key=>'<dt>'+designFieldLabels[key]+'</dt><dd class="design-text">'+esc(record[key])+'</dd>').join('')+'</dl>':'')+
   (relations.length?'<p class="actions">关联记录 '+relations.map(item=>btn(item.title,'design-edit','data-id="'+esc(item.id)+'"')).join('')+'</p>':'')+
   '<div class="actions">'+(record.kind==='object'?btn('查看对象详情','design-open-object','data-id="'+esc(record.id)+'"'):'')+
   btn('编辑','design-edit','data-id="'+esc(record.id)+'"')+'</div></article>';
 }).join('')+'</div>';
}

function softwareDesignEditor(button) {
 const records = state.software?.designRecords || [];
 const record = records.find(item=>item.id===button.dataset.id);
 const projectId = currentId(), baseRevision = versions[projectId], requestId = crypto.randomUUID();
 const modal = $('#modal');
 const objectOptions = records.filter(item=>item.kind==='object'&&item.id!==record?.id).map(item=>
  '<option value="'+esc(item.id)+'"'+((record?.objectId||button.dataset.object)===item.id?' selected':'')+'>'+esc(item.title)+'</option>');
 const links = records.filter(item=>item.id!==record?.id).map(item=>
  '<option value="'+esc(item.id)+'"'+(record?.relatedIds?.includes(item.id)?' selected':'')+'>'+esc(item.title)+'</option>');
 modal.innerHTML = '<h2>'+(record?'编辑设计记录':'新增设计记录')+'</h2><form id="design-form">'+
  '<label>名称<input name="title" maxlength="200" required value="'+esc(record?.title||'')+'"></label>'+
  '<label>类型<select name="kind"'+(record?' disabled':'')+'>'+Object.entries(designKinds).map(([kind,label])=>
   '<option value="'+kind+'"'+((record?.kind||button.dataset.kind)===kind?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
  '<label>确认状态<select name="status"><option value="pending">待定</option><option value="confirmed"'+
   (record?.status==='confirmed'?' selected':'')+'>已定</option></select></label>'+
  '<label id="design-owner-field">所属对象<select name="objectId"><option value="">未指定</option>'+objectOptions.join('')+'</select></label>'+
  '<label>说明<textarea name="description" maxlength="3000">'+esc(record?.description||'')+'</textarea></label>'+
  '<details id="design-values"><summary>数值及变化条件</summary><div class="design-fields">'+designValues.map(key=>
   '<label>'+designFieldLabels[key]+'<textarea name="'+key+'" maxlength="3000" rows="2">'+esc(record?.[key]||'')+'</textarea></label>').join('')+'</div></details>'+
  (links.length?'<label>关联记录<select name="relatedIds" multiple>'+links.join('')+'</select></label>':'')+
  '<label>修改理由<input name="reason" maxlength="3000" required value="'+(record?'修订设计记录':'新增设计记录')+'"></label>'+
  '<p id="software-error" role="alert"></p><div class="actions"><button type="submit" class="primary">保存</button>'+btn('关闭','close')+'</div></form>';
 const form = $('#design-form');
 const kind = form.elements.kind;
 const owner = form.elements.objectId;
 const updateFields = () => {
  $('#design-owner-field').hidden = kind.value==='object';
  owner.required = kind.value==='attribute';
  $('#design-values').open = ['attribute','rule'].includes(kind.value) || designValues.some(key=>record?.[key]);
 };
 kind.onchange = updateFields;
 updateFields();
 modal.showModal();
 form.onsubmit = async event => {
  event.preventDefault();
  const data = new FormData(form);
  await softwareSubmit({projectId,baseRevision,requestId,action:'design',...(record?{id:record.id}:{}),
   kind:kind.value, title:data.get('title'), status:data.get('status'),
   objectId:kind.value==='object'?'':owner.value, relatedIds:data.getAll('relatedIds'), reason:data.get('reason'),
   ...Object.fromEntries(['description',...designValues].map(key=>[key,data.get(key)]))});
 };
}

document.addEventListener('click', event => {
 const button = event.target.closest('[data-action]');
 if (!button || !softwareProject()) return;
 const action = button.dataset.action;
 if (action==='design-view') {
  designView = button.dataset.view;
  renderContent();
 } else if (action==='design-open-object') {
  designObject = button.dataset.id;
  designView = 'object';
  renderContent();
 } else if (action==='design-edit') softwareDesignEditor(button);
});
document.addEventListener('change', event => {
 if (event.target.id!=='design-object') return;
 designObject = event.target.value;
 renderContent();
});

