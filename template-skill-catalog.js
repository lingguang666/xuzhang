'use strict';
const path=require('node:path');
const presets=require('./paper-presets');
const families={
  paper:{label:'论文',skills:['argument-to-manuscript','argument-refinement','manuscript-final-review']},
  general:{label:'通用文稿',skills:['general-writing']},
  presentation:{label:'PPT',skills:['presentation-delivery']},
  drama:{label:'漫剧',skills:['drama-creation']},
  software:{label:'编程看板',skills:['software-delivery']}
};
const names={project:'项目工作方法','argument-refinement':'论证打磨','argument-to-manuscript':'论证到成稿','manuscript-final-review':'成稿检查',
  'general-writing':'资料分析与文稿写作','presentation-delivery':'汇报页面与讲解稿','drama-creation':'剧本与分镜','software-delivery':'需求与交付验收','template-method':'模板工作方法'};
function describe(family){
  const profile=Object.hasOwn(families,family)?families[family]:{label:'自定义模板',skills:['template-method']};
  return {family,label:profile.label,defaultSkill:profile.skills[0],skills:profile.skills.map(id=>({id,label:names[id]}))};
}
const forState=state=>describe(presets.workspaceFamily(state));
function forPreset(id) {
  presets.get(id);
  return describe(presets.presetFamily(id));
}
function targets() {
  const byFamily = new Map();
  for (const preset of presets.presets) {
    const template = forPreset(preset.id);
    if (!byFamily.has(template.family)) byFamily.set(template.family, {...template, templateId:preset.id});
  }
  return [...byFamily.values()];
}
function factory(skill){
  if(!Object.hasOwn(names,skill))throw Error('未知技能');
  if(skill==='project'||skill==='template-method')return path.join(__dirname,'wikiskill-project.md');
  if(families.paper.skills.includes(skill))return path.join(__dirname,'skills',skill,'SKILL.md');
  return path.join(__dirname,'template-methods',skill+'.md');
}
module.exports={families,names,describe,forState,forPreset,targets,factory};
