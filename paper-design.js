// Shared contract for browser, storage and MCP. No second outline or task list.
const PaperDesign=(()=>{
 const server=typeof module!=='undefined'&&module.exports;
 const plans=()=>server?require('./paper-plan'):PaperPlan;
 const briefs=()=>server?require('./writing-brief'):WritingBrief;
 const methods={
  object:'研究对象、规格、初始状态与预处理',
  preparation:'材料组成、配制过程、使用方式与表征条件',
  apparatus:'随实验操作介绍装置、空间关系、测点、仪器与通道、频率及单位',
  procedure:'准备与安装 → 启动采集 → 触发与干预判据 → 停止、观察与保存',
  comparison:'研究问题、参照组、变化因素、固定条件与可比性',
  calculation:'逐项说明测什么、在哪里测、仪器与方法、原始记录、时间零点、窗口、计算口径与研究用途',
  figures:'装置图、测点图或操作照片及对应步骤'
 };
 const checks={reproduce:['第三方能还原一次实验吗？','object','preparation','apparatus','procedure'],
  compare:['能辨认各组为何可比吗？','comparison'],recalculate:['能从原始记录复算指标吗？','calculation']};
 const labels={target:'目标段落与拟支持的判断',question:'需要检索的问题',purpose:'这条证据有什么用',zh:'中文检索词',en:'英文检索词',criteria:'什么证据可以回答',phenomenon:'具体观察与对照条件',figure:'关联图表或数据位置',hypothesis:'候选解释与其他可能（仅供检索）',source:'文献编号、出处与位置',support:'核对后实际支持的具体一步'};
 const statuses=['待检索','已找到文献','待核对','已核对'];
 const peripheral=t=>/^(?:摘要|关键词|参考文献|附录|致谢|abstract\b|keywords\b|references\b|appendix\b)/i.test(t.trim());
 const body=n=>!peripheral(n.part||'')&&!peripheral(n.title||'');
 const active=s=>s.blueprint.nodes.filter(n=>!n.mergedInto&&body(n));
 const signature=s=>(server?require('./results-workspace'):ResultsWorkspace).token(JSON.stringify(active(s).map(n=>[n.id,n.title,n.part])));
 const confirmed=s=>!!s.paperDesign&&s.paperDesign.outlineKey===signature(s);
 const ensure=(ok,message)=>{if(!ok)throw Error(message)};
 function shape(value,keys,name){
  ensure(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>keys.includes(k)),name+'含未知字段或格式无效');
 }
 const valid=(v,n=5000)=>typeof v==='string'&&v.trim()&&v.length<=n&&!/^(?:【\s*】|\[\s*\]|待补|待核|待定|待检索|未知|TBD|\?+|？+)$/i.test(v.trim());
 const unique=xs=>new Set(xs).size===xs.length;
 function outline(s){
  const tasks=new Map(plans().read(s).chapters.map(c=>[c.id,c.task]));
  const row=n=>({id:n.id,title:n.title||n.part,task:tasks.get(n.id)??briefs().read(s,n.id).task??n.question??''});
  return {confirmed:confirmed(s),chapters:active(s).map(row),archived:s.blueprint.nodes.filter(n=>n.mergedInto&&body(n)).map(row)};
 }
 function arrange(s,rows,archive=[]){
  const old=s.blueprint.nodes,byId=new Map(old.map(n=>[n.id,n]));
  ensure(Array.isArray(rows)&&rows.length&&rows.length<=150&&Array.isArray(archive),'请提交完整的正文章节顺序');
  const live=new Set(),ordered=[];
  for(const r of rows){
   shape(r,['id','title','task'],'章节');
   ensure(typeof r.id==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(r.id)&&!(r.id in Object.prototype)&&!live.has(r.id),'请使用唯一且稳定的章节编号');
   ensure(valid(r.title,160)&&!peripheral(r.title)&&valid(r.task,100000),'正文每章都需要名称和职责，摘要等另列');
   const n=byId.get(r.id)||{id:r.id,comments:[],anchor:'',question:'',claim:'',logic:'',expression:'',evidence:''};
   ensure(body(n),'不能用正文覆盖摘要等附属章节');
   if(n.title!==r.title||n.part!==r.title)n.part=n.title=r.title.trim();
   delete n.mergedInto;live.add(n.id);ordered.push(n);
  }
  ensure(unique(ordered.map(n=>n.title)),'请给各章使用能区分职责的不同名称');
  const removed=old.filter(n=>body(n)&&!n.mergedInto&&!live.has(n.id));
  ensure(unique(archive)&&removed.length===archive.length&&removed.every(n=>archive.includes(n.id)),'遗漏的章节必须显式列入 archive，原稿与批注会保留');
  const hidden=old.filter(n=>body(n)&&!live.has(n.id));
  for(const n of hidden)if(!live.has(n.mergedInto))n.mergedInto=rows[0].id;
  const aux=old.filter(n=>!body(n)),front=n=>/摘要|关键词|abstract|keywords/i.test(n.title||n.part);
  s.blueprint.nodes=[...aux.filter(front),...ordered,...aux.filter(n=>!front(n)),...hidden];
  const B=briefs();
  for(const r of rows)if(B.read(s,r.id).task!==r.task)B.save(s,r.id,{task:r.task},B.base(s,r.id));
  s.paperDesign.outlineKey=signature(s);
 }
 function checkQuestion(q){
  shape(q,['id','nodeId','status',...Object.keys(labels)],'检索问题');
  ensure(typeof q.id==='string'&&/^[LM][1-9]\d{0,5}$/.test(q.id)&&statuses.includes(q.status),'请使用 L1（引言）或 M1（讨论）等编号与有效检索状态');
  for(const key of Object.keys(labels))if(q[key]!==undefined)ensure(typeof q[key]==='string'&&q[key].length<=5000,'请缩短'+labels[key]);
  const required=['target','question','purpose','zh','en','criteria'];
  if(q.id.startsWith('M'))required.push('phenomenon');
  if(q.status==='已找到文献'||q.status==='已核对')required.push('source');
  if(q.status==='已核对')required.push('support');
  for(const k of required)ensure(valid(q[k])&&!/【\s*】|\[\s*\]/.test(q[k]),q.id+' 请填写'+labels[k]);
  ensure(!/^(?:查|找|补)(?:相关)?文献[。？?]?$/.test(q.question),q.id+' 请写出能回答的具体问题');
 }
 function missing(e){
  const gaps=[];
  for(const [key,[label,...fields]] of Object.entries(checks)){
   if(!e.checks?.[key]||fields.some(k=>!valid(e[k],30000)))gaps.push(label);
  }
  if(!e.columns.length||!e.rows.length)gaps.push('请填写工况表');
  if(e.rows.some(r=>!r.repeats))gaps.push('请核实各工况的独立重复次数');
  return gaps;
 }
 function checkExperiment(e){
  shape(e,['nodeId','columns','rows','checks','confirmed',...Object.keys(methods)],'实验设计');
  ensure(typeof e.confirmed==='boolean','请标明工况表是否已经确认');
  for(const k of Object.keys(methods))if(e[k]!==undefined)ensure(typeof e[k]==='string'&&e[k].length<=30000,methods[k]+'格式无效');
  shape(e.checks,Object.keys(checks),'复现检查');
  ensure(Object.values(e.checks).every(v=>typeof v==='boolean'),'请逐项确认复现检查');
  ensure(Array.isArray(e.columns)&&e.columns.length<=40&&Array.isArray(e.rows)&&e.rows.length<=1000,'工况表规模或格式无效');
  const cell=(v,n)=>valid(v,n)&&!/[|\r\n]/.test(v);
  ensure(e.columns.every(c=>cell(c,120)&&!/^(工况|Case|独立重复次数|重复次数)(?:\s*[/（(]|$)/i.test(c))&&unique(e.columns.map(c=>c.trim())),'变量列需唯一，单位放在表头，不重复设置工况和次数列');
  for(const r of e.rows){
   shape(r,['no','values','repeats'],'工况行');
   ensure(Number.isSafeInteger(r.no)&&r.no>0&&Array.isArray(r.values)&&r.values.length===e.columns.length&&r.values.length&&r.values.every(v=>cell(v,500)),'每个 Case 需要正整数编号，且逐列提供条件值');
   ensure(r.repeats==null||Number.isSafeInteger(r.repeats)&&r.repeats>0,'独立重复次数须为正整数，未知请留空');
  }
  ensure(unique(e.rows.map(r=>r.no)),'Case 编号重复');
  ensure(unique(e.rows.map(r=>JSON.stringify(r.values.map(v=>v.trim())))),'相同工况的独立重复请合并到次数列，若条件不同请补充变量列');
  if(e.confirmed)ensure(!missing(e).length,'确认前请核对：'+missing(e).join(' '));
 }
 function validate(s){
  const d=s.paperDesign;
  if(d===undefined)return;
  ensure(plans().applies(s),'仅论文使用第二轮写作方案');
  shape(d,['outlineKey','experiment','questions'],'写作方案');
  ensure(typeof d.outlineKey==='string'&&Array.isArray(d.questions)&&d.questions.length<=1500,'目录或文献清单格式错误');
  const nodes=new Set(s.blueprint.nodes.filter(body).map(n=>n.id));
  for(const q of d.questions){checkQuestion(q);ensure(nodes.has(q.nodeId),'检索问题所指章节不存在')}
  ensure(unique(d.questions.map(q=>q.id)),'检索问题编号重复');
  if(d.experiment!=null){checkExperiment(d.experiment);ensure(nodes.has(d.experiment.nodeId),'方法章节不存在')}
 }
 function patch(state,p){
  shape(p,['chapters','archive','experiment','questions','remove'],'第二轮同步');
  ensure(p.chapters||p.questions?.length||p.remove?.length||p.experiment!==undefined,'请选择要保存的方案内容');
  ensure(p.chapters||!p.archive,'收起章节需提供完整目录');
  const s={...state,blueprint:{...state.blueprint,nodes:state.blueprint.nodes.map(n=>({...n}))},
   paperWorkflow:p.chapters?structuredClone(state.paperWorkflow):state.paperWorkflow,
   paperDesign:structuredClone(state.paperDesign||{questions:[]})};
  if(p.chapters)arrange(s,p.chapters,p.archive);
  ensure(confirmed(s),'请先确认正文章节的数量、顺序、名称和职责');
  const live=new Set(active(s).map(n=>n.id)),d=s.paperDesign;
  const qs=p.questions??[],remove=p.remove??[];
  ensure(Array.isArray(qs)&&Array.isArray(remove)&&unique([...qs.map(q=>q?.id),...remove]),'每次只更新同一检索问题一次');
  const map=new Map(d.questions.map(q=>[q.id,q]));
  for(const id of remove)ensure(map.delete(id),'待移除的检索问题不存在');
  for(const q of qs){
   checkQuestion(q);ensure(live.has(q.nodeId),'请为检索问题指定在用章节');
   map.set(q.id,structuredClone(q));
  }
  d.questions=[...map.values()];
  if(p.experiment!==undefined){
   ensure(p.experiment===null||live.has(p.experiment.nodeId),'请指定在用的方法章节');
   d.experiment=structuredClone(p.experiment);
  }
  validate(s);
  state.paperDesign=d;
  if(p.chapters){state.blueprint=s.blueprint;state.paperWorkflow=s.paperWorkflow}
 }
 const table=e=>[['工况',...e.columns,'独立重复次数'],...e.rows.map(r=>['Case '+r.no,...r.values,String(r.repeats??'待核')])];
 function endTable(s,c){
  const e=s.paperDesign?.experiment;
  if(!e?.confirmed||e.nodeId!==c?.nodeId||!confirmed(s)||!c.rows.some(r=>r.text.trim()))return '';
  // Leave pre-existing hand-written case tables alone.
  if(c.rows.some(r=>/^\s*\|?\s*(?:工况(?:编号)?|case(?:\s*(?:id|no\.?))?)\s*\|[^\n]*\n\s*\|?\s*:?-{3,}/im.test(r.text)))return '';
  return tableHTML(e);
 }
 function tableHTML(e){
  const escape=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const row=(xs,tag)=>'<tr>'+xs.map(v=>'<'+tag+'>'+escape(v)+'</'+tag+'>').join('')+'</tr>';
  const [headers,...rows]=table(e);
  return '<div class="pd-scroll pd-cases"><p>试验工况</p><table data-case-table="true"><thead>'+row(headers,'th')+'</thead><tbody>'+rows.map(r=>row(r,'td')).join('')+'</tbody></table></div>';
 }
 function numbering(s){
  return new Map(confirmed(s)?active(s).map((n,i)=>[n.id,i+1]):[]);
 }
 // Compare only changed draft text. Old annotations, Markdown images and
 // code samples are not new empty citations.
 function guardCitations(before,after){
  if(!plans().applies(after))return;
  const full=server?require('./full-manuscript'):FullManuscript;
  const rows=s=>full.entries(s,{includeArchived:true}).flatMap(c=>c.rows);
  const key=r=>JSON.stringify([r.nodeId,r.sectionId]);
  const prior=new Map(rows(before).map(r=>[key(r),r.text]));
  const count=text=>(text.replace(/```[\s\S]*?```|`[^`\n]+`/g,'').match(/【[ \t]*】|(?<![!\\])\[[ \t]*\](?!\()/g)||[]).length;
  function check(old,text){
   if(text!==old&&count(text)>count(old||''))throw Error('正文新增了空引文标记。请在写作方案的文献检索清单中说明要查的具体问题，未核对的解释先留在正文外。');
  }
  for(const r of rows(after))check(prior.get(key(r)),r.text);
  for(const [id,r] of Object.entries(after.manuscript?.edits||{})){
   if(typeof r?.text!=='string')continue;
   const old=before.manuscript?.edits?.[id]?.text??before.importedDocument?.paragraphs?.find(p=>p.id===id)?.text;
   if(old!==undefined)check(old,r.text);
  }
 }
 function compose(s,id){
  if(!id||!confirmed(s)||!active(s).some(n=>n.id===id))return {};
  const {questions,experiment:e}=s.paperDesign,out={};
  const verified=questions.filter(q=>q.nodeId===id&&q.status==='已核对').map(({id,source,support})=>({id,source,support}));
  if(verified.length)out.verifiedLiterature=verified;
  if(e?.nodeId===id&&e.confirmed){
   out.methods=Object.fromEntries(Object.keys(methods).filter(k=>e[k]).map(k=>[k,e[k]]));
   out.methods.endTable=table(e);
   out.methods.placement="工作站自动在章末显示并导出工况表，正文只交代操作与对照逻辑，不重复制表。";
  }
  return out;
 }
 function read(s,view,id){
  ensure(plans().applies(s),'仅论文使用第二轮写作方案');
  if(view==='outline')return {...outline(s),hint:'保留已有 id，新增用新 id。提交全部正文章节，收起须另列 archive 编号。'};
  const d=s.paperDesign||{};
  if(view==='literature')return {confirmed:confirmed(s),questions:(d.questions||[]).filter(q=>!id||q.nodeId===id),labels,statuses,
    hint:'按条更新。id 用 L1（引言）或 M1（讨论），nodeId 指章节，status 为检索状态。前六项必填，M 另填 phenomenon。已核对须有 source 与 support。'};
  return {confirmed:confirmed(s),experiment:d.experiment??null,methods,checks,missing:d.experiment?missing(d.experiment):[],
   hint:'完整提交 experiment，含 nodeId、方法字段、checks 布尔值、columns 字符串数组、rows [{no:1,values:["条件值"],repeats:2}]。作者确认复现和工况后才设 confirmed:true。非实验可跳过。'};
 }
 return {outline,patch,read,compose,guardCitations,validate,table,tableHTML,endTable,numbering,labels,statuses,methods,checks,missing};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=PaperDesign;
