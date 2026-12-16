// The relationship editor lives inside the outline. Keep all transient UI and
// unsaved relationship data local to the project, including in-progress edges.
const tmBuffers=new Map();
const tmKey=()=>state.project?.id||'demo';
const tmTask=n=>ThoughtMap.boundTask(state,n);
function tmReset(previous){
 const source=ThoughtMap.read(state);
 const b={source,document:structuredClone(source),base:ThoughtMap.base(state),dirty:false,
  selected:previous?.selected||'whole',expanded:previous?.expanded||new Set(),
  zoom:previous?.zoom||1,showAll:previous?.showAll||false,unbound:new Map(),reason:''};
 tmBuffers.set(tmKey(),b);
 return b;
}
function tmBuffer(){
 const b=tmBuffers.get(tmKey());
 if(!b)return tmReset();
 const base=ThoughtMap.base(state);
 if(b.base===base)return b;
 if(!b.dirty&&!b.edge)return tmReset(b);
 // A user can edit a writing goal in the other tab while a link is unsaved.
 // Rebase only when the entire rest of the original map is still identical.
 const current=ThoughtMap.read(state),prior=structuredClone(b.source);
 for(const n of prior.nodes)n.task=tmTask(n)??n.task;
 if(!ThoughtMap.diff(prior,current).length){
  b.source=current;b.base=base;
  for(const n of b.document.nodes)n.task=tmTask(n)??n.task;
 }
 return b;
}
function tmOptions(nodes,value){return nodes.map(n=>`<option value="${esc(n.id)}" ${n.id===value?'selected':''}>${esc(n.title)}</option>`).join('');}

function tmChanges(rows){return rows.map(r=>`<div class="tm-change"><strong>${esc(r.after?.title||r.before?.title||r.after?.label||r.before?.label||r.id)}</strong>${[...new Set([...Object.keys(r.before||{}),...Object.keys(r.after||{})])].filter(k=>JSON.stringify(r.before?.[k])!==JSON.stringify(r.after?.[k])).map(k=>`<p>${esc(({title:'标题',task:'任务',question:'问题',approach:'做法',prerequisites:'前提',output:'提供内容',issues:'待办',status:'状态',parent:'归属',workspace:'工作区',section:'小节',label:'联系',issue:'跨章问题',from:'来源',to:'去向'})[k]||k)}：${esc(r.before?.[k]||'未设置')} → ${esc(r.after?.[k]||'移除')}</p>`).join('')}</div>`).join('');}

function tmDraw(d,b){
 const nodes=d.nodes,root=nodes.find(n=>n.kind==='whole'),pos=new Map([[root.id,{x:16,y:16}]]);
 let y=16,wide=false;
 for(const n of nodes.filter(n=>n.kind==='chapter')){
  pos.set(n.id,{x:285,y});
  const subs=b.expanded.has(n.id)?nodes.filter(x=>x.parent===n.id):[];
  if(subs.length)wide=true;
  subs.forEach((v,i)=>pos.set(v.id,{x:554,y:y+i*114}));
  y+=Math.max(1,subs.length)*114;
 }
 const width=wide?850:580,h=Math.max(160,y),related=new Set([b.selected]);
 const selected=nodes.find(n=>n.id===b.selected);
 related.add(selected.parent);nodes.filter(n=>n.parent===selected.id).forEach(n=>related.add(n.id));
 function curve(a,c,cls,label='',index=0){
  const reverse=c.x<a.x,flat=c.x===a.x,x1=a.x+(reverse?0:220),x2=c.x+(reverse||flat?220:0);
  const y1=a.y+47,y2=c.y+47,dx=flat?40+(index%4)*8:reverse?-30:30;
  return `<path d="M${x1},${y1} C${x1+dx},${y1} ${x2+(flat?dx:-dx)},${y2} ${x2},${y2}" class="${cls}" marker-end="url(#tm-arrow)"><title>${esc(label)}</title></path>`;
 }
 let lines='';
 for(const n of nodes)if(pos.has(n.id)&&pos.has(n.parent))lines+=curve(pos.get(n.parent),pos.get(n.id),'tm-hierarchy');
 d.edges.filter(e=>e.from===b.selected||e.to===b.selected).forEach((e,i)=>{
  related.add(e.from);related.add(e.to);
  if(pos.has(e.from)&&pos.has(e.to))lines+=curve(pos.get(e.from),pos.get(e.to),'tm-dependency',e.label,i);
 });
 return `<div class="tm-scroll"><div class="tm-size" style="width:${width*b.zoom}px;height:${h*b.zoom}px">
  <div class="tm-canvas" style="width:${width}px;height:${h}px;transform:scale(${b.zoom})">
   <svg width="${width}" height="${h}" aria-hidden="true"><defs><marker id="tm-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8" fill="#6c8790"/></marker></defs>${lines}</svg>
   ${nodes.filter(n=>pos.has(n.id)).map(n=>{
    const p=pos.get(n.id);
    return `<button class="tm-node ${n.kind} ${n.id===b.selected?'selected':''} ${related.has(n.id)?'':'muted-node'}" style="left:${p.x}px;top:${p.y}px" data-tm="select" data-id="${esc(n.id)}" aria-pressed="${n.id===b.selected}">
     <small>${({whole:'全文',chapter:'章节',section:'小节'})[n.kind]} · ${({draft:'待确定',confirmed:'已确认',review:'待复核'})[n.status]}</small>
     <strong>${esc(n.title)}</strong><span>${esc(n.task||'任务待明确')}</span></button>`;
   }).join('')}
  </div></div></div>`;
}

