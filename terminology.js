// Project terminology stores decisions. Locations and counts come from the current manuscript.
const Terminology = (() => {
  const server = typeof module !== 'undefined' && module.exports;
  const full = () => server ? require('./full-manuscript') : FullManuscript;
  const preview = () => server ? require('./manuscript-preview') : ManuscriptPreview;
  const empty = () => ({groups:[], manual:[], exceptions:[]});
  const glossary = state => state.terminology || empty();
  function validate(book){
    const fail=()=>{throw Error('术语表记录无效，请核对用名、分组和例外');};
    const word=t=>typeof t==='string'&&!!t.trim()&&t.length<=100;
    if(!book||!Array.isArray(book.groups)||!Array.isArray(book.manual)||!book.manual.every(word)||!Array.isArray(book.exceptions))fail();
    if(book.confirmed!==undefined&&(!Array.isArray(book.confirmed)||new Set(book.confirmed.map(n=>n?.name)).size!==book.confirmed.length||book.confirmed.some(n=>!n||!word(n.name)||n.evidence!==undefined&&(!Array.isArray(n.evidence)||!n.evidence.every(e=>analysis.validEvidence(e)&&e.quote.includes(n.name))))))fail();
    if(book.dismissed!==undefined&&(!Array.isArray(book.dismissed)||!book.dismissed.every(s=>typeof s==='string')))fail();
    if(book.analysis){if(!/^sha256:[a-f0-9]{64}$/.test(book.analysis.sourceVersion))fail();analysis.validate(book.analysis.concepts);}
    const ids=new Set(),owners=new Set();
    for(const g of book.groups){
      if(!g||!word(g.id)||ids.has(g.id)||!Array.isArray(g.terms)||!g.terms.includes(g.preferred)||typeof g.meaning!=='string'||!g.allowed||typeof g.allowed!=='object'||Array.isArray(g.allowed))fail();
      ids.add(g.id);
      for(const t of g.terms){if(!word(t)||owners.has(t))fail();owners.add(t);}
      for(const [t,kinds] of Object.entries(g.allowed))if(!g.terms.includes(t)||!Array.isArray(kinds)||!kinds.every(k=>['heading','caption','table','body'].includes(k)))fail();
    }
    for(const e of book.exceptions)if(!e||!word(e.term)||typeof e.anchor!=='string'||typeof e.nodeId!=='string'||!(e.allow===true||ids.has(e.groupId)))fail();
  }
  const analysis = server ? require('./terminology-analysis') : TermAnalysis;
  const textOf = html => html.replace(/<[^>]*>/g,'').replace(/&(?:amp|lt|gt|quot|#39);/g,
    key => ({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'"})[key]);
  const headingKey = s => s.replace(/^\s*(?:第[一二三四五六七八九十0-9]+章|\d+(?:\.\d+)*[.、]?)[\s　]*/,'').replace(/\s+/g,'').toLowerCase();
  function blocks(state,nodeId) {
    const out = [];
    function add(node,section,title,kind,text,start,field='draft') {
      if(text.trim())out.push({nodeId:node,sectionId:section,title,kind,text,start,field});
    }
    if(!nodeId)add('@title','','文稿标题','heading',full().title(state),0,'title');
    for(const c of full().entries(state)) {
      if(nodeId && c.nodeId!==nodeId)continue;
      const heading = r => (r?.text.trimStart().match(/^#{1,6}\s+([^\r\n]+)/)?.[1] || '').replace(/\*\*/g,'').trim();
      if(headingKey(heading(c.rows[0]))!==headingKey(c.title))add(c.nodeId,'',c.title,'heading',c.title,0,'chapter');
      for(const r of c.rows) {
        const title = [c.title,r.sectionId && r.title].filter(Boolean).join(' · ');
        if(!heading(r) && !/^(?:chapter|\d+(?:\.\d+)*)$/i.test(r.title) && headingKey(r.title)!==headingKey(c.title))
          add(r.nodeId,r.sectionId,title,'heading',r.title,0,'section');
        // Read rendered blocks individually to preserve table boundaries and visible offsets.
        let pos=0;
        for(const match of preview().render(r.text).matchAll(/<(p|h[1-6]|li|td|th|pre)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g)) {
          for(const line of match[2].split(/<br\s*\/?>/i)) {
            const kind=/^t/.test(match[1])?'table':/^h/.test(match[1])?'heading':/^\s*(?:图|表|Fig(?:ure)?\.?|Table)\s*[S\d一二三四五六七八九十]+(?:\s|[.．:：])/i.test(textOf(line))?'caption':'body';
            for(const fragment of line.split(/(<button\b[\s\S]*?<\/button>)/g)) {
              const text=textOf(fragment);
              if(!fragment.startsWith('<button'))add(r.nodeId,r.sectionId,title,kind,text,pos);
              pos+=text.length;
            }
          }
        }
      }
    }
    return analysis.identify(out);
  }
  const positions=analysis.positions;
  function catalog(rows,book){
    const entries=new Map(),restrictions=new Map(),names=new Set(book.manual);
    const add=(name,evidence)=>{
      names.add(name);
      if(!evidence)return;
      const byBlock=restrictions.get(name)||new Map();
      for(const e of evidence){
        if(!byBlock.has(e.blockId))byBlock.set(e.blockId,[]);
        byBlock.get(e.blockId).push(e.quote);
      }
      restrictions.set(name,byBlock);
    };
    for(const g of book.groups)for(const name of g.terms)names.add(name);
    for(const e of book.exceptions)names.add(e.term);
    for(const c of book.analysis?.concepts||[])for(const n of c.names)add(n.name,n.scope==='quoted'?n.evidence:null);
    for(const n of book.confirmed||[])add(n.name,n.evidence);
    const scan=analysis.matcher(names);
    for(const row of rows)for(const {name,start} of scan(row.text)){
      const scope=restrictions.get(name);
      if(scope&&!analysis.cited(row.text,start,name,scope.get(row.blockId)))continue;
      if(!entries.has(name))entries.set(name,{name,count:0,chapters:new Set(),locations:[]});
      const item=entries.get(name);item.count++;item.chapters.add(row.nodeId);item.locations.push([row,start]);
    }
    return entries;
  }
  function occurrences(rows,term,index){
    const out=[],counts=new Map();
    const locations=index?(index.get(term)?.locations||[]):rows.flatMap(r=>positions(r.text,term).map(i=>[r,i]));
    for(const [r,index] of locations){
      const start=r.start+index, end=start+term.length;
      // Exempt only this use. An edited or ambiguous context needs another review.
      const anchor=JSON.stringify([r.nodeId,r.sectionId,r.field,term,r.text.slice(Math.max(0,index-32),index),r.text.slice(index+term.length,index+term.length+32)]);
      counts.set(anchor,(counts.get(anchor)||0)+1);
      out.push({nodeId:r.nodeId,sectionId:r.sectionId,field:r.field,title:r.title,kind:r.kind,start,end,quote:term,
        before:r.text.slice(Math.max(0,index-48),index),after:r.text.slice(index+term.length,index+term.length+48),anchor});
    }
    const versions=new Map();
    for(const h of out)if(counts.get(h.anchor)>1){
      const key=JSON.stringify([h.nodeId,h.sectionId,h.field]);
      if(!versions.has(key)){
        const text=JSON.stringify(rows.filter(r=>r.nodeId===h.nodeId&&r.sectionId===h.sectionId&&r.field===h.field).map(r=>r.text));
        versions.set(key,(server?require('./results-workspace'):ResultsWorkspace).token(text));
      }
      h.anchor=JSON.stringify([h.anchor,h.start,versions.get(key)]);
    }
    return out;
  }
  function suggestions(rows,entries,book){
    if(!book.analysis||book.analysis.sourceVersion!==analysis.version(rows))return [];
    const dismissed=new Set(book.dismissed||[]);
    return book.analysis.concepts.filter(c=>{
      const names=analysis.namesOf(c);
      return names.length>1&&names.every(n=>entries.has(n))&&!dismissed.has(analysis.key(names))&&!book.groups.some(g=>names.every(n=>g.terms.includes(n)));
    });
  }
  function findings(rows,book,index){
    if(!book.groups.length)return [];
    index||=catalog(rows,book);
    const result=[],at=new Map(),overrides=new Map(book.exceptions.map(e=>[e.anchor,e]));
    const terms=[...new Set([...book.groups.flatMap(g=>g.terms),...book.exceptions.map(e=>e.term)])].sort((a,b)=>b.length-a.length);
    for(const term of terms){
      const hits=occurrences(rows,term,index);
      for(const h of hits){
        const key=JSON.stringify([h.nodeId,h.sectionId,h.field]);
        const spans=at.get(key)||[];
        if(spans.some(s=>s[0]<h.end&&h.start<s[1]))continue;
        spans.push([h.start,h.end]);at.set(key,spans);
        const override=overrides.get(h.anchor);
        if(override?.allow)continue;
        const group=override ? book.groups.find(g=>g.id===override.groupId) : book.groups.find(g=>g.terms.includes(term));
        if(!group||group.preferred===term||(Object.hasOwn(group.allowed,term)&&group.allowed[term].includes(h.kind)))continue;
        result.push({...h,id:JSON.stringify([key,h.start,term]),kind:'term',preferred:group.preferred,
          message:'本处使用“'+term+'”，约定用名为“'+group.preferred+'”。'});
      }
    }
    return result;
  }
  function chapterRules(state,nodeId,writingText=''){
    const book=glossary(state);
    if(!book.groups.length)return [];
    const rows=blocks(state,nodeId);
    if(writingText)rows.push({text:writingText,nodeId,blockId:null});
    const found=catalog(rows,book);
    return book.groups.filter(g=>g.terms.some(t=>found.has(t))||book.exceptions.some(e=>e.groupId===g.id&&e.nodeId===nodeId))
      .map(({preferred,terms,meaning,allowed})=>({preferred,terms,meaning,allowed}));
  }
  function replacement(source,hits){
    let next=source;
    const visible=preview().visibleText;
    const marker='TERM_'+Math.random().toString(36).slice(2)+'_END';
    for(const hit of [...hits].sort((a,b)=>b.start-a.start)){
      const before=visible(next);
      if(before.slice(hit.start,hit.end)!==hit.quote)throw Error('本处原文已变化，请重新核对');
      const wanted=before.slice(0,hit.start)+marker+before.slice(hit.end);
      let changed=false;
      for(const index of positions(next,hit.quote)){
        const left=next.slice(0,index),right=next.slice(index+hit.quote.length);
        if(visible(left+marker+right)!==wanted)continue;
        const edit=left+hit.preferred+right;
        if(visible(edit)!==before.slice(0,hit.start)+hit.preferred+before.slice(hit.end))continue;
        next=edit;changed=true;break;
      }
      if(!changed)throw Error('选区跨越排版标记，请在对应小节编辑');
    }
    if(next.length>300000)throw Error('修改后稿件超过长度限制');
    return next;
  }
  return {empty,glossary,validate,blocks,catalog,occurrences,suggestions,findings,chapterRules,replacement};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Terminology;
