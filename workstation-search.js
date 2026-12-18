'use strict';

// Search the project's current, structured records only. No local file reads,
// attachment extraction, imported text, comment history or learning store.
const {createHash}=require('node:crypto');
const materials=require('./material-records');
const analysis=require('./material-analysis');
const draft=require('./argument-draft');
const studio=require('./paper-studio');
const brief=require('./writing-brief');
const fold=s=>s.normalize('NFKC').toLowerCase();
const clean=s=>typeof s==='string'?s.replace(/\s+/gu,' ').trim():'';
const version=v=>'sha256:'+createHash('sha256').update(JSON.stringify(v)).digest('hex');
const active=r=>r.enabled!==false&&(!r.lifecycle||r.lifecycle==='active');
const fields={task:'章节任务',recognition:'本章认识',order:'论述顺序',explanations:'论证关系',materials:'材料安排',preserve:'保留表述',numbers:'数据概括',transitions:'章节衔接'};

function excerpt(text,at,size){
 let start=Math.max(0,Math.min(text.length-size,at-36)),end=start+size;
 if(/[\uDC00-\uDFFF]/.test(text[start]))start++;
 if(/[\uDC00-\uDFFF]/.test(text[end]))end--;
 return (start?'…':'')+text.slice(start,end)+(end<text.length?'…':'');
}

