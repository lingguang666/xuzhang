const ResearchJudgment=(()=>{
 const R=()=>typeof ResultsWorkspace!=='undefined'?ResultsWorkspace:require('./results-workspace');
 const fields=['question','gap','candidates','evidence','prompts','discussion'];
 const read=(s,n)=>structuredClone(s.paperWorkflow?.nodes?.[n.id]?.researchJudgment||{document:Object.fromEntries(fields.map(k=>[k,''])),source:'',decision:null,history:[]});
 const source=(s,n)=>R().token(JSON.stringify([n.id,R().config(s,n),(R().config(s,n)?.sections||[]).filter(x=>x.enabled).map(x=>[x.id,R().read(s,n,x.id,'argument'),R().read(s,n,x.id,'explanations'),R().read(s,n,x.id,'materials')])]));
 const base=(s,n)=>R().token(JSON.stringify([source(s,n),read(s,n)]));
 function validate(d){if(!d||Object.keys(d).some(k=>!fields.includes(k)))throw Error('研判字段无效');for(const k of fields)if(typeof d[k]!=='string'||d[k].length>30000)throw Error('研判字段需为文本且不超过3万字');}
 function ready(s,n){const j=read(s,n);return !s.paperWorkflow?.nodes?.[n.id]?.researchJudgment||!!(j.decision&&j.source===source(s,n));}
 function record(s,n){if(!R().config(s,n))throw Error('仅用于结果与讨论章节');s.paperWorkflow.nodes[n.id].researchJudgment||=read(s,n);return s.paperWorkflow.nodes[n.id].researchJudgment;}
 function save(s,n,d,expected){validate(d);if(base(s,n)!==expected)throw Error('研判或材料已变化，请重读合并');if(!R().initialAllowed(s,n,'explanations'))throw Error('首次执行请先完成材料检查');if(!d.gap.trim())throw Error('请记录当前共同认识缺口或已有认识的复核结论');const old=read(s,n);if(JSON.stringify(old.document)===JSON.stringify(d)&&old.source===source(s,n))return;const j=record(s,n);j.history.push({at:new Date().toISOString(),document:j.document,decision:j.decision,source:j.source});j.document=structuredClone(d);j.source=source(s,n);j.decision=null;}
 function decide(s,n,expected,text,quote,ref){if(base(s,n)!==expected)throw Error('研判已变化，请重读');const j=read(s,n);if(!j.document.gap||j.source!==source(s,n))throw Error('请先保存当前有效研判');for(const v of [text,quote,ref])if(typeof v!=='string'||!v.trim()||v.length>30000)throw Error('需明确采用的认识、用户原话及来源');const stored=record(s,n);stored.history.push({at:new Date().toISOString(),document:stored.document,decision:stored.decision,source:stored.source});stored.decision={text,quote,ref,at:new Date().toISOString()};}
 function packet(s,n){const j=read(s,n);return {document:j.document,decision:j.decision,expectedBase:base(s,n),source:source(s,n),stale:!!j.source&&j.source!==source(s,n),started:!!s.paperWorkflow?.nodes?.[n.id]?.researchJudgment,ready:ready(s,n),historyTotal:j.history.length,instruction:'在对话中执行研判skill：识别缺口、比较候选及证据、追问研究者；工作站只保存gap缺口摘要、prompts待判断问题和decision采用结果，不要求维护讨论过程字段。旧字段兼容保留；没有有价值的候选应明确报告，不强凑四阶段。实际用户决定单独确认；决定不等于机制实证或成稿授权。将采用认识承接到论证草稿和写作方案；若改变章节任务，在写作方案中更新确认的任务。'};}
 return {fields,read,source,base,validate,ready,save,decide,packet};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ResearchJudgment;
