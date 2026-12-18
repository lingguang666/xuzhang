// Shared by the editor and MCP. Only approved language and the plan go to composition.
const PaperStudio=(()=>{
 const server=typeof module!=='undefined'&&module.exports;
 const terms=()=>server?require('./terminology'):Terminology;
 const examples=[
  ['引言','说明已有进展','已有研究通过【方法】发现，在【条件】下，【对象】呈现【现象】。','introduction-workflow.md'],
  ['引言','指出仍需回答的关系','上述研究揭示了【已知关系】。当【具体条件改变】时，【关键因素】如何影响【结果】？','introduction-workflow.md'],
  ['引言','引出本文工作','为阐明【具体关系】，本文在【条件】下比较了【对象】，并结合【证据】分析了【问题】。','introduction-workflow.md'],
  ['方法','交代测量','采用【仪器或方法】测定【对象】的【物理量】。','methods-workflow.md'],
  ['结果','引出对比图','在【共同条件】下，不同【变量】对应的【指标】随时间的变化如图【编号】所示。','figure-text-workflow.md'],
  ['结果','报告对比','与【参照组】相比，【试验组】的【指标】由【值】变为【值】。','comparison-narration.md']
 ].map(([section,task,text,source])=>({section,task,text,source}));
 const labels={report:'材料简报',research:'全文论证草稿',objective:'全文目标',question:'核心问题与贡献',thread:'读者理解顺序与论述主线',intro:'引言双线核对',mapping:'引言问题 → 方法 → 结果与图表 → 结论',scope:'内容取舍、章节分工与篇幅',figures:'图表位置和作用'};
 const data=s=>s.paperStudio||{};
 function validate(book){
  if(!book||typeof book!=='object'||Array.isArray(book))throw Error('论文资料格式错误');
  const shapes={glossary:['zh','en','abbr','note'],phrases:['section','task','text','source'],translations:['nodeId','sectionId','version','text']};
  for(const [k,v] of Object.entries(book)){
   if(Object.hasOwn(labels,k)){if(typeof v!=='string'||v.length>200000)throw Error('全文资料过长');continue}
   if(!Object.hasOwn(shapes,k)||!Array.isArray(v)||v.length>2000)throw Error('未知的论文资料字段');
   const seen=new Set();
   for(const row of v){
    const fields=shapes[k];
    if(!row||!fields.every(n=>typeof row[n]==='string'&&row[n].length<=(k==='translations'?300000:1000))||Object.keys(row).some(n=>!fields.includes(n)))throw Error('术语、表达或译文格式无效');
    const key=k==='translations'?JSON.stringify([row.nodeId,row.sectionId]):k==='phrases'?row.text.trim():row.zh.trim();
    if(!key||seen.has(key))throw Error('请合并重复的术语、表达或译文');seen.add(key);
   }
  }
 }
 function patch(s,changes){
  const next={...data(s),...changes};validate(next);s.paperStudio=next;
 }
 const excluded=/^(课题|依据|能否|所需|同一|进行|本文|研究|结果|不同|相同|进行|通过|同时|观察|试验|实验|可以|其中|影响|过程|出现|发生|方法|条件|变化|比较|表明|情况|主要|分析|之间|进一步|采用|确定|发现|记录|模型|根据|问题|以及|分别|工作|要求|需要|使用|能够|如何|时间|后的|为了|条件下|一个|已经|是否|位置|得到|对于|装置|设计|随后|准备|这一|本课题|考察|现有|上述|作用|方式|具有|对应|可能|测试|时刻|特征|关系|进行比较|考虑|提出|目前|显示|说明|此外|基于|采用|材料|相关|结论|提供|回答|直接|具有|结合|然而|实际|相比|还是|其中|变化|增加|减少|降低|提高|效果|达到|明确|保持|分别|完成|对象|分别|由此|方法|结果表明|设置|相互|以上|分别为|包括|反映|均为|仍然|样品|首先|然后|最后|选择|已有|确定|这两|接近|这种)$/;
 function candidates(s){
  const rows=terms().blocks(s),book=terms().glossary(s),manual=new Set([...(book.manual||[]),...(book.confirmed||[]).map(x=>x.name),...(book.groups||[]).map(x=>x.preferred),...(book.analysis?.concepts||[]).flatMap(g=>g.names.map(n=>n.name))]);
  const seen=new Map(),chosen=new Set((data(s).glossary||[]).map(x=>x.zh));
  const add=(term,row,at,source)=>{
   if(!term||term.length>100||chosen.has(term))return;
   if(!seen.has(term))seen.set(term,{term,count:0,source,sections:new Set(),example:row.text.slice(Math.max(0,at-14),at+term.length+16)});
   const v=seen.get(term);v.count++;v.sections.add(row.title);
  };
  const split=new Intl.Segmenter('zh',{granularity:'word'});
  for(const row of rows){
   const t=row.text;
   for(const hit of t.matchAll(/\b[A-Za-z]{4,}\b/g))if(!manual.has(hit[0])&&!/^[A-Z]/.test(hit[0])&&!/^(?:that|from|this|with|were|have|which|when|these|than|been|their|into|each|also|between|during|using|study|results|after|before|about|under|without)$/i.test(hit[0]))add(hit[0],row,hit.index,'重复英文用词');
   for(const hit of t.matchAll(/(?<![A-Za-z0-9])(?:[A-Z][A-Za-z0-9₀-₉]*[A-Z0-9₀-₉][A-Za-z0-9₀-₉-]*)(?![A-Za-z0-9])/g))if(!manual.has(hit[0]))add(hit[0],row,hit.index,'缩写或符号');
   let prev='';
   for(const {segment:w,index:i} of split.segment(t)){
    if(prev&&/^[量率性度值法层体力剂火器点温时]$/.test(w)&&prev.length>1&&!manual.has(prev+w))add(prev+w,row,i-prev.length,'重复词组');
    if(/^[热电光水气力粒核酸高低浓冷流相波压氢燃]$/.test(w)){prev=w;continue}
    if(prev&&prev.length>1&&/^(时间|变化|过程|条件|装置|方法|效果|范围|质量|压力|温度|速度)$/.test(w)&&!manual.has(prev+w))add(prev+w,row,i-prev.length,'重复词组');
    if(!/^\p{Script=Han}{2,10}$/u.test(w)||excluded.test(w)){prev='';continue}
    if(!manual.has(w))add(w,row,i,'重复用词');
    if(prev&&!(prev.length>1&&/^(时间|变化|过程|条件|装置|方法|效果|范围|质量|压力|温度|速度)$/.test(w))&&!manual.has(prev+w))add(prev+w,row,i-prev.length,'重复词组');
    prev=w;
   }
  }
  for(const hit of terms().catalog(rows,book).values())for(const [row,i] of hit.locations)add(hit.name,row,i,'已有术语表');
  return [...seen.values()].filter(x=>x.count>=2||x.source==='已有术语表'||x.source==='缩写或符号')
   .map(x=>({...x,sections:[...x.sections]})).sort((a,b)=>Number(manual.has(b.term))-Number(manual.has(a.term))||b.count-a.count||b.term.length-a.term.length);
 }
 function compose(s,node){
  const {research,report,translations,phrases=[],glossary=[],...stored}=data(s);
  const plans=server?require('./paper-plan'):PaperPlan;
  const active=plans.applies(s)?plans.read(s):null;
  const plan=active?.plan||stored,chapter=active?.chapters.find(c=>c.id===node?.id);
  const title=(node?.part||'')+' '+(node?.title||'');
  const relevant=r=>['全文','通用',''].includes(r.section)||title.includes(r.section)||(r.section==='引言'&&/绪论|introduction/i.test(title));
  const shared=server?require('./paper-expressions').library():[];
  const used=new Set();
  const expressions=[...phrases,...shared,...examples].filter(x=>relevant(x)&&!used.has(x.text)&&used.add(x.text)).slice(0,30);
  const design=active&&s.paperDesign?(server?require('./paper-design'):PaperDesign).compose(s,node?.id):{};
  return {plan,...design,...(chapter?{chapterTask:chapter.task}:{}),glossary,expressions,usage:'按本段任务选用表达。用现有证据填写，不合适可跳过。译名按语境核对。'};
 }
 return {labels,examples,data,patch,validate,candidates,compose};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=PaperStudio;
