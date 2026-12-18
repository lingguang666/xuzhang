const WritingBrief=(()=>{
 const fields=['task','recognition','order','explanations','materials','preserve','numbers','transitions','feedback'];
 const node=(s,id)=>{const n=s.blueprint.nodes.find(n=>n.id===id);if(!n)throw Error('章节不存在');return n;};
 const compact=x=>typeof x==='string'?x.trim():'';
 function legacy(s,id){const n=node(s,id),w=s.paperWorkflow?.nodes?.[id]||{},plans=[];if(w.compositionWorkflow?.plan)plans.push(['章节方案',w.compositionWorkflow.plan]);for(const [k,v]of Object.entries(w.resultsSections||{}))if(v.plan)plans.push([k,v.plan]);const out=Object.fromEntries(fields.filter(k=>k!=='task').map(k=>[k,'']));const append=(k,label,t)=>{if(compact(t))out[k]+=(out[k]?'\n\n':'')+label+'\n'+t;};for(const [label,p]of plans){append('recognition',label,p.goal);append('order',label,p.order);append('transitions',label,p.transitions);append('materials',label,p.allocation);for(const b of p.blocks||[]){append('recognition',b.title||b.id||label,b.claim);append('materials',b.title||b.id||label,[...(b.figureIds||[]).map(id=>'图件：'+id),...(b.sources||[]).map(r=>'来源：'+r.key)].join('\n'));}if(p.composition)append('materials',label+' · 原有关联记录',typeof p.composition==='string'?p.composition:JSON.stringify(p.composition,null,2));}if(plans.length)out.feedback='本方案从既有编排记录迁入，原记录完整保留。旧图号、来源版本和阶段约束不自动成为当前写作规则；使用时以当前成稿、有效规则和共用材料为准。';return out;}
 function read(s,id){const n=node(s,id),w=s.paperWorkflow?.nodes?.[id]||{};return structuredClone(w.writingBrief||n.writingBrief||legacy(s,id));}
 function base(s,id){const n=node(s,id),w=s.paperWorkflow?.nodes?.[id]||{};return 'brief:'+((typeof module!=='undefined'&&module.exports)?require('./results-workspace'):ResultsWorkspace).token(JSON.stringify([w.writingBrief||null,n.writingBrief||null,w.compositionWorkflow?.plan||null,Object.fromEntries(Object.entries(w.resultsSections||{}).filter(([,r])=>r.plan).map(([k,r])=>[k,r.plan]))]));}
 const paragraphFields={purpose:'段落任务',known:'已有认识',claim:'要建立的认识',evidence:'使用依据',conclusionIds:'关联结论编号（多个用逗号分隔）',useRole:'引用用途（主要展开、共用对照、补充比较或归纳）',caseIds:'涉及工况编号（逗号分隔）',sequence:'推进过程',stop:'结束位置',next:'留给后文'};
 function paragraphs(d){
  if(!d.paragraphPlan)return [];
  const rows=JSON.parse(d.paragraphPlan);
  if(!Array.isArray(rows)||rows.length>150||rows.some(r=>!r||Array.isArray(r)||typeof r!=='object'||Object.entries(r).some(([k,v])=>!Object.hasOwn(paragraphFields,k)||typeof v!=='string')))throw Error('段落设计格式无效');
  return rows;
 }
 function lockedText(s,r){
  if(r.blockId){
   const p=s.importedDocument?.paragraphs?.find(p=>p.id===r.blockId);
   return p?(s.manuscript?.edits?.[p.id]?.text??p.text):'';
  }
  const api=typeof module!=='undefined'&&module.exports?require('./full-manuscript'):FullManuscript;
  return api.entries(s,{includeArchived:true}).find(c=>c.nodeId===r.nodeId)?.rows.find(x=>x.sectionId===r.sectionId)?.text||'';
 }
 function guard(before,after,browser){
  const prev=before?.originalLocks||[],next=after.originalLocks||[];
  if(!Array.isArray(next)||next.length>500)throw Error('保护记录无效');
  if(!browser&&JSON.stringify(prev)!==JSON.stringify(next))throw Error('请由用户在网页中管理原文保护');
  for(const item of [...prev,...next]){
   if(typeof item?.quote!=='string'||!item.quote.trim()||item.quote.length>100000)throw Error('保护原文无效');
   const text=lockedText(after,item);
   if(!text.includes(item.quote)||text.indexOf(item.quote)!==text.lastIndexOf(item.quote))throw Error('改动涉及受保护原文，请保留原句或先在成稿内容中单独解除保护');
  }
 }
 function save(s,id,d,expected,{reviewed=true}={}){
  if(base(s,id)!==expected)throw Error('方案已变化，请重读并合并');
  if(!d||typeof d!=='object'||Array.isArray(d)||!Object.keys(d).length||Object.values(d).some(v=>typeof v!=='string'||v.length>100000))throw Error('请提供待更新的方案字段，单项不超过100000字');
  const prior=read(s,id);
  for(const key of Object.keys(d))if(key!=='paragraphPlan'&&!fields.includes(key)&&!Object.hasOwn(prior,key))throw Error('未知的章节方案字段 '+key);
  // Omitted fields, including a manually edited paragraph plan, survive a
  // partial sync. Passing an explicit empty string clears just that field.
  const next={...prior,...d};
  const rows=paragraphs(next);
  if(d.paragraphPlan!==undefined){
   const conclusions=typeof module!=='undefined'&&module.exports?require('./paper-conclusions'):PaperConclusions;
   conclusions.bind(s,id,rows,reviewed);
  }
  s.paperWorkflow||={version:1,active:'argument',nodes:{},history:[]};
  s.paperWorkflow.nodes||={};s.paperWorkflow.history||=[];
  const w=s.paperWorkflow.nodes[id]||={};
  s.paperWorkflow.history.push({kind:'writing-brief',nodeId:id,at:new Date().toISOString(),before:structuredClone(w.writingBrief||null),browserLegacy:structuredClone(node(s,id).writingBrief||null)});
  w.writingBrief=structuredClone(next);return next;
 }
 function migrate(s,id){const n=node(s,id),w=s.paperWorkflow?.nodes?.[id];if(w?.writingBrief)return false;const d=read(s,id);if(!Object.values(d).some(v=>v.trim()))return false;save(s,id,d,base(s,id));return true;}
 return {paragraphFields,paragraphs,lockedText,guard,fields,read,base,save,migrate,legacy};
})();
if(typeof module!=='undefined')module.exports=WritingBrief;
