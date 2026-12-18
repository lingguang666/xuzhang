'use strict';
const error=(message,status=400)=>Object.assign(new Error(message),{status});
function validateRequest(baseRevision,requestId){if(typeof requestId!=='string'||!requestId.length||requestId.length>150||!Number.isSafeInteger(baseRevision)||baseRevision<0)throw error('保存请求无效');}
function validate({id,before,after,mode,validateState,validateMaterials}){
 if(!['browser','command'].includes(mode))throw error('未知保存模式');
 validateState(id,after);validateMaterials(id,after);
 if(JSON.stringify(before.project)!==JSON.stringify(after.project))throw error('不能修改初始化来源');
 if(mode==='browser'){
   for(const [nodeId,node] of Object.entries(after.paperWorkflow?.nodes||{})){
    const previous=before.paperWorkflow?.nodes?.[nodeId]?.localDeliveries;
    if(JSON.stringify(previous||[])!==JSON.stringify(node.localDeliveries||[]))throw error('本地验收记录只随正式稿提交');
   }
   if(JSON.stringify(before.paperRuns||[])!==JSON.stringify(after.paperRuns||[]))throw error('计算版本须通过材料分析保存');
 require('./chapter-composition').guardState(before,after);
   for(const key of ['drama','software','contextRules','contextRuleHistory','impactTriage','impactTriageHistory','approvalRules','approvalHistory'])if(JSON.stringify(after[key]||{})!==JSON.stringify(before[key]||{}))throw error('接续资料设置请通过专用操作保存');
   if(JSON.stringify(after.claimLinks||{})!==JSON.stringify(before.claimLinks||{})||JSON.stringify(after.discussionReviews||[])!==JSON.stringify(before.discussionReviews||[]))throw error('主张关联与验收请通过专用操作保存');
   if(JSON.stringify(after.discussions||[])!==JSON.stringify(before.discussions||[]))throw error('讨论成果通过统一提交保存，不能覆盖已有记录');
   for(const k of before.knowledge.filter(k=>k.lifecycle)){if(JSON.stringify(after.knowledge.find(n=>n.id===k.id))!==JSON.stringify(k))throw error('决定请通过决定管理操作，保留替代链');}
   if(JSON.stringify(after.evidence||[])!==JSON.stringify(before.evidence||[]))throw error('证据请通过证据定位操作更新');
   if(before.finalReviewFindings)after.finalReviewFindings=structuredClone(before.finalReviewFindings);
   else delete after.finalReviewFindings;
   after.impacts=structuredClone(before.impacts||[]);

 }
}
module.exports={validate,validateRequest};
