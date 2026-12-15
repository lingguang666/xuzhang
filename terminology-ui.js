// Open on demand; the project stores only decisions, never a second copy of the text.
const TermEditor = (() => {
  let view, selectionDraft, selectionMenu;
  const h = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const kinds={body:'正文',heading:'标题',caption:'图表题注',table:'表格'};
  const button=(action,label,attrs='')=>'<button type="button" data-term-action="'+action+'" '+attrs+'>'+h(label)+'</button>';
  const labelAttr = name=>'data-term="'+h(name)+'"';
  const draggable = name=>labelAttr(name)+' draggable="true"';
  const book=()=>Terminology.glossary(state);
  const owner=name=>book().groups.find(g=>g.terms.includes(name));
  function refresh(){
    view.rows=Terminology.blocks(state);
    view.sourceVersion=TermAnalysis.version(view.rows);
    view.stale=!!book().analysis&&book().analysis.sourceVersion!==view.sourceVersion;
    view.byBlock=new Map(view.rows.map(r=>[r.blockId,r]));
    view.catalog=Terminology.catalog(view.rows,book());
    view.pairs=Terminology.suggestions(view.rows,view.catalog,book());
    view.findings=Terminology.findings(view.rows,book(),view.catalog);
    view.snapshot=JSON.stringify(book());
    render();
  }
  function close(){if(view)view.dialog.close();}
  async function open(term=''){
    if(!fmActive()||!fmFlush())return;
    if(view)close();
    const dialog=document.createElement('dialog');
    dialog.className='term-dialog';dialog.setAttribute('aria-label','项目术语表');
    document.body.append(dialog);
    view={dialog,project:currentId(),tab:'all',active:term,query:'',chapter:'',sort:'order',limit:45,hitLimit:40,undo:[],chosen:new Set()};
    hideSelectionMenu();
    dialog.addEventListener('close',()=>{dialog.remove();if(view?.dialog===dialog)view=null;},{once:true});
    dialog.showModal();
    refresh();
    if(term && !book().manual.includes(term))change(b=>b.manual.push(term),'从原文加入术语表');
  }
  function change(edit,message){
    if(view.busy)return;
    if(view.project!==currentId()||JSON.stringify(book())!==view.snapshot||TermAnalysis.version(Terminology.blocks(state))!==view.sourceVersion){close();toast('成稿或术语表已更新，请重新打开');return;}
    const before=structuredClone(book()),next=structuredClone(before);edit(next);
    if(JSON.stringify(before)===JSON.stringify(next))return;
    view.undo.push(before);state.terminology=next;save(message);view.chosen.clear();refresh();finalReviewSync();
  }
  async function copyInstruction(v){
    const prompt='请分析序章项目“'+(state.project?.name||v.project)+'”（'+v.project+'）的术语。用 read_terminology_source 按页读完当前成稿，按所指识别完整名词、区分组成与同义，为各个叫法保留原句和判断理由。用 save_terminology_analysis 保存到该项目的术语表，供我确认。';
    try{await navigator.clipboard.writeText(prompt);toast('已复制，可粘贴到连接工作站的 AI 对话');}
    catch{v.prompt=prompt;render();const input=v.dialog.querySelector('[data-term-prompt]');input.focus();input.select();}
  }
  async function runAnalysis(v){
    if(v.busy||currentId()!==v.project)return;
    v.busy=true;v.feedback='正在阅读当前成稿…';render();
    try{
      await flushSaves();
      if(syncBusy||syncError||pending[v.project]||!syncReady)throw Error('请等待当前修改保存后再分析');
      const rev=versions[v.project];
      const result=await api('/api/terminology-analysis',{projectId:v.project,baseRevision:rev,expectedVersion:v.sourceVersion,requestId:crypto.randomUUID(),force:true});
      if(currentId()!==v.project||versions[v.project]!==rev||pending[v.project]||view!==v){toast('分析已保存，请更新项目查看最新术语表');return;}
      state.terminology={...book(),analysis:result.analysis};versions[v.project]=result.revision;
      cacheProject();rememberRecoveryBase(v.project,result.revision,state);syncStatus();
      v.undo=[];v.feedback='分析已保存';refresh();finalReviewSync();
    }catch(e){v.feedback=e.message;}
    finally{v.busy=false;if(view===v)render();}
  }
  function focus(name,group){
    view.active=name;view.group=group||owner(name)?.id;view.showGroup=!!group;view.hitLimit=40;view.chosen.clear();render();
  }
  function move(term,target){
    if(!term||!target||term===target)return;
    change(b=>{
      let to=b.groups.find(g=>g.terms.includes(target));
      if(to?.terms.includes(term))return;
      const from=b.groups.find(g=>g.terms.includes(term));
      if(from){
        from.terms=from.terms.filter(t=>t!==term);
        if(from.preferred===term)from.preferred=from.terms[0];
        delete from.allowed[term];
        if(!from.terms.length){
          b.groups=b.groups.filter(g=>g!==from);
          b.exceptions=b.exceptions.filter(e=>e.groupId!==from.id);
        }
      }
      if(!to){to={id:crypto.randomUUID(),preferred:target,terms:[target],meaning:'',allowed:{}};b.groups.push(to);}
      to.terms.push(term);TermAnalysis.confirmNames(b,[target,term]);view.active=term;view.group=to.id;view.showGroup=true;
    },'术语归组');
  }
  function render(){
    const v=view,b=book(),g=b.groups.find(x=>x.id===v.group)||owner(v.active);
    const scopes=g&&Object.hasOwn(g.allowed,v.active)?g.allowed[v.active]:[];
    const options=Object.entries(kinds).map(([k,label])=>'<label><input type="checkbox" data-allow="'+k+'" '+(scopes.includes(k)?'checked':'')+'> '+label+'</label>').join(' ');
    const chapters=new Map(v.rows.map(r=>[r.nodeId,r.title.split(' · ')[0]]));
    const named=new Set([...(b.confirmed||[]).map(n=>n.name),...b.groups.flatMap(g=>g.terms)]);
    const available=new Map(v.catalog),manual=new Set(b.manual);
    for(const name of named)if(!available.has(name))available.set(name,{name,count:0,chapters:new Set()});
    let entries=[...available.values()].filter(e=>(!v.stale||named.has(e.name)||manual.has(e.name))&&(!v.chapter||e.chapters.has(v.chapter))&&e.name.includes(v.query));
    if(v.sort==='count')entries.sort((a,b)=>b.count-a.count);
    const pendingNames=entries.filter(e=>!named.has(e.name)),confirmedNames=entries.filter(e=>named.has(e.name));
    const pairs=v.pairs.filter(c=>c.names.some(n=>n.name.includes(v.query))&&(!v.chapter||c.names.some(n=>v.catalog.get(n.name)?.chapters.has(v.chapter))));
    v.filteredNames=pendingNames.map(e=>e.name);v.filteredPairs=pairs;
    v.proofs=[];
    function evidence(c){
      return '<details class="term-evidence"><summary>查看原句</summary>'+c.names.map(n=>n.evidence.map(e=>{
        const row=v.byBlock.get(e.blockId);if(!row)return '';
        const hit=v.catalog.get(n.name)?.locations.find(([r,i])=>r===row&&TermAnalysis.cited(row.text,i,n.name,[e.quote]));
        const attrs=hit?'data-proof="'+(v.proofs.push({...row,start:row.start+hit[1],end:row.start+hit[1]+n.name.length,quote:n.name})-1)+'"':'disabled';
        return '<p><strong>'+h(n.name)+'</strong> · '+h(row.title)+(n.scope==='quoted'?' · 限此语境':'')+'<br>“'+h(e.quote)+'” '+button('proof','定位',attrs)+'</p>';
      }).join('')).join('')+'</details>';
    }
    const termButton=t=>button('term',t,draggable(t)+' aria-pressed="'+(v.active===t&&!v.showGroup)+'"');
    const visible=v.tab==='pending'?pendingNames:v.tab==='confirmed'?confirmedNames:entries;
    const items=v.tab==='pairs'?pairs.slice(0,v.limit).map((c,i)=>{
      const ok=TermAnalysis.approvable(b,c),attrs='data-pair="'+i+'"';
      return '<div class="term-row term-proposal"><strong>'+h(c.names.map(n=>n.name).join(' / '))+'</strong><p>'+h(c.meaning)+'</p><p>'+h(c.reason)+'</p>'+evidence(c)+button('approve','确认同义',attrs+(ok?'':' disabled'))+' '+button('dismiss','保留不同叫法',attrs)+(!ok?'<small>已分属不同确认组，可手动调整</small>':'')+'</div>';
    }).join(''):visible.slice(0,v.limit).map(e=>'<div class="term-row">'+termButton(e.name)+' '+(named.has(e.name)?'<span class="term-status is-confirmed">已确认</span>':'<span class="term-status">待确认</span> '+button('confirm','确认名词','data-name="'+h(e.name)+'"'))+'<small>'+e.count+' 处'+(e.count?' · '+h([...e.chapters].map(id=>chapters.get(id)).join('、')):'')+'</small></div>').join('');
    const total=v.tab==='pairs'?pairs.length:visible.length;
    const bulk=v.tab==='pairs'?button('approve-all','一键确认同义建议（'+pairs.filter(c=>TermAnalysis.approvable(b,c)).length+'）',pairs.some(c=>TermAnalysis.approvable(b,c))?'':'disabled'):
      v.tab!=='confirmed'&&pendingNames.length?button('confirm-all','一键确认当前名词（'+pendingNames.length+'）'):'';
    let hits=[];
    const grouped=v.showGroup&&g;
    const terms=grouped?[...new Set([...g.terms,...b.exceptions.filter(e=>e.groupId===g.id).map(e=>e.term)])]:v.active?[v.active]:[];
    const exceptions=new Map(b.exceptions.map(e=>[e.anchor,e]));
    for(const t of terms)for(const x of Terminology.occurrences(v.rows,t,v.catalog)){
      if(!grouped||(exceptions.get(x.anchor)?.groupId||owner(t)?.id)===g.id)hits.push(x);
    }
    if(v.chapter)hits=hits.filter(x=>x.nodeId===v.chapter);
    v.hits=hits;
    const matches=v.active?v.findings.filter(x=>terms.includes(x.quote)):[];
    const byLocation=new Map(matches.map(m=>[hitId(m),m]));
    const hitHtml=hits.slice(0,v.hitLimit).map((x,i)=>{
      const rule=byLocation.get(hitId(x)),key=hitId(x),exception=exceptions.get(x.anchor);
      return '<article>'+button('jump',x.title+' · '+kinds[x.kind], 'data-hit="'+i+'"')+'<p>'+h(x.before)+'<mark>'+h(x.quote)+'</mark>'+h(x.after)+'</p>'+
        (rule&&x.field==='draft'?'<label><input type="checkbox" data-replace="'+i+'" '+(v.chosen.has(key)?'checked':'')+'> 改为 '+h(rule.preferred)+'</label> ':'')+
        '<select aria-label="本处所指" data-exception="'+i+'"><option value="">按默认归组</option><option value="allow" '+(exception?.allow?'selected':'')+'>本处保留原称</option>'+
        b.groups.map(gr=>'<option value="'+h(gr.id)+'" '+(exception?.groupId===gr.id?'selected':'')+'>本处指 '+h(gr.preferred)+'</option>').join('')+'</select></article>';
    }).join('');
    const filterOptions=[...chapters].map(([id,t])=>'<option value="'+h(id)+'" '+(v.chapter===id?'selected':'')+'>'+h(t)+'</option>').join('');
    const concept=!v.stale&&b.analysis?.concepts.find(c=>c.names.some(n=>n.name===v.active));
    const status=v.stale?'成稿已更新，请重新分析当前名词。':b.analysis?'已分析当前成稿':'等待 AI 阅读成稿';
    const emptyText=v.tab==='pending'&&confirmedNames.length?'当前筛选范围的名词均已确认。':v.tab==='pairs'?'当前筛选范围没有待确认的同义建议。':v.tab==='confirmed'?'当前筛选范围还没有已确认的名词。':'暂无匹配的名词。';
    v.dialog.innerHTML='<header><h2>项目术语表</h2>'+button('undo','撤销上一步',v.undo.length&&!v.busy?'':'disabled')+button('close','关闭')+'</header>'+
      '<div class="term-analysis-controls"><span>'+status+'</span> '+button('copy','复制对话分析指令')+' <details><summary>直接用 OpenAI 分析</summary><p>将当前成稿发送至已配置的 OpenAI API，按该账户计费。</p>'+button('analyze','开始分析',v.busy?'disabled':'')+'</details><span role="status">'+h(v.feedback||'')+'</span></div>'+
      (v.prompt?'<textarea data-term-prompt readonly aria-label="对话分析指令">'+h(v.prompt)+'</textarea>':'')+
      '<div class="term-filters"><input type="search" data-term-query aria-label="搜索原文名词" placeholder="搜索原文名词" value="'+h(v.query)+'">'+button('manual','收录搜索词',v.query.trim()?'':'disabled')+
      '<select data-term-chapter aria-label="章节"><option value="">全部章节</option>'+filterOptions+'</select>'+
      '<select data-term-sort aria-label="排序"><option value="order">按出现顺序</option><option value="count" '+(v.sort==='count'?'selected':'')+'>按次数</option></select></div>'+
      '<div class="term-columns"><section><h3>文中名词</h3><nav>'+[['all','全部',entries.length],['pending','待确认',pendingNames.length],['confirmed','已确认',confirmedNames.length],['pairs','AI 同义建议',pairs.length]].map(([k,t,n])=>button('tab',t+' '+n,'data-tab="'+k+'" aria-pressed="'+(v.tab===k)+'"')).join('')+'</nav>'+bulk+'<div>'+(items||emptyText)+'</div>'+(total>v.limit?button('more','显示更多'):'')+'</section>'+
      '<section><h3>已归组术语</h3><p>将叫法拖到另一叫法或已有组上。也可先选中叫法，再点「加入」。</p>'+
      b.groups.map(gr=>'<div class="term-group" '+labelAttr(gr.preferred)+'>'+button('group',gr.preferred,labelAttr(gr.preferred))+' '+button('join','加入','data-dest="'+h(gr.preferred)+'" '+(!v.active||gr.terms.includes(v.active)?'disabled':''))+'<div>'+gr.terms.map(termButton).join(' ')+'</div></div>').join('')+
      (v.active&&!owner(v.active)?button('create','以“'+v.active+'”建组'):'')+
      (g?'<h4>正文用名</h4><select data-pref aria-label="正文用名">'+g.terms.map(t=>'<option '+(t===g.preferred?'selected':'')+'>'+h(t)+'</option>').join('')+'</select><label>对象或统计口径<input data-meaning value="'+h(g.meaning)+'"></label>'+
        (g.terms.includes(v.active)?'<p>「'+h(v.active)+'」可保留在</p>'+options+'<p>'+button('detach','将此叫法移出组')+'</p>':''):'')+'</section>'+
      '<section><h3>原文位置'+(terms.length?' · '+h(terms.join(' / ')):'')+'</h3>'+(concept?'<p>'+h(concept.meaning)+'</p>'+evidence(concept):'')+(hits.length?'<small>'+hits.length+' 处</small>':'<p>选中叫法或分组即可查看原句。</p>')+
      '<div>'+hitHtml+'</div>'+(hits.length>v.hitLimit?button('hits','更多原句'):'')+
      '<footer>'+button('apply','修改所选（'+v.chosen.size+'）',v.chosen.size?'':'disabled')+'</footer></section></div>';
  }
  const hitId=h=>JSON.stringify([h.nodeId,h.sectionId,h.field,h.start,h.quote]);
  function jump(x){
    const chapter=document.getElementById('fm-'+x.nodeId);
    const host=x.field==='draft'?[...document.querySelectorAll('.fm-paper [data-manuscript-preview]')].find(el=>el.dataset.manuscriptNode===x.nodeId&&(el.dataset.resultsSection||'')===x.sectionId):
      x.field==='title'?document.querySelector('.fm-paper > h1'):x.field==='chapter'?chapter?.querySelector('h2'):
      [...(chapter?.querySelectorAll('.fm-section')||[])].find(s=>s.querySelector('[data-manuscript-preview]')?.dataset.resultsSection===x.sectionId)?.querySelector('h3');
    const range=host&&pnRange(host,x.start,x.end);
    if(!range||range.toString()!==x.quote){toast('原文位置已变化，请重新打开术语表');return;}
    close();const sel=getSelection();sel.removeAllRanges();sel.addRange(range);
    range.startContainer.parentElement.scrollIntoView({block:'center'});
  }
  function apply(){
    if(currentId()!==view.project){close();toast('当前项目已切换');return;}
    const rows=Terminology.blocks(state),bookNow=book();
    if(JSON.stringify(rows)!==JSON.stringify(view.rows)||JSON.stringify(bookNow)!==view.snapshot){view.chosen.clear();refresh();toast('原文或用名已变化，请重选');return;}
    const jobs=new Map();
    for(const m of Terminology.findings(rows,bookNow)){
      if(!view.chosen.has(hitId(m))||m.field!=='draft')continue;
      const key=JSON.stringify([m.nodeId,m.sectionId]);
      if(!jobs.has(key))jobs.set(key,{row:FullManuscript.find(state,m.nodeId,m.sectionId),hits:[]});
      jobs.get(key).hits.push(m);
    }
    try{
      for(const job of jobs.values())job.next=Terminology.replacement(job.row.text,job.hits);
      const marks={};
      for(const {row,next} of jobs.values()){
        FullManuscript.revise(state,row.nodeId,row.sectionId,row.text,next);
        Object.assign(marks,state.latestManuscriptMarks);
      }
      if(jobs.size){if(TemplateFeatures.family(state)!=='paper')state.latestManuscriptMarks=marks;save('按术语约定修改所选原文');}
      close();renderContent();
    }catch(err){toast(err.message);}
  }
  document.addEventListener('dragstart',e=>{const el=e.target.closest('.term-dialog [draggable]');if(el)e.dataTransfer.setData('text/plain',el.dataset.term);});
  document.addEventListener('dragover',e=>{if(e.target.closest('.term-dialog [data-term]'))e.preventDefault();});
  document.addEventListener('drop',e=>{
    const el=e.target.closest('.term-dialog [data-term]');if(!el)return;e.preventDefault();
    const term=e.dataTransfer.getData('text/plain');if(view.catalog.has(term)||owner(term))move(term,el.dataset.term);
  });
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-open-terms]')){open();return;}
    if(e.target.closest('[data-add-selection-term],[data-annotate-selection]')){
      const draft=selectionDraft;
      hideSelectionMenu();
      if(!draft||!fmActive())return;
      if(e.target.closest('[data-annotate-selection]'))pwReaderOpenSelection(draft);
      else if(pwReaderMatchesSnapshot(draft))open(draft.quote);
      else toast('原文位置已变化，请重新划选');
      return;
    }
    const el=e.target.closest('.term-dialog [data-term-action]');if(!el||!view)return;
    const a=el.dataset.termAction,v=view,t=el.dataset.term,g=book().groups.find(x=>x.id===v.group)||owner(v.active);
    if(a==='close')return close();
    if(a==='term'||a==='group')return focus(t,a==='group'?owner(t)?.id:null);
    if(a==='join')return move(v.active,el.dataset.dest);
    if(a==='copy')return copyInstruction(v);
    if(a==='analyze')return runAnalysis(v);
    if(a==='proof')return jump(v.proofs[Number(el.dataset.proof)]);
    if(a==='confirm'||a==='confirm-all')return change(b=>TermAnalysis.confirmNames(b,a==='confirm'?[el.dataset.name]:v.filteredNames),'确认名词');
    if(a==='approve'||a==='approve-all')return change(b=>{
      for(const c of a==='approve'?[v.filteredPairs[Number(el.dataset.pair)]]:v.filteredPairs)if(TermAnalysis.approvable(b,c))TermAnalysis.approve(b,c);
    },'确认同义叫法');
    if(a==='dismiss')return change(b=>{(b.dismissed||=[]).push(TermAnalysis.key(TermAnalysis.namesOf(v.filteredPairs[Number(el.dataset.pair)])));},'保留不同叫法');
    if(a==='jump')return jump(v.hits[Number(el.dataset.hit)]);
    if(a==='apply')return apply();
    if(a==='manual'){
      const term=v.query.trim();if(!term||term.length>100||!Terminology.occurrences(v.rows,term).length){toast('请填写原文中存在的叫法（最多 100 字）');return;}
      if(!book().manual.includes(term))change(b=>b.manual.push(term),'手动收录术语');focus(term);return;
    }
    if(a==='create')return change(b=>{const gr={id:crypto.randomUUID(),preferred:v.active,terms:[v.active],meaning:'',allowed:{}};b.groups.push(gr);TermAnalysis.confirmNames(b,[v.active]);v.group=gr.id;},'建立术语组');
    if(a==='detach')return change(b=>{
      const gr=b.groups.find(x=>x.id===g.id);gr.terms=gr.terms.filter(t=>t!==v.active);delete gr.allowed[v.active];
      if(gr.preferred===v.active)gr.preferred=gr.terms[0];
      if(!gr.terms.length){b.groups=b.groups.filter(x=>x!==gr);b.exceptions=b.exceptions.filter(x=>x.groupId!==gr.id);}
      v.group=null;
    },'移出术语组');
    if(a==='undo'){
      if(currentId()!==v.project||JSON.stringify(book())!==v.snapshot)return close();
      state.terminology=v.undo.pop();save('撤销术语设置');v.chosen.clear();refresh();finalReviewSync();return;
    }
    if(a==='tab'){v.tab=el.dataset.tab;v.limit=45;}
    if(a==='more')v.limit+=45;if(a==='hits')v.hitLimit+=40;
    render();
  });
  document.addEventListener('input',e=>{
    if(!e.target.matches('[data-term-query]')||!view||e.isComposing)return;
    view.query=e.target.value;view.limit=45;render();view.dialog.querySelector('[data-term-query]').focus();
  });
  document.addEventListener('change',e=>{
    const el=e.target,v=view;if(!v||!el.closest('.term-dialog'))return;
    if(el.matches('[data-term-chapter],[data-term-sort]')){
      if(el.hasAttribute('data-term-chapter')){v.chapter=el.value;v.chosen.clear();}else v.sort=el.value;
      v.limit=45;render();return;
    }
    if(el.hasAttribute('data-replace')){
      const id=hitId(v.hits[Number(el.dataset.replace)]);if(el.checked)v.chosen.add(id);else v.chosen.delete(id);
      const apply=v.dialog.querySelector('[data-term-action="apply"]');apply.disabled=!v.chosen.size;apply.textContent='修改所选（'+v.chosen.size+'）';return;
    }
    if(el.hasAttribute('data-exception')){
      const x=v.hits[Number(el.dataset.exception)];
      return change(b=>{b.exceptions=b.exceptions.filter(e=>e.anchor!==x.anchor);
        if(el.value)b.exceptions.push({term:x.quote,nodeId:x.nodeId,anchor:x.anchor,...(el.value==='allow'?{allow:true}:{groupId:el.value})});},'设置此处术语用法');
    }
    if(!el.matches('[data-pref],[data-meaning],[data-allow]'))return;
    change(b=>{const g=b.groups.find(x=>x.id===v.group)||b.groups.find(x=>x.terms.includes(v.active));
      if(el.hasAttribute('data-pref'))g.preferred=el.value;
      if(el.hasAttribute('data-meaning'))g.meaning=el.value.trim();
      if(el.hasAttribute('data-allow'))g.allowed={...g.allowed,[v.active]:[...v.dialog.querySelectorAll('[data-allow]:checked')].map(x=>x.dataset.allow)};
    },'保存术语约定');
  });
  function hideSelectionMenu(){
    selectionDraft=null;
    selectionMenu?.remove();
  }
  function positionSelectionMenu(){
    if(!selectionMenu?.isConnected)return;
    const sel=getSelection();
    if(!sel.rangeCount||sel.isCollapsed)return hideSelectionMenu();
    const r=sel.getRangeAt(0),rect=r.getBoundingClientRect();
    if(!r.commonAncestorContainer.isConnected||rect.bottom<0||rect.top>innerHeight)return hideSelectionMenu();
    const gap=4,height=selectionMenu.offsetHeight;
    const top=rect.bottom+gap+height<=innerHeight-gap?rect.bottom+gap:rect.top-gap-height;
    selectionMenu.style.left=Math.max(gap,Math.min(innerWidth-selectionMenu.offsetWidth-gap,rect.left))+'px';
    selectionMenu.style.top=Math.max(gap,Math.min(innerHeight-height-gap,top))+'px';
  }
  document.addEventListener('selectionchange',()=>{
    if(!fmActive()||pwReaderMode||document.querySelector('dialog[open]'))return hideSelectionMenu();
    const sel=getSelection(),r=sel.rangeCount&&!sel.isCollapsed&&sel.getRangeAt(0);
    const parent=r&&(r.commonAncestorContainer.nodeType===1?r.commonAncestorContainer:r.commonAncestorContainer.parentElement);
    const draft=parent?.closest?.('.fm-paper')&&pwReaderSelection(r);
    if(!draft)return hideSelectionMenu();
    selectionDraft=draft;
    if(!selectionMenu){
      selectionMenu=document.createElement('div');selectionMenu.className='fm-selection-actions';
      selectionMenu.setAttribute('role','group');selectionMenu.setAttribute('aria-label','选中文字操作');
      selectionMenu.innerHTML='<button type="button" data-add-selection-term>加入术语表</button><button type="button" class="primary" data-annotate-selection>＋ 批注</button>';
      selectionMenu.addEventListener('mousedown',e=>e.preventDefault());
    }
    selectionMenu.querySelector('[data-add-selection-term]').hidden=draft.quote.length>100;
    if(!selectionMenu.isConnected)document.body.append(selectionMenu);
    positionSelectionMenu();
  });
  document.addEventListener('mousedown',e=>{if(selectionMenu?.isConnected&&!selectionMenu.contains(e.target))hideSelectionMenu();},true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')hideSelectionMenu();});
  document.addEventListener('scroll',positionSelectionMenu,true);
  window.addEventListener('resize',positionSelectionMenu);
  return {open};
})();
