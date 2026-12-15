// The diagram stays vector-based at every zoom level, including offline.
function paperFlowDiagram(compact=false){
 const rows=[
  ['论证材料','AI 整理，用户验收'],['论证草稿','第一次 grill · 数据、图表与结论'],
  ['写作方案','第二次 grill · 全文、章节与段落'],['正文生成','AI 起草，用户批注'],
  ['成稿检查','结合正文复核，用户验收'],['翻译与检查','中英文对照，核对术语和数值']
 ];
 const arrow=(d,dashed=false)=>`<path d="${d}" fill="none" stroke="#43867d" stroke-width="1.8" ${dashed?'stroke-dasharray="5 4"':''} marker-end="url(#studio-tip)"/>`;
 if(compact){
  const sequence=[...rows,['批注学习与规则升级','论文完成后，由用户主动触发']];
  return `<section class="studio-flow"><svg role="img" aria-label="论文写作流程图" viewBox="0 0 334 629" xmlns="http://www.w3.org/2000/svg">
   ${sequence.map(([label,detail],i)=>`<g transform="translate(6 ${i*89+5})">
    <rect width="322" height="74" rx="10" fill="${i===3?'#145b55':i===6?'#faf4e6':'#eff7f4'}"/>
    <g fill="${i===3?'#fff':'#164e48'}"><text x="14" y="43" font-size="15" font-weight="650">0${i+1}</text>
    <text x="48" y="27" font-size="16" font-weight="650">${label}</text>
    <text x="48" y="52" font-size="13">${detail}</text></g>
    ${i<6?'<path d="M161 75v11m-4-4 4 4 4-4" fill="none" stroke="#43867d" stroke-width="1.6"/>':''}</g>`).join('')}
   </svg></section>`;
 }
 return `<section class="studio-flow">
 <svg role="img" aria-label="论文写作流程图" viewBox="0 0 632 605" xmlns="http://www.w3.org/2000/svg">
 <defs><marker id="studio-tip" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#43867d"/></marker></defs>
 ${rows.map(([title,detail],i)=>`<g transform="translate(122 ${10+i*83})">
 <rect width="300" height="64" rx="11" fill="${i===3?'#145b55':'#eff7f4'}" stroke="#bddbd3"/>
 <g fill="${i===3?'#fff':'#164e48'}"><text x="18" y="38" font-size="18" font-weight="600">0${i+1}</text>
 <text x="58" y="26" font-size="18" font-weight="650">${title}</text><text x="58" y="49" font-size="14">${detail}</text></g>
 ${i<5?arrow('M150 64v18'):''}</g>`).join('')}
 ${arrow('M122 372H35V289H121')}${arrow('M122 270H89V246H165V258')}
 <g fill="#265e59" font-size="14"><text x="42" y="336">发现问题</text><text x="6" y="241">按批注修改</text></g>
 <rect x="476" y="159" width="150" height="115" rx="10" fill="#faf4e6" stroke="#ddcc9c"/>
 <g fill="#6e5324" text-anchor="middle"><text x="551" y="190" font-size="16" font-weight="600">中英文术语表</text><text x="551" y="219" font-size="14">随写作收集候选</text><text x="551" y="243" font-size="14">按语境统一译名</text></g>
 ${arrow('M422 125H551V158',true)}${arrow('M422 208H475',true)}${arrow('M422 290H551V275',true)}${arrow('M551 274V457H423',true)}
 ${arrow('M272 489V530',true)}${arrow('M422 372H448V509H357V530',true)}
 <rect x="122" y="531" width="300" height="65" rx="10" fill="#f4f4f8" stroke="#c8cbd7"/>
 <text x="272" y="557" font-size="17" fill="#373b51" text-anchor="middle" font-weight="600">批注学习与规则升级</text>
 <text x="272" y="582" font-size="14" text-anchor="middle" fill="#525770">论文完成后，由用户主动触发</text></svg></section>`;
}
function studioPage(paper,tab){
 const data=PaperStudio.data(state),node=bpNode();
 const field=(k,hint='',rows=3)=>`<label class="st-field">${PaperStudio.labels[k]}<textarea maxlength="200000" rows="${rows}" data-studio-field="${k}" placeholder="${esc(hint)}">${esc(data[k]||'')}</textarea></label>`;
 if(tab==='materials'){
  const counts=new Map();for(const r of matRows())counts.set(r.type,(counts.get(r.type)||0)+1);
  paper.querySelector('.st-report')?.remove();
  paper.insertAdjacentHTML('afterbegin',`<details class="card st-report"><summary>全文材料简报 · ${esc([...counts].map(([t,n])=>t+' '+n).join(' / ')||'材料待整理')}</summary>
  <p>AI 整理后由你验收。核对原始数据、实验记录、图像、视频、文献、计算脚本、旧稿和导师意见。</p>${field('report','有什么材料？可以分析什么？哪些数据缺失、冲突或需要确认？',6)}</details>`);
 }
 if(tab==='draft'){
  $('.pagehead h1').textContent='全文论证草稿';
  $('.pagehead small')?.replaceChildren('按研究问题组织，切换章节仍使用同一份草稿。');
  paper.innerHTML=`<h2>全文论证草稿</h2><p>从数据出发，串联现象、解释和证据。把图表设计与对应的结论写在一起。</p>
  ${field('research','按研究问题自由记录。可写标题、分析、材料编号、图表安排和待讨论的问题。',18)}
  <small>离开输入框时保存。旧章节的解释单元和三处分区可以在写作方案中查阅。</small>
  ${data.report?'<details class="card"><summary>材料简报</summary><div class="st-text">'+esc(data.report)+'</div></details>':''}`;
 }
 if(tab==='plan'){
  paper.querySelector('h2').insertAdjacentHTML('afterend',`<details class="card"><summary>全文写作方案</summary>
  ${field('objective','读者最终要建立什么认识？')}${field('question')}${field('thread')}
  ${field('intro','从现实需求追到文献缺口，再从已有实验和结果倒推可回答的问题。两者在哪一点汇合？',5)}
  ${field('mapping','每行对应一个问题，检查前文承诺与后文证据。',5)}${field('scope')}${field('figures')}
  <small>各章节分别填写本章目标、段落设计和前后衔接。</small></details>
  <details class="card"><summary>本章论证与解释单元 · 保留原记录</summary><div data-legacy-body></div></details>
  <div data-st-zones></div><h3>本章方案 · ${esc(node.part||node.title)}</h3>`);
  adRenderContent(paper.querySelector('[data-legacy-body]'));mountArgumentZones(paper.querySelector('[data-st-zones]'));
 }
 for(const el of paper.querySelectorAll('[data-studio-field]')){
  el.onchange=()=>{if(!el.isConnected)return;PaperStudio.patch(state,{[el.dataset.studioField]:el.value});save('更新'+PaperStudio.labels[el.dataset.studioField]);};
 }
 if(tab==='content'&&state.latestAIEdit)paper.querySelector('h2').insertAdjacentHTML('afterend',btn('查看最近一次 AI 改文 · 第 '+state.latestAIEdit.revision+' 版','studio-edits'));
}
async function studioEdits(){
 const d=$('#modal'),r=state.latestAIEdit,id=currentId();
 d.innerHTML='<h2>最近一次 AI 改文</h2>'+(r?`<p>第 ${r.revision} 版 · ${esc(new Date(r.at).toLocaleString())}　正文红字为新增或改写部分。下方保留 AI 修改当时的前后文。</p>`:'<p>尚无可核对来源的 AI 改文。下一次 AI 保存正文时会自动记录。</p>')+'<div data-edit-list></div>'+btn('关闭','close');
 const list=d.querySelector('[data-edit-list]');d.showModal();if(!r)return;
 list.textContent='正在读取对应版本…';
 const load=rev=>api('/api/version-history?'+new URLSearchParams({project:id,revision:rev,from:rev}));
 let before,after;
 try{[before,after]=await Promise.all([load(r.revision-1),load(r.revision)])}catch{}
 if(!list.isConnected||currentId()!==id)return;
 const text=(view,node,section)=>{
  if(node==='@input')return view.paragraphs.find(p=>p.id===section)?.text||'';
  if(node==='@references')return FullManuscript.references(view.state)||'';
  const raw=FullManuscript.entries(view.state).find(c=>c.nodeId===node)?.rows.find(row=>row.sectionId===section)?.text||'';
  return raw;
 };
 list.innerHTML=r.summary.map(x=>{
  const [node,section]=JSON.parse(x.id);
  let detail='<p>未取得完整版本，请在版本历史中核对。</p>';
  if(before&&after){
   const old=text(before,node,section).split(/\r?\n/),now=text(after,node,section).split(/\r?\n/);
   let from=0,end=0;
   while(from<old.length&&from<now.length&&old[from]===now[from])from++;
   while(end<old.length-from&&end<now.length-from&&old.at(-1-end)===now.at(-1-end))end++;
   const left=old.slice(from,old.length-end).join('\n').trim(),right=now.slice(from,now.length-end).join('\n').trim();
   detail='<div class="st-duo"><section><b>修改前</b><div class="st-text">'+esc(left||'（新增）')+'</div></section><section><b>AI 修改后</b><div class="st-text">'+esc(right||'（整段删除）')+'</div></section></div>';
  }
  return '<article class="card"><strong>'+esc(x.title)+'</strong><p>'+(x.formatOnly?'格式变化':x.coarse?'大幅改写，逐字定位不确定':'新增 '+x.added+' 字 · 删除 '+x.deleted+' 字')+'</p>'+detail+
   (state.blueprint.nodes.some(n=>n.id===node)?btn('查看本章','studio-jump','data-node="'+esc(node)+'"'):'')+'</article>';
 }).join('');
}
function studioLanguage(){
 const d=$('#modal'),id=currentId(),book=PaperStudio.data(state),draft=structuredClone(book);
 const source=FullManuscript.entries(state).flatMap(c=>c.rows),words=PaperStudio.candidates(state);
 const panes=['中英文术语','写作表达','翻译对照'];
 const glossary=draft.glossary||=[],phrases=draft.phrases||=[],translations=draft.translations||[];
 d.innerHTML='<section class="st-lang"><header><h2>术语与翻译</h2><button data-st-close>关闭</button></header><nav>'+
 panes.map((p,i)=>'<button data-st-tab="'+i+'">'+p+'</button>').join('')+'</nav><div data-st-panel></div><footer><button class="primary" data-st-save>保存修改</button><span role="status"></span></footer></section>';
 const host=d.querySelector('[data-st-panel]'),status=d.querySelector('[role=status]');
 let tab=0,dirty=false,shared=[];
 const endpoint='/api/paper-expressions?project='+encodeURIComponent(id);
 async function share(op,item){
  if(id!==currentId())return;
  try{
   const {section,task,text}=item;
   shared=await api(endpoint,{op,item:{section,task,text}});
   if(d.open&&tab===1)draw(tab);
  }catch(err){toast(err.message)}
 }

 const change=()=>{dirty=true;status.textContent='修改尚未保存'};
 const field=(obj,k,label,rows=1)=>{
  const el=document.createElement(rows===1?'input':'textarea');
  if(rows>1)el.rows=rows;
  el.placeholder=label;el.setAttribute('aria-label',label);el.value=obj[k]||'';el.maxLength=rows>4?300000:1000;
  el.oninput=()=>{obj[k]=el.value;change()};return el;
 };
 function draw(i){
  tab=i;host.replaceChildren();d.querySelectorAll('[data-st-tab]').forEach((b,j)=>b.classList.toggle('primary',j===i));
  function action(place,label,fn){const b=document.createElement('button');b.textContent=label;b.onclick=fn;place.append(b);return b}
  function editor(list,fields){
   const el=document.createElement('div');host.append(el);
   function row(x,first=false){
    const r=document.createElement('div');r.className='st-row';
    for(const [k,label,size] of fields)r.append(field(x,k,label,size));
    if(list===phrases){
     r.classList.add('st-phrase');
     action(r,'存入本机共用库',()=>share('add',x));
    }
    action(r,'移除',()=>{list.splice(list.indexOf(x),1);change();draw(tab)});
    if(first){el.prepend(r);r.querySelector('input')?.focus()}else el.append(r);
   }
   list.forEach(x=>row(x));
   return (x)=>{list.unshift(x);row(x,true);change()};
  }
  if(i===0){
   host.innerHTML='<p>中文名称、英文译名、缩写和使用场合由你确认。候选随保存的正文、图表题注和表格更新，未经选择不会替换原文。</p><div class="st-actions"></div>';
   const add=editor(glossary,[['zh','中文名称'],['en','英文译名'],['abbr','缩写'],['note','含义或使用场合']]);
   const list=document.createElement('div'),bar=host.querySelector('.st-actions');
   action(bar,'手动增加',()=>add({zh:'',en:'',abbr:'',note:''}));
   action(bar,'原术语表与同义词分析',()=>{if(dirty)return toast('请先保存本次修改');d.close();TermEditor.open()});
   const search=document.createElement('input');search.placeholder='搜索候选词';search.type='search';
   host.append(search,list);
   const update=()=>{
    list.replaceChildren();
    const rows=words.filter(x=>x.term.includes(search.value.trim())&&!glossary.some(g=>g.zh===x.term));
    list.insertAdjacentHTML('beforeend','<p>待选 '+rows.length+' 条 · 最多显示前 80 条，可搜索全部候选</p>');
    for(const x of rows.slice(0,80)){
     const line=document.createElement('div');line.className='st-word';
     line.innerHTML='<div><b>'+esc(x.term)+'</b>　'+x.count+' 次 · '+esc(x.source)+'<small>'+esc(x.sections.join('、'))+'　'+esc(x.example)+'</small></div>';
     action(line,'选用',()=>{add({zh:x.term,en:'',abbr:'',note:''});update()});list.append(line);
    }
   };
   search.oninput=update;update();
  }else if(i===1){
   host.innerHTML='<p>按章节、表达用途和具体写法积累。写作时优先提供本项目的表达，供 AI 按段落任务选用。</p><div class="st-actions"></div>';
   const add=editor(phrases,[['section','章节或全文'],['task','表达用途'],['text','写法',3],['source','来源']]);
   action(host.querySelector('.st-actions'),'增加表达',()=>add({section:'引言',task:'',text:'',source:''}));
   host.insertAdjacentHTML('beforeend','<h3>参考表达</h3><p>按原写作资料整理的示例，方括号中的内容由实际研究决定。</p>');
   for(const x of [...shared,...PaperStudio.examples]){
    const r=document.createElement('div');r.className='st-word';
    r.innerHTML='<div><b>'+esc(x.section+' · '+x.task)+'</b><p>'+esc(x.text)+'</p><small>'+esc(x.source)+'</small></div>';
    if(shared.includes(x))action(r,'停用共用',()=>share('remove',x));
    action(r,'另存为项目表达',()=>add({...x}));host.append(r);
   }
  }else{
   host.innerHTML='<p>保留原文，译文独立保存。对照数字、引用、缩写和已定译名，另行复核比较方向、因果、时态及推断强度。</p>';
   if(!source.length)host.insertAdjacentHTML('beforeend','<p>保存正文后可按节翻译。</p>');
   source.forEach(r=>{
    const version=ResultsWorkspace.token(r.text);
    const found=translations.find(t=>t.nodeId===r.nodeId&&t.sectionId===r.sectionId);
    const pair=found||{nodeId:r.nodeId,sectionId:r.sectionId,version,text:''};
    const el=document.createElement('details');el.className='card';
    el.innerHTML='<summary>'+esc(r.title||r.nodeId)+' · '+(!found?'待翻译':found.version!==version?'原文已变，待复核':'已存译文')+'</summary><div class="st-duo"><div class="st-text">'+esc(r.text)+'</div></div><p></p>';
    const box=field(pair,'text','本节译文',15);
    el.querySelector('.st-duo').append(box);host.append(el);
    const check=()=>{
     const nums=s=>(s.match(/\d+(?:\.\d+)?/g)||[]).sort().join('|');
     const warnings=glossary.filter(g=>g.en&&r.text.includes(g.zh)&&!pair.text.toLowerCase().includes(g.en.toLowerCase())).map(g=>g.zh+' → '+g.en);
     if(nums(r.text)!==nums(pair.text))warnings.push('数字或引用编号不同');
     el.querySelector('p').textContent=pair.text?(warnings.length?'请核对　'+warnings.join('、'):'未发现数字与已定译名的明显遗漏'):'';
    };
    box.addEventListener('input',()=>{if(!translations.includes(pair))translations.push(pair);check()});check();
    if(found&&found.version!==version)action(el,'已对照当前原文',e=>{pair.version=version;change();e.currentTarget.disabled=true});
   });
  }
 }
 d.querySelectorAll('[data-st-tab]').forEach((b,i)=>b.onclick=()=>draw(i));
 d.querySelector('[data-st-save]').onclick=()=>{
  if(id!==currentId())return d.close();
  try{
   PaperStudio.patch(state,{glossary,phrases,translations:translations.filter(t=>t.text.trim())});
   save('更新术语、表达和译文');dirty=false;status.textContent='已提交保存';draw(tab);
  }catch(e){status.textContent=e.message}
 };
 const cancel=e=>{if(dirty&&!confirm('放弃尚未保存的修改？')){e.preventDefault();return}d.close()};
 d.querySelector('[data-st-close]').onclick=cancel;
 d.addEventListener('cancel',cancel);d.addEventListener('close',()=>d.removeEventListener('cancel',cancel),{once:true});
 draw(0);d.showModal();
 const own=d.querySelector('.st-lang');
 api(endpoint).then(rows=>{if(own.isConnected&&Array.isArray(rows)){shared=rows;if(tab===1&&!dirty)draw(1)}}).catch(()=>{if(own.isConnected)status.textContent='共用库暂不可用，项目表达仍可编辑'});
}
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-action]');if(!button)return;
 const a=button.dataset.action;
 if(!a.startsWith('studio-')||TemplateFeatures.family(state)!=='paper')return;
 if(a==='studio-language')studioLanguage();
 if(a==='studio-edits')studioEdits();
 if(a==='studio-jump'){
  $('#modal').close();pw.fullPreview=false;pw.chapterView='content';pw.view='manuscript';pwSave();
  document.querySelector('[data-action="wl-chapter"][data-node="'+CSS.escape(button.dataset.node)+'"]')?.click();
 }
});
