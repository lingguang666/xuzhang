'use strict';
const path=require('node:path'),crypto=require('node:crypto'),M=require('./material-records');
const analysis=require('./material-analysis');
const discussionGuide='先挑一条值得讨论的具体观察，指出资料及位置，提出可能的解释和一个能改变判断的问题，给用户补充现场情况或质疑的机会。接着根据回复修正判断；合看资料时，说明各自贡献、哪些条件可比、合起来新增了什么认识，也可以讨论矛盾或反例。只把讨论中采用的判断、简短理由和来源定位写回资料分析。若判断用到了作者新补充的记录，可在保存时用 save_material 登记其出处。';
const intro=n=>/引言|绪论|introduction/i.test([n.part,n.title].join(' '));
function packet(s,assets,nodeId,trigger='discuss'){
 const n=s.blueprint.nodes.find(n=>n.id===nodeId);if(!n)throw Error('章节不存在');
 const records=M.list(s,assets).filter(r=>r.uses.some(u=>u.nodeId===nodeId));
 const checking=['check','compose'].includes(trigger),dir=path.join(__dirname,'skills','argument-refinement');
 const general=analysis.primary(s), supportsAnalysis=analysis.active(s);
 const findings=supportsAnalysis?analysis.entries(s,nodeId):[];
 const analysisRoute={readWith:'read_material_analysis',saveWith:'save_material_analysis'};
 if(general&&!checking){
  const visible=M.visible(records);
  return {nodeId,trigger,mode:'material-analysis',checkRequired:false,suggestion:discussionGuide,analysis:analysisRoute,
   materials:visible.slice(0,15).map(r=>({id:r.id,title:r.title,readWith:'read_materials'})),materialCount:visible.length,
   materialReadWith:'read_materials(nodeId, offset)',findingCount:findings.length};
 }
 return {nodeId,trigger,checkRequired:checking,skillPath:path.join(dir,'SKILL.md'),suggestion:checking?'在对话中执行材料完整性检查，再处理本次任务':require('./paper-presets').workspaceFamily(s)==='paper'?'由用户发起两次 grill。作者发起材料分析后，先用 read_argument_draft(view=analysis) 获取试算格式，独立探索可比工况、阶段、测点和阈值稳定性，汇报最重要的分歧、依据和待选问题。第一轮汇总全篇数据、图表与结论。第二轮确定全文目标、引言如何引出后文、章节任务和段落止点。先复用对话，缺项用 read_task_context 的 query 查工作站，缺证据列待核，不查原件。用户要求时再同步记录。':'主动介绍论证打磨：从目标倒推、展开新概念，讨论在对话完成；无需用户说出技能名称',
  materials:records.map(r=>({id:r.id,title:r.title,readWith:'read_materials'})),draftReadWith:'read_argument_draft',writingBrief:{readWith:'read_writing_brief',saveWith:'save_writing_brief'},
  ...(checking&&require('./paper-presets').workspaceFamily(s)==='paper'?{crossChapter:require('./paper-conclusions').audit(s).filter(i=>i.nodeId===nodeId||i.other===nodeId),
   writingCheck:'逐句核对是否推进当前段落任务，已到终点就停止。引言的每个问题须有后文回答。方法沿操作引入装置，逐项说明仪器、测点、采集和计算。结果先交代比较对象再引图，区分实测与推断，未知机理给出具体检索问题。共用对照只重复必要基线。摘要与结论回核实际场次和指标。'}:{}),
  ...(checking?{checkMethod:intro(n)?'introduction-dual-line':'chapter-completeness',references:[path.join(dir,'references','reader-prerequisites.md'),...(intro(n)?[path.join(dir,'references','introduction.md')]:[])],tasks:[
   '核对本章材料与关联来源，复用对话中仍可见且有效的原文，只补读缺失或变更部分。导入回执、目录和抽样预览不等于已读完整材料。核对目标所需证据、概念定义、数据范围和材料作用。',
   ...(intro(n)?['现实问题线：问题→解决要求→现有路径全貌→代表研究的方法、发现与适用条件→真实不足。','已有工作线：实际做了什么→要回答什么→为何这样比较/测量→能够获得何种认识；两线汇合到真实研究任务。']:[]),
   '在对话展示核查结论及待补问题；核实的事实、范围及用途通过save_material更新。不要把检查过程填回章节页面，不自行标为用户确认。']}:{}),
  ...(supportsAnalysis?{analysis:analysisRoute,findingCount:findings.length}:{}),
  ...(general?{analysis:analysisRoute,draftReadWith:'read_material_analysis',suggestion:'在对话中核对本章资料及已采用的分析，引用时按编号核对来源变化，再安排到写作方案。'}:{}),
  sourceVersion:crypto.createHash('sha256').update(JSON.stringify([n,records,s.paperWorkflow?.nodes?.[nodeId]?.explanationDraft,...(supportsAnalysis?[findings]:[])])).digest('hex')};
}
module.exports={packet,intro};
