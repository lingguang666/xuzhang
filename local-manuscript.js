'use strict';
const {z}=require('zod');
const Full=require('./full-manuscript');
const Composition=require('./chapter-composition');
const {workspaceFamily}=require('./paper-presets');
const {token}=require('./workspace-transfer');

// Approvals are reported by the caller, as with the existing chapter confirmations.
// The server never opens caller-supplied document paths or stores either report.
const digest=z.string().regex(/^sha256:[0-9a-f]{64}$/);
const decision={version:digest,ref:z.string().trim().min(1).max(500),quote:z.string().trim().min(1).max(1000)};
const delivery=z.object({
 draft:z.string().min(1).max(300000).refine(text=>!!text.trim()),
 approval:z.object({
  projectId:z.string(),
  analysis:z.object(decision).strict(),
  writing:z.object({...decision,basedOn:digest}).strict()
 }).strict()
}).strict();

function target(s,a){
 if(workspaceFamily(s)!=='paper'||s.project?.id!==a.projectId)throw Error('仅支持当前论文项目');
 const chapter=Full.entries(s).find(c=>c.nodeId===a.nodeId);
 if(!chapter)throw Error('章节不存在或已收起');
 const row=chapter.rows.find(r=>r.sectionId===a.sectionId)||
  (a.sectionId==='chapter'&&chapter.rows.length===1&&chapter.rows[0].sectionId===''?chapter.rows[0]:null);
 if(!row&&(a.sectionId!=='chapter'||chapter.rows.length))throw Error('请按现有成稿的小节编号提交，空章使用 chapter');
 const node=s.paperWorkflow?.nodes?.[a.nodeId];
 const sectionId=row?.sectionId??(node?.resultsConfig?'':'chapter');
 const previous=node?.localDeliveries?.find(x=>x.sectionId===sectionId);
 const expectedBase=token(JSON.stringify(['local',a.projectId,a.nodeId,a.sectionId,chapter.title,row?.path,row?.text,previous]));
 return {row,sectionId,expectedBase,previous};
}

function read(s,a){
 const {row,expectedBase,previous}=target(s,a);
 return {source:'local',nodeId:a.nodeId,sectionId:a.sectionId,expectedBase,draft:row?.text||'',
  ...(previous?{previousVersions:{analysis:previous.analysis.version,writing:previous.writing.version}}:{}),
  instruction:'只收正式正文。document 为 JSON 字符串，含 draft 与 approval。approval 含 projectId、analysis 和 writing。两轮各用 version（本地报告的 sha256: 加 64 位小写摘要）、ref（不同的验收回复定位）、quote（我的验收原话），writing.basedOn 必须是第一轮验收版本。提交前核对两份本地文件及真实授权，缺一即停。'};
}

function save(s,a,verifyFiles){
 const {row,expectedBase,sectionId}=target(s,a);
 if(a.expectedBase!==expectedBase)throw Error('正文或交付依据已变化，请重新读取');
 const parsed=delivery.safeParse(JSON.parse(a.document));
 if(!parsed.success||!a.userConfirmation.trim()||!a.conversationRef.trim())throw Error('需要正式正文、两轮独立验收的版本、原话与定位，以及本次写入授权');
 const {draft,approval:{projectId,analysis,writing}}=parsed.data;
 if(projectId!==a.projectId)throw Error('验收记录不属于本项目');
 if(analysis.ref===writing.ref||analysis.version===writing.version)throw Error('两份成果需要各自的验收记录');
 if(analysis.version!==writing.basedOn)throw Error('写作方案依据的论证版本不一致，请作者重新核对');
 const figures=Array.from(draft.matchAll(/!\[[^\]]*\]\(([^\s)]+)\)/g),([,output])=>{
  const u=new URL(output,'http://preview.local');
  if(!output.startsWith('/api/file?')||u.searchParams.get('project')!==projectId||!u.searchParams.get('id'))throw Error('正文图片请使用本项目素材地址');
  return {id:u.searchParams.get('id'),output};
 });
 if(figures.length){
  const packet=verifyFiles(projectId,{blocks:[{id:a.nodeId,figures,issues:[]}],issues:[]});
  if(!packet.ready)throw Error(packet.issues.join('，'));
 }
 const workflow=s.paperWorkflow||={version:1,active:'manuscript',nodes:{},history:[]};
 const node=workflow.nodes[a.nodeId]||={};
 if(row)Full.revise(s,a.nodeId,sectionId,row.text,draft);
 else {
  // Populate the same chapter records used by the editor, comments and Word export.
  if((s.originalLocks||[]).some(lock=>lock.nodeId===a.nodeId))throw Error('章节存在受保护原文，请先核对');
  if(node.resultsConfig){
   node.resultsSections||={};
   const chapter=node.resultsSections.chapter||={};
   chapter.manuscript={draft,review:'',sourceSnapshot:''};
  }else{
   const composition=Composition.read(s,{id:a.nodeId});
   composition.sections.chapter={document:{draft,review:''},sourceToken:writing.version,
    confirmation:{quote:a.userConfirmation,ref:a.conversationRef,actor:'user',at:new Date().toISOString()}};
   node.compositionWorkflow=composition;
  }
 }
 node.localDeliveries=(node.localDeliveries||[]).filter(d=>d.sectionId!==sectionId);
 node.localDeliveries.push({sectionId,analysis,writing,at:new Date().toISOString(),ref:a.conversationRef,quote:a.userConfirmation});
}
module.exports={read,save};
