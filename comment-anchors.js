// Deterministic manuscript anchors: exact saved offset first, unique quotation second.
const CommentAnchors=(()=>{
 function hasSavedSelection(c){
  const t=c.workflowTarget;
  return !!(c.workflowNode&&t&&typeof t.previewSnapshot==='string'&&Number.isInteger(t.start)&&Number.isInteger(t.end)&&
    t.start>=0&&t.end>t.start&&t.end<=t.previewSnapshot.length&&t.previewSnapshot.slice(t.start,t.end)===c.quote);
 }
 const chapterField=id=>id===''||id==='chapter';
 function exactQuoteStart(text,quote,start){
  if(!quote?.trim())return -1;
  if(start!==undefined)return text.slice(start,start+quote.length)===quote?start:-1;
  const first=text.indexOf(quote);
  return first>=0&&text.indexOf(quote,first+1)<0?first:-1;
 }
 function resolve(c,hosts){if((c.anchorNeedsReview&&!c.workflowTarget&&!c.currentAnchor&&!c.segments?.length)||c.deletedAt||c.deleted||c.status==='deleted'||!c.quote?.trim()||c.workflowStage&&c.workflowStage!=='manuscript')return null;const q=c.quote.trim(),t=c.workflowTarget||{};
 const heading=t.location?.kind==='manuscript-heading'?t.location.field:'';
 const section=t.sectionId??(t.location?.kind==='presentation'?'ppt:'+t.location.slideId+':'+t.location.field:undefined);
 const slide=!!section?.startsWith('ppt:');
 const scoped=hosts.filter(h=>(h.heading||'')===heading&&(!c.workflowNode||c.workflowNode===h.node)&&!!h.section?.startsWith('ppt:')===slide);
 const hasSection=section!==undefined,saved=hasSavedSelection(c);
 let eligible=hasSection?scoped.filter(h=>section===h.section):scoped;
 if(!eligible.length&&c.workflowNode&&chapterField(section))eligible=scoped.filter(h=>chapterField(h.section));
 if(c.authorRole==='ai'){
  const a=c.currentAnchor;
  const matches=eligible.filter(h=>a&&fingerprint(h.text)===a.version&&a.end===a.start+c.quote.length&&exactQuoteStart(h.text,c.quote,a.start)>=0);
  if(matches.length===1)return {host:matches[0],start:a.start,end:a.end};
  const found=[];for(const host of eligible){const start=host.text.indexOf(c.quote);if(start<0)continue;if(host.text.indexOf(c.quote,start+1)>=0)return null;found.push({host,start,end:start+c.quote.length})}
  return found.length===1?found[0]:null;
 }
 const exact=eligible.filter(h=>t.previewSnapshot===h.text&&Number.isInteger(t.start)&&Number.isInteger(t.end)&&h.text.slice(t.start,t.end)===c.quote);
 if(exact.length===1)return {host:exact[0],start:t.start,end:t.end};
 const tracked=c.currentAnchor;if(tracked){
  const candidates=tracked.sectionId!==undefined?scoped.filter(h=>h.section===tracked.sectionId):eligible;
  const matches=candidates.filter(h=>fingerprint(h.text)===tracked.version);
  if(matches.length===1&&Number.isInteger(tracked.start)&&Number.isInteger(tracked.end)&&tracked.start>=0&&tracked.end>=tracked.start&&tracked.end<=matches[0].text.length){
   const same=matches[0].text.slice(tracked.start,tracked.end)===c.quote;
   const change=same?undefined:tracked.change||(saved?(tracked.end===tracked.start?'deleted':'replaced'):undefined);
   return {host:matches[0],start:tracked.start,end:tracked.end,change,...(tracked.approximate?{approximate:true}:{})};
  }
 }
 // A former whole chapter can now be stored as several ordered sections.
 // Map its saved text as a whole, then report an offset in the visible section.
 if(!eligible.length&&saved&&chapterField(section)&&!heading){
  const sections=scoped;
  if(sections.length){
   const current=sections.map(h=>h.text).join('');
   const m=mapSelection(t.previewSnapshot,current,t.start,t.end);
   let base=0;
   for(const [i,h] of sections.entries()){
    const end=base+h.text.length;
    if(m.start<end||i===sections.length-1)return {...m,host:h,start:m.start-base,end:Math.min(m.end,end)-base,...(m.end>end?{approximate:true}:{})};
    base=end;
   }
  }
 }
 // A former subsection may also have been merged into one chapter field.
 if(!eligible.length&&saved&&hasSection&&!chapterField(section)&&!heading&&!slide){
  const chapters=scoped.filter(h=>chapterField(h.section));
  if(chapters.length===1){
   const host=chapters[0],at=host.text.indexOf(t.previewSnapshot);
   if(at>=0&&at===host.text.lastIndexOf(t.previewSnapshot))return {host,start:at+t.start,end:at+t.end};
   if(removedPosition(t.previewSnapshot,host.text,t.start,t.end).neighbour)
    return {host,...mapSelection(t.previewSnapshot,host.text,t.start,t.end),approximate:true};
  }
 }
 // A saved selection is tied to a known section. Tracking it before searching
 // for the words avoids moving a deleted short quote onto its second occurrence.
 if(saved&&eligible.length===1){
  const host=eligible[0];
  return {host,...mapSelection(t.previewSnapshot,host.text,t.start,t.end)};
 }
 const hits=[];for(const h of eligible){let at=h.text.indexOf(q);while(at>=0){hits.push({host:h,start:at,end:at+q.length});if(hits.length>1)break;at=h.text.indexOf(q,at+1)}}if(hits.length===1)return hits[0];
 // If the cited words were edited away, attach only to a unique surviving neighbour.
 if(typeof t.previewSnapshot==='string'&&Number.isInteger(t.start)&&Number.isInteger(t.end)){
  const contexts=[{quote:t.previewSnapshot.slice(Math.max(0,t.start-32),t.start),before:true},{quote:t.previewSnapshot.slice(t.end,t.end+32),before:false}].filter(x=>x.quote.trim().length>=16),near=[];
  for(const h of eligible)for(const x of contexts){const at=h.text.indexOf(x.quote);if(at>=0&&h.text.indexOf(x.quote,at+1)<0)near.push({host:h,start:at,end:at+x.quote.length,relocated:true})}
  if(near.length===1)return near[0];if(near.length===2&&near[0].host===near[1].host&&Math.abs(near[0].start-near[1].start)<600)return near[0];
 }
 if(c.workflowNode&&eligible.length&&(!Object.hasOwn(t,'sectionId')||eligible.length===1)){
  const host=eligible[0];
  if(eligible.length===1&&typeof t.previewSnapshot==='string'&&Number.isInteger(t.start)){
   const mapped=mapRange(t.previewSnapshot,host.text,t.start,t.end??t.start);
   if(mapped)return {host,...mapped,relocated:true};
  }
  const offset=eligible.length===1?(t.start||0):0;
  const start=Math.max(0,Math.min(host.text.length,offset));
  const removed=eligible.length===1&&!hits.length&&t.key==='rendered-draft'&&Number.isInteger(t.start)&&t.end>t.start;
  return {host,start,end:start,relocated:true,...(removed?{change:'deleted',approximate:true}:{})};
 }
 return null;
 }
 function place(items,top=0,gap=12){return [...items].sort((a,b)=>a.anchor-b.anchor||a.order-b.order).map(item=>{const y=Math.max(top,item.anchor);top=y+item.height+gap;return {...item,top:y}})}

 function fingerprint(text){let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return text.length+':'+(h>>>0);}
 function mapRange(before,after,start,end,removedQuote){
  if(before===after)return {start,end};
  let p=0,z=0;while(p<before.length&&p<after.length&&before[p]===after[p])p++;
  while(z<before.length-p&&z<after.length-p&&before[before.length-1-z]===after[after.length-1-z])z++;
  const a=before.slice(p,before.length-z),b=after.slice(p,after.length-z),edits=[];
  if(a.length*b.length>1500000)return null;
  const w=b.length+1,d=new Uint32Array((a.length+1)*w);
  for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)d[i*w+j]=a[i]===b[j]?1+d[(i+1)*w+j+1]:Math.max(d[(i+1)*w+j],d[i*w+j+1]);
  let i=0,j=0,run=null;const flush=()=>{if(run){edits.push({...run,oldEnd:p+i,newEnd:p+j});run=null}};
  while(i<a.length||j<b.length){if(i<a.length&&j<b.length&&a[i]===b[j]){flush();i++;j++;}else{run||={oldStart:p+i,newStart:p+j};if(j<b.length&&(i===a.length||d[i*w+j+1]>=d[(i+1)*w+j]))j++;else i++;}}flush();
  if(start===end&&removedQuote){
   const inserted=edits.find(e=>e.oldStart===start&&e.oldEnd===start);
   if(inserted){
    const text=after.slice(inserted.newStart,inserted.newEnd),at=text.indexOf(removedQuote);
    if(at>=0&&at===text.lastIndexOf(removedQuote))return {start:inserted.newStart+at,end:inserted.newStart+at+removedQuote.length};
    return {start:inserted.newStart,end:inserted.newEnd,change:'replaced'};
   }
  }
  const boundary=(v,right)=>{let delta=0;for(const e of edits){if(v<e.oldStart)return v+delta;if(v<=e.oldEnd)return right?e.newEnd:e.newStart;delta=e.newEnd-e.oldEnd;}return v+delta};
  const touched=edits.some(e=>e.oldStart<end&&e.oldEnd>start);
  const nextStart=boundary(start,!touched),nextEnd=start===end?nextStart:boundary(end,touched);
  const stop=Math.max(nextStart,nextEnd);
  const changed=end>start&&before.slice(start,end)!==after.slice(nextStart,stop);
  return {start:nextStart,end:stop,...(changed?{change:stop===nextStart?'deleted':'replaced'}:{})};
 }
 function mapSelection(before,after,start,end,removedQuote){
  const exact=mapRange(before,after,start,end,removedQuote);if(exact)return exact;
  const near=removedPosition(before,after,start,end),quote=before.slice(start,end);
  // Check the saved neighbours first so a surviving copy elsewhere cannot
  // silently take over a deleted selection after a large rewrite.
  for(const at of [near.start,near.start-quote.length]){
   if(quote&&at>=0&&after.startsWith(quote,at))return {start:at,end:at+quote.length,approximate:true};
  }
  if(near.end>near.start)return {start:near.start,end:near.end,change:'replaced',approximate:true};
  if(quote){
   const at=after.indexOf(quote);
   if(!near.neighbour&&before.indexOf(quote)===before.lastIndexOf(quote)&&at>=0&&at===after.lastIndexOf(quote))return {start:at,end:at+quote.length,approximate:true};
  }
  return {start:near.start,end:near.end,change:'deleted',approximate:true};
 }
 // Large rewrites exceed the exact diff budget. A saved selection still belongs to this field.
 function removedPosition(before,after,start,end){
  let left,right;
  for(const size of [64,32,16,8]){
   for(const [suffix,context] of [[false,before.slice(Math.max(0,start-size),start)],[true,before.slice(end,end+size)]]){
    if(context.trim().length<8)continue;
    const pos=after.indexOf(context);
    if(pos>=0&&pos===after.lastIndexOf(context)){
     if(suffix)right??=pos;else left??=pos+context.length;
    }
   }
   if(left!==undefined&&right!==undefined)break;
  }
  if(left!==undefined||right!==undefined){
   const at=left??right;
   return {start:at,end:Math.max(at,right??at),neighbour:true};
  }
  const at=Math.min(after.length,Math.round(after.length*start/Math.max(1,before.length)));
  return {start:at,end:at};
 }
 function segmentSource(c,i){
  const seg=c.segments[i];
  for(const entry of c.anchorHistory||[]){
   const old=entry.segments?.[i];
   if(entry.paragraphId===seg.block&&old?.block===seg.block&&typeof entry.text==='string'&&
      Number.isInteger(old.start)&&Number.isInteger(old.end)&&old.start>=0&&old.end>old.start&&old.end<=entry.text.length)
    return {text:entry.text,start:old.start,end:old.end};
  }
 }
 // Older paragraph edits retained the old text and ranges in anchorHistory,
 // sometimes with a zero-length placeholder in place of the current anchor.
 function paragraphTrace(c,i,text){
  const seg=c.segments[i],history=segmentSource(c,i);
  const original=seg.originalQuote||((c.segments.length===1?c.quote:null)??(history?history.text.slice(history.start,history.end):c.quote?.split('\n')[i]));
  if(!original||history?.text===text&&history.text.slice(history.start,history.end)===original)return null;
  let point=seg;
  if(!['deleted','replaced'].includes(point.change)||!Number.isInteger(point.start)||!Number.isInteger(point.end)||point.start<0||point.end<point.start||point.end>text.length){
   if(!history||history.text.slice(history.start,history.end)!==original)return null;
   point=mapSelection(history.text,text,history.start,history.end);
  }
  return point.change&&text.slice(point.start,point.end)!==original?{start:point.start,end:point.end,quote:original,change:point.change,approximate:!!point.approximate}:null;
 }
 function rebaseMarks(state,key,before,after,oldVersion,newVersion){
  for(const group of [state.textColors,state.textStrikes]){
   const prior=group?.[key];if(!prior||prior.version!==oldVersion)continue;
   const ranges=[];
   for(const mark of prior.ranges){
    const mapped=mapRange(before,after,mark.start,mark.end);
    if(mapped&&after.slice(mapped.start,mapped.end)===mark.quote){ranges.push({...mark,start:mapped.start,end:mapped.end});continue;}
    const at=after.indexOf(mark.quote);
    if(at>=0&&before.indexOf(mark.quote)===before.lastIndexOf(mark.quote)&&at===after.lastIndexOf(mark.quote))ranges.push({...mark,start:at,end:at+mark.quote.length});
   }
   group[key]={version:newVersion,ranges};
  }
 }
 function trackPresentationMarks(before,after,oldHosts,newHosts){
  const marks=require('./text-strikes'),full=require('./full-manuscript'),engine=require('./results-workspace');
  const visible=h=>['title','screen','claim','notes'].includes(h.location.field);
  const oldByKey=new Map(oldHosts.filter(visible).map(h=>[marks.pptKey(h.node,h.section),h]));
  const changes={};let changed=false;
  for(const h of newHosts.filter(visible)){
   const key=marks.pptKey(h.node,h.section),old=oldByKey.get(key);
   oldByKey.delete(key);
   if((old?.text||'')===h.text)continue;
   changed=true;
   const latest=full.revisionRanges(old?.text||'',h.text,true);
   changes[JSON.stringify([h.node,h.section])]=latest;
   if(old)rebaseMarks(after,key,old.text,h.text,engine.token(old.text),latest.version);
  }
  for(const key of oldByKey.keys()){delete after.textColors?.[key];delete after.textStrikes?.[key];changed=true;}
  if(changed){
   for(const [key,record] of Object.entries(after.textColors||{}))if(key.startsWith('presentation:'))
    record.ranges=record.ranges.filter(r=>!['#b5463c','#dc2626','#ff0000'].includes(String(r.color).toLowerCase()));
   after.latestPresentationMarks=changes;
  }else if(before.latestPresentationMarks)after.latestPresentationMarks=before.latestPresentationMarks;
 }
 function manuscriptHosts(state,chapters=require('./full-manuscript').entries(state),ppt=require('./presentation-workspace').hosts(state)){
  const visible=require('./manuscript-preview').visibleText;
  const body=chapters.flatMap(c=>c.rows.map(r=>({node:r.nodeId,section:r.sectionId,text:visible(r.text)})));
  const refs=require('./full-manuscript').references(state);if(refs)body.push({node:'@references',section:'',text:visible(refs)});
  return [...body,...ppt,...require('./full-manuscript').headingHosts(state,chapters)];
 }
 function track(before,after,sourceBefore={},sourceAfter={}){
  const full=require('./full-manuscript'),feed=require('./comment-feed');
  const oldChapters=full.entries(before),newChapters=full.entries(after);
  const rows=chapters=>chapters.flatMap(x=>x.rows).map(x=>({node:x.nodeId,section:x.sectionId,text:x.text}));
  const oldRows=rows(oldChapters),newRows=rows(newChapters);
  const presentation=require('./presentation-workspace');
  const oldPpt=presentation.hosts(before),newPpt=presentation.hosts(after);
  trackPresentationMarks(before,after,oldPpt,newPpt);
  const oldHosts=manuscriptHosts(before,oldChapters,oldPpt),newHosts=manuscriptHosts(after,newChapters,newPpt);
  const changes={};
  for(const row of newRows){
   const old=oldRows.find(h=>h.node===row.node&&h.section===row.section);
   if((old?.text||'')!==row.text){
    const latest=full.revisionRanges(old?.text||'',row.text);changes[JSON.stringify([row.node,row.section])]=latest;
    const key='manuscript:'+row.node+':'+row.section;
    if(old&&(after.textColors?.[key]||after.textStrikes?.[key]))rebaseMarks(after,key,old.text,row.text,require('./results-workspace').token(old.text),latest.version);
   }
  }
  const removed=oldRows.some(old=>!newRows.some(h=>h.node===old.node&&h.section===old.section));
  if(Object.keys(changes).length||removed){full.resetReviewReds(after);after.latestManuscriptMarks=changes;}
  else if(before.latestManuscriptMarks)after.latestManuscriptMarks=before.latestManuscriptMarks;
  const prior=new Map(feed.collect(before,sourceBefore).map(c=>[c.id,c]));
  let oldParagraphs,newParagraphs;
  after.overrides||={};
  for(const c of feed.collect(after,sourceAfter)){
   if(c.authorRole==='ai'&&c.workflowStage==='manuscript')continue;
   const old=prior.get(c.id);if(!old)continue;
   if((old.segments||[]).length){
    const paragraphs=(source,s)=>new Map(require('./draft-edit').currentParagraphs({paragraphs:source.paragraphs||[]},s).map(p=>[p.id,p]));
    oldParagraphs||=paragraphs(sourceBefore,before);newParagraphs||=paragraphs(sourceAfter,after);
    let changed=false,review=false;
    const segments=old.segments.map((seg,i)=>{
     const a=oldParagraphs.get(seg.block),b=newParagraphs.get(seg.block);if(!a||!b||a.text===b.text)return seg;
     if(c.authorRole==='ai'){
      const start=b.text.indexOf(c.quote),unique=start>=0&&b.text.indexOf(c.quote,start+1)<0;
      changed=true;review||=!unique;
      return {block:seg.block,start:unique?start:0,end:unique?start+c.quote.length:0};
     }
     const recovered=old.anchorNeedsReview?paragraphTrace(old,i,a.text):null,from=recovered||seg;
     if(!Number.isInteger(from.start)||!Number.isInteger(from.end)||from.start<0||from.end<from.start||from.end>a.text.length)return seg;
     const originalQuote=recovered?.quote||seg.originalQuote||(seg.change?old.quote?.split('\n')[i]:a.text.slice(from.start,from.end));
     const mapped=mapSelection(a.text,b.text,from.start,from.end,(recovered?.change||seg.change)&&originalQuote);changed=true;
     const change=originalQuote&&b.text.slice(mapped.start,mapped.end)===originalQuote?undefined:mapped.change||seg.change||recovered?.change;
     review||=!!change;
     return {...seg,...mapped,originalQuote,change,...(recovered?.approximate?{approximate:true}:{})};
    });
    if(changed)after.overrides[c.id]={...after.overrides[c.id],segments,anchorNeedsReview:c.authorRole==='ai'&&review,...(review&&c.authorRole!=='ai'?{status:'review'}:{})};
   }
   if((old.workflowStage==='manuscript'||hasSavedSelection(old))&&!(old.segments||[]).length){
    const hit=resolve(old,oldHosts);if(!hit||hit.relocated&&!hit.change)continue;
    let host=newHosts.find(h=>h.node===hit.host.node&&h.section===hit.host.section&&h.heading===hit.host.heading),mapped;
    if(!host){
     const recovered=hasSavedSelection(c)&&resolve(c,newHosts);
     if(!recovered||recovered.relocated)continue;host=recovered.host;
     mapped={start:recovered.start,end:recovered.end,change:recovered.change,approximate:recovered.approximate};
    }else{
     if(host.text===hit.host.text){if(old.currentAnchor&&JSON.stringify(c.workflowTarget)===JSON.stringify(old.workflowTarget))after.overrides[c.id]={...after.overrides[c.id],currentAnchor:old.currentAnchor};continue;}
     mapped=mapSelection(hit.host.text,host.text,hit.start,hit.end,hit.change&&c.quote);
    }
    const change=host.text.slice(mapped.start,mapped.end)===c.quote?undefined:mapped.change||hit.change;
    after.overrides[c.id]={...after.overrides[c.id],currentAnchor:{...mapped,...(hit.approximate?{approximate:true}:{}),change,sectionId:host.section,version:fingerprint(host.text)},...(mapped.change?{status:'review'}:{})};
   }
  }
 }
 return {exactQuoteStart,resolve,hasSavedSelection,paragraphTrace,manuscriptHosts,place,fingerprint,mapRange,mapSelection,rebaseMarks,track};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=CommentAnchors;
