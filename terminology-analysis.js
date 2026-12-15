// Semantic judgments come from a reader of the manuscript. Literal matching only
// checks the cited text and finds occurrences of names that reader identified.
const TermAnalysis=(()=>{
  const token=value=>(typeof module!=='undefined'&&module.exports?require('./results-workspace'):ResultsWorkspace).token(value);
  function identify(rows){
    const repeated=new Map();
    for(const row of rows){
      const key=token(JSON.stringify([row.nodeId,row.sectionId,row.field,row.kind,row.text])).slice(7,27);
      const count=(repeated.get(key)||0)+1;repeated.set(key,count);
      row.blockId='b'+key+(count>1?'.'+count:'');
    }
    return rows;
  }
  const version=rows=>token(JSON.stringify(rows.map(r=>r.blockId)));
  const key=names=>JSON.stringify([...names].sort());
  const word=s=>typeof s==='string'&&s===s.trim()&&s.length>0&&s.length<=100;
  const description=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
  const validEvidence=e=>e&&typeof e.blockId==='string'&&e.blockId.length<=60&&description(e.quote,600);
  function validate(concepts){
    if(!Array.isArray(concepts)||concepts.length>3000)throw Error('术语分析条目无效');
    const seen=new Set();
    for(const c of concepts){
      if(!c||!word(c.preferred)||!description(c.meaning,600)||!description(c.reason,600)||!Array.isArray(c.names)||!c.names.length||c.names.length>40||!c.names.some(n=>n?.name===c.preferred))throw Error('每个概念需有原文用名、含义和判断依据');
      for(const n of c.names){
        if(!n||!word(n.name)||seen.has(n.name)||!['document','quoted'].includes(n.scope)||!Array.isArray(n.evidence)||!n.evidence.length||n.evidence.length>300||!n.evidence.every(e=>validEvidence(e)&&e.quote.includes(n.name)))throw Error('每个叫法须有独立归属和包含该写法的原句：'+String(n?.name||''));
        if([...n.name].length===1&&n.scope!=='quoted')throw Error('单字名词须标明独立使用的原句：'+n.name);
        seen.add(n.name);
      }
    }
  }
  const latin=c=>!!c&&/[A-Za-z0-9₀-₉]/.test(c);
  function positions(text,name){
    const out=[];
    if(!name)return out;
    for(let i=text.indexOf(name);i>=0;i=text.indexOf(name,i+name.length)){
      if(latin(name[0])&&latin(text[i-1])||latin(name.at(-1))&&latin(text[i+name.length]))continue;
      out.push(i);
    }
    return out;
  }
  function matcher(names){
    const root=new Map();
    for(const name of new Set(names)){
      let branch=root;
      for(let i=0;i<name.length;i++){
        const ch=name[i];if(!branch.has(ch))branch.set(ch,new Map());
        branch=branch.get(ch);
      }
      branch.name=name;
    }
    return function scan(text){
      const hits=[];
      let coveredEnd=0;
      for(let i=0;i<text.length;i++){
        let branch=root,name;
        for(let j=i;j<text.length;j++){
          branch=branch.get(text[j]);if(!branch)break;
          if(branch.name&&!(latin(text[i])&&latin(text[i-1])||latin(text[j])&&latin(text[j+1])))name=branch.name;
        }
        // Suppress constituents inside a complete name. Two intentionally
        // selected phrases may intersect without either containing the other.
        if(name&&i+name.length>coveredEnd){hits.push({name,start:i});coveredEnd=i+name.length;}
      }
      return hits;
    };
  }
  function cited(text,start,name,quotes){
    return quotes?.some(q=>{
      for(let j=text.indexOf(q);j>=0;j=text.indexOf(q,j+1))if(j<=start&&start+name.length<=j+q.length)return true;
      return false;
    });
  }
  function checked(rows,concepts){
    validate(concepts);
    const byId=new Map(rows.map(r=>[r.blockId,r])),scan=matcher(concepts.flatMap(c=>c.names.map(n=>n.name))),cache=new Map();
    for(const c of concepts)for(const n of c.names)for(const e of n.evidence){
      const row=byId.get(e.blockId);
      if(!row||!row.text.includes(e.quote))throw Error('原句不在所引位置：'+n.name);
      if(n.scope==='quoted'&&((e.quote.trim()===n.name&&row.text.trim()!==n.name)||row.text.indexOf(e.quote)!==row.text.lastIndexOf(e.quote)))throw Error('请给这个叫法提供能区分本处用法的原句：'+n.name);
      if(!cache.has(row))cache.set(row,scan(row.text));
      if(!cache.get(row).some(h=>h.name===n.name&&cited(row.text,h.start,n.name,[e.quote])))throw Error('引文中的叫法仅是另一完整名称的一部分：'+n.name);
    }
    return {sourceVersion:version(rows),concepts};
  }
  const namesOf=c=>c.names.map(n=>n.name);
  const confirmed=(book,name)=>!!book.confirmed?.some(n=>n.name===name)||book.groups.some(g=>g.terms.includes(name));
  function confirmNames(book,names){
    book.confirmed||=[];
    const existing=new Map(book.confirmed.map(n=>[n.name,n]));
    const semantic=new Map((book.analysis?.concepts||[]).flatMap(c=>c.names.map(n=>[n.name,n])));
    for(const name of new Set(names)){
      const n=semantic.get(name),record=existing.get(name)||{name};
      if(n?.scope==='quoted'){
        const proof=new Map([...(record.evidence||[]),...n.evidence].map(e=>[JSON.stringify([e.blockId,e.quote]),e]));
        record.evidence=structuredClone([...proof.values()]);
      }
      if(!existing.has(name)){book.confirmed.push(record);existing.set(name,record);}
    }
  }
  function approvable(book,c){
    const names=namesOf(c);
    return book.groups.filter(g=>g.terms.some(n=>names.includes(n))).length<=1;
  }
  function approve(book,c){
    if(!approvable(book,c))throw Error('这些叫法已经分属不同的确认组，请在已归组术语中核对');
    const names=namesOf(c);
    const group=book.groups.find(g=>g.terms.some(n=>names.includes(n)));
    if(group){group.terms=[...new Set([...group.terms,...names])];if(!group.meaning)group.meaning=c.meaning;}
    else book.groups.push({id:crypto.randomUUID(),preferred:c.preferred,terms:names,meaning:c.meaning,allowed:{}});
    confirmNames(book,names);
  }
  return {identify,version,key,word,validEvidence,validate,checked,positions,matcher,cited,namesOf,confirmed,confirmNames,approvable,approve};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=TermAnalysis;
