'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Full = require('./full-manuscript');
const Anchors = require('./final-review-findings');
const Scanner = require('./final-review');
const Terms = require('./terminology');
const templates = require('./template-skill-catalog');
const wiki = require('./wikiskill-workstation');
const digest = data => 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
const position = item => [item.nodeId,item.sectionId,item.start,item.end];
const conflict = text => Object.assign(new Error(text),{status:409});
function inspect(state) {
 const chapters = Full.entries(state);
 const rows = chapters.flatMap(chapter => chapter.rows);
 const anchors = Anchors.sections(state,chapters);
 const bibliography = Full.references(state);
 const version = digest([chapters.map(c => [c.nodeId,c.title,c.part]), anchors.map(r => [r.nodeId,r.sectionId,r.sourceVersion]),bibliography]);
 return {rows, anchors, bibliography, version};
}
function read(snapshot, request) {
 const {state, revision} = snapshot;
 const template = templates.forState(state);
 let skill;
 if (request.includeSkill) {
  const name = template.family==='paper' ? 'manuscript-final-review' : template.defaultSkill;
  skill = fs.readFileSync(wiki.effective(null,request.projectId,name,template.family).file,'utf8');
 }
 if (template.family==='presentation') {
  const report = require('./presentation-review').packet(snapshot,request);
  if (!request.includeSkill) return report;
  const readVersion = digest([request.projectId,report,skill]);
  return readVersion===request.knownVersion ? {revision,readVersion,unchanged:true} : {...report,readVersion,skill};
 }
 const {rows,anchors,bibliography,version} = inspect(state);
 const common = {revision,expectedVersion:version};
 const offset = request.offset ?? 0;
 const limit = request.limit ?? 12;
 let data;
 if(request.view==='sentences'){
  const local=nodeId=>!!state.paperWorkflow?.nodes?.[nodeId]?.localDeliveries?.length;
  const all=Scanner.sentences(rows,state).filter(x=>(!request.nodeId||x.nodeId===request.nodeId)&&(request.sectionId===undefined||request.sectionId===x.sectionId));
  const next=Math.min(all.length,offset+limit);
  data={total:all.length,offset,complete:next>=all.length,nextOffset:next<all.length?next:null,items:all.slice(offset,next),
   ...(template.family==='paper'&&offset===0?{crossChapter:require('./paper-conclusions').audit(state)
    .filter(x=>!local(x.nodeId)&&!local(x.other)&&(!request.nodeId||x.nodeId===request.nodeId||x.other===request.nodeId)).slice(0,12)}:{}),
   instruction:'逐句判断作用、位置、必要性。段落设计按正文顺序提示，先核对对应关系。检查段落终点、重复、作者顾虑和多余防御，保留改变结论的必要条件及推动论证的转折。未命中提示也须审阅。只报告问题，按原句定位并给出修改建议。'};
 }else if(request.view==='terms'||request.view==='termSuggestions'){
  const book=Terms.glossary(state);
  let items;
  if(request.view==='terms'){
   items=request.nodeId?Terms.chapterRules(state,request.nodeId):book.groups.map(({preferred,terms,meaning,allowed})=>({preferred,terms,meaning,allowed}));
   const grouped=new Set(book.groups.flatMap(g=>g.terms));
   const local=request.nodeId?Terms.catalog(Terms.blocks(state,request.nodeId),book):null;
   for(const {name} of book.confirmed||[])if(!grouped.has(name)&&(!local||local.has(name)))items.push({preferred:name,terms:[name],status:'confirmedName'});
  }else{
   const blocks=Terms.blocks(state),byId=new Map(blocks.map(r=>[r.blockId,r]));
   items=Terms.suggestions(blocks,Terms.catalog(blocks,book),book)
    .filter(c=>!request.nodeId||c.names.some(n=>n.evidence.some(e=>byId.get(e.blockId)?.nodeId===request.nodeId)))
    .map(c=>({preferred:c.preferred,terms:c.names.map(n=>n.name),meaning:c.meaning,reason:c.reason,source:'ai',status:'pending',
     evidence:c.names.map(n=>{const e=n.evidence.find(e=>byId.get(e.blockId)?.nodeId===request.nodeId)||n.evidence[0];return {name:n.name,scope:n.scope,...e,nodeId:byId.get(e.blockId)?.nodeId};})}));
  }
  const next=Math.min(items.length,offset+limit);
  data={total:items.length,items:items.slice(offset,next),complete:next>=items.length,nextOffset:next<items.length?next:null};
 } else if (request.nodeId) {
  const row = anchors.find(r => r.nodeId === request.nodeId && r.sectionId === (request.sectionId || ''));
  if (!row) throw Error('成稿小节不存在');
  const next = Math.min(row.visible.length,offset + (request.chars || 800));
  data = {nodeId:row.nodeId,sectionId:row.sectionId,offset,text:row.visible.slice(offset,next),
   offsetBasis:'preview-text-utf16',nextOffset:next < row.visible.length ? next : null,complete:next >= row.visible.length};
 } else {
  const auto = Scanner.scan(rows,bibliography);
  if(template.family==='paper')auto.push(...Scanner.issues(rows,state));
  if(state.terminology?.groups?.length)auto.push(...Terms.findings(Terms.blocks(state),state.terminology));
  const semantic = Anchors.active(state,anchors);
  const locations = new Set(auto.map(item => JSON.stringify([item.kind,...position(item)])));
  const findings = request.view === 'semantic' ? semantic : [...auto,...semantic.filter(item => !locations.has(JSON.stringify([item.kind,...position(item)])))];
  const next = Math.min(findings.length,offset+limit);
  data = {total:findings.length,automaticCount:auto.length,semanticCount:semantic.length,offset,
   terminology:{rulesView:'terms',candidatesView:'termSuggestions',analysisSource:'read_terminology_source'},
   complete:next >= findings.length,nextOffset:next < findings.length ? next : null,
   items:findings.slice(offset,next).map(({id,kind,nodeId,sectionId,field,start,end,quote,message})=>({id,kind,nodeId,sectionId,...(field?{field}:{}),start,end,quote:quote.slice(0,240),...(quote.length>240?{quoteTruncated:true}:{}),message}))};
 }
 if (request.includeSkill) {
  data.skill = skill;
  // Shared by every paper preset, including projects with a locally upgraded skill.
  if (template.family==='paper') {
   data.reviewChecklist = fs.readFileSync(
    path.join(__dirname,'skills','manuscript-final-review','references','合稿验收清单.md'),'utf8');
   const reports=new Map();
   for(const row of rows){
    if(request.nodeId&&row.nodeId!==request.nodeId)continue;
    const receipt=state.paperWorkflow.nodes[row.nodeId].localDeliveries?.find(x=>x.sectionId===row.sectionId);
    if(!receipt)continue;
    const key=receipt.analysis.version+' '+receipt.writing.version;
    if(!reports.has(key))reports.set(key,{analysis:receipt.analysis.version,writing:receipt.writing.version,sections:[]});
    reports.get(key).sections.push({nodeId:row.nodeId,sectionId:row.sectionId});
   }
   if(reports.size)data.localReports=Array.from(reports.values());
  }
 }
 const readVersion = digest([version,request.projectId,request.nodeId,request.sectionId,offset,data]);
 if (readVersion === request.knownVersion) return {...common,readVersion,unchanged:true};
 return {...common,...data,readVersion};
}
function save(state, request) {
 const {anchors,version} = inspect(state);
 if (request.expectedVersion !== version) throw conflict('合稿已变化，请读取当前版本后复核');
 const byKey = new Map(anchors.map(r => [Anchors.key(r.nodeId,r.sectionId),r]));
 const scope = request.scope;
 const inScope = item => !scope || (item.nodeId === scope.nodeId && (scope.sectionId === undefined || (item.sectionId || '') === scope.sectionId));
 if (scope && !anchors.some(inScope)) throw Error('指定复核范围无有效成稿');
 const records = new Map(Anchors.active(state,anchors).filter(item => !inScope(item)).map(item=>[item.id,item]));
 for (const item of request.findings) {
  if (!inScope(item)) throw Error('蓝标超出本次复核范围');
  const row = byKey.get(Anchors.key(item.nodeId,item.sectionId || ''));
  if (!row || !item.quote?.trim() || !Number.isInteger(item.start) || !Number.isInteger(item.end) ||
    item.start < 0 || item.end <= item.start || item.end > row.visible.length || row.visible.slice(item.start,item.end) !== item.quote)
   throw conflict('蓝标位置与当前可见原句不符，请读取该节可见片段重新定位');
  const fields = {nodeId:row.nodeId,sectionId:row.sectionId,start:item.start,end:item.end,quote:item.quote,message:item.message};
  const id = 'ai-'+digest(position(fields)).slice(7,23);
  records.set(id,{id,kind:'internal',sourceVersion:row.sourceVersion,...fields});
 }
 state.finalReviewFindings = {items:[...records.values()]};
}
module.exports = {read,save};