function tmNodeForm(b,n,issues){
 const d=b.document,bound=tmTask(n),linked=bound!==undefined;
 const legacy=b.unbound.get(n.id)??state.thoughtMap?.document?.nodes?.find(x=>x.id===n.id)?.task;
 const planId=n.kind==='whole'?'whole':n.workspace;
 const labels={question:'回答的问题',task:'承担的任务',approach:'准备怎么做',prerequisites:'依赖的前提',output:'向后提供的内容',issues:'待调整事项'};
 const area=k=>`<label>${labels[k]}<textarea name="${k}" rows="2" maxlength="5000">${esc(n[k])}</textarea></label>`;
 const visible=(state.blueprint?.nodes||[]).filter(x=>!x.mergedInto);
 const parent=d.nodes.filter(x=>x.kind===(n.kind==='chapter'?'whole':'chapter'));
 const related=d.edges.filter(e=>e.from===n.id||e.to===n.id);
 const title=id=>d.nodes.find(x=>x.id===id)?.title||id;
 return `<h2>${esc(n.title)}</h2>
 <form id="tm-node-form" data-id="${esc(n.id)}">
  ${linked?`<label>${n.kind==='whole'?'全文目标':'章节任务'}<textarea name="task" rows="3" readonly placeholder="写作方案中尚未填写">${esc(bound)}</textarea></label>
    <button type="button" class="tm-plan-link" data-plan-edit="${esc(planId)}">进入写作方案</button>
    ${legacy&&legacy!==bound?`<details class="tm-legacy"><summary>对照关联前的任务</summary><p>${esc(legacy)}</p></details>`:''}`:area('task')}
  ${area('prerequisites')}${area('output')}
  <details class="tm-more" ${b.more?'open':''}><summary>问题、做法与节点设置</summary>
   <label>节点标题<input name="title" maxlength="5000" value="${esc(n.title)}"></label>
   ${n.kind==='section'?`<label>所属章节<select name="parent">${tmOptions(parent,n.parent)}</select></label>`:''}
   ${area('question')}${area('approach')}${area('issues')}
   ${n.kind!=='whole'?`<label>关联工作区<select name="workspace"><option value="">尚未关联</option>${n.workspace&&!visible.some(x=>x.id===n.workspace)?`<option value="${esc(n.workspace)}" selected>已归档的章节</option>`:''}${tmOptions(visible,n.workspace)}</select></label><label>小节编号（可留空）<input name="section" maxlength="5000" value="${esc(n.section)}"></label>`:''}
  </details>
  <label>状态<select name="status">${[['draft','待确定'],['confirmed','已确认'],['review','待复核']].map(([v,t])=>`<option value="${v}" ${n.status===v?'selected':''}>${t}</option>`).join('')}</select></label>
 </form>
 ${issues.some(i=>i.nodeId===n.id&&i.type==='来源变化')?'<button data-tm="ack-source">已核对来源变化</button>':''}
 <div class="tm-toolbar">
  ${n.workspace?'<button data-tm="workspace">进入工作区</button>':''}
  ${n.kind==='chapter'&&d.nodes.some(x=>x.parent===n.id)?`<button data-tm="toggle">${b.expanded.has(n.id)?'收起':'展开'}小节</button>`:''}
  ${n.kind!=='whole'?'<button data-tm="up">上移</button><button data-tm="down">下移</button><button data-tm="remove">移出关系图</button>':''}
 </div>
 <div class="tm-related">
  <div class="tm-toolbar"><h3>上下游联系 · ${related.length}</h3><button data-tm="add-edge">添加联系</button></div>
  ${b.edge?tmEdgeForm(d,b.edge):''}
  ${related.map(e=>`<div class="tm-relation"><b>${esc(title(e.from))} → ${esc(title(e.to))}</b><p>${esc(e.label)}</p>${e.issue?`<p class="tm-warning">${esc(e.issue)} · ${e.status==='resolved'?'已处理':'待处理'}</p>`:''}
   <button data-tm="select" data-id="${esc(e.from===n.id?e.to:e.from)}">查看${e.from===n.id?'下游':'上游'}</button>
   <button data-tm="edit-edge" data-id="${esc(e.id)}">编辑</button><button data-tm="remove-edge" data-id="${esc(e.id)}">移除</button></div>`).join('')||'<p class="muted">还没有关联其他节点。</p>'}
 </div>`;
}
function tmEdgeForm(d,edge){
 return `<form id="tm-edge-form">
  <label>提供方<select name="from">${tmOptions(d.nodes,edge.from)}</select></label>
  <label>接收方<select name="to">${tmOptions(d.nodes,edge.to)}</select></label>
  <label>如何支撑下文<input name="label" required maxlength="3000" value="${esc(edge.label)}"></label>
  <label>跨章问题（可留空）<textarea name="issue" maxlength="3000">${esc(edge.issue)}</textarea></label>
  <label>问题状态<select name="status"><option value="open">待处理</option><option value="resolved" ${edge.status==='resolved'?'selected':''}>已处理</option></select></label>
  <div class="tm-toolbar"><button type="submit" class="primary">应用联系</button><button type="button" data-tm="cancel-edge">取消</button></div>
 </form>`;
}
function tmSaveForm(b,title){
 const changes=ThoughtMap.diff(b.source,b.document);
 const affected=ThoughtMap.impact(b.source,b.document).map(title).map(esc);
 return `<form id="tm-save-form" class="card">
  <details><summary>查看 ${changes.length} 项调整</summary>${tmChanges(changes)}</details>
  ${affected.length?`<p>需要复核的节点有 ${affected.join('、')}</p>`:''}
  <label>调整理由<input name="reason" required maxlength="3000" value="${esc(b.reason)}"></label>
  <div class="tm-toolbar"><button type="submit" class="primary">确认保存</button><button type="button" data-tm="cancel-save">继续编辑</button></div>
 </form>`;
}
function tmView(){
 const b=tmBuffer(),d=b.document,n=d.nodes.find(x=>x.id===b.selected)||d.nodes.find(x=>x.kind==='whole');
 b.selected=n.id;
 const issues=ThoughtMap.check(state,d),proposals=ThoughtMap.packet(state).proposals,history=state.thoughtMap?.history||[];
 const title=id=>d.nodes.find(x=>x.id===id)?.title||id;
 const stale=b.base!==ThoughtMap.base(state);
 return `<div class="tm-frame" data-project="${esc(tmKey())}">
  <div class="tm-toolbar tm-top">
   <span class="tm-status" role="status">${b.dirty?'有未保存调整':'灰线表示归属，蓝线表示所选节点的支撑关系。'}</span>
   ${issues.some(i=>i.type==='结构缺口')?'<button data-tm="import">补入新章节</button>':''}
   <button data-tm="reload">重新读取</button>
   <button data-tm="save" class="primary" ${stale||!b.dirty?'disabled':''}>保存调整</button>
  </div>
  ${stale?'<p class="tm-warning">章节关系已更新。请先保留本地输入，再重新读取并合并。</p>':''}
  ${b.saving?tmSaveForm(b,title):''}
  <div class="tm-layout">
   <section class="card tm-graph">
    <div class="tm-toolbar">
     <button data-tm="zoom-out" aria-label="缩小关系图">−</button><span>${Math.round(b.zoom*100)}%</span><button data-tm="zoom-in" aria-label="放大关系图">＋</button><button data-tm="fit">适应宽度</button>
     ${d.nodes.some(x=>x.kind==='section')?'<button data-tm="expand">展开全部小节</button><button data-tm="collapse">收起小节</button>':''}
    </div>
    ${tmDraw(d,b)}
    <div class="tm-toolbar"><button data-tm="add-chapter">＋ 章节任务</button><button data-tm="add-section" ${n.kind==='whole'?'disabled':''}>＋ 小节任务</button></div>
   </section>
   <aside class="card tm-detail">${tmNodeForm(b,n,issues)}</aside>
  </div>
  <section class="card tm-checks"><h2>待处理与影响范围 · ${issues.length}</h2>
   ${issues.map(i=>`<p><span class="tag">${esc(i.type)}</span> ${d.nodes.some(x=>x.id===i.nodeId)?`<button data-tm="select" data-id="${esc(i.nodeId)}">${esc(title(i.nodeId))}</button>`:''} ${esc(i.text)}</p>`).join('')||'<p class="muted">暂无待处理的问题。</p>'}
  </section>
  <section class="card tm-proposals"><h2>AI 调整建议 · ${proposals.length}</h2>
   ${proposals.map(v=>`<details><summary>${esc(v.reason)} · ${esc(v.at)}</summary>${tmChanges(v.changes)}<p>关联复核 · ${v.affected.map(title).map(esc).join('、')||'暂无'}</p><button data-tm="accept" data-id="${esc(v.id)}">采纳此建议</button><button data-tm="reject" data-id="${esc(v.id)}">不采纳</button></details>`).join('')||'<p class="muted">暂无待审核的建议。</p>'}
  </section>
  <section class="card tm-history"><h2>修改记录 · ${history.length}</h2>
   ${history.slice(b.showAll?0:-20).reverse().map(h=>`<details><summary>${esc(h.at)} · ${esc(h.reason)}</summary>
    ${tmChanges(h.changes)}
    ${(h.legacyTasks||[]).map(v=>`<div class="tm-change"><strong>此前保留的任务 · ${esc(title(v.id))}</strong><p>${esc(v.task)}</p></div>`).join('')}
    <p>待复核节点 · ${h.affected.map(title).map(esc).join('、')||'无'}</p></details>`).join('')||'<p class="muted">保存调整后可查看前后变化。</p>'}
   ${history.length>20&&!b.showAll?'<button data-tm="history">查看更早记录</button>':''}
  </section>
 </div>`;
}

