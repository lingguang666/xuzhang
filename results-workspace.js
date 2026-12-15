// Current records and author decisions are separate from immutable, lazy history.
const ResultsWorkspace=(()=>{
 const stages=['logic','argument','explanations','materials','reasoning','plan','manuscript'];
 function digest(text){
  const bytes=new TextEncoder().encode(text),len=bytes.length,padded=new Uint8Array(((len+72)>>6)<<6);padded.set(bytes);padded[len]=128;
  const view=new DataView(padded.buffer);view.setUint32(padded.length-8,Math.floor(len/0x20000000));view.setUint32(padded.length-4,(len*8)>>>0);
  const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const H=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19],w=new Uint32Array(64),rot=(x,n)=>(x>>>n)|(x<<(32-n));
  for(let off=0;off<padded.length;off+=64){for(let i=0;i<16;i++)w[i]=view.getUint32(off+i*4);for(let i=16;i<64;i++){const a=w[i-15],b=w[i-2];w[i]=(w[i-16]+(rot(a,7)^rot(a,18)^(a>>>3))+w[i-7]+(rot(b,17)^rot(b,19)^(b>>>10)))>>>0}let [a,b,c,d,e,f,g,h]=H;for(let i=0;i<64;i++){const t1=(h+(rot(e,6)^rot(e,11)^rot(e,25))+((e&f)^(~e&g))+K[i]+w[i])>>>0,t2=((rot(a,2)^rot(a,13)^rot(a,22))+((a&b)^(a&c)^(b&c)))>>>0;h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0}for(const [i,v]of [a,b,c,d,e,f,g,h].entries())H[i]=(H[i]+v)>>>0}
  return H.map(x=>x.toString(16).padStart(8,'0')).join('');
 }
 const token=x=>/^sha256:[a-f0-9]{64}$/.test(x)?x:'sha256:'+digest(String(x));
 const same=(a,b)=>typeof a==='string'&&!!a&&token(a)===token(b);
 const config=(s,n)=>s.paperWorkflow?.nodes?.[n.id]?.resultsConfig||null;
 const task=(s,n,id)=>{if(id==='chapter')return {id,title:n.title,enabled:true,goal:'整章研究目标与论证逻辑',argument:'按研究目标组织各小节，连接分析结果与整章回答'};const t=config(s,n)?.sections.find(x=>x.id===id);if(!t)throw Error('小节不存在');return t};
 const empty=k=>k==='logic'?{goal:'',arrangement:'',connections:'',evidenceMap:'',gaps:''}:k==='argument'?{goal:'',sourceVersion:'',observations:'',findings:'',evidence:'',explanation:'',conclusion:'',gaps:''}:k==='explanations'?{sourceSnapshot:'',items:[]}:k==='materials'?{needs:'',sources:'',previews:'',issues:'',dataStatus:'unchecked',visualStatus:'unchecked',status:'unchecked',sourceSnapshot:'',items:[],report:''}:k==='reasoning'?{status:'unchecked',sourceSnapshot:'',items:[],report:''}:k==='plan'?{goal:'',order:'',transitions:'',figures:'',allocation:'',sourceSnapshot:''}:{draft:'',review:'',sourceSnapshot:''};
 const read=(s,n,id,k)=>structuredClone(k==='materials'?{...empty(k),...(s.paperWorkflow?.nodes?.[n.id]?.resultsSections?.[id]?.[k]||{})}:s.paperWorkflow?.nodes?.[n.id]?.resultsSections?.[id]?.[k]||empty(k));
 const whole=(s,n)=>config(s,n)?.version>=2;
 // Preserve exact legacy fingerprints for old checks and optimistic concurrency.
 const legacySourceRaw=(s,n,id)=>id==='chapter'?JSON.stringify([config(s,n),read(s,n,id,'logic'),config(s,n).sections.filter(t=>t.enabled).map(t=>[t.id,legacySource(s,n,t.id)]),n.logic||'',s.paperWorkflow?.nodes?.[n.id]?.explanationDraft||null]):JSON.stringify([task(s,n,id),read(s,n,id,'argument')]);
 const legacySource=(s,n,id)=>{const raw=legacySourceRaw(s,n,id);if(id!=='chapter')return raw;const rows=config(s,n).sections.filter(t=>t.enabled).map(t=>{const sec=s.paperWorkflow?.nodes?.[n.id]?.resultsSections?.[t.id];return [t.id,sec?.explanations||null,sec?.explanationReview||null]});return rows.some(x=>x[1]||x[2])?JSON.stringify([raw,rows]):raw};
 const source=(s,n,id)=>token(legacySource(s,n,id));
 const base=(s,n,id,k)=>token(JSON.stringify([legacySource(s,n,id),s.paperWorkflow?.nodes?.[n.id]?.resultsSections?.[id]||null,k]));
 const materialRecord=(s,n,id)=>s.paperWorkflow?.nodes?.[n.id]?.resultsSections?.[id]?.materials||{status:'unchecked',sourceSnapshot:'',items:[],report:''};
 const materialSource=(s,n,id)=>id==='chapter'?config(s,n).sections.filter(t=>t.enabled).map(t=>[t.id,materialRecord(s,n,t.id)]):materialRecord(s,n,id);
 const judgment=(s,n)=>typeof ResearchJudgment!=='undefined'?ResearchJudgment:require('./research-judgment');
 const planSource=(s,n,id)=>{const v=[legacySource(s,n,id),materialSource(s,n,id),read(s,n,id,'reasoning')];const j=s.paperWorkflow?.nodes?.[n.id]?.researchJudgment;if(j)v.push([j.document,j.decision,j.source]);return token(JSON.stringify(v));};
 const scopeIds=(s,n,id)=>id==='chapter'?config(s,n).sections.filter(t=>t.enabled).map(t=>t.id):[id];
 const inventoryToken=d=>token(JSON.stringify(d.items));
 function explanationState(s,n,id){
  const sections=scopeIds(s,n,id).map(sid=>{const d=read(s,n,sid,'explanations'),review=s.paperWorkflow?.nodes?.[n.id]?.resultsSections?.[sid]?.explanationReview||{},fresh=same(d.sourceSnapshot,source(s,n,sid))&&same(review.sourceSnapshot,source(s,n,sid));
   const items=d.items.map(x=>{const r=review.decisions?.find(r=>r.phenomenonId===x.id);return {id:x.id,confirmed:!!(fresh&&r?.explanation?.trim()&&r.userQuote?.trim()&&r.conversationRef?.trim()&&r.phenomenonToken===token(JSON.stringify(x)))}});
   const covered=fresh&&review.inventory?.token===inventoryToken(d)&&!!review.inventory?.userQuote?.trim()&&!!review.inventory?.conversationRef?.trim();
   return {sectionId:sid,total:items.length,pending:items.filter(x=>!x.confirmed).map(x=>x.id),inventoryConfirmed:!!covered,complete:!!(covered&&items.length&&items.every(x=>x.confirmed))};});
  return {complete:sections.length>0&&sections.every(x=>x.complete),sections};
 }
 function checkValid(s,n,id,k){const d=read(s,n,id,k);return d.status==='pass'&&same(d.sourceSnapshot,source(s,n,id))&&d.items.length>0&&d.items.every(i=>['pass','na'].includes(i.status))}
 function readiness(s,n,id){const materials=scopeIds(s,n,id).length>0&&scopeIds(s,n,id).every(t=>checkValid(s,n,t,'materials')),reasoning=checkValid(s,n,id,'reasoning'),ex=explanationState(s,n,id),p=read(s,n,id,'plan'),c=s.paperWorkflow?.nodes?.[n.id]?.resultsSections?.[id]?.confirmation;const researchJudgment=judgment(s,n).ready(s,n);return {materials,reasoning,researchJudgment,explanations:ex.complete,explanationStatus:ex,confirmed:!!(c&&same(c.plan,JSON.stringify(p))&&same(p.sourceSnapshot,planSource(s,n,id)))}}
 function validate(k,d){
  if(k==='materials')d={...empty(k),...d};
  if(!stages.includes(k)||!d||Array.isArray(d))throw Error('记录格式无效');if(JSON.stringify(d).length>500000)throw Error('记录过长');
  for(const key of Object.keys(d))if(!(k==='plan'&&key==='composition')&&!Object.hasOwn(empty(k),key))throw Error('未知字段：'+key);
  for(const key of Object.keys(empty(k)).filter(x=>x!=='items'))if(typeof d[key]!=='string')throw Error('字段无效：'+key);
  if(k==='plan'&&d.composition!==undefined)compositionRows(d);
  if(k==='explanations'){
   if(!Array.isArray(d.items)||d.items.length>500)throw Error('现象清单需数组且最多500项');const ids=new Set();
   for(const x of d.items){if(!x.id?.trim()||ids.has(x.id)||!x.phenomenon?.trim()||!x.anchor?.trim()||!Array.isArray(x.candidates))throw Error('每个现象需唯一编号、描述、来源定位和候选数组');ids.add(x.id);const cs=new Set();for(const c of x.candidates){if(!c.id?.trim()||cs.has(c.id)||!c.explanation?.trim()||!c.basis?.trim())throw Error('候选需唯一编号、解释和理由；理由可注明待验证');cs.add(c.id)}}
  }
  if(k==='materials'){for(const key of ['dataStatus','visualStatus'])if(!['unchecked','pass','blocked','na'].includes(d[key]))throw Error('材料分项状态无效');if(d.status==='pass'&&(d.needs||d.sources||d.previews||d.issues)&&(!['pass','na'].includes(d.dataStatus)||!['pass','na'].includes(d.visualStatus)))throw Error('资料完整性与必要图表准备均需完成；不适用项在报告说明');}
  if(['materials','reasoning'].includes(k)){if(!['unchecked','pass','blocked'].includes(d.status)||!Array.isArray(d.items))throw Error('检查状态无效');const ids=new Set();for(const x of d.items){if(!x.id||ids.has(x.id)||!x.question||!x.anchor||!x.evidence||!['unchecked','pass','blocked','na'].includes(x.status))throw Error('检查项需唯一编号、问题、来源定位、依据与状态');ids.add(x.id)}if(d.status==='pass'&&(!d.items.length||d.items.some(x=>!['pass','na'].includes(x.status))))throw Error('检查未完成或存在阻塞，不能标通过')}
  return d;
 }
 function archive(s,n,id,kind,before){s.paperWorkflow.history||=[];s.paperWorkflow.history.push({kind:'results-'+kind,nodeId:n.id,sectionId:id,at:new Date().toISOString(),before:structuredClone(before),confirmation:s.paperWorkflow.nodes[n.id].resultsSections?.[id]?.confirmation||null})}
 function initialFlow(s,n){
  const node=s.paperWorkflow?.nodes?.[n.id]||{},saved=node.resultsInitialFlow;
  if(saved)return {...saved,mode:saved.completed?'revision':'initial'};
  const sections=node.resultsSections||{},existing=Object.values(sections).some(x=>x.argument||x.logic||x.explanations||x.manuscript);
  return {mode:existing?'revision':'initial',completed:existing,materialsDone:false,explanationsDone:false};
 }
 function initialAllowed(s,n,k){return true;}
 function updateInitialFlow(s,n){const node=s.paperWorkflow.nodes[n.id],f=node.resultsInitialFlow;if(!f||f.completed)return;const ids=config(s,n).sections.filter(t=>t.enabled).map(t=>t.id);if(ids.length&&ids.every(id=>checkValid(s,n,id,'materials')))f.materialsDone=true;if(f.materialsDone&&explanationState(s,n,'chapter').complete)f.explanationsDone=true;}
 function save(s,n,id,k,d,expected){
  const t=task(s,n,id);if(whole(s,n)&&((id==='chapter'&&!['logic','reasoning','plan','manuscript'].includes(k))||(id!=='chapter'&&!['argument','explanations','materials'].includes(k))))throw Error('整章保存logic/reasoning/plan/manuscript；小节保存argument/explanations/materials');
  if(!t.enabled)throw Error('该分析任务尚未开放');d=validate(k,d);if(!same(expected,base(s,n,id,k)))throw Error('小节或来源已有变化，请重新读取；未覆盖');
  if(['materials','reasoning','explanations'].includes(k)&&!same(d.sourceSnapshot,source(s,n,id)))throw Error('检查或解释依据版本不一致');
  if(k==='plan'&&s.project?.input?.workflowMode!=='flexible'){const r=readiness(s,n,id);if(['goal','order','transitions','figures','allocation'].some(x=>!d[x].trim())||!same(d.sourceSnapshot,planSource(s,n,id)))throw Error('请填写具体写作方案及当前来源版本')}
  if(k==='manuscript'&&s.project?.input?.workflowMode!=='flexible'&&read(s,n,id,'plan').composition){const pack=writingPacket(s,n);if(!pack.ready)throw Error('成稿资料待完成：'+pack.issues.join('；'));}
  if(k==='manuscript'&&s.project?.input?.workflowMode!=='flexible'&&(!readiness(s,n,id).confirmed||!same(d.sourceSnapshot,planSource(s,n,id))))throw Error('写作方案或依据已变化，请读取当前方案后保存');
  if(!initialAllowed(s,n,k))throw Error('首次执行请按材料检查→现象解释与确认→论证草稿顺序完成，不能提前填写后续任务');
  const first=initialFlow(s,n);
  const w=s.paperWorkflow;w.nodes[n.id].resultsSections||={};if(!w.nodes[n.id].resultsInitialFlow&&first.mode==='initial')w.nodes[n.id].resultsInitialFlow={completed:false,materialsDone:false,explanationsDone:false};const sec=w.nodes[n.id].resultsSections[id]||={};const normalized=structuredClone(d);if(normalized.sourceSnapshot)normalized.sourceSnapshot=token(normalized.sourceSnapshot);
  if(JSON.stringify(compact(read(s,n,id,k)))===JSON.stringify(normalized))return;
  archive(s,n,id,k,read(s,n,id,k));sec[k]=normalized;if(k!=='manuscript')delete sec.confirmation;updateInitialFlow(s,n);if(k==='logic'&&w.nodes[n.id].resultsInitialFlow?.explanationsDone)w.nodes[n.id].resultsInitialFlow.completed=true;
 }
 function confirmExplanations(s,n,id,expected,decisions,inventory){
  if(!initialAllowed(s,n,'explanations'))throw Error('首次执行先完成材料检查');
  const t=task(s,n,id);if(id==='chapter'||!t.enabled)throw Error('请按已启用小节确认解释');if(!same(expected,base(s,n,id,'explanations')))throw Error('解释已有变化，请重读');const d=read(s,n,id,'explanations');if(!same(d.sourceSnapshot,source(s,n,id))||!d.items.length)throw Error('现象清单缺失或来源过期');
  const sec=s.paperWorkflow.nodes[n.id].resultsSections[id],old=sec.explanationReview||{},fresh=same(old.sourceSnapshot,source(s,n,id)),review=fresh?structuredClone(old):{decisions:[]};review.sourceSnapshot=source(s,n,id);review.decisions||=[];const ids=new Set();
  if(!Array.isArray(decisions))throw Error('解释决定需数组');for(const r of decisions){const x=d.items.find(x=>x.id===r.phenomenonId);if(!x||ids.has(r.phenomenonId)||!r.explanation?.trim()||!r.userQuote?.trim()||!r.conversationRef?.trim())throw Error('每项须有现象编号、用户解释/认可内容、原话和对话定位');ids.add(r.phenomenonId);review.decisions=review.decisions.filter(x=>x.phenomenonId!==r.phenomenonId);review.decisions.push({...r,phenomenonToken:token(JSON.stringify(x)),actor:'user',at:new Date().toISOString()})}
  if(inventory){if(!inventory.userQuote?.trim()||!inventory.conversationRef?.trim())throw Error('完整现象清单需用户确认原话与定位');review.inventory={...inventory,token:inventoryToken(d)}}
  archive(s,n,id,'explanation-review',old);sec.explanationReview=review;delete s.paperWorkflow.nodes[n.id].resultsSections.chapter?.confirmation;updateInitialFlow(s,n);
 }
 function confirm(s,n,id,expected,quote){if(whole(s,n)&&id!=='chapter')throw Error('请确认整章写作方案');if(!same(expected,base(s,n,id,'plan')))throw Error('写作方案已变化，请重新查看');const r=readiness(s,n,id),p=read(s,n,id,'plan');if(!p.order||!same(p.sourceSnapshot,planSource(s,n,id)))throw Error('材料、论证、全部现象解释或写作方案待完成');if(!quote?.trim())throw Error('需要明确的用户确认依据');s.paperWorkflow.nodes[n.id].resultsSections[id].confirmation={plan:token(JSON.stringify(p)),at:new Date().toISOString(),quote,actor:'user'}}
 function compact(value){if(Array.isArray(value))return value.map(compact);if(!value||typeof value!=='object')return value;return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,['sourceSnapshot','planSourceSnapshot','expectedBase'].includes(k)&&typeof v==='string'&&v?token(v):k==='plan'&&typeof v==='string'?token(v):compact(v)]))}
 const historyRows=(s,n,id)=>(s.paperWorkflow?.history||[]).map((h,index)=>({h,index})).filter(({h})=>h.nodeId===n.id&&h.sectionId===id&&h.kind.startsWith('results-'));
 function history(s,n,id,{offset=0,limit=10,stage}={}){task(s,n,id);if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>40)throw Error('历史分页参数无效');const rows=historyRows(s,n,id).filter(({h})=>!stage||h.kind==='results-'+stage).reverse();return {total:rows.length,offset,nextOffset:offset+limit<rows.length?offset+limit:null,items:rows.slice(offset,offset+limit).map(({h,index})=>({id:'h-'+index,at:h.at,kind:h.kind,fields:Object.keys(h.before||{})}))}}
 function historyEntry(s,n,id,historyId){const row=historyRows(s,n,id).find(x=>'h-'+x.index===historyId);if(!row)throw Error('历史记录不存在于本章本节');return {id:historyId,at:row.h.at,kind:row.h.kind,before:compact(row.h.before),confirmation:compact(row.h.confirmation)}}
 function packet(s,n,id,{stage}={}){const t=task(s,n,id),allowed=id==='chapter'?['logic','reasoning','plan','manuscript']:['argument','explanations','materials'];if(stage&&!allowed.includes(stage))throw Error('读取阶段不属于当前范围');return {initialFlow:initialFlow(s,n),scope:id==='chapter'?'chapter':'section',sections:config(s,n).sections,legacyMergedNodes:(config(s,n).mergedNodeIds||[]).map(id=>({id,title:s.blueprint.nodes.find(x=>x.id===id)?.title,readWith:'read_project_section'})),config:config(s,n),task:t,sectionManuscripts:id==='chapter'&&stage==='manuscript'?Object.keys(s.paperWorkflow?.nodes?.[n.id]?.sectionManuscripts||{}).map(sid=>{const p=sectionWriting(s,n,sid);return {sectionId:sid,title:p.title,stale:p.stale,readWith:'read_section_manuscript'};}):undefined,writingPreparation:id==='chapter'&&['plan','manuscript'].includes(stage)?writingPacket(s,n):undefined,documents:Object.fromEntries((stage?[stage]:allowed).map(k=>[k,{document:compact(read(s,n,id,k)),expectedBase:base(s,n,id,k)}])),sourceSnapshot:source(s,n,id),planSourceSnapshot:planSource(s,n,id),readiness:readiness(s,n,id),confirmation:compact(s.paperWorkflow?.nodes?.[n.id]?.resultsSections?.[id]?.confirmation||null),explanationReview:compact(s.paperWorkflow?.nodes?.[n.id]?.resultsSections?.[id]?.explanationReview||null),historySummary:{total:historyRows(s,n,id).length,readWith:'list_workspace_history(source=results) / read_workspace_history(source=results)'},skills:['argument-refinement','argument-to-manuscript'],instruction:'当前文档按stage读取；版本指纹原样回传，不解析。历史仅按需分页/单条读取。按任务持续分析并完善写作方案，无需逐项确认现象解释。'};}

 // Composition is optional for legacy plans. Selection never mutates research records.
 function compositionRows(plan){
  if(plan.composition===undefined||plan.composition==='')return [];
  if(typeof plan.composition!=='string')throw Error('成稿关联需JSON文本');
  const rows=JSON.parse(plan.composition),ids=new Set();if(!Array.isArray(rows)||rows.length>150)throw Error('成稿任务需数组，最多150项');
  for(const x of rows){if(!x||!x.id||ids.has(x.id))throw Error('成稿任务编号须唯一');ids.add(x.id);
   for(const k of ['id','sectionId','claim','conditions','counterEvidence','sourceToken'])if(typeof x[k]!=='string')throw Error('成稿任务字段无效：'+k);
   for(const k of ['factFields','decisionIds','figureIds'])if(!Array.isArray(x[k])||x[k].some(v=>typeof v!=='string'))throw Error('成稿关联字段无效：'+k);
   if(x.factFields.some(v=>!['observations','findings','evidence','conclusion'].includes(v)))throw Error('仅关联事实、发现、证据与小节认识字段');
   if(!x.figureTokens||typeof x.figureTokens!=='object'||Array.isArray(x.figureTokens))throw Error('缺少图件版本关联');
  }return rows;
 }
 function writingSources(s,n){const node=s.paperWorkflow?.nodes?.[n.id]||{};
  return {sections:config(s,n).sections.filter(t=>t.enabled).map(t=>{const a=read(s,n,t.id,'argument'),ex=read(s,n,t.id,'explanations'),status=explanationState(s,n,t.id).sections[0],review=node.resultsSections?.[t.id]?.explanationReview;
   const decisions=(review?.decisions||[]).filter(d=>!status.pending.includes(d.phenomenonId)).map(d=>({id:d.phenomenonId,phenomenon:ex.items.find(x=>x.id===d.phenomenonId)?.phenomenon,anchor:ex.items.find(x=>x.id===d.phenomenonId)?.anchor,explanation:d.explanation}));
   for(const item of ex.items||[])for(const c of item.candidates||[])decisions.push({id:'candidate:'+item.id+':'+c.id,phenomenon:item.phenomenon,anchor:item.anchor,explanation:c.explanation,basis:c.basis,origin:'candidate'});
   if(a.explanation?.trim())decisions.push({id:'analysis:'+t.id,explanation:a.explanation,origin:'argument'});
   for(const item of node.materialAnalysis||[])decisions.push({id:'analysis.'+item.id,explanation:item.finding,basis:item.reason,origin:'material-analysis',materialIds:[...new Set(item.evidence.map(ref=>ref.materialId))],analysisVersion:token(JSON.stringify(item))});
   const facts=Object.fromEntries(['observations','findings','evidence','conclusion'].map(k=>[k,a[k]]));
   const body={id:t.id,title:t.title,goal:t.goal,facts,decisions,necessaryIssues:a.gaps,sourceVersion:a.sourceVersion};return {...body,sourceToken:token(JSON.stringify(body))};}),
   figures:(node.figureWorkspace?.document?.items||[]).map(f=>({...f,sourceToken:token(JSON.stringify(f))})),
   figureSourceStale:!!node.figureWorkspace?.source&&node.figureWorkspace.source!==(typeof FigureWorkspace!=='undefined'?FigureWorkspace:require('./figure-workspace')).source(s,n)};
 }
 function writingPacket(s,n,planOverride){const plan=planOverride||read(s,n,'chapter','plan'),catalog=writingSources(s,n),issues=[],rows=compositionRows(plan),blocks=[];
  if(!rows.length)issues.push('尚未建立方案与成稿资料的关联');
  for(const x of rows){const local=[],sec=catalog.sections.find(t=>t.id===x.sectionId),figures=[];
   if(!sec)local.push('关联小节不存在');else if(x.sourceToken!==sec.sourceToken)local.push('本节依据已变化或尚未核对');
   if(!x.claim.trim())local.push('尚未说明本段或图组要建立的认识');
   if(!x.factFields.length&&!x.decisionIds.length)local.push('尚未关联事实或已采用解释');
   for(const id of x.decisionIds)if(!sec?.decisions.some(d=>d.id===id))local.push('解释来源不存在或已变化：'+id);
   for(const id of x.figureIds){const f=catalog.figures.find(f=>f.id===id);if(!f){local.push('图件不存在：'+id);continue;}figures.push({id:f.id,title:f.title,caption:f.caption,output:f.output,panels:f.panels,...(f.materialId?{materialId:f.materialId}:{})});if(x.figureTokens[id]!==f.sourceToken)local.push('图件版本已变化：'+id);if(f.status!=='ready'||!f.output.trim()||!f.dataCheck.trim()||!f.visualCheck.trim())local.push('图件未制作或检查未完成：'+id);if(catalog.figureSourceStale)local.push('图表依据待复核：'+id);}
   issues.push(...local.map(t=>x.id+'：'+t));blocks.push({id:x.id,sectionId:x.sectionId,claim:x.claim,conditions:x.conditions,counterEvidence:x.counterEvidence,facts:sec?Object.fromEntries(x.factFields.map(k=>[k,sec.facts[k]])):{},explanations:sec?sec.decisions.filter(d=>x.decisionIds.includes(d.id)):[],necessaryIssues:sec?.necessaryIssues||'',sourceVersion:sec?.sourceVersion||'',figures,issues:local});
  }
  for(const sec of catalog.sections)if(!rows.some(x=>x.sectionId===sec.id))issues.push('未安排小节：'+sec.title);
  for(const f of catalog.figures.filter(f=>f.origin==='user'&&f.status!=='omit'))if(!rows.some(x=>x.figureIds.includes(f.id)))issues.push('用户要求的图件尚未安排：'+f.title);
  const r=readiness(s,n,'chapter');if(!r.confirmed)issues.push('写作方案尚未获得当前有效确认');
  return {version:1,planToken:token(JSON.stringify(plan)),sourceToken:token(JSON.stringify(catalog)),ready:issues.length===0,issues,plan:{goal:plan.goal,order:plan.order,transitions:plan.transitions,figures:plan.figures,allocation:plan.allocation},blocks,lookup:{sources:'read_task_context(writing=sources)',details:'read_results_workspace / read_argument_draft / read_supplement_notes'},instruction:'仅按已确认方案及有效关联成稿。必要条件、反例及necessaryIssues必须评估并保留适当去向。输出定位和检查记录不等于实际文件已读取；起草前实际打开图件核验。历史、核查过程按需另读，候选分析可在写作中继续展开。'};
 }

 function sectionWriting(s,n,id){const t=task(s,n,id);if(id==='chapter'||!t.enabled)throw Error('请选择已启用小节');const all=writingPacket(s,n),plan=read(s,n,'chapter','plan'),rows=compositionRows(plan).filter(x=>x.sectionId===id),catalog=writingSources(s,n),blocks=all.blocks.filter(b=>b.sectionId===id).map(b=>({...b,issues:b.issues.filter(x=>!x.startsWith('图表依据待复核：'))})),issues=blocks.flatMap(b=>b.issues);
  if(!rows.length)issues.push('本节尚未建立具体写作方案关联');
  const label=t.title.split(/\s+/)[0];for(const f of catalog.figures.filter(f=>f.origin==='user'&&f.status!=='omit'&&(f.location===id||f.location===t.title||f.location===label)))if(!rows.some(x=>x.figureIds.includes(f.id)))issues.push('本节用户要求图件尚未安排：'+f.title);
  
  const sourceToken=token(JSON.stringify([t,plan.goal,rows,catalog.sections.find(x=>x.id===id),catalog.figures.filter(f=>rows.some(x=>x.figureIds.includes(f.id)))])),node=s.paperWorkflow.nodes[n.id],record=node.sectionManuscripts?.[id]||null;
  return {sectionId:id,title:t.title,sourceToken,expectedBase:token(JSON.stringify([sourceToken,record])),blocks,issues,ready:issues.length===0,document:record?.document||null,confirmation:record?.confirmation||null,stale:!!record&&record.sourceToken!==sourceToken,instruction:'仅同步用户明确确认的小节图文；其他小节保持原状。本节通过不代表整章通过。'};
 }
 function saveSectionManuscript(s,n,id,d,expected,quote,ref){const p=sectionWriting(s,n,id);if(!same(expected,p.expectedBase))throw Error('本节方案、来源或稿件已变化，请重读');if(s.project?.input?.workflowMode!=='flexible'&&!p.ready)throw Error(p.issues.join('；'));if(!quote?.trim()||!ref?.trim())throw Error('需本节图文/具体方案的真实用户确认及定位');if(!d||typeof d.draft!=='string'||!d.draft.trim()||typeof d.review!=='string'||d.draft.length>300000)throw Error('小节稿件格式无效');
  const node=s.paperWorkflow.nodes[n.id];node.sectionManuscripts||={};s.paperWorkflow.history||=[];s.paperWorkflow.history.push({kind:'section-manuscript',nodeId:n.id,sectionId:id,at:new Date().toISOString(),before:structuredClone(node.sectionManuscripts[id]||null)});
  node.sectionManuscripts[id]={document:structuredClone(d),sourceToken:p.sourceToken,confirmation:{quote,ref,actor:'user',scope:id,at:new Date().toISOString()}};
 }
 return {sectionWriting,saveSectionManuscript,compositionRows,writingSources,writingPacket,initialFlow,initialAllowed,stages,config,task,empty,read,source,base,planSource,readiness,validate,save,confirm,confirmExplanations,explanationState,packet,history,historyEntry,token,compact};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ResultsWorkspace;
