const SupplementNotes=(()=>{
 const read=(s,n)=>structuredClone(s.paperWorkflow?.nodes?.[n.id]?.supplementNotes||{text:''});
 const base=(s,n)=>JSON.stringify(s.paperWorkflow?.nodes?.[n.id]?.supplementNotes||null);
 function save(s,n,d,expected){if(!s.blueprint.nodes.some(x=>x.id===n.id))throw Error('章节不存在');if(!d||typeof d.text!=='string'||d.text.length>500000)throw Error('补充说明需文本且不超过50万字');if(base(s,n)!==expected)throw Error('补充说明已变化，请重读；本地输入保留');s.paperWorkflow||={version:1,active:'argument',nodes:{},history:[]};const w=s.paperWorkflow;w.nodes[n.id]||={};w.history||=[];w.history.push({kind:'supplement-notes',nodeId:n.id,at:new Date().toISOString(),before:read(s,n)});w.nodes[n.id].supplementNotes={text:d.text};}
 const packet=(s,n)=>({document:read(s,n),expectedBase:base(s,n),history:(s.paperWorkflow?.history||[]).filter(h=>h.kind==='supplement-notes'&&h.nodeId===n.id),instruction:'独立保存核查记录、数据对齐操作、敏感性分析、限制及待确认项。不拼入正文或批注。影响复现与结论理解的信息须在写作方案中明确正文位置、必要内容及补充区分工；不自动移至章末。'});
 return {read,base,save,packet};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=SupplementNotes;
