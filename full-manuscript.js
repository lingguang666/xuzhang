// One view over chapter records; never stores a second full manuscript.
const FullManuscript=(()=>{
 const engine=()=>typeof module!=='undefined'&&module.exports?require('./results-workspace'):ResultsWorkspace;
 function isAbstract(n){return /摘要|\babstract\b/i.test([n.title,n.part].filter(Boolean).join(' '));}
 function entries(s){const out=[];for(const n of s.blueprint?.nodes||[]){if(n.mergedInto)continue;const w=s.paperWorkflow?.nodes?.[n.id]||{},rows=[];
 const add=(section,path,title)=>{let d=w;for(const k of path)d=d?.[k];if(typeof d?.draft==='string')rows.push({nodeId:n.id,sectionId:section,title:title||section||n.title||n.part,path,text:d.draft});};
 if(w.resultsConfig){const ids=new Set();for(const t of w.resultsConfig.sections||[]){if(t.enabled===false)continue;ids.add(t.id);if(w.sectionManuscripts?.[t.id])add(t.id,['sectionManuscripts',t.id,'document'],t.title);else if(!w.resultsSections?.chapter?.manuscript?.draft)add(t.id,['resultsSections',t.id,'manuscript'],t.title);}for(const id of Object.keys(w.sectionManuscripts||{}))if(!ids.has(id)&&!w.resultsConfig.sections?.some(t=>t.id===id&&t.enabled===false))add(id,['sectionManuscripts',id,'document']);if(!rows.length)add('',['resultsSections','chapter','manuscript']);
 }else{for(const id of Object.keys(w.compositionWorkflow?.sections||{}).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})))add(id,['compositionWorkflow','sections',id,'document']);if(!rows.length){if(w.introManuscript)add('',['introManuscript']);else if(w.methodsManuscript)add('',['methodsManuscript']);}}
 out.push({nodeId:n.id,title:n.title||n.part||n.id,part:n.part,rows});}return (typeof module!=='undefined'&&module.exports?require('./paper-presets'):PaperPresets).presetFamily(s.paper?.templateId||s.project?.input?.论文设置?.templateId)==='general'?out:out.sort((a,b)=>Number(isAbstract(b))-Number(isAbstract(a)));}
 function find(s,node,section=''){const r=entries(s).find(x=>x.nodeId===node)?.rows.find(x=>x.sectionId===section);if(!r)throw Error('此位置尚无成稿');return r;}
 function resetReviewReds(state){
  for(const [key,mark] of Object.entries(state.textColors||{})){
   if(!key.startsWith('manuscript:')||!Array.isArray(mark.ranges))continue;
   mark.ranges=mark.ranges.filter(r=>!['#b5463c','#dc2626','#ff0000'].includes(String(r.color).toLowerCase()));
  }
 }
 function revisionRanges(before,after,plain=false){
  const server=typeof module!=='undefined'&&module.exports;
  const preview=server?require('./manuscript-preview'):ManuscriptPreview;
  const diff=server?require('./text-diff'):XuzhangDiff;
  const ranges=[],unresolved=[];let offset=0;
  for(const run of diff.diffText(plain?before:preview.visibleText(before),plain?after:preview.visibleText(after)).runs){
   if(run.uncertain)unresolved.push([offset,offset+run.text.length]);
   else if(run.added)ranges.push([offset,offset+run.text.length]);
   offset+=run.text.length;
  }
  return {version:engine().token(after),ranges,...(unresolved.length?{unresolved}:{})};
 }
 function revise(s,node,section,expected,text){const r=find(s,node,section);if(r.text!==expected)throw Error('稿件已变化，保留你的输入，请核对最新内容');if(typeof text!=='string'||text.length>300000)throw Error('稿件长度超出范围');if(text===expected)return false;
 for(const lock of s.originalLocks||[]){
  if(lock.nodeId===node&&lock.sectionId===section&&(!text.includes(lock.quote)||text.indexOf(lock.quote)!==text.lastIndexOf(lock.quote)))throw Error('请保留受保护原文，或先在成稿内容中解除保护');
 }
 const w=s.paperWorkflow.nodes[node];let doc=w;for(const k of r.path)doc=doc[k];s.paperWorkflow.history||=[];s.paperWorkflow.history.push({kind:'manual-manuscript-revision',nodeId:node,sectionId:section,path:r.path,at:new Date().toISOString(),before:structuredClone(doc),textColors:structuredClone(s.textColors?.['manuscript:'+node+':'+section]||null),textStrikes:structuredClone(s.textStrikes?.['manuscript:'+node+':'+section]||null)});doc.draft=text;
 resetReviewReds(s);
 if(typeof window!=='undefined'&&PaperPresets.workspaceFamily(s)!=='paper')s.latestManuscriptMarks={[JSON.stringify([node,section||''])]:revisionRanges(expected,text)};
 const key='manuscript:'+node+':'+section,version=engine().token(expected);
 if(s.textColors?.[key]||s.textStrikes?.[key]){
  const anchors=typeof module!=='undefined'&&module.exports?require('./comment-anchors'):CommentAnchors;
  anchors.rebaseMarks(s,key,expected,text,version,engine().token(text));
 }
 return true;}
 function references(s){return s.paperWorkflow?.references||'';}
 function reviseReferences(s,expected,text){if(references(s)!==expected)throw Error('参考文献已变化，请核对最新内容');if(typeof text!=='string'||text.length>300000)throw Error('参考文献长度超出范围');if(text===expected)return false;s.paperWorkflow||={version:1,active:'manuscript',nodes:{},history:[]};s.paperWorkflow.history||=[];s.paperWorkflow.history.push({kind:'manual-references-revision',at:new Date().toISOString(),before:expected});s.paperWorkflow.references=text;return true;}
 function title(s){return s.paperWorkflow?.manuscriptTitle||s.paper?.title||s.project?.name||'论文成稿';}
 function firstHeading(text){return String(text||'').trimStart().match(/^#{1,6}\s+([^\r\n]+)/)?.[1]?.replace(/\*\*/g,'').trim()||''}
 function headingKey(text){return String(text||'').replace(/^\s*(?:第[一二三四五六七八九十0-9]+章|\d+(?:\.\d+)*[.、]?)[\s　]*/,'').replace(/\s+/g,'').toLowerCase()}
 function chapterHeading(c){return headingKey(firstHeading(c.rows[0]?.text))===headingKey(c.title)?'':c.title}
 function sectionHeading(r,c){const title=String(r.title||'').trim();return firstHeading(r.text)||!title||/^(?:chapter|\d+(?:\.\d+)*)$/i.test(title)||headingKey(title)===headingKey(c.title)?'':title}
 function headingHosts(s,chapters=entries(s)){
  const hosts=[{node:'@title',section:'',heading:'title',text:title(s)}];
  for(const c of chapters){
   if(chapterHeading(c))hosts.push({node:c.nodeId,section:'',heading:'chapter',text:c.title});
   for(const row of c.rows){
    const name=sectionHeading(row,c);
    if(name)hosts.push({node:c.nodeId,section:row.sectionId,heading:'section',text:name});
   }
  }
  hosts.push({node:'@references',section:'',heading:'references',text:'参考文献'});
  return hosts;
 }
 return {title,entries,find,headingHosts,chapterHeading,sectionHeading,resetReviewReds,revisionRanges,revise,references,reviseReferences};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=FullManuscript;
