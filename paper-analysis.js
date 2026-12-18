'use strict';
const {z}=require('zod'),crypto=require('node:crypto'),path=require('node:path');
const {spawnSync,execFile}=require('node:child_process');
const version='series-v1';
const num=z.number().finite().min(-1e15).max(1e15),text=z.string().trim().min(1).max(140);
const index=z.number().int().positive().max(1000000),col=index.max(1024);
const source=z.object({
 assetId:text,label:text,caseId:text,sheet:z.string().max(100).default(''),
 timeColumn:col,valueColumn:col,startRow:index.default(2),endRow:index.default(1000000),
 origin:num.default(0),event:num.optional(),uncertainty:num.nonnegative().default(0),
 conditions:z.record(text,text).default({}),weight:num.positive().optional()
}).strict();
const schema=z.object({
 title:text,unit:text,threshold:num.optional(),start:num,end:num,interval:num.min(1e-6),
 originName:text,split:num.optional(),lower:num.default(-1e15),upper:num.default(1e15),
 sources:z.array(source).min(1).max(6)
}).strict();
const digest=data=>crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
function prepare(store,projectId,analysis){
 const r=store.get(projectId);
 if(!r||require('./paper-presets').workspaceFamily(r.state)!=='paper')throw Error('数据探索仅适用于论文模板');
 const recipe=schema.parse(analysis),grid=(recipe.end-recipe.start)/recipe.interval;
 if(!(grid>=1&&grid<=1e6&&Math.abs(grid-Math.round(grid))<1e-6)||recipe.lower>recipe.upper)throw Error('时间窗须为 1 至 100 万个完整采样间隔，请检查量程');
 if(recipe.split!==undefined){
  const k=(recipe.split-recipe.start)/recipe.interval;
  if(k<1-1e-6||k>grid-1+1e-6||Math.abs(k-Math.round(k))>1e-6)throw Error('阶段分界须位于窗口内部的采样边界');
 }
 if(new Set(recipe.sources.map(s=>s.label)).size!==recipe.sources.length)throw Error('请为每条曲线指定不同名称');
 const search=require('./asset-search').createSearch(store),files=[],input=structuredClone(recipe);
 for(const s of input.sources){
  if(s.endRow<s.startRow||s.timeColumn===s.valueColumn)throw Error('请检查行范围和时间列、数值列');
  const a=search.asset(projectId,s.assetId),kind=path.extname(a.name).toLowerCase();
  if(!['.csv','.tsv','.xlsx','.xls'].includes(kind))throw Error('请选择 CSV、TSV、XLSX 或 XLS 表格');
  if(s.sheet&&!kind.startsWith('.xls'))throw Error('文本表格没有工作表名称');
  if(!a.sha256)throw Error('素材缺少版本指纹，请重新导入');
  Object.assign(s,{kind,file:search.check(a),hash:a.sha256});
  files.push({assetId:a.id,name:a.name,hash:a.sha256});
 }
 const id='R-'+digest([projectId,version,recipe,files]).slice(0,32);
 return {id,recipe,files,version,input:JSON.stringify(input),revision:r.revision};
}
const python=require('./runtime.cjs').python,script=path.join(__dirname,'paper_series.py');
const opts={windowsHide:true,encoding:'utf8',timeout:30000,maxBuffer:1024*1024};
function parse(result,{id,recipe,files,version}){
 let data;
 try{data=JSON.parse(result)}catch{throw Error('计算未完成，请检查 Python 环境、数据规模与表格格式')}
 if(data.error)throw Error(data.error);
 return {id,version,recipe,files,result:data};
}
async function preview(store,projectId,analysis,showPlot){
 const job=prepare(store,projectId,analysis);
 const out=await new Promise((resolve,reject)=>{
  const child=execFile(python,['-I','-B',script],opts,(err,out)=>err?reject(Error('数据读取失败，请检查 Python 环境及输入规模')):resolve(out));
  child.stdin.on('error',()=>{});child.stdin.end(showPlot?JSON.stringify({...JSON.parse(job.input),plot:true}):job.input);
 });
 const run=parse(out,job),plot=run.result.plot;delete run.result.plot;
 return {revision:job.revision,run,...(plot?{plot}:{})};
}
function brief(r){
 return {id:r.id,title:r.recipe.title,version:r.version,unit:r.recipe.unit,threshold:r.result.threshold,exploratory:r.result.exploratory,
  sources:r.files.map(x=>x.assetId),question:r.result.question};
}
async function read(store,id,{analysis,runId,replay},showPlot=false){
 const r=store.get(id);
 if(!r||require('./paper-presets').workspaceFamily(r.state)!=='paper')throw Error('当前项目不支持论文数据探索');
 const all=r.state.paperRuns||[];
 if(analysis&&runId)throw Error('请选择新试算或按编号复算');
 if(analysis)return preview(store,id,analysis,showPlot);
 if(!runId)return {revision:r.revision,runs:all.map(brief),format:'analysis 传 title、unit、originName、start、end、interval、sources。threshold 为原定判据，缺省用合并样本中位数作探索参照。秒数，左闭右开，逐采样区间。可选 split 阶段分界和 lower/upper 量程。sources 为 1 至 6 组，每组含 assetId、label、caseId、timeColumn、valueColumn，列号从1起。可选 sheet、startRow（默认2）、endRow、origin（原始零点秒）、event（相对秒）、uncertainty（秒）、conditions（各控制条件名值文本）、weight（同场测点权重）。同一物理量和单位才可比较。先查原定指标，再对照排序变化与反例。'};
 const old=all.find(x=>x.id===runId);
 if(!old)throw Error('当前项目没有此计算记录');
 if(!replay)return {revision:r.revision,run:old};
 if(old.version!==version)throw Error('历史算法暂不可用，只能查看保存的结果');
 const next=await preview(store,id,old.recipe,showPlot);
 if(next.run.id!==old.id)throw Error('输入版本已变化，未复现原结果，请按新版本试算');
 return {...next,match:digest(next.run.result)===digest(old.result),previous:old.result};
}
// A write always derives from verified assets, never client-supplied result numbers.
function record(store,state,projectId,recipe,expectedRunId){
 const job=prepare(store,projectId,recipe);
 if(job.id!==expectedRunId)throw Error('输入或口径与试算不一致，请重新试算');
 const old=state.paperRuns?.find(x=>x.id===job.id);
 if(old)return old;
 if(state.paperRuns?.length>=200)throw Error('项目计算版本已达 200 条上限');
 const {stdout}=spawnSync(python,['-I','-B',script],{...opts,input:job.input});
 const run=parse(stdout,job);delete run.result.plot;
 (state.paperRuns??=[]).push(run);
 return run;
}
module.exports={schema,record,read,brief};