function tmRefresh(target){
 const graph=$('.tm-scroll'),detail=$('.tm-detail'),left=graph?.scrollLeft,top=graph?.scrollTop,side=detail?.scrollTop;
 renderContent();
 if(!$('.tm-frame'))return;
 $('.tm-scroll').scrollTo(left||0,top||0);
 $('.tm-detail').scrollTop=target==='node'?0:side||0;
 if(target==='node')$('.tm-node.selected')?.scrollIntoView({block:'nearest',inline:'nearest'});
 else if(target)$(target)?.focus();
}
function tmEvent(e){
 const frame=e.target.closest('.tm-frame');
 return page==='outline'&&frame?.dataset.project===tmKey()&&frame.isConnected?tmBuffers.get(tmKey()):null;
}
function tmChanged(b){
 b.dirty=true;b.saving=false;
 $('.tm-status').textContent='有未保存调整';
 $('#tm-save-form')?.remove();
 if(!$('.tm-top + .tm-warning'))$('[data-tm="save"]').disabled=false;
}
function tmEdit(e){
 const b=tmEvent(e);
 if(!b)return;
 const f=e.target.form,key=e.target.name,value=e.target.value;
 if(f?.id==='tm-save-form'&&key==='reason'){b.reason=value;return;}
 if(f?.id==='tm-edge-form'&&key&&b.edge){b.edge[key]=value;return;}
 if(f?.id!=='tm-node-form'||!key||e.target.readOnly)return;
 const n=b.document.nodes.find(x=>x.id===f.dataset.id);
 if(!n||n[key]===value||key==='task'&&tmTask(n)!==undefined)return;
 if(key==='workspace'&&tmTask(n)===undefined)b.unbound.set(n.id,n.task);
 n[key]=value;tmChanged(b);
 if(key==='workspace'||key==='parent'){
  if(key==='workspace')n.task=tmTask(n)??b.unbound.get(n.id)??'';
  if(key==='parent')b.expanded.add(n.parent);
  b.more=true;tmRefresh();
 }else{
  const card=$('.tm-node.selected');
  if(!card)return;
  if(key==='title')card.querySelector('strong').textContent=value;
  if(key==='task')card.querySelector('span').textContent=value||'任务待明确';
  if(key==='status')tmRefresh();
 }
}
document.addEventListener('input',tmEdit);
document.addEventListener('change',tmEdit);
document.addEventListener('toggle',e=>{
 if(!e.target.matches?.('.tm-more'))return;
 const b=tmEvent(e);if(b)b.more=e.target.open;
},true);
document.addEventListener('submit',e=>{
 if(!['tm-node-form','tm-save-form','tm-edge-form'].includes(e.target.id))return;
 e.preventDefault();const b=tmEvent(e);if(!b)return;
 const values=Object.fromEntries(new FormData(e.target));
 try{
  if(e.target.id==='tm-edge-form'&&b.edge){
   const edge={...b.edge,...values},copy=structuredClone(b.document);
   const index=copy.edges.findIndex(x=>x.id===edge.id);
   if(index===-1)copy.edges.push(edge);else copy.edges[index]=edge;
   ThoughtMap.validate(copy,state);b.document=copy;b.edge=null;tmChanged(b);tmRefresh();
  }else if(e.target.id==='tm-save-form'&&b.saving){
   if(!ThoughtMap.save(state,b.document,b.base,values.reason))return toast('没有需要保存的变化');
   save('调整章节关系 · '+values.reason);
   tmReset(b);tmRefresh();toast('调整已记录，保存结果见顶部');
  }
 }catch(err){toast(err.message);}
});
function tmSelect(b,id){
 const d=b.document,n=d.nodes.find(x=>x.id===id);
 if(!n)return;
 b.selected=n.id;b.more=false;
 if(n.kind==='chapter')b.expanded.add(n.id);
 if(n.kind==='section')b.expanded.add(n.parent);
 for(const e of d.edges.filter(e=>e.from===id||e.to===id)){
  const linked=d.nodes.find(x=>x.id===(e.from===id?e.to:e.from));
  if(linked?.kind==='section')b.expanded.add(linked.parent);
 }
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-tm]');if(!el)return;
 const b=tmEvent(e);if(!b)return;
 const a=el.dataset.tm,id=el.dataset.id,d=b.document,n=d.nodes.find(x=>x.id===b.selected);
 let target;
 try{
  if(a==='select'){tmSelect(b,id);target='node';}
  if(a==='toggle')b.expanded.has(n.id)?b.expanded.delete(n.id):b.expanded.add(n.id);
  if(a==='expand')d.nodes.filter(x=>x.kind==='chapter').forEach(x=>b.expanded.add(x.id));
  if(a==='collapse'){b.expanded.clear();if(n.kind==='section')b.selected=n.parent;}
  if(a==='zoom-in')b.zoom=Math.min(1.5,b.zoom+.1);
  if(a==='zoom-out')b.zoom=Math.max(.3,b.zoom-.1);
  if(a==='fit')b.zoom=Math.max(.25,Math.min(1,($('.tm-scroll').clientWidth-8)/$('.tm-canvas').offsetWidth));
  if(a==='reload'){
   if((b.dirty||b.edge)&&!confirm('放弃未保存的章节关系调整，重新读取？'))return;
   tmReset(b);
  }
  if(a==='import'){
   const seed=ThoughtMap.seed(state);
   for(const x of seed.nodes)if(!d.nodes.some(n=>n.id===x.id))d.nodes.push(x);
   tmChanged(b);
  }
  if(a==='add-chapter'||a==='add-section'){
   const kind=a==='add-chapter'?'chapter':'section';
   const parent=kind==='chapter'?d.nodes.find(x=>x.kind==='whole').id:n.kind==='chapter'?n.id:n.parent;
   const id='task-'+crypto.randomUUID();
   d.nodes.push({id,parent,kind,title:kind==='chapter'?'新的章节任务':'新的小节任务',workspace:'',section:'',status:'draft',...Object.fromEntries(ThoughtMap.fields.map(k=>[k,'']))});
   tmSelect(b,id);b.more=true;tmChanged(b);target='#tm-node-form [name="title"]';
  }
  if(a==='ack-source'){
   const source=ThoughtMap.seed(state).nodes.find(x=>x.id===n.id);
   if(!source)return toast('此节点没有对应的初始来源');
   n.sourceStamp=ThoughtMap.token(source);tmChanged(b);
  }
  if(a==='up'||a==='down'){
   const siblings=d.nodes.filter(x=>x.parent===n.parent),index=siblings.indexOf(n);
   const other=siblings[index+(a==='up'?-1:1)];
   if(other){
    const x=d.nodes.indexOf(n),y=d.nodes.indexOf(other);
    [d.nodes[x],d.nodes[y]]=[d.nodes[y],d.nodes[x]];tmChanged(b);target='node';
   }
  }
  if(a==='remove'){
   if(!confirm('从关系图移除此节点及其小节、联系？原工作区和正文会保留。'))return;
   const ids=new Set([n.id,...d.nodes.filter(x=>x.parent===n.id).map(x=>x.id)]);
   d.nodes=d.nodes.filter(x=>!ids.has(x.id));d.edges=d.edges.filter(x=>!ids.has(x.from)&&!ids.has(x.to));
   if(b.edge&&(ids.has(b.edge.from)||ids.has(b.edge.to)))b.edge=null;
   tmSelect(b,n.parent);tmChanged(b);
  }
  if(a==='workspace'){
   if(!state.blueprint.nodes.some(x=>x.id===n.workspace&&!x.mergedInto))return toast('对应工作区不存在');
   activeBlueprint=n.workspace;page='review';pw.fullPreview=false;shell();return;
  }
  if(a==='add-edge'||a==='edit-edge'){
   const to=d.nodes.find(x=>x.id!==b.selected)?.id;if(!to)return toast('先添加另一个节点');
   if(b.edge)return $('#tm-edge-form input')?.focus();
   b.edge=id?structuredClone(d.edges.find(x=>x.id===id)):{id:'e-'+crypto.randomUUID(),from:b.selected,to,label:'',issue:'',status:'open'};
   b.saving=false;target='#tm-edge-form input';
  }
  if(a==='cancel-edge')b.edge=null;
  if(a==='remove-edge'){d.edges=d.edges.filter(x=>x.id!==id);if(b.edge?.id===id)b.edge=null;tmChanged(b);}
  if(a==='save'){
   if(b.edge){$('#tm-edge-form input')?.focus();return toast('请先应用或取消正在编辑的联系');}
   ThoughtMap.validate(d,state);
   if(!ThoughtMap.diff(b.source,d).length){b.dirty=false;tmRefresh();return toast('没有需要保存的变化');}
   b.saving=true;target='#tm-save-form input';
  }
  if(a==='cancel-save')b.saving=false;
  if(a==='accept'||a==='reject'){
   if(b.dirty||b.edge)return toast('请先保存或放弃本地调整，再处理建议');
   ThoughtMap.decide(state,id,a==='accept',b.base);
   save(a==='accept'?'采纳章节关系建议':'不采纳章节关系建议');tmReset(b);
  }
  if(a==='history')b.showAll=true;
  tmRefresh(target);
 }catch(err){toast(err.message);}
});
window.addEventListener('beforeunload',e=>{if([...tmBuffers.values()].some(b=>b.dirty||b.edge)){e.preventDefault();e.returnValue='';}});
