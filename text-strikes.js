// One review target for a paper section or a slide text field.
const TextStrikes=(()=>{
 const engine=()=>typeof module!=='undefined'&&module.exports?require('./results-workspace'):ResultsWorkspace;
 const key=(node,section)=>'manuscript:'+node+':'+section;
 const pptKey=(node,section)=>'presentation:'+node+':'+section;
 function target(s,a){
  const n=s.blueprint.nodes.find(n=>n.id===a.nodeId);
  if(!n)throw Error('找不到章节');
  const w=s.paperWorkflow?.nodes?.[n.id]||{},requested=a.sectionId||'';
  if(requested.startsWith('ppt:')){
   const ppt=typeof module!=='undefined'&&module.exports?require('./presentation-workspace'):Presentation;
   if(ppt.active(s)){
    const match=/^ppt:([-a-zA-Z0-9_]+):(title|screen|claim|notes)$/.exec(requested);
    const slide=match&&s.presentation?.slides?.find(p=>p.nodeId===n.id&&p.id===match[1]);
    if(!slide)throw Error('请指定当前章节的汇报页和文字字段');
    return {key:pptKey(n.id,requested),text:slide[match[2]]||'',plain:true};
   }
  }
  const section=requested==='chapter'&&!w.compositionWorkflow?.sections?.chapter?'':requested;
  const text=section?((w.resultsConfig?w.sectionManuscripts?.[section]:w.compositionWorkflow?.sections?.[section])?.document?.draft??(w.resultsConfig?w.resultsSections?.[section]?.manuscript?.draft:undefined)):w.resultsConfig?engine().read(s,n,'chapter','manuscript').draft:(w.introManuscript||w.methodsManuscript)?.draft;
  if(typeof text!=='string')throw Error('此位置尚无草稿，请核对章节或sectionId');
  return {key:key(n.id,section),text};
 }
 function offset(text,edit){
  if(typeof edit.quote!=='string'||!edit.quote)throw Error('请先选择要标记的文字');
  const start=edit.start??text.indexOf(edit.quote);
  if(!Number.isSafeInteger(start)||start<0||text.slice(start,start+edit.quote.length)!==edit.quote)throw Error('文字选区与保存的原文不匹配');
  if(edit.start===undefined&&text.indexOf(edit.quote,start+1)>=0)throw Error('文字重复，请指定选区起点或扩展选区');
  return start;
 }
 function replaceRange(ranges,edit,text,mark){
  const next=[];
  for(const old of ranges){
   if(old.end<=edit.start||old.start>=edit.end){next.push(old);continue;}
   if(old.start<edit.start)next.push({...old,end:edit.start,quote:text.slice(old.start,edit.start)});
   if(old.end>edit.end)next.push({...old,start:edit.end,quote:text.slice(edit.end,old.end)});
  }
  if(mark)next.push(mark);
  return next;
 }
 function read(s,src,a){const t=target(s,a),version=engine().token(t.text),saved=s.textStrikes?.[t.key];return {...t,version,strikes:saved?.version===version?saved.ranges:[],stale:!!saved&&saved.version!==version};}
 function apply(s,src,a){
  const d=read(s,src,a);if(d.version!==a.expectedVersion)throw Error('草稿已变化，请重新读取');
  let ranges=[...d.strikes];
  for(const edit of a.edits){
   if(typeof edit.enabled!=='boolean')throw Error('请指定添加或取消删除线');
   const start=offset(d.text,edit),mark={start,end:start+edit.quote.length,quote:edit.quote,color:'#dc2626'};
   ranges=replaceRange(ranges,mark,d.text,edit.enabled?mark:null);
  }
  s.strikeChanges||=[];s.strikeChanges.push({target:d.key,before:s.textStrikes?.[d.key]||null,at:new Date().toISOString(),actor:a.actor||'Codex',reason:a.reason});
  s.textStrikes||={};s.textStrikes[d.key]={version:d.version,ranges};s.events.unshift({time:new Date().toISOString(),text:'修改草稿红色删除线：'+a.reason});
 }
 return {key,pptKey,target,offset,replaceRange,read,apply};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=TextStrikes;
