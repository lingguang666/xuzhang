// Transport-only projections. Persistence and write guards remain unchanged.
const crypto=require('node:crypto');
const version=x=>'sha256:'+crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const ref=(kind,id,title,data,extra={})=>({kind,id,title,version:version(data),...extra,readWith:'read_workspace_item'});
function related(s,n,scope='chapter'){
 const w=s.paperWorkflow?.nodes?.[n.id]||{},R=require('./results-workspace'),F=require('./figure-workspace'),J=require('./research-judgment');
 const sections=(R.config(s,n)?.sections||[]).filter(x=>x.enabled),selected=sections.filter(x=>scope==='chapter'||x.id===scope),section=selected[0];
 const rows=R.config(s,n)?R.compositionRows(R.read(s,n,'chapter','plan')):[],ids=new Set(rows.filter(x=>scope==='chapter'||x.sectionId===scope).flatMap(x=>x.figureIds));
 const sourceChanged=!!w.figureWorkspace?.source&&w.figureWorkspace.source!==F.source(s,n),j=J.packet(s,n);
 return {arguments:selected.map(x=>{const d=R.read(s,n,x.id,'argument'),r=R.readiness(s,n,x.id);return ref('argument',x.id,x.title,d,{validity:{sourceTracked:!!d.sourceSnapshot,sourceChanged:!!d.sourceSnapshot&&d.sourceSnapshot!==R.source(s,n,x.id),materials:r.materials,explanations:r.explanations}})}),
 judgment:ref('judgment','current','研究判断',j,{scope:'chapter',validity:{exists:j.started,sourceChanged:j.stale,hasDecision:!!j.decision,ready:j.ready}}),
 figures:(w.figureWorkspace?.document?.items||[]).filter(x=>scope==='chapter'||ids.has(x.id)||[scope,section?.title,section?.title?.split(/\s+/)[0]].filter(Boolean).includes(x.location)).map(x=>ref('figure',x.id,x.title,x,{status:x.status,validity:{sourceTracked:!!w.figureWorkspace?.source,sourceChanged,dataChecked:!!x.dataCheck?.trim(),visualChecked:!!x.visualCheck?.trim(),hasOutput:!!x.output?.trim(),ready:!sourceChanged&&x.status==='ready'&&!!x.output?.trim()&&!!x.dataCheck?.trim()&&!!x.visualCheck?.trim()}})),
 thought:{readWith:'read_thought_map',nodeId:n.id,scope:'chapter'}};
}
function conditional(name,a,p){
 // The three writing projections depend on their content, not unrelated project edits.
 const {knownVersion,knownVersions,...scope}=a;
 const {revision,updatedAt,...content}=p;
 const relevant=['read_chapter_composition','read_writing_sources','read_writing_packet'].includes(name)?content:p;
 const v=version([name,scope,relevant]);return knownVersion===v?{projectId:a.projectId,nodeId:a.nodeId,revision:p.revision,readVersion:v,unchanged:true}:{...p,readVersion:v,unchanged:false};}

function project(name,a,p,s){const n=s.blueprint?.nodes?.find(x=>x.id===a.nodeId);if(!n||a.view==='full')return p;
 if(name==='read_project_section'&&a.section==='argument'&&require('./material-analysis').primary(s))
  return {...p,content:{node:{id:n.id,title:n.part||n.title,question:n.question},materials:{readWith:'read_materials',nodeId:n.id},
   workflow:{readWith:'read_chapter_workflow',trigger:'discuss'},lookup:{analysis:'read_material_analysis',legacyDraft:'read_argument_draft'}}};
 if(name==='read_results_workspace'){const R=require('./results-workspace');const q={conversationCheck:p.conversationCheck,revision:p.revision,scope:p.scope,sectionId:a.sectionId,readiness:p.readiness,confirmation:p.confirmation,sourceSnapshot:p.sourceSnapshot,planSourceSnapshot:p.planSourceSnapshot,historySummary:p.historySummary,related:related(s,n,a.sectionId||'chapter')};
 if(a.stage){q.stage=a.stage;q.documents=p.documents;if(p.writingPreparation)q.writingPreparation={ready:p.writingPreparation.ready,issues:p.writingPreparation.issues,planToken:p.writingPreparation.planToken,sourceToken:p.writingPreparation.sourceToken,readWith:'read_writing_packet'};if(a.sectionId!=='chapter'){q.related.arguments=q.related.arguments.filter(x=>x.id===a.sectionId);q.explanationReview=p.explanationReview;}}
 else q.stages=Object.keys(p.documents).map(stage=>({stage,readWith:'read_results_workspace'}));
 return q;}
 if(name==='read_project_section'&&a.section==='argument'){const c=p.content;return {...p,content:{node:{id:n.id,part:n.part,title:n.title,question:n.question,claim:n.claim},materials:{readWith:'read_materials',nodeId:n.id},workflow:{readWith:'read_chapter_workflow',trigger:'discuss'},chapterArrangement:c.chapterArrangement,related:related(s,n),lookup:{draft:'read_argument_draft',analysis:'read_material_analysis',methods:'read_methods_workspace',details:'read_project_section(view=full)'},instruction:'当前论证目录；按任务展开具体论证或阶段，完整原文可用view=full读取。'}};}
 if(name==='read_figure_workspace')return {revision:p.revision,expectedBase:p.expectedBase,source:p.source,stale:p.stale,summary:p.summary,historyTotal:p.historyTotal,items:related(s,n).figures,instruction:'默认返回图件目录。单图或字段用read_workspace_item；保存整份图件文档前以view=full读取，不能用目录覆盖文档。'};
 if(name==='read_chapter_composition'&&p.sources)return {...p,sources:p.sources.map(x=>({key:x.key,version:x.version,title:x.text.slice(0,80),readWith:'read_workspace_item',kind:'source',id:x.key}))};
 return p;
}
function item(s,a){const n=s.blueprint.nodes.find(x=>x.id===a.nodeId);if(!n)throw Error('章节不存在');const w=s.paperWorkflow?.nodes?.[n.id]||{},R=require('./results-workspace');let d;
 if(a.kind==='figure')d=w.figureWorkspace?.document?.items?.find(x=>x.id===a.id);
 else if(a.kind==='argument'){if(!R.config(s,n)?.sections.some(x=>x.id===a.id&&x.enabled))throw Error('小节不存在');d=R.read(s,n,a.id,'argument');}
 else if(a.kind==='judgment'){if(a.id!=='current')throw Error('研判编号无效');d=require('./research-judgment').packet(s,n);}
 else if(a.kind==='source')d=require('./chapter-composition').catalog(s,n).find(x=>x.key===a.id);
 if(!d)throw Error('资料不存在');const fields=a.fields||[];if(fields.some(k=>!Object.hasOwn(d,k)))throw Error('请求字段不存在');const selected=fields.length?Object.fromEntries(fields.map(k=>[k,d[k]])):d;
 const v=version([a.projectId,a.nodeId,a.kind,a.id,fields,selected]);return a.knownVersion===v?{kind:a.kind,id:a.id,version:v,unchanged:true}:{kind:a.kind,id:a.id,version:v,unchanged:false,document:selected,availableFields:Object.keys(d)};
}
module.exports={project,item,version,conditional,related};