function collect(s,files,nodes,nodeId,add){
 // Use only registered metadata and explicit cards. Do not reconstruct
 // legacy materials from imported manuscript paragraphs or old chapter logic.
 const records=materials.list({materialRecords:s.materialRecords},files);
 const current=new Map(materials.visible(records,{sources:true}).filter(r=>active(r)&&(!r.assetId||r.file)).map(r=>[r.id,r]));
 const chapters=new Set(nodes.map(n=>n.id));
 for(const r of current.values()){
  const uses=(r.uses||[]).filter(u=>chapters.has(u.nodeId));
  if((nodeId||r.uses?.length)&&!uses.length)continue;
  add('material',r.id,'论证材料',r.title,[r.description,r.shortCaption,...uses.map(u=>u.purpose)],
   {materialId:r.id,...(uses.length===1?{nodeId:uses[0].nodeId}:{})});
 }

 // Claims express the project's current argument, not a confirmed fact.
 add('claim','paper','全文','论文主张',[s.paper?.claim],{field:'paper.claim'});
 const reviews=new Map((s.discussionReviews||[]).map(r=>[r.discussionId,r.action]));
 // Last review wins. Exclude questions, proposed edits, comments and review notes.
 for(const d of [...(s.discussions||[])].reverse()){
  const status=reviews.get(d.id)||d.status;
  if(!active(d)||!d.id||!['accepted','submitted'].includes(status))continue;
  const ids=(d.references||[]).filter(r=>r.kind==='blueprint').map(r=>r.id);
  if(ids.length&&!ids.some(id=>chapters.has(id)))continue;
  add('discussion',d.id,status==='accepted'?'已采纳的讨论摘要':'讨论摘要（待验收）',d.title,[d.summary],
   {discussionId:d.id,status,revision:d.revision,...(ids.length===1?{nodeId:ids[0]}:{})});
 }
 if(!nodeId)for(const run of s.paperRuns||[]){
  const {recipe:p,result:r}=run;
  add('measurement',run.id,'论证材料 · 已保存试算',p.title,[run.id,p.originName,(r.exploratory?'探索参照 ≥ ':'判据 ≥ ')+r.threshold+' '+p.unit,
   ...r.series.map(x=>x.label+' '+x.caseId+' 均值 '+x.mean+' 峰值 '+x.peak+(x.duration==null?' 时间待核':' 累计 '+x.duration+' s')),
   ...r.comparisons.map(x=>x.left+' / '+x.right+' '+(x.blocked||[x.scope,x.reversal?'排序反转':'未见反转'].join(' ')))],
   {runId:run.id,status:'试算记录，非研究结论'});
 }
 const book=studio.data(s);
 if(s.paperConclusions){
  const D=require('./paper-conclusions');
  for(const r of D.graph(s)){
   if(nodeId&&!r.uses.some(u=>u.nodeId===nodeId))continue;
   const position=D.usesText(r);
   add('conclusion',r.id,'全文论证草稿',r.id+' · '+D.labels[r.status]+' · 论证关系',[
    r.claim,r.evidence,r.figures,r.question,r.runId,...(r.materialIds||[]),
    r.dependsOn?.length?'依据 '+r.dependsOn.join('、'):'',r.downstream.length?'影响 '+r.downstream.join('、'):'',position
   ],{conclusionId:r.id,status:r.status});
  }
 }
 for(const [field,title] of Object.entries(studio.labels)){
  const kind=field==='report'?'report':field==='research'?'argument':'plan';
  add(kind,field,'全文',title,[book[field]],{field});
 }
 add('argument','whole','全文','正文内容',[s.argumentZones?.entries?.whole?.content],{field:'whole.content'});
 for(const n of nodes){
  const chapter=s.paperWorkflow?.nodes?.[n.id]||{};
  const source=n.part||n.title||n.id;
  if(s.paperDesign){
   const design=require('./paper-design').compose(s,n.id);
   for(const q of design.verifiedLiterature||[])add('plan',q.id,source,q.id+' 已核对文献',[q.source,q.support],{nodeId:n.id,field:'literature'});
   if(design.methods){
    const {endTable,placement,...facts}=design.methods;
    add('plan','experiment',source,'实验复现与工况表',[...Object.values(facts),...endTable.map(r=>r.join(' '))],{nodeId:n.id,field:'experiment'});
   }
  }
  add('claim','chapter',source,'章节主张',[n.claim],{nodeId:n.id,field:'claim'});
  for(const entry of analysis.entries(s,n.id)){
   if(!active(entry)||!entry.evidence?.length||!entry.evidence.every(ref=>analysis.sourceStatus(ref,current)==='current'))continue;
   add('analysis',entry.id,source,'资料分析',[entry.finding,entry.reason,...entry.evidence.map(ref=>ref.observation)],
    {nodeId:n.id,findingId:entry.id});
  }
  add('argument','content',source,'本章正文内容',[s.argumentZones?.entries?.['chapter:'+n.id]?.content],{nodeId:n.id,field:'chapter.content'});
  const d=chapter.explanationDraft;
  if(d&&(!d.sourceSnapshot||d.sourceSnapshot===draft.source(s,n))){
   add('argument','goal',source,'论证目标',[d.goal],{nodeId:n.id,field:'goal'});
   for(const unit of d.units||[])add('argument','unit:'+unit.id,source,unit.title,[unit.purpose,unit.explanation,unit.introduces],{nodeId:n.id,unitId:unit.id});
  }
  const plan=chapter.writingBrief||n.writingBrief;
  if(!plan)continue;
  for(const [field,title] of Object.entries(fields))add('plan',field,source,title,[plan[field]],{nodeId:n.id,field});
  for(const [i,p] of brief.paragraphs(plan).entries()){
   add('plan','paragraph:'+i,source,'段落设计 '+(i+1),Object.keys(brief.paragraphFields).map(field=>p[field]),{nodeId:n.id,paragraph:i+1});
  }
 }

 const terms=s.terminology||{};
 const named=new Set(terms.dismissed||[]);
 for(const term of book.glossary||[]){
  add('term','translation:'+term.zh,'术语与翻译',term.zh,[term.en,term.abbr,term.note],{});
  named.add(term.zh);
 }
 for(const group of terms.groups||[]){
  add('term','group:'+group.id,'术语表',group.preferred,[group.meaning,...group.terms],{groupId:group.id});
  group.terms.forEach(t=>named.add(t));
 }
 for(const t of [...(terms.manual||[]),...(terms.confirmed||[]).map(x=>x.name)]){
  if(!named.has(t))add('term','name:'+t,'术语表',t,[],{});
  named.add(t);
 }

 for(const k of s.knowledge||[]){
  if(!['事实','决定'].includes(k.kind)||!active(k)||k.status!=='已确认'||k.supersededBy)continue;
  const policy=s.contextRules?.['knowledge:'+k.id];
  if(['archive','sleep'].includes(policy?.mode)||['defer','reject'].includes(s.approvalRules?.['decision:'+k.id]?.action))continue;
  const scope=k.nodeId?[k.nodeId]:(k.targets||[]).filter(t=>t.kind==='blueprint').map(t=>t.id);
  if(scope.length&&!scope.some(id=>chapters.has(id)))continue;
  add(k.kind==='决定'?'decision':'fact',k.id,'已确认'+k.kind,k.title,[k.body],{knowledgeId:k.id,...(scope.length===1?{nodeId:scope[0]}:{})});
 }
 if(s.project?.input?.模板==='software-board'){
  for(const [i,text] of (s.software?.decisions||[]).entries())add('decision',i,'设计说明','关键决定',[text],{index:i});
  for(const d of s.software?.designRecords||[])if(d.status==='confirmed'&&active(d)){
   add('design',d.id,'设计说明',d.title,[d.description,d.initialValue,d.unit,d.minimum,d.maximum,d.trigger,d.frequency,d.formula,d.transition,d.exception,d.impact],{designId:d.id});
  }
 }
}

