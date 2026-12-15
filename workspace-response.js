'use strict';
const path=require('node:path');
const focused=require('./focused-read'),transfer=require('./workspace-transfer');
const composition=new Set(['read_chapter_composition','read_writing_sources','read_writing_packet']);
const fullJudgment=new Set(['read_results_workspace','read_argument_draft']);
const fullFigures=new Set([...fullJudgment,'read_methods_workspace']);
const fullThought=new Set([...fullFigures,'read_project_section']);
const compact=new Set(['read_project_section','read_argument_draft','read_supplement_notes','read_methods_workspace','read_chapter_checks']);
const conditional=new Set([...composition,'read_project_section','read_results_workspace','read_figure_workspace']);
const bounded=new Set(['read_skill_learning','read_material_analysis','read_task_context','read_materials','read_material_preview','read_bibliography','read_manuscript_section','read_comments','read_text_strikes','read_text_colors','read_text','read_project','read_project_section','read_argument_draft','read_supplement_notes','read_methods_workspace','read_thought_map','read_thought_map_history','read_chapter_composition','read_writing_sources','read_writing_packet','read_section_manuscript','read_research_judgment','read_research_judgment_history','read_results_workspace','read_chapter_checks','read_figure_workspace','read_workspace_item']);

// The complete workspace response contract lives here. Transport registration
// never needs to know chapter fields, history, projection order or tool families.
function create({row,loadAssets,boundedRead,learningResponse}) {
 return function prepare(name,input,value) {
  // Projection must not mutate a reducer's cached result or the project snapshot.
  let result=value==null?value:structuredClone(value),cached,files;
  const snapshot=()=>cached??=row(input.projectId);
  const state=()=>snapshot().state;
  const assets=()=>files??=loadAssets(state().assetsProject||input.projectId);
  if(name==='read_project'&&result){
   const templates=require('./template-features');
   result.templateFeatures={family:templates.family(state()),readWith:'read_template_capabilities'};
   result.deliveryPolicy=templates.policy;
   const workflowMode=state().project?.input?.workflowMode||'guided';
   result={...result,workflowMode,workflowInstruction:workflowMode==='flexible'
    ?'按用户本次任务处理，不强制两技能阶段顺序'
    :'讨论留在对话里，按需读取材料和写作方案；准备成稿时在对话检查。'};
   if(require('./material-analysis').primary(state()))result.workflowInstruction='在对话中分析，需核对材料时只读相关部分，按要求保存采用的判断。';
  }
  if(input.view==='full'&&result&&input.nodeId&&(composition.has(name)||name==='read_results_workspace'&&['plan','manuscript'].includes(input.stage))){
   result={...result,writingBrief:require('./writing-brief').read(state(),input.nodeId),
    conversationCheck:require('./chapter-workflow').packet(state(),assets(),input.nodeId,'compose')};
  }
  if(input.projectId&&result&&['read_project','read_project_section'].includes(name)){
   result={...result,pendingConversationChecks:Object.entries(state().chapterCheckRequests||{})
    .filter(([,request])=>request.status==='pending')
    .map(([nodeId])=>({nodeId,readWith:'read_chapter_workflow',trigger:'compose',instruction:'用户已进入成稿编排，请在对话执行完整性检查；完成后调用 save_chapter_checks(mode=receipt)'}))};
  }
  if(name==='read_argument_draft'&&result){
   result={...result,workflow:{readWith:'read_chapter_workflow',trigger:'discuss'},materials:{readWith:'read_materials',nodeId:input.nodeId}};
    if(require('./material-analysis').active(state()))result.currentAnalysis={label:require('./material-analysis').primary(state())?'本接口为原论证草稿':'可关联本章资料分析',readWith:'read_material_analysis',saveWith:'save_material_analysis'};
   if(input.view!=='full'){delete result.history;if(result.document)delete result.document.checks;}
  }
   if(name==='read_writing_sources'&&require('./material-analysis').active(state())){
    if(result.sources)result.sources=result.sources.map(source=>source.key.startsWith('analysis.')?{
     key:source.key,version:source.version,title:source.text.split('\n',1)[0].slice(0,140),
     findingId:source.key.slice('analysis.'.length),readWith:'read_material_analysis'
    }:source);
    else {
     const findings=require('./material-analysis').entries(state(),input.nodeId);
     result.chapterAnalysis={readWith:'read_material_analysis',nodeId:input.nodeId,items:findings.map(x=>({key:'analysis.'+x.id,findingId:x.id,title:x.finding.slice(0,140)}))};
     for(const section of result.sections||[])if(section.decisions)section.decisions=section.decisions.filter(d=>d.origin!=='material-analysis');
    }
   }
  if(name==='read_methods_workspace'&&input.view!=='full'&&result){delete result.review;delete result.readiness;}
  if(input.view==='full'&&input.nodeId&&result&&typeof result==='object'&&fullThought.has(name)){
   const s=state(),n=s.blueprint.nodes.find(x=>x.id===input.nodeId);
   if(n&&fullJudgment.has(name)&&s.paperWorkflow?.nodes?.[n.id]?.resultsConfig)
    result={...result,researchJudgment:require('./research-judgment').packet(s,n)};
   if(n&&fullFigures.has(name))result={...result,figureWorkspace:{...require('./figure-workspace').packet(s,n),skillPath:path.join(__dirname,'skills/argument-refinement/references/figure-production.md')}};
   if(input.projectId)result={...result,thoughtContext:require('./thought-map').context(s,input.nodeId)};
  }
  if(compact.has(name))result=transfer.compact(result);
  if(input.projectId&&input.nodeId)result=focused.project(name,input,result,state());
  if(input.nodeId && ['read_writing_packet','read_section_manuscript','read_chapter_composition'].includes(name)){
   const rules=state().terminology?.groups?.length?require('./terminology').chapterRules(state(),input.nodeId,JSON.stringify(result)):[];
   if(rules.length)result={...result,terminology:rules};
  }
  if(input.projectId&&result&&!Array.isArray(result))result={...result,projectId:input.projectId,name:state().project?.name||'续章入门示例'};
  if(learningResponse)result=learningResponse(name,input,result);
  if(conditional.has(name))result=focused.conditional(name,input,result);
  if(require('./task-context').conditionalReads.has(name))result=require('./task-context').conditional(name,input,result);
  if(bounded.has(name))result=boundedRead(result,input.projectId);
  return result;
 };
}
module.exports={create};
