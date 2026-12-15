// Two equally important reasoning directions; no project-specific answers.
const DualArgument=(()=>{
 const policy=typeof module!=='undefined'&&module.exports?require('./paper-presets').reasoningPolicy:PaperPresets.reasoningPolicy;
 const rules='';
 const fields={reality:[['title','问题或解决路径名称'],['problem','对象价值、现实问题与解决要求'],['methods','已有解决路径与代表研究（问题—方法—发现—条件—来源）'],['gap','仍未满足的具体要求及影响（有依据才写，可记未发现或待核查）'],['reasoning','从问题到已有研究及不足的推导'],['sources','依据位置与相关旧问题卡编号']],experiments:[['title','实验任务或比较名称'],['work','已有实验与可用证据'],['question','要回答的问题及研究必要性'],['design','为什么这样设计、比较或观察'],['answer','实际可支持的认识与不能回答的部分'],['sources','依据位置与相关旧问题卡编号']]};
 const statuses=['待核查','可以回应','现有实验不能回应','实验必要性待建立','表面对应，问题不同'];
 const empty=()=>({version:1,reality:[],experiments:[],joins:[]});
 const item=(lane,id)=>Object.fromEntries([['id',id],...fields[lane].map(([k])=>[k,''])]);
 const join=id=>({id,title:'',realityIds:[],experimentIds:[],status:'待核查',reason:'',conclusion:'',gaps:'',basis:''});
 function validate(d){if(!d||d.version!==1)throw Error('双线论证格式无效');for(const k of ['reality','experiments','joins']){if(!Array.isArray(d[k])||d[k].length>100)throw Error('论证条目格式无效');const ids=new Set();for(const x of d[k]){if(!x||typeof x.id!=='string'||!x.id||ids.has(x.id))throw Error('论证标识无效或重复');ids.add(x.id);const keys=k==='joins'?['title','status','reason','conclusion','gaps','basis']:fields[k].map(([key])=>key);for(const key of keys)if(typeof x[key]!=='string')throw Error('论证字段无效：'+key);if(k==='joins'&&(!statuses.includes(x.status)||!['realityIds','experimentIds'].every(key=>Array.isArray(x[key])&&x[key].every(v=>typeof v==='string'))))throw Error('汇合关联或状态无效')}}return d}
 function read(text){try{if(text.startsWith('# 引言论证 v2\n')){const p=JSON.parse(text.slice('# 引言论证 v2\n'.length));return p.dual?validate(p.dual):empty()}}catch(e){throw Error('双线论证无法读取：'+e.message)}return empty()}
 function basis(d,j){return JSON.stringify([j.realityIds.map(id=>d.reality.find(x=>x.id===id)||{missing:id}),j.experimentIds.map(id=>d.experiments.find(x=>x.id===id)||{missing:id})])}
 function inspect(d,j){const missing=[...j.realityIds.filter(id=>!d.reality.some(x=>x.id===id)),...j.experimentIds.filter(id=>!d.experiments.some(x=>x.id===id))];if(missing.length)return '关联内容已移除，待核查';if(j.status==='待核查')return '待核查';if(!j.basis||j.basis!==basis(d,j))return '依据未核对或已有变化';if(!j.reason.trim())return '缺少判断依据';if(j.status==='可以回应'&&(!j.realityIds.length||!j.experimentIds.length||!j.conclusion.trim()))return '双侧依据或研究问题尚未完整';return j.status+'（AI/编辑记录，非作者验收）'}
 function packet(text){const d=read(text);return {rules,fields,statuses,document:d,joins:d.joins.map(j=>({...j,check:inspect(d,j)})),unlinked:{reality:d.reality.filter(x=>!d.joins.some(j=>j.realityIds.includes(x.id))).map(x=>x.id),experiments:d.experiments.filter(x=>!d.joins.some(j=>j.experimentIds.includes(x.id))).map(x=>x.id)},instruction:'将dual保存在现有引言v2文档中，保留origin、cards、fullText和旧缺口；通过update_blueprint写入完整node.logic。汇合项使用两侧稳定id，可多对多或记录单侧未能对应；核对后basis为JSON.stringify([按realityIds取得的完整条目数组,按experimentIds取得的完整条目数组])。未核查不标可以回应，汇合记录不是证明自动成立。双线只服务内部查漏与推导，不据对应关系改写论文重点，不预定或压低贡献；成稿呈现证据建立的实质认识。'};}
 return {rules,fields,statuses,empty,item,join,validate,read,basis,inspect,packet};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=DualArgument;