function search(store,{projectId,query,nodeId,offset=0,limit=5,maxChars=6000,knownVersions={}}){
 const key=clean(query);
 if(!key||query.length>100)throw Error('请输入 1 至 100 字的工作站检索词');
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>10)throw Error('检索分页无效');
 if(!Number.isSafeInteger(maxChars)||maxChars<1000||maxChars>24000)throw Error('检索预算应为 1000 至 24000 字符');
 const row=store.get(projectId),s=row?.state;
 if(!s||(row.id&&row.id!==projectId)||(s.project?.id&&s.project.id!==projectId))throw Error('项目不存在');
 const nodes=(s.blueprint?.nodes||[]).filter(n=>!n.mergedInto&&(!nodeId||n.id===nodeId));
 if(nodeId!==undefined&&(!nodeId||!nodes.length))throw Error('章节不存在');
 const terms=[...new Set(fold(key).split(/\s+/u))];
 const matches=[];
 function add(kind,recordKey,source,title,values,locator){
  const body=values.map(clean).filter(Boolean).join(' · '),heading=clean(title);
  if(!body&&!['material','term','argument','decision','design','fact'].includes(kind))return;
  if(!body&&kind==='argument'&&!locator.unitId)return;
  const text=[heading,body].filter(Boolean).join(' · '),normalized=fold(text);
  const positions=terms.map(term=>normalized.indexOf(term));
  if(positions.includes(-1))return;
  const normalizedHeading=fold(heading);
  const score=terms.filter(term=>normalizedHeading.includes(term)).length;
  const id=projectId+':lookup:'+kind+':'+version([locator.nodeId,recordKey]).slice(7,31);
  const at=Math.min(...positions);
  let snippet=excerpt(text,at,kind==='conclusion'?640:176);
  // Compatibility characters can expand when normalized, shifting the match.
  if(!fold(snippet).includes(terms[positions.indexOf(at)]))snippet=excerpt(normalized,at,176);
  const content={source:excerpt(clean(source),0,52),title:excerpt(heading,0,56),...locator,snippet};
  matches.push({score,item:{id,kind,version:version([id,text,content]),content}});
 }
 const files=(store.assets?.(projectId)||[]).filter(a=>!a.project||a.project===projectId);
 collect(s,files,nodes,nodeId,add);
 matches.sort((a,b)=>b.score-a.score);
 const items=[],unchanged=[],deferred=[];
 let contentChars=0,index=offset;
 for(;index<Math.min(matches.length,offset+limit);index++){
  const {item}=matches[index];
  if(knownVersions[item.id]===item.version){unchanged.push(item.id);continue;}
  const chars=JSON.stringify(item).length;
  if(chars>maxChars){deferred.push({id:item.id,kind:item.kind,offset:index,chars});continue;}
  if(contentChars+chars>maxChars)break;
  items.push(item);contentChars+=chars;
 }
 const nextOffset=index<matches.length?index:null;
 if(nextOffset!==null)deferred.push({kind:'search',nextOffset,total:matches.length});
 return {projectId,revision:row.revision,total:matches.length,nextOffset,items,unchanged,deferred,contentChars,complete:deferred.length===0};
}
module.exports={search};
