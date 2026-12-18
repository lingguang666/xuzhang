// Keep the draft local to this project until the author explicitly saves.
const designEditors=new Map();
window.addEventListener('beforeunload',event=>{
 if(designEditors.size){event.preventDefault();event.returnValue=''}
});
function mountPaperDesign(paper){
 const D=PaperDesign,project=currentId(),host=document.createElement('div');
 host.className='pd-panel';
 paper.querySelector('h2').after(host);
 const button=(key,text)=>`<button type="button" data-pd="${key}">${esc(text)}</button>`;
 const field=(key,label,value='',type='text')=>`<label>${esc(label)}${type==='area'?`<textarea rows="2" data-k="${key}">${esc(value)}</textarea>`:`<input data-k="${key}" type="${type}" value="${esc(String(value??''))}" ${type==='number'?'min="1" step="1"':''}>`}</label>`;
 const menu=(key,label,value,rows)=>`<label>${label}<select data-k="${key}">${rows.map(([k,t])=>`<option value="${esc(k)}" ${value===k?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
 function stamp(){
  return ResultsWorkspace.token(JSON.stringify([D.outline(state),state.paperDesign]));
 }
 const chapterMenu=(o,id)=>menu('nodeId','所属章节',id,[...o.chapters,...o.archived.map(r=>({...r,title:r.title+'（已收起）'}))].map(r=>[r.id,r.title]));
 function start(kind,data){
  designEditors.set(project,{kind,data:structuredClone(data),base:stamp()});draw(kind);
 }
 function outlineForm(d){
  return `<p>按阅读顺序排列。收起会保留原稿、材料和批注，拆章后由你决定如何分配原文。</p>${d.chapters.map((r,i)=>`<div class="pd-line" data-row="${i}">
   ${field('title','第 '+(i+1)+' 章',r.title)}${field('task','章节职责',r.task,'area')}
   <div>${i?button('up','上移'):''}${i+1<d.chapters.length?button('down','下移'):''}${d.chapters.length>1?button('hide','收起'):''}</div></div>`).join('')}
   ${button('add','增加章节')} ${d.archived.map((r,i)=>button('restore-'+i,'恢复 '+r.title)).join(' ')}`;
 }
 function questionForm(o,q){
  const keys=Object.keys(D.labels);
  return `<h4>${q.id} · ${q.id.startsWith('L')?'引言依据':'现象与机理'}</h4><div class="pd-grid">
   ${chapterMenu(o,q.nodeId)}${menu('status','检索状态',q.status,D.statuses.map(k=>[k,k]))}
   ${keys.filter(k=>q.id.startsWith('M')||!['hypothesis','phenomenon'].includes(k)).map(k=>field(k,D.labels[k],q[k],['zh','en','figure'].includes(k)?'text':'area')).join('')}</div>
   <small>机理未知时只写现象和要查的问题。核对后，仅出处和所支持的具体一步用于本章成稿。</small>`;
 }
 function experimentForm(o,e){
  return `${chapterMenu(o,e.nodeId)}
   <div class="pd-grid">${Object.entries(D.methods).map(([k,label])=>field(k,label,e[k],'area')).join('')}</div>
   <h4>章末工况表</h4><p>每行一组条件。变量名称和单位写在表头，次数未知可留空。</p>
   <div class="pd-scroll"><table><thead><tr><th>工况</th>${e.columns.map((c,i)=>`<th>${field('col'+i,'变量 '+(i+1),c)}${e.columns.length>1?button('drop-'+i,'移除列'):''}</th>`).join('')}<th>独立重复次数</th><th></th></tr></thead>
   <tbody>${e.rows.map((r,i)=>`<tr data-row="${i}"><td>${field('no','Case',r.no,'number')}</td>${r.values.map((v,j)=>`<td>${field('v'+j,e.columns[j]||'取值',v)}</td>`).join('')}<td>${field('repeats','次数',r.repeats,'number')}</td><td>${button('remove','移除行')}</td></tr>`).join('')}</tbody></table></div>
   ${button('column','增加变量')} ${button('case','增加工况')}
   ${Object.entries(D.checks).map(([k,[text]])=>`<label class="pd-check"><input type="checkbox" data-k="${k}" ${e.checks[k]?'checked':''}> ${text}</label>`).join('')}
   <label class="pd-check"><input type="checkbox" data-k="confirmed" ${e.confirmed?'checked':''}> 确认实验设计和工况表。方法正文写好后，在章末预览并导出此表，保留已有的手写工况表</label>`;
 }
 function draw(open=''){
  const o=D.outline(state),d=state.paperDesign||{},questions=d.questions||[],e=d.experiment;
  const editor=designEditors.get(project),name=id=>[...o.chapters,...o.archived].find(c=>c.id===id)?.title||id;
  const panel=(key,title,content)=>`<details class="card" data-design="${key}" ${open===key||editor?.kind===key?'open':''}><summary>${esc(title)}</summary>${editor?.kind===key?
    (key==='outline'?outlineForm(editor.data):key==='questions'?questionForm(o,editor.data):experimentForm(o,editor.data))+
    `<div class="pd-actions">${button('save',key==='outline'?'确认章节安排':'保存')}${button('cancel','取消')}</div>`:content}</details>`;
  const outline=panel('outline',`章节安排 · 正文 ${o.chapters.length} 章 · ${o.confirmed?'已确认':'待确认'}`,
   `<ol>${o.chapters.map(r=>`<li><strong>${esc(r.title)}</strong>　${esc(r.task)}</li>`).join('')}</ol>
   <p>摘要、关键词、参考文献和附录另列。${o.archived.length?'已收起 '+o.archived.length+' 章。':''}</p>${button('outline','调整与确认')}`);
  const lit=panel('questions',`文献检索清单 · ${questions.filter(q=>q.status!=='已核对').length} 项待处理 / 共 ${questions.length} 项`,
   `<p>引言思路明确后再列检索问题。讨论部分可从尚未解释的现象出发。</p>
   ${questions.map((q,i)=>`<details class="pd-item"><summary>${esc(q.id+' · '+q.status+' · '+name(q.nodeId)+'　'+q.question)}</summary>
    ${Object.entries(D.labels).filter(([k])=>k!=='question'&&q[k]).map(([k,t])=>`<p><strong>${t}</strong>　${esc(q[k])}</p>`).join('')}${button('edit-'+i,'编辑与核对')}</details>`).join('')}
   ${button('L','添加引言问题')} ${button('M','添加讨论问题')}`);
  const experiment=panel('experiment','实验复现与工况表 · '+(e?name(e.nodeId)+' · '+(e.confirmed?'已确认':'待核对'):'实验论文选用'),
   (e?`${Object.entries(D.methods).filter(([k])=>e[k]).map(([k,t])=>`<p><strong>${t}</strong>　${esc(e[k])}</p>`).join('')}
   ${D.tableHTML(e)}<p>${esc(D.missing(e).join(' '))}</p>`:'<p>以一次实验为线索，核对操作、对照和指标复算。非实验论文可跳过。</p>')+button('experiment',e?'编辑与确认':'整理实验设计'));
  host.innerHTML=outline+(o.confirmed?lit+experiment:'')+'<div role="status" aria-live="polite"></div>';
 }
 host.oninput=event=>{
  const el=event.target,k=el.dataset.k,edit=designEditors.get(project);
  if(!edit||!k)return;
  const i=Number(el.closest('[data-row]')?.dataset.row),d=edit.data,v=el.value;
  if(edit.kind==='outline')d.chapters[i][k]=v;
  else if(edit.kind==='questions'){
   d[k]=v;
   if(k!=='status'&&d.status==='已核对'){d.status='待核对';host.querySelector('[data-k=status]').value=d.status}
  }else{
   if(k==='confirmed'){d.confirmed=el.checked;return}
   if(el.type==='checkbox')d.checks[k]=el.checked;
   else if(k.startsWith('col'))d.columns[Number(k.slice(3))]=v;
   else if(k==='no'||k==='repeats')d.rows[i][k]=v?Number(v):null;
   else if(/^v\d+$/.test(k))d.rows[i].values[Number(k.slice(1))]=v;
   else d[k]=v;
   d.confirmed=false;host.querySelector('[data-k=confirmed]').checked=false;
  }
 };
 host.onclick=async event=>{
  const b=event.target.closest('[data-pd]');if(!b)return;
  const key=b.dataset.pd,i=Number(b.closest('[data-row]')?.dataset.row),index=Number(key.split('-')[1]);
  const o=D.outline(state),questions=state.paperDesign?.questions||[],edit=designEditors.get(project),d=edit?.data;
  const status=msg=>host.querySelector('[role=status]').textContent=msg;
  try{
   if(edit&&b.closest('[data-design]').dataset.design!==edit.kind)throw Error('请先保存或取消当前编辑');
   if(key==='cancel'){designEditors.delete(project);draw(edit.kind);return}
   if(key==='outline')return start(key,o);
   if(key==='experiment')return start(key,state.paperDesign?.experiment||{nodeId:o.chapters.find(r=>/方法|实验|试验/.test(r.title))?.id||o.chapters[0].id,columns:[''],rows:[{no:1,values:['']}],checks:{},confirmed:false});
   if(key==='L'||key==='M'){
    const id=key+(1+Math.max(0,...questions.filter(q=>q.id.startsWith(key)).map(q=>Number(q.id.slice(1)))));
    return start('questions',{id,nodeId:o.chapters.find(r=>(key==='L'?/引言|绪论|范围/:/讨论|结果|综合/).test(r.title))?.id||bpNode().id,status:D.statuses[0]});
   }
   if(key.startsWith('edit-'))return start('questions',questions[index]);
   if(key==='save'){
    if(edit.base!==stamp())throw Error('方案已变化，请核对最新记录后再改。当前编辑仍保留。');
    if(edit.kind==='outline'&&Object.keys(pw.briefEdits||{}).some(k=>k.startsWith(project+':')))throw Error('请先保存本项目的章节编辑，再调整目录');
    const patch=edit.kind==='outline'?{chapters:d.chapters,archive:o.chapters.filter(r=>!d.chapters.some(c=>c.id===r.id)).map(r=>r.id)}:
     edit.kind==='questions'?{questions:[d]}:{experiment:d};
    D.patch(state,patch);
    designEditors.delete(project);
    if(edit.kind==='outline'){activeBlueprint=bpNode().id;rememberChapter()}
    save('更新论文写作方案');draw(edit.kind);status('正在保存…');
    await flushSaves();
    if(currentId()!==project)return;
    if(syncError||Object.keys(pending).length)throw Error('本地已保留，数据库尚未确认保存');
    if(edit.kind==='outline')shell();else status('已保存');
    return;
   }
   if(edit.kind==='outline'){
    const rows=d.chapters;
    if(key==='add')rows.push({id:'ch-'+crypto.randomUUID(),title:'',task:''});
    if(key==='hide'){const [row]=rows.splice(i,1);if(state.blueprint.nodes.some(n=>n.id===row.id))d.archived.push(row)}
    if(key.startsWith('restore-'))rows.push(...d.archived.splice(index,1));
    if(key==='up'||key==='down')rows.splice(i+(key==='up'?-1:1),0,...rows.splice(i,1));
   }else if(edit.kind==='experiment'){
    d.confirmed=false;
    if(key==='column'){d.columns.push('');for(const r of d.rows)r.values.push('')}
    if(key==='case')d.rows.push({no:1+Math.max(0,...d.rows.map(r=>r.no)),values:d.columns.map(()=>'')});
    if(key==='remove')d.rows.splice(i,1);
    if(key.startsWith('drop-')){d.columns.splice(index,1);for(const r of d.rows)r.values.splice(index,1)}
   }
   draw(edit.kind);
  }catch(err){status(err.message)}
 };
 draw();
}
