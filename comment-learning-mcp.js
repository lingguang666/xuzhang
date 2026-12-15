'use strict';

module.exports = ({store,tool,z,pid,str}) => {
  const learning=require('./comment-learning'), service=require('./comment-learning-service');
  const wiki=require('./wikiskill-workstation');
  const batch=z.string().regex(/^[a-f0-9]{64}$/);
  const skill=z.enum(Object.keys(learning.skills));
  tool('read_skill_learning','读取当前项目批注学习状态。cases 仅给批注位置、原话与实际修订，按 nextOffset 翻页；history 列出采用版本，round 查当时的案例。skill 返回本项目实际生效的技能。',{
    projectId:pid,topic:str.optional(),targetTemplateId:str.optional(),part:z.enum(['status','feedback','patterns','candidate']).default('status'),view:z.enum(['status','cases','skill','history','study','raw']).default('status'),batch:batch.optional(),skill:skill.optional(),nodeId:str.optional(),
    offset:z.number().int().nonnegative().default(0),limit:z.number().int().min(1).max(30).default(10),round:z.number().int().positive().optional(),history:z.boolean().default(false)
  },true,a=>a.view==='study'?wiki.step(store,{...a,action:'read'}):service.read(store,a));
  tool('record_skill_feedback','用户在对话中说“记录一下”时保存一个案例。关联现有批注用 commentId，可补充原话；对话中单独指出的反复问题用 text 和可选 nodeId。各模板共用，只记录。',{
    projectId:pid,requestId:z.string().min(8).max(120),commentId:str.optional(),text:z.string().max(6000).optional(),nodeId:str.optional()
  },false,a=>learning.record(store,a.projectId,a));
  tool('import_skill_feedback','把用户找到的批注作为一批原始反馈保存，逐条保留出处和原话；可指定目标模板及技能。只保存，不启动升级。',{
    projectId:pid,name:str,topic:str.optional(),targetTemplateId:str.optional(),skill:skill.optional(),
    feedback:z.array(z.object({source:str,text:str})).min(1).max(500)
  },false,a=>wiki.importFeedback(store,a));
  tool('start_skill_upgrade','用户要求升级时按一个 topic 或选定 caseIds 开启 WikiSkill 批次。read_skill_learning 的 status 列出主题。默认升级批注所属模板的技能，采用后供同类模板项目共用。status 返回模板和可选技能。', {
    projectId:pid,targetTemplateId:str.optional(),topic:str.optional(),caseIds:z.array(str).min(1).max(500).optional(),skill:skill.optional(),retryOf:batch.optional()
  },false,a=>wiki.start(store,a));
  tool('complete_skill_learning','按 WikiSkill 当前阶段提交。learn 提交带原始 feedback ID 的经验页。propose 提交完整 Markdown 或留空表示不改。与用户讨论候选差异后 finish 提交实际前后输出、评判和理由。', {
    projectId:pid,batch,action:z.enum(['learn','propose','finish']),request:str.optional(),
    patterns:z.array(z.object({name:str,content:str,sources:z.array(str).min(1)})).optional(),
    markdown:z.string().max(250000).optional(),reason:z.string().min(1).optional(),
    pairs:z.array(z.object({case_id:str,before:str,after:str,verdict:z.enum(['better','tie','worse']),regressions:z.array(str),requirement_checks:z.array(z.object({source:str,fulfilled:z.boolean(),evidence:str})).optional()})).optional()
  },false,a=>{if(a.action==='finish'&&(!a.pairs||!a.reason))throw Error('请提交本轮对照和讨论结果');return wiki.step(store,a);});
};
