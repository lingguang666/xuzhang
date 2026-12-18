'use strict';

const learning = require('./comment-learning');
const templates = require('./template-skill-catalog');
const wiki=require('./wikiskill-workstation'),fs=require('node:fs');
const writingReads = new Set(['read_manuscript_section','read_section_manuscript','read_writing_sources','read_writing_packet','read_writing_brief','read_chapter_composition','read_presentation']);
const argumentReads = new Set(['read_argument_draft','read_material_analysis','read_research_judgment','read_methods_workspace']);
const fail = (message,status) => { throw Object.assign(Error(message),{status}); };

function read(store, input) {
  const id=input.projectId, template=wiki.profile(store,id);
  switch(input.view || 'status') {
    case 'raw': return wiki.raw(id,input.topic,input.offset,input.limit);
    case 'cases': {
      const report=learning.cases(store,id,input);
      if(!input.offset && input.batch && report.phase==='requested' && !input.history && !input.round) report.instruction=learning.instruction;
      return report;
    }
    case 'skill': {
      const target=input.targetTemplateId ? templates.forPreset(input.targetTemplateId) : template;
      const skill=input.skill || target.defaultSkill;
      const head=wiki.effective(store,id,skill,target.family);
      const base=learning.skillText(store,id,skill,input.nodeId);
      return {skill,rules:base.rules,markdown:head.version?fs.readFileSync(head.file,'utf8'):base.markdown,referenceDirectory:require("node:path").dirname(templates.factory(skill)),scope:head.scope,version:head.version};
    }
    case 'history': return {...learning.history(store,id),template,targets:templates.targets(),studies:wiki.history(id),topics:wiki.topics(id),adopted:[...template.skills.map(s=>s.id),'project'].map(k=>wiki.effective(store,id,k,template.family)).filter(x=>x.version)};
    case 'status': return {...learning.status(store,id),engine:'WikiSkill',template,targets:templates.targets(),topics:wiki.topics(id),studies:wiki.history(id)};
    default: fail('未知的批注学习视图',400);
  }
}
function present(store,name,input,result) {
  if(!input.projectId||!result||Array.isArray(result))return result;
  // Task context projects its own versioned rules. Never append unbudgeted text.
  if(name==='read_task_context'||(name==='read_writing_brief'&&input.view))return result;
  if(input.view==='focused'&&name==='read_manuscript_section'){
    const s=store.get(input.projectId).state;
    const locks=(s.originalLocks||[]).filter(r=>r.nodeId===input.nodeId&&(r.sectionId||'')===(input.sectionId||''));
    return locks.length?{...result,protectedOriginals:locks}:result;
  }
  if(input.view==='focused'&&(name==='read_material_analysis'||
     (name==='read_chapter_workflow'&&input.trigger==='discuss')))return result;
  let skill;
  if(name==='read_final_review'||name==='read_presentation'&&input.review)skill='manuscript-final-review';
  else if(name==='read_chapter_workflow')skill=input.trigger==='compose'?'argument-to-manuscript':'argument-refinement';
  else if(writingReads.has(name))skill='argument-to-manuscript';
  else if(argumentReads.has(name))skill='argument-refinement';
  else if(name==='read_results_workspace')skill=['plan','manuscript'].includes(input.stage)?'argument-to-manuscript':'argument-refinement';
  const common=['read_project','read_project_section','read_requirement','read_text'].includes(name);
  const taskRead=['read_drama_production','read_drama_video_template','search_requirements','read_requirement','read_text'].includes(name);
  if(!common&&!skill&&!taskRead)return result;
  const template=wiki.profile(store,input.projectId);
  if(template.family!=='paper'&&(skill||taskRead))skill=template.defaultSkill;
  const keys=skill?[skill,'project']:[...template.skills.map(s=>s.id),'project'];
  const heads=keys.map(k=>wiki.effective(store,input.projectId,k,template.family)).filter(x=>x.version||x.skill===skill&&template.family!=='paper'||name==='read_project'&&x.skill!=='project');
  if(heads.length){
    const pointers=heads.map(({skill,scope,version,sha256,file})=>({skill,scope,version,sha256,skillPath:file}));
    result={...result,wikiSkills:pointers,skillInstruction:'按当前任务读取采用版本。skillPath 或 read_skill_learning(view=skill,skill=对应名称) 返回最新技能。'};
    const main=heads.find(x=>x.skill===skill);
    if(main&&result.skillPath)result.skillPath=main.file;
    if(result.skillPaths)result.skillPaths={...result.skillPaths,...Object.fromEntries(heads.map(x=>[x.skill,x.file]))};
  }
  if(name==='read_project'&&template.family==='paper'){
    return {...result,rulesWith:'read_task_context(include=[rules])'};
  }
  if(template.family==='paper'&&skill){
    result={...result,skillInstruction:'论文写作以 paperRules 为统一入口，执行核心规则、项目要求及本次阶段细则。原技能路径仅供溯源和读取参考文件。',paperRules:require('./rule-center').resolve(store,input.projectId,skill||'core',input.nodeId)};
  }
  if(template.family==='paper'&&skill==='argument-refinement'){
    const {research='',report=''}=require('./paper-studio').data(store.get(input.projectId).state);
    result.wholePaper={research,report,saveWith:'save_argument_draft 的 wholePaper 字段。按研究问题串联全文数据、解释、图表和结论。'};
  }
  if(template.family==='paper'&&skill==='argument-to-manuscript'){
    const s=store.get(input.projectId).state;
    const id=input.nodeId||input.chapterId||result.nodeId||result.node?.id;
    const B=require('./writing-brief');
    const nodes=s.blueprint?.nodes||[];
    const node=nodes.find(n=>n.id===id);
    const studio=require('./paper-studio');
    result.paperPlan=studio.compose(s,node);
    const links=require('./paper-conclusions').compose(s,id);
    if(links.length){
     result.paperPlan.argumentLinks=links;
     if(links.some(x=>x.status!=='confirmed'))result.paperPlan.review='待复核的段落先核对依据，暂不据此成稿。';
    }
    if(name==='read_chapter_workflow'){
      result.termCandidates=studio.candidates(s).slice(0,30);
      result.termHelp='核对本章候选、专业词及缩写。通过 read_writing_brief 读取术语及表达，由用户确认译名后再更新。';
    }
    if(name==='read_writing_brief'){
      const {research,report,...editable}=studio.data(s);
      result.studio=editable;
      result.termCandidates=studio.candidates(s).slice(0,100);
      result.studioHelp='写作方案和翻译共用 save_writing_brief 的 studio 字段。数组按完整列表保存，保留未改条目。中英文按语境判断，不自动确认候选词。';
    }
    const rows=node?B.paragraphs(B.read(s,id)):[];
    result.paragraphDesign={fields:B.paragraphFields,rows,instruction:'成稿前按本节认识自动设计段落，按需使用各字段。用 save_writing_brief 将数组序列化为 document.paragraphPlan，保留其余方案字段。完成段落任务即结束，不提前展开后文问题。已有正文局部修改时只调整相关段落。'};
    result.protectedOriginals=(s.originalLocks||[]).filter(r=>!id||r.nodeId===id||r.blockId);
    require('./paper-rule-trace').note(store,input.projectId,id,result.paperRules.version,name);
    result.writingInputs=require('./argument-draft').forWriting(s,id);
    if(name==='read_chapter_workflow')result.draftReadWith='成稿只取 writingInputs，顾虑留在写作方案中。';
  }
  if(template.family==='paper'&&name==='read_final_review'&&!result.unchanged){
   result.sentenceReview='用 read_final_review(view=sentences) 分页核对每句话的作用、位置和必要性。程序命中仅作提示，保持必要限定和有效转折。';
  }
  const rules=learning.activeRules(store,input.projectId,null,input.nodeId)
    .filter(r=>(r.skill==='project'||r.skill===skill)&&(input.nodeId||!r.nodeId));
  return rules.length?{...result,projectSkill:{rules:rules.map(({id,skill,text,nodeId})=>({id,skill,text,nodeId}))}}:result;
}

module.exports={read,present};
