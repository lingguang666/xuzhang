(function(root){
'use strict';
const reasoningPolicy='通用论证规则见argument-refinement；成稿规则见argument-to-manuscript。';
const projectGuide={"version": 1, "title": "技能入口", "intro": "", "items": [], "policy": ""};
const readerWorkflow={"version": 8, "scope": "", "preparation": [], "criteria": [], "statuses": ["具备成稿条件", "可以部分成稿", "需要继续论证"], "sections": [], "instruction": "读取已安装技能与本项目要求。"};
const fields=[['question','研究问题与意义'],['claim','核心主张'],['facts','已知事实与约束'],['evidence','关键证据与核查状态'],['boundary','适用边界与反例'],['argument','论证顺序'],['openQuestions','待解问题'],['terms','统一术语、缩写与单位'],['allocation','正文、图注、方法与补充材料的安排']];
const rules=[];
const manuscriptRules=[];
const presets=[
 {id:'presentation',workspaceFamily:'presentation',name:'口头汇报 · PPT与讲解稿',type:'general',description:'论证、逐页汇报方案、页面排版示意和配套讲解稿；支持独立PPT导出。',chain:'研究认识 → 听众理解 → 逐页展示与讲述',order:'在对话讨论，保存采用的页面与讲稿。',sections:[['背景与问题','为什么需要研究？'],['研究内容与方法','打算怎样解决？'],['总结与安排','希望获得什么认识？']]},
 {id:'writing-general',name:'通用写作',type:'general',description:'开题报告、课程论文及其他写作。在对话中分析资料，按自定章节组织成稿。',chain:'章节任务 → 单份与多份资料分析 → 写作方案 → 成稿',order:'确认章节后，从具体资料开始讨论，保存采用的判断及依据，再安排怎样写。',sections:[['写作背景与目标','为什么写，要回答什么？'],['分析与论证','哪些材料支持哪些认识？'],['总结与后续安排','形成什么认识或行动？']]},
 {id:'software-board',name:'编程 · 设计说明',type:'software',description:'记录对象、属性、规则和功能，查看数值、变化条件及其相互影响。',sections:[]},
 {id:'paper-research',name:'研究论文',type:'research',description:'从研究问题与实验结果，组织发现、解释及意义。',chain:'研究需要 → 未解决问题 → 研究方案 → 关键证据 → 意义与边界',order:'先整理结果，再组织引言和结论；摘要由全文提炼。',sections:[['引言','为何值得研究，具体缺口是什么？'],['材料与方法','如何得到结果，能否复现？'],['结果与讨论','哪些发现回答研究问题，数据怎样支持解释，与已有研究有什么关系？'],['结论','主要发现、意义与适用范围是什么？'],['摘要','用最短的证据链概括全文。']]},
 {id:'paper-methods',name:'方法论文',type:'methods',description:'提出方法，检验公平比较、可复现性与适用条件。',chain:'任务 → 现有方法的不足 → 新方法 → 公平评价 → 可复现性 → 适用边界',order:'先明确方法，再整理比较与验证结果，最后形成引言和摘要。',sections:[['引言','现有方法在哪个任务中存在什么具体不足？'],['方法','关键设计、假设、实现与复现条件是什么？'],['评价与结果','基线、指标和设置是否公平，优势由什么证据支持？'],['讨论','失败情况、资源代价及适用条件是什么？'],['结论','方法解决了什么问题？'],['摘要','概括方法、关键验证与使用价值。']]},
 {id:'paper-review',name:'综述论文',type:'review',description:'按问题综合文献，呈现共识、分歧和有依据的判断。',chain:'范围 → 组织原则 → 证据综合 → 分歧与缺口 → 有依据的立场 → 开放问题',order:'先确定范围和文献组织原则，再综合证据；避免逐篇罗列。',sections:[['范围与问题','覆盖什么主题、时间范围及纳入标准？'],['文献组织与证据','按机制、方法或应用建立怎样的分类？'],['主题综合','不同研究在哪些结论上相互支持或冲突？'],['分歧与研究缺口','差异来自条件、方法还是证据不足？'],['展望与结论','哪些问题值得继续研究，依据是什么？'],['摘要','概括范围、综合判断与价值。']]}
];
function get(id){const p=presets.find(p=>p.id===id);if(!p)throw Error('不支持的论文模板');return p}
function context(id='paper-research'){get(id);return {templateId:id,templateVersion:1,language:'zh',journal:'generic',targetJournal:'',wordLimit:'',...Object.fromEntries(fields.map(([id])=>[id,'']))}}
function validate(v){if(!v||typeof v!=='object'||Array.isArray(v))throw Error('论文设置格式无效');if(['software','drama'].includes(get(v.templateId).type))throw Error('编程模板不能使用论文设置');if(v.templateVersion!==1)throw Error('论文模板版本不支持');if(!['zh','en','zh-to-en'].includes(v.language)||!['generic','nature','nature-family','nat-comms','nat-mach-intell'].includes(v.journal))throw Error('论文语言或期刊类型无效');for(const f of ['targetJournal','wordLimit',...fields.map(([id])=>id)])if(typeof v[f]!=='string'||v[f].length>100000)throw Error('论文字段无效：'+f);return v}
function initial(input){return input.论文设置?structuredClone(validate(input.论文设置)):undefined}
function effective(s){return s.paper||s.project?.input?.论文设置||(!s.project?context():null)}
function commentRoles(s){return hasMentorComments(s)?['mine','mentor','ai']:['mine','ai']}
function commentRole(s,c,authors={}){
 if(c.authorRole==='ai')return 'ai';
 if(!hasMentorComments(s))return 'mine';
 return authors[c.author||'未署名']||(c.author==='我'||c.id.startsWith('N-')?'mine':'mentor');
}
function hasMentorComments(s){
 const id=s.project?.input?.模板||effective(s)?.templateId;
 const preset=presets.find(p=>p.id===id);
 return preset?['research','methods','review'].includes(preset.type)||preset.workspaceFamily==='paper':!id&&s.project?.input?.作品类型==='论文';
}
function presetFamily(id){
 const preset=presets.find(p=>p.id===id);
 if(preset?.workspaceFamily)return preset.workspaceFamily;
 if(['software','drama'].includes(preset?.type))return preset.type;
 return preset?.type==='general'?'general':'paper';
}
function workspaceFamily(s){
 const base=presetFamily(s.project?.input?.模板||effective(s)?.templateId);
 if(base==='software'||base==='drama')return base;
 if(s.workspaceFormat==='presentation'||(!s.workspaceFormat&&(base==='presentation'||s.presentation)))return 'presentation';
 return base==='presentation'?'paper':base;
}
function generalWriting(s){return workspaceFamily(s)==='general'}
function packet(s){const c=effective(s);if(!c)return null;validate(c);const p=get(c.templateId);return {settings:c,templateName:p.name,rules,manuscriptRules,readerWorkflow,projectGuide,argumentChain:p.chain,draftingOrder:p.order,missingInputs:fields.filter(([k])=>!c[k].trim()).map(([,label])=>label),routing:{functions:[generalWriting(s)?{id:'argument',name:'资料分析',readWith:'read_chapter_workflow'}:{id:'argument',name:'论证打磨',skill:'nature-writing'},{id:'manuscript',name:'成稿编排',skill:'argument-to-manuscript'}],selection:'按本次任务选用，可同时使用，无先后阶段',task:'manuscript',paper_type:p.type,journal:c.journal,language:c.language,note:c.language==='zh'?'保持中文；不要因skill中的zh-to-en默认映射自动翻译。':'按用户选择处理语言；章节随本次任务选择。'},source:{skillVersion:'1.5.0',presetVersion:1,manifest:'nature-writing/manifest.yaml',fragments:p.type==='general'?['argument-refinement/SKILL.md','argument-to-manuscript/SKILL.md']:['nature-writing/static/core/stance.md','nature-writing/static/core/workflow.md','nature-writing/static/fragments/paper_type/'+p.type+'.md','nature-shared/core/reader-workflow.md','nature-shared/core/terminology-ledger.md'],note:'项目工作规则，参考本机skill整理；不是期刊官方规定。具体投稿要求需另行核查。'}}}
function template(id){if(id==='software-board')return {format:'xuzhang-project-v1',模板:'software-board',项目名称:'',作品类型:'编程',目标:'',内容:[{名称:'设计说明',草稿:''}],写作要求:[],未决问题:[]};const p=get(id);return {format:'xuzhang-project-v1',项目名称:'',作品类型:'论文',目标:'',受众:'',论文设置:context(id),内容:p.sections.map(([名称,问题])=>({名称,问题,核心表达:'',依据:'',推理:'',表达方式:'',草稿:''})),写作要求:[],未决问题:[]}}
const workflowFields=['plan','gaps','checks','argumentDraft'];
function workflowState(s){return s.paperWorkflow||{version:1,active:'argument',nodes:{},history:[]}}
function argumentSource(s,n){return /引言|绪论|introduction/i.test(n.part+' '+n.title)?(n.logic||s.paperWorkflow?.nodes?.[n.id]?.argumentDraft||''):(s.paperWorkflow?.nodes?.[n.id]?.argumentDraft||'')}
function argumentSnapshot(s,nodeId){const n=s.blueprint.nodes.find(n=>n.id===nodeId);if(!n)return null;return {nodeId,argumentDraft:argumentSource(s,n),part:n.part,title:n.title,question:n.question||'',claim:n.claim||'',evidence:n.evidence||'',logic:n.logic||'',expression:/引言|绪论|introduction/i.test(n.part+' '+n.title)?'':n.expression||'',anchor:n.anchor||'',paper:effective(s),rules:s.knowledge.filter(k=>k.kind==='写作原则'&&k.lifecycle!=='superseded').map(k=>({id:k.id,body:k.body})),pendingComments:[...(s.importedDocument?.comments||[]),...s.comments].map(c=>({...c,...s.overrides[c.id]})).filter(c=>c.status!=='done'&&(n.comments.includes(c.id)||c.workflowNode===nodeId)).map(c=>({id:c.id,text:c.text,status:c.status,quote:c.quote}))}}
function workflowValidate(w){if(!w||w.version!==1||!['argument','manuscript'].includes(w.active)||!w.nodes||typeof w.nodes!=='object'||Array.isArray(w.nodes)||!Array.isArray(w.history))throw Error('论文阶段记录无效');for(const n of Object.values(w.nodes)){if(!n||typeof n!=='object')throw Error('成稿安排无效');for(const k of workflowFields)if(n[k]!==undefined&&(typeof n[k]!=='string'||n[k].length>100000))throw Error('成稿字段无效：'+k)}return w}
function switchWorkflow(s,stage){if(!['argument','manuscript'].includes(stage))throw Error('未知论文阶段');s.paperWorkflow||={version:1,active:'argument',nodes:{},history:[]};const w=s.paperWorkflow;if(w.active===stage)return;const previous=w.active;if(stage==='manuscript'){if(Object.keys(s.blueprint.drafts||{}).length)throw Error('请先保存或放弃论证草稿，再进入成稿编排');for(const n of s.blueprint.nodes){w.nodes[n.id]||={plan:'',gaps:'',checks:''};if(!w.nodes[n.id].handoff)w.nodes[n.id].handoff={at:new Date().toISOString(),snapshot:argumentSnapshot(s,n.id)}}}w.active=stage;w.history.push({from:previous,to:stage,at:new Date().toISOString(),actor:'用户'});workflowValidate(w)}
function refreshWorkflowHandoff(s,nodeId){if(s.blueprint.drafts?.[nodeId])throw Error('请先保存或放弃本节论证草稿');s.paperWorkflow||={version:1,active:'argument',nodes:{},history:[]};const w=s.paperWorkflow;w.nodes[nodeId]||={plan:'',gaps:'',checks:''};const n=w.nodes[nodeId];if(n.handoff){n.previousHandoffs||=[];n.previousHandoffs.push(n.handoff)}n.handoff={at:new Date().toISOString(),snapshot:argumentSnapshot(s,nodeId)}}
function workflowPacket(s,nodeIds=[]){const w=workflowState(s);return {functions:[generalWriting(s)?'资料分析':'论证打磨','成稿编排'],selection:'并列功能，按需使用；论证快照仅用于对照变化',nodes:s.blueprint.nodes.filter(n=>!n.mergedInto&&(!nodeIds.length||nodeIds.includes(n.id))).map(n=>{const d=w.nodes[n.id]||{};return {nodeId:n.id,argumentDraft:argumentSource(s,n),plan:d.plan||'',gaps:d.gaps||'',checks:d.checks||'',handoff:d.handoff,argumentChanged:!!d.handoff&&JSON.stringify(d.handoff.snapshot)!==JSON.stringify(argumentSnapshot(s,n.id))}})}}


const chapterKinds={"intro": {"name": "引言", "rules": [], "details": []}, "methods": {"name": "材料与方法", "rules": [], "details": []}, "results": {"name": "结果与讨论", "rules": [], "details": []}, "conclusion": {"name": "结论", "rules": [], "details": []}, "other": {"name": "其他章节", "rules": [], "details": []}};
function chapterKind(n){const t=n.part+' '+n.title;return /引言|绪论|摘要/.test(t)?'intro':/方法|材料|试验|实验设计/.test(t)?'methods':/结果|讨论|分析/.test(t)?'results':/结论/.test(t)?'conclusion':'other'}
function organization(s,nodeId){if(nodeId&&!s.blueprint.nodes.some(n=>n.id===nodeId))throw Error('章节不存在');const nodes=s.blueprint.nodes.filter(n=>!n.mergedInto&&(!nodeId||n.id===nodeId)).map(n=>{const d=s.paperOrganization?.nodes?.[n.id]||{},kind=d.kind||chapterKind(n);return {id:n.id,title:n.part,kind,chapterRules:{...chapterKinds[kind],details:chapterKinds[kind].details?chapterKinds[kind].details:kind==='results'?(readerWorkflow.sections.find(x=>/^四、/.test(x.title))?.body||'').split(/(?=### C[3-6] )/).filter(x=>/^### C[3-6] /.test(x)).map(x=>x.split(/### C7 /)[0]):[]},task:d.task??[n.question&&'本章问题：'+n.question,n.claim&&'应完成的认识：'+n.claim,n.evidence&&'已有证据：'+n.evidence].filter(Boolean).join('\n\n'),taskSource:d.task!==undefined?'已保存章节任务':'从已有论证按需展示，尚未另存',status:d.status||'待讨论'};});return {general:readerWorkflow.sections.filter(x=>!/^四、|^五、/.test(x.title)),type:{name:get(effective(s)?.templateId).name,rules:readerWorkflow.sections.filter(x=>/^四、|^五、/.test(x.title))},project:s.knowledge.filter(k=>k.kind==='写作原则'&&k.lifecycle!=='superseded'&&k.enabled!==false&&(!nodeId||!k.nodeId||k.nodeId===nodeId)),chapters:nodes,instruction:'项目规则表达偏好优先；事实和证据冲突须指出。按章节读取适用规则与任务，已有资料不要求重填。停用规则只供历史查询，不执行。章节任务是安排，不授权改正文。'};}
function organize(s,a){if(['task','rule'].includes(a.action)&&(typeof a.text!=='string'||!a.text.trim()||a.text.length>100000))throw Error('请提供有效内容');if(a.action==='toggle'&&typeof a.enabled!=='boolean')throw Error('请指定启用状态');s.paperOrganization||={nodes:{},history:[]};const h=s.paperOrganization.history;if(a.action==='task'){const n=s.blueprint.nodes.find(n=>n.id===a.nodeId);if(!n)throw Error('章节不存在');if(!chapterKinds[a.kind])throw Error('章节类型无效');h.push({before:s.paperOrganization.nodes[n.id]||null,at:new Date().toISOString(),reason:a.reason});s.paperOrganization.nodes[n.id]={kind:a.kind,task:a.text,status:a.status||'待讨论'};}else{if(a.nodeId&&!s.blueprint.nodes.some(n=>n.id===a.nodeId))throw Error('规则适用章节不存在');let r=s.knowledge.find(k=>k.id===a.id&&k.kind==='写作原则');if(a.action==='toggle'){if(!r)throw Error('规则不存在');h.push({before:structuredClone(r),at:new Date().toISOString(),reason:a.reason});r.enabled=a.enabled;}else if(a.action==='rule'){if(!a.text?.trim())throw Error('请填写规则内容');if(a.id&&!r)throw Error('规则不存在');if(r)h.push({before:structuredClone(r),at:new Date().toISOString(),reason:a.reason});else{s.knowledge.push(r={id:'PR-'+a.requestId,kind:'写作原则',source:'项目规则',status:a.status||'待讨论',lifecycle:'active'});}Object.assign(r,{title:a.text.trim().slice(0,60),body:a.text.trim(),nodeId:a.nodeId||'',enabled:r.enabled!==false});}else throw Error('未知操作');}validateOrganization(s);}
function validateOrganization(s){const o=s.paperOrganization;if(!o)return;if(!o.nodes||!Array.isArray(o.history))throw Error('章节安排格式无效');for(const d of Object.values(o.nodes)){if(!chapterKinds[d.kind]||typeof d.task!=='string'||d.task.length>100000||!['待讨论','已确认'].includes(d.status))throw Error('章节任务无效');}for(const r of s.knowledge.filter(k=>k.kind==='写作原则')){if(r.enabled!==undefined&&typeof r.enabled!=='boolean')throw Error('规则启用状态无效');if(r.nodeId!==undefined&&typeof r.nodeId!=='string')throw Error('规则章节无效');}}

readerWorkflow.sections.unshift({title:'内部推导与成稿表达：按证据确定结论强度',body:reasoningPolicy});
readerWorkflow.instruction=reasoningPolicy+' '+readerWorkflow.instruction;

const api={reasoningPolicy,argumentSource,projectGuide,chapterKinds,organization,organize,validateOrganization,readerWorkflow,workflowState,argumentSnapshot,workflowValidate,switchWorkflow,refreshWorkflowHandoff,workflowPacket,commentRoles,commentRole,hasMentorComments,presets,fields,rules,manuscriptRules,get,context,validate,initial,effective,presetFamily,workspaceFamily,generalWriting,packet,template};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PaperPresets=api;
})(globalThis);
