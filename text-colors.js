const TextColors=(()=>{
 const server=typeof module!=='undefined'&&module.exports;
 const marks=server?require('./text-strikes'):TextStrikes;
 const token=text=>(server?require('./results-workspace'):ResultsWorkspace).token(text);
 function target(s,src,a){
  if(a.kind!=='paragraph')return marks.target(s,a);
  const p=src?.paragraphs.find(p=>p.id===a.paragraphId);
  if(!p)throw Error('找不到目标段落');
  return {key:'paragraph:'+p.id,text:s.manuscript?.edits?.[p.id]?.text??p.text};
 }
 function read(s,src,a){
  const t=target(s,src,a),saved=s.textColors?.[t.key],version=token(t.text);
  return {...t,version,colors:a.kind==='paragraph'?(s.colors||[]).filter(c=>c.block===a.paragraphId):saved?.version===version?saved.ranges:[],stale:!!saved&&saved.version!==version};
 }
 function apply(s,src,a){
  const d=read(s,src,a);
  if(d.version!==a.expectedVersion)throw Error('目标文字已变化，请重新读取后改色');
  const edits=a.edits.map(edit=>{
   const start=marks.offset(d.text,edit);
   if(edit.color!==null&&!/^#[a-f0-9]{6}$/i.test(edit.color))throw Error('颜色需为#RRGGBB或null恢复原色');
   return {start,end:start+edit.quote.length,quote:edit.quote,color:edit.color};
  });
  s.colorChanges||=[];s.colorChanges.push({target:d.key,before:a.kind==='paragraph'?d.colors:s.textColors?.[d.key]||null,at:new Date().toISOString(),actor:a.actor||'Codex',reason:a.reason});
  if(a.kind==='paragraph'){s.colors||=[];for(const edit of edits)s.colors.push({block:a.paragraphId,...edit});}
  else{
   let ranges=d.colors;
   for(const edit of edits)ranges=marks.replaceRange(ranges,edit,d.text,edit.color?edit:null);
   s.textColors||={};s.textColors[d.key]={version:d.version,ranges};
  }
  s.events.unshift({time:new Date().toISOString(),text:'修改文字颜色：'+a.reason});
 }
 return {target,read,apply};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=TextColors;
