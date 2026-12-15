// Common composition contract. Research content and chapter-specific checks remain in their adapters.
const ChapterComposition=(()=>{
 const clone=x=>structuredClone(x),token=x=>(typeof module!=='undefined'&&module.exports?require('./results-workspace'):ResultsWorkspace).token(JSON.stringify(x));
 const node=(s,n)=>s.paperWorkflow?.nodes?.[n.id]||{};
 const isResults=(s,n)=>!!node(s,n).resultsConfig;
 const empty=()=>({goal:'',order:'',transitions:'',allocation:'',blocks:[]});
 function catalog(s,n){
  const raw=n.logic||node(s,n).argumentDraft||'',sources=[];
  function walk(v,key){if(typeof v==='string'&&v.trim())sources.push({key,text:v,version:token(v)});else if(Array.isArray(v))v.forEach((x,i)=>walk(x,key+'.'+i));else if(v&&typeof v==='object')for(const [k,x]of Object.entries(v))if(!/history|candidate|snapshot/i.test(k))walk(x,key+'.'+k)}
  let parsed;try{const at=raw.indexOf('{');if(at>=0)parsed=JSON.parse(raw.slice(at));}catch{}
  if(parsed)walk(parsed,'argument');else raw.split(/\n\s*\n/).filter(x=>x.trim()).forEach((x,i)=>walk(x,'argument.'+i));
  for(const k of ['question','claim','evidence'])walk(n[k],k);
   if(node(s,n).materialAnalysis?.length){
    const analysis=typeof module!=='undefined'&&module.exports?require('./material-analysis'):MaterialAnalysis;
    if(analysis.active(s))for(const item of analysis.entries(s,n.id)){
     sources.push({key:'analysis.'+item.id,text:analysis.sourceText(item),version:analysis.version(item)});
    }
   }
  return sources;
 }
 function read(s,n){return clone(node(s,n).compositionWorkflow||{version:1,plan:empty(),confirmations:{},sections:{}})}
 function signature(s,n,plan,scope='chapter'){
  const blocks=scope==='chapter'?plan.blocks:plan.blocks.filter(x=>x.sectionId===scope),keys=new Set(blocks.flatMap(x=>x.sources.map(r=>r.key)));
  return token([scope==='chapter'?[plan.goal,plan.order,plan.transitions,plan.allocation]:[plan.goal],blocks,catalog(s,n).filter(x=>keys.has(x.key))]);
 }
 function base(s,n){return token([read(s,n),catalog(s,n)])}
 function validate(p){if(!p||!Array.isArray(p.blocks)||!p.blocks.length||p.blocks.length>150)throw Error('请先整理具体小节方案');for(const k of ['goal','order','transitions','allocation'])if(typeof p[k]!=='string'||!p[k].trim())throw Error('方案缺少：'+k);const ids=new Set();for(const b of p.blocks){if(!b.id||ids.has(b.id)||!b.sectionId||!b.claim?.trim()||!Array.isArray(b.sources)||!b.sources.length||!Array.isArray(b.figureIds)||typeof b.conditions!=='string'||typeof b.counterEvidence!=='string'||(!b.figureIds.length&&!b.noFiguresReason?.trim()))throw Error('方案任务需有唯一编号、小节、具体认识、来源、条件反例和图件安排');ids.add(b.id);for(const x of b.sources)if(!x.key||!x.version)throw Error('请关联实际来源及版本');}if(JSON.stringify(p).length>300000)throw Error('方案过长');}
 function packet(s,n,scope='chapter'){
  const w=read(s,n),p=w.plan,cat=catalog(s,n),issues=[];
  if(!p.blocks.length)issues.push('尚未整理写作方案');
  const rows=scope==='chapter'?p.blocks:p.blocks.filter(b=>b.sectionId===scope);
  if(scope!=='chapter'&&!rows.length)issues.push('方案中没有此小节');
  const blocks=rows.map(b=>{const facts=[];for(const ref of b.sources){const f=cat.find(x=>x.key===ref.key);if(!f||f.version!==ref.version)issues.push(b.id+'：来源已变化 '+ref.key);else facts.push(f)}return {...b,facts};});
  const current=signature(s,n,p,scope),local=w.confirmations[scope],whole=w.confirmations.chapter;
  const confirmed=!!((local&&local.sourceToken===current)||(whole&&whole.sourceToken===signature(s,n,p,'chapter')));
  if(!confirmed)issues.push('本范围写作方案尚未有效确认');
  const record=w.sections[scope];
  return {sectionId:scope,plan:p,blocks,issues,ready:!issues.length,confirmed,sourceToken:current,expectedBase:base(s,n),document:record?.document||null,confirmation:record?.confirmation||null,stale:!!record&&record.sourceToken!==current};
 }
 function mutate(s,n,expected,kind,fn){if(expected!==base(s,n))throw Error('方案、来源或稿件已变化，请重读');s.paperWorkflow||={version:1,active:'argument',nodes:{},history:[]};s.paperWorkflow.nodes||={};s.paperWorkflow.history||=[];const d=s.paperWorkflow.nodes[n.id]||={};s.paperWorkflow.history.push({kind,nodeId:n.id,at:new Date().toISOString(),before:clone(d.compositionWorkflow||null)});const w=read(s,n);fn(w);d.compositionWorkflow=w;}
 function savePlan(s,n,p,expected){validate(p);const cat=catalog(s,n);for(const b of p.blocks)for(const ref of b.sources)if(!cat.some(x=>x.key===ref.key&&x.version===ref.version))throw Error('关联来源不存在或版本过期');mutate(s,n,expected,'chapter-plan',w=>{w.plan=clone(p)});}
 function confirm(s,n,scope,expected,quote,ref){if(!quote?.trim()||!ref?.trim())throw Error('需真实用户确认及对话定位');validate(read(s,n).plan);const p=packet(s,n,scope);if(p.issues.some(x=>!x.includes('尚未有效确认')))throw Error(p.issues.join('；'));mutate(s,n,expected,'chapter-plan-confirm',w=>{w.confirmations[scope]={quote,ref,sourceToken:p.sourceToken,at:new Date().toISOString(),actor:'user'}});}
 function assertReady(s,n,scope='chapter'){const p=packet(s,n,scope);if(s.project?.input?.workflowMode!=='flexible'&&!p.ready)throw Error(p.issues.join('；'));return p;}
 function saveSection(s,n,scope,d,expected,quote,ref){const p=assertReady(s,n,scope);if(!quote?.trim()||!ref?.trim()||typeof d?.draft!=='string'||!d.draft.trim()||typeof d.review!=='string'||d.draft.length>300000)throw Error('需有效稿件和真实用户确认');mutate(s,n,expected,'chapter-section',w=>{w.sections[scope]={document:clone(d),sourceToken:p.sourceToken,confirmation:{quote,ref,actor:'user',at:new Date().toISOString()}}});}
 function guardDraft(s,n,draft,previous){if(draft!==previous)assertReady(s,n);}
 function textOnlyRevision(a,b){if(!a||!b||typeof b.draft!=='string'||typeof a.draft!=='string'||a.draft.length>300000)return false;const x={...a},y={...b};delete x.draft;delete y.draft;return JSON.stringify(x)===JSON.stringify(y);}
 function guardState(before,after){for(const n of after.blueprint?.nodes||[]){if(isResults(after,n))continue;const a=node(after,n),b=node(before,n);if(a.compositionWorkflow&&JSON.stringify({...a.compositionWorkflow,sections:null})!==JSON.stringify({...b.compositionWorkflow,sections:null})){validate(a.compositionWorkflow.plan);for(const c of Object.values(a.compositionWorkflow.confirmations||{}))if(!c.quote?.trim()||!c.ref?.trim()||!c.sourceToken)throw Error('方案确认记录不完整');}for(const key of ['introManuscript','methodsManuscript'])if(a[key]?.draft!==undefined&&a[key].draft!==b[key]?.draft&&!textOnlyRevision(a[key],b[key]))assertReady(after,n);for(const [id,r]of Object.entries(a.compositionWorkflow?.sections||{})){if(JSON.stringify(r)!==JSON.stringify(b.compositionWorkflow?.sections?.[id])){const old=b.compositionWorkflow?.sections?.[id];if(old&&textOnlyRevision(r.document,old.document)&&JSON.stringify({...r,document:null})===JSON.stringify({...old,document:null}))continue;const p=assertReady(after,n,id);if(r.sourceToken!==p.sourceToken||!r.confirmation?.quote||!r.confirmation?.ref)throw Error('分节稿缺少有效来源或真实确认');}}}}
 return {guardState,isResults,empty,catalog,read,base,packet,savePlan,confirm,assertReady,saveSection,guardDraft};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ChapterComposition;
