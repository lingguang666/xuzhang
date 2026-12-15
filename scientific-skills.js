'use strict';
const path=require('node:path'),fs=require('node:fs');
const figureNames=['scientific-visualization','academic-figure-skill','publication-chart-skill'];
const names=['exploratory-data-analysis','statistical-analysis','aeon',...figureNames];
const routes={materials:['exploratory-data-analysis','scientific-visualization'],explanations:names,argument:names,logic:names,reasoning:['statistical-analysis','scientific-visualization'],figures:figureNames,plan:figureNames,manuscript:figureNames};
function packet(stage){
 const selected=routes[stage]||names;
 return {scope:'whole-manuscript',figureSkills:figureNames.map(name=>({name,path:path.join(__dirname,'skills',name,'SKILL.md'),installed:fs.existsSync(path.join(__dirname,'skills',name,'SKILL.md'))})),figureWorkflowPath:path.join(__dirname,'skills/argument-refinement/references/figure-production.md'),figurePrompt:stage==='plan'||stage==='manuscript'?'进入成稿前主动提示是否使用作图技能，扫描图表需求；已明确请求作图则直接执行。':'用户主动提出作图/拼图/图位时读取figureWorkflowPath执行。',adapterPath:path.join(__dirname,'skills/argument-refinement/references/experimental-data-analysis.md'),stage:stage||'unspecified',skills:selected.map(name=>({name,path:path.join(__dirname,'skills',name,'SKILL.md'),installed:fs.existsSync(path.join(__dirname,'skills',name,'SKILL.md'))})),instruction:'先读取adapterPath，再按当前任务读取相关skill；不一次加载所有正文。安装状态仅指技能文件，运行前检查所用Python依赖。首次材料阶段仅质量检查与基础配图，深入分析在获准进入后续阶段执行。保留原始数据、参数及脚本，研究判断在对话中确认，工作站保存结果和来源。'};
}
module.exports={names,figureNames,packet};
