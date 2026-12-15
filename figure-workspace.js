const FigureWorkspace=(()=>{
 const R=()=>typeof ResultsWorkspace!=='undefined'?ResultsWorkspace:require('./results-workspace');
 const kinds=['table','line','photo','diagram','composite'];
 const layouts=['single','grid','overview-details','inset','custom'];
 const fields=['id','title','location','purpose','origin','request','kind','layout','sources','panels','caption','output','status','dataCheck','visualCheck'];
 const empty=()=>({items:[],review:'',choice:'pending'});
 const read=(s,n)=>structuredClone(s.paperWorkflow?.nodes?.[n.id]?.figureWorkspace||{document:empty(),source:'',history:[]});
 const source=(s,n)=>R().token(JSON.stringify([n,s.importedDocument||null,s.paperWorkflow?.nodes?.[n.id]?.explanationDraft||null,(R().config(s,n)?.sections||[]).map(x=>[x.id,R().read(s,n,x.id,'argument'),R().read(s,n,x.id,'materials')])]));
 const base=(s,n)=>R().token(JSON.stringify([source(s,n),read(s,n)]));
 function validate(d){
  if(!d||Object.keys(d).some(k=>!['items','review','choice'].includes(k))||!Array.isArray(d.items)||d.items.length>100||typeof d.review!=='string'||d.review.length>30000||!['pending','use-skill','defer'].includes(d.choice))throw Error('图表清单格式无效');
  if(JSON.stringify(d).length>500000)throw Error('图表记录过长');const ids=new Set();for(const x of d.items){if(!x||Object.keys(x).some(k=>!fields.includes(k)&&k!=='materialId')||(x.materialId!==undefined&&(typeof x.materialId!=='string'||x.materialId.length>100))||fields.some(k=>typeof x[k]!=='string'||x[k].length>30000))throw Error('图表条目字段无效');if(!x.id.trim()||ids.has(x.id)||!x.title.trim()||!x.location.trim()||!x.purpose.trim())throw Error('图表需有唯一编号、标题、位置和用途');ids.add(x.id);if(!kinds.includes(x.kind)||!layouts.includes(x.layout)||!['user','ai'].includes(x.origin)||!['suggested','planned','draft','ready','omit'].includes(x.status))throw Error('图表类型或状态无效');if(x.status==='ready'&&(!x.sources.trim()||!x.output.trim()||!x.dataCheck.trim()||!x.visualCheck.trim()))throw Error('论文图需有来源、输出和两项实际检查依据');}
 }
 function save(s,n,d,expected){validate(d);if(base(s,n)!==expected)throw Error('图表或论证来源已变化，请重新读取合并');s.paperWorkflow||={version:1,active:'argument',history:[],nodes:{}};s.paperWorkflow.nodes||={};s.paperWorkflow.nodes[n.id]||={};const prev=read(s,n);s.paperWorkflow.nodes[n.id].figureWorkspace={document:structuredClone(d),source:source(s,n),history:[...prev.history,{at:new Date().toISOString(),document:prev.document,source:prev.source}]};}
 function manuscriptFigures(s){return (s.blueprint?.nodes||[]).map(n=>{const v=read(s,n);return {nodeId:n.id,title:n.title,stale:!!v.source&&v.source!==source(s,n),items:v.document.items.map(x=>({id:x.id,title:x.title,location:x.location,purpose:x.purpose,kind:x.kind,sources:x.sources,output:x.output,status:x.status}))};});}
 function packet(s,n){const v=read(s,n),stale=!!v.source&&v.source!==source(s,n);return {scope:'whole-manuscript',manuscriptFigures:manuscriptFigures(s),document:v.document,expectedBase:base(s,n),source:source(s,n),stale,historyTotal:v.history.length,summary:{total:v.document.items.length,ready:stale?0:v.document.items.filter(x=>x.status==='ready').length},instruction:'按图表编排技能阅读当前论证、导师批注与用户指定图位，识别表格/曲线/实物/示意及组合图；材料图与论文图分开。成稿入口先主动提醒是否使用作图技能；用户已要求作图直接执行。图表清单只保存需求、面板方案、来源、输出和实际检查，不把保存或选择技能当作已生成图片。来源变化需局部复核，保留历史；不自动改正文。'};}
 return {kinds,layouts,fields,empty,read,source,base,validate,save,packet,manuscriptFigures};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=FigureWorkspace;
