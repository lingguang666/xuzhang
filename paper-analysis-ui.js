// Paper data cards and the argument map share one run viewer.
function seriesTitle(run){
 const p=run.recipe;
 return p.title+(run.result.exploratory?' · 探索 ≥ ':' · ≥ ')+run.result.threshold+' '+p.unit+' · '+run.id.slice(-6);
}
function seriesSelector(id){
 if(!state.paperRuns?.length)return '';
 return '<label>计算依据<select name="runId"><option value="">无关联计算</option>'+
  state.paperRuns.map(r=>`<option value="${esc(r.id)}" ${r.id===id?'selected':''}>${esc(seriesTitle(r))}</option>`).join('')+'</select></label>';
}
function seriesLink(id){
 const run=state.paperRuns?.find(x=>x.id===id);
 return run?`<section><h3>计算依据</h3><button type="button" data-series-open="${esc(id)}">${esc(seriesTitle(run))} ↗</button></section>`:'';
}
function seriesCard(r){
 if(!r.assetId||!/[.](xlsx?|csv|tsv)$/i.test(r.file?.name||''))return '';
 const rows=(state.paperRuns||[]).filter(x=>x.files.some(f=>f.assetId===r.assetId));
 return `<div class="series-card"><button type="button" data-series-new="${esc(r.assetId)}" data-x="${r.preview.xColumn+1}" data-y="${r.preview.yColumn+1}" data-sheet="${esc(r.preview.sheet)}">探索数据</button>
 ${rows.map(x=>`<button type="button" data-series-open="${esc(x.id)}">${esc(seriesTitle(x))}</button>`).join('')}</div>`;
}
const seriesNumber=n=>n==null?'—':Number(n.toPrecision(8)).toString();
function seriesPlot(plot,run){
 if(!plot?.points?.length)return '';
 const f=seriesNumber,points=plot.points,lo=points[0][0],hi=points.at(-1)[0];
 if(lo===hi)return '';
 const max=Math.max(...points.flatMap(p=>p.slice(1)));
 if(!max)return '';
 const x=t=>+(72+460*(t-lo)/(hi-lo)).toFixed(3),y=v=>+(195-156*v/max).toFixed(3);
 const line=j=>points.map((p,i)=>i?(plot.sampled?'L'+x(p[0])+' '+y(p[j]):'V'+y(p[j])+'H'+x(p[0])):'M'+x(p[0])+' '+y(p[j])).join(' ');
 const mark=x(run.result.threshold),hit=points.find(p=>p[0]===run.result.threshold);
 return `<figure class="series-plot" style="margin:14px 0"><figcaption><b style="color:#096b62">━ ${esc(plot.labels[0])}</b>　<b style="color:#a3461d">┄ ${esc(plot.labels[1])}</b></figcaption>
 <svg viewBox="0 0 560 246" role="img" aria-label="不同判据下累计达标时间对照" style="width:100%;font-size:13px;background:white">
 <text x="12" y="20">累计时间 / s</text>
 ${[0,.5,1].map(k=>`<text x="65" y="${y(max*k)+4}" text-anchor="end">${f(max*k)}</text><path d="M72 ${y(max*k)}H532" stroke="#d3dfde"/>`).join('')}
 <path d="M${mark} 30V195" stroke="#6e7d80" stroke-dasharray="3 4"/>
 <path d="${line(1)}" fill="none" stroke="#096b62" stroke-width="2.5"/>
 <path d="${line(2)}" fill="none" stroke="#a3461d" stroke-width="2.5" stroke-dasharray="6 3"/>
  ${hit?`<circle cx="${mark}" cy="${y(hit[1])}" r="4.4" fill="#096b62" stroke="white"/><circle cx="${mark}" cy="${y(hit[2])}" r="2.8" fill="#a3461d" stroke="white"/>`:''}
 ${mark>125&&mark<477?`<text x="${mark}" y="213" text-anchor="middle">${f(run.result.threshold)}</text>`:''}
 <text x="72" y="213">${f(lo)}</text><text x="532" y="213" text-anchor="end">${f(hi)}</text>
 <text x="302" y="236" text-anchor="middle">判据 / ${esc(run.recipe.unit)}</text>
 ${points.map(([t,a,b],i)=>`<rect x="${i?(x(points[i-1][0])+x(t))/2:72}" y="32" width="${Math.max(.1,(x(points[i+1]?.[0]??t)-x(points[i-1]?.[0]??t))/2)}" height="165" fill="transparent"><title>≥ ${f(t)} · ${esc(plot.labels[0])} ${f(a)} s · ${esc(plot.labels[1])} ${f(b)} s</title></rect>`).join('')}</svg>
 <small>竖虚线为当前判据。悬停查看读数。${plot.sampled?'图中抽样连线，排序按全部判据计算。':''}</small></figure>`;
}
function seriesResult(run,plot){
 const {recipe:p,result:r}=run,f=seriesNumber;
 const lines=r.series.map(x=>`<tr><th>${esc(x.label)}</th><td>${x.count}</td><td>${f(x.mean)}</td><td>${f(x.peak)} · ${f(x.peakTime)} s</td><td>${f(x.duration)}</td><td>${f(x.longest)}</td></tr>`).join('');
 const findings=r.comparisons.map(c=>{
  const title=esc(c.left)+' / '+esc(c.right);
  if(c.blocked)return `<p>${title} · ${esc(c.blocked)}</p>`;
  const status=c.reversal?'累计时长排序反转':'扫描范围内未反转';
  const ranges=c.ranges.map(b=>`<tr><td>${f(b.fromValue)}${b.toValue!==b.fromValue?' 至 '+f(b.toValue):''}</td><td>${b.sign===1?'前者更长':b.sign===-1?'后者更长':'相同'}</td><td>${f(b.left)} / ${f(b.right)} s</td></tr>`).join('');
  return `<details class="series-scan"><summary>${title} · ${status}${c.phaseReversal?' · 分阶段均值反转':''}</summary>
   <p>${esc(c.scope)} ${esc(c.changed.join('、'))}</p>
   <p>后者减前者　均值 ${f(c.difference.mean)}，峰值 ${f(c.difference.peak)}，累计时长 ${f(c.difference.duration)} s</p>
   <p>扫描 ${c.levels} 个离散判据，共 ${c.rangeCount} 段${c.more?'，仅列前 12 段与未展示方向的样例':''}。</p>
   <table><thead><tr><th>判据范围</th><th>累计时间</th><th>该段首个判据</th></tr></thead><tbody>${ranges}</tbody></table></details>`;
 }).join('');
 return `<section class="series-out"><h3>${esc(r.question)}</h3>
 <p>${esc(p.originName)} · [${p.start}, ${p.end}) s · 每 ${p.interval} s 采样 · ≥ ${f(r.threshold)} ${esc(p.unit)}</p>
 <div class="series-scroll"><table><thead><tr><th>序列</th><th>有效点</th><th>均值</th><th>峰值 · 时刻</th><th>累计 / s</th><th>最长连续 / s</th></tr></thead><tbody>${lines}</tbody></table></div>
 ${r.series.map(x=>[...x.alerts,x.peakVsEvent].filter(Boolean).map(msg=>`<p class="mc-warn">${esc(x.label)} · ${esc(msg)}</p>`).join('')).join('')}
 ${(r.spatial||[]).map(g=>`<p>${esc(g.caseId)} · ${g.blocked?esc(g.blocked):'加权均值 '+f(g.mean)+'，各测点贡献 '+g.parts.map(x=>esc(x.label)+' '+f(x.contribution)).join('、')}</p>`).join('')}
 ${seriesPlot(plot,run)}${findings}<p>${esc(r.figure)}</p>
 <details><summary>计算方法与输入版本</summary>
 <p>${esc(run.version)} · 按相对时刻排序，逐采样区间计时。缺测不计入，不跨缺口合并。显示值取 8 位有效数字，复算比较原值。</p>
 ${run.files.map((file,i)=>{
   const x=r.series[i],s=p.sources[i];
   return `<p><b>${esc(x.label)} · ${esc(x.caseId)}</b>　${esc(file.name)} ${esc(x.sheet)}<br>时间列 ${s.timeColumn}，数值列 ${s.valueColumn}，零点 ${s.origin} s，峰值在第 ${x.peakRow} 行。无效 ${x.skipped+x.invalidTimes}，窗外 ${x.outside}。${x.largestStep?'最大相邻变化 '+f(x.largestStep.change)+'（第 '+x.largestStep.row+' 行）。':''}${x.phases?'前后段均值 '+x.phases.map(a=>f(a.mean)).join(' / '):''}<br><small>SHA-256　${esc(file.hash)}</small></p>`;
 }).join('')}<details><summary>全部参数和原始精度结果</summary><pre>${esc(JSON.stringify({recipe:p,result:r},null,2))}</pre></details></details></section>`;
}
function seriesViewer(run){
 const id=currentId();
 mcDialog(seriesTitle(run),seriesResult(run)+`<div class="actions"><button type="button" class="primary" data-replay>从原件复算</button><button type="button" data-adjust>调整口径试算</button></div><p role="status" class="series-status"></p>`);
 const replay=$('#modal [data-replay]'),notice=$('#modal .series-status');
 $('#modal [data-adjust]').onclick=()=>seriesForm(run.recipe,run);
 replay.onclick=async()=>{
  replay.disabled=true;notice.textContent='正在重新读取关联表格…';
  try{
   const result=await api('/api/material-analysis',{projectId:id,runId:run.id,replay:true});
   notice.textContent=result.match?'复算一致，原值与输入版本均匹配。':'复算不一致，历史版本已保留，请核对差异。';
   notice.parentElement.querySelector('.series-plot')?.remove();
   notice.insertAdjacentHTML('beforebegin',seriesPlot(result.plot,result.run));
   if(!result.match)notice.insertAdjacentHTML('afterend',seriesResult(result.run));
  }catch(e){notice.textContent='无法复算，已保留历史结果。'+e.message}
  finally{replay.disabled=false}
 };
}
function seriesForm(initial,prior){
 const projectId=currentId();
 const field=(k,label,val='',type='number',required=true)=>`<label>${label}<input name="${k}" type="${type}" ${type==='number'?'step="any"':'maxlength="140"'} ${required?'required':''} value="${esc(String(val??''))}"></label>`;
 const list=(assetList||[]).filter(a=>/[.](xlsx?|csv|tsv)$/i.test(a.name));
 function row(s){
  return `<fieldset><legend>测量序列</legend><label class="series-wide">来源表格<select name="assetId" required><option value="">请选择</option>${list.map(a=>`<option value="${esc(a.id)}" ${s.assetId===a.id?'selected':''}>${esc(a.name)}</option>`).join('')}</select></label>
  ${field('label','曲线名称',s.label,'text')}${field('caseId','独立场次编号',s.caseId,'text')}
  ${field('timeColumn','时间列（秒）',s.timeColumn)}${field('valueColumn','数值列',s.valueColumn)}
  ${field('origin','零点对应原始秒数',s.origin??0)}${field('sheet','工作表（可选）',s.sheet,'text',false)}
  ${field('startRow','起始行',s.startRow??2)}${field('endRow','结束行（可选）',s.endRow===1000000?'':s.endRow,'number',false)}
  ${field('event','动作相对时刻 / s',s.event,'number',false)}${field('uncertainty','动作时间误差 / s',s.uncertainty??0)}
  ${field('weight','同场测点权重（可选）',s.weight,'number',false)}<label class="series-wide">控制条件（每行填写 名称=值）<textarea name="conditions" rows="2">${esc(Object.entries(s.conditions||{}).map(([k,v])=>k+'='+v).join('\n'))}</textarea></label>
  <button type="button" data-drop>移除序列</button></fieldset>`;
 }
 mcDialog('探索数据',`<form id="series-form"><div class="series-fields">
 ${field('title','分析名称',initial.title,'text')}${field('unit','数值单位',initial.unit,'text')}${field('threshold','原定判据 ≥（可选）',initial.threshold,'number',false)}
 ${field('originName','时间零点',initial.originName,'text')}${field('start','从 / s（含）',initial.start??0)}${field('end','至 / s（不含）',initial.end)}
 ${field('interval','采样间隔 / s',initial.interval??1)}${field('split','阶段分界 / s（可选）',initial.split,'number',false)}</div>
 <p>未填判据时，以合并样本中位数作探索参照。列号和行号从 1 开始。每条记录覆盖一个采样间隔。同一场次的不同测点请用相同场次编号。</p>
 <div data-sources>${initial.sources.map(row).join('')}</div><div class="actions"><button type="button" data-add>＋ 对照序列</button><button type="submit" class="primary">试算</button></div>
 <div data-output></div><p role="status"></p></form>`);
 const form=$('#series-form'),area=form.querySelector('[data-sources]'),output=form.querySelector('[data-output]'),notice=form.querySelector('[role=status]');
 let sequence=0;
 function reset(){sequence++;output.replaceChildren();notice.textContent=''}
 form.oninput=reset;
 form.onclick=e=>{
  if(e.target.hasAttribute('data-add')&&area.children.length<6){
   reset();area.insertAdjacentHTML('beforeend',row({assetId:initial.sources[0].assetId,timeColumn:1,valueColumn:area.children.length+2}));
  }
  if(e.target.hasAttribute('data-drop')&&area.children.length>1){reset();e.target.closest('fieldset').remove()}
 };
 function values(root){
  const data={};
  for(const el of root.querySelectorAll('input,select,textarea')){
   if(!el.value.trim())continue;
   if(el.name==='conditions'){
    data.conditions=Object.fromEntries(el.value.trim().split(/\r?\n/).filter(x=>x.trim()).map(x=>{
     const i=x.indexOf('=');if(i<=0||!x.slice(i+1).trim())throw Error('控制条件请逐行填写 名称=值');
     return [x.slice(0,i).trim(),x.slice(i+1).trim()];
    }));
   }else data[el.name]=el.type==='number'?el.valueAsNumber:el.value.trim();
  }
  return data;
 }
 form.onsubmit=async e=>{
  e.preventDefault();reset();const token=sequence;notice.textContent='正在计算…';
  try{
   const analysis={...initial,...values(form.querySelector('.series-fields')),sources:[...area.children].map(values)};
   if(!form.elements.split.value)delete analysis.split;
   if(!form.elements.threshold.value)delete analysis.threshold;
   const response=await api('/api/material-analysis',{projectId,analysis});
   if(!form.isConnected||sequence!==token||projectId!==currentId())return;
   const run=response.run;
   notice.textContent='';
   output.innerHTML=(prior?'<details><summary>上次结果</summary>'+seriesResult(prior)+'</details>':'')+seriesResult(run,response.plot)+
    (state.paperRuns?.some(x=>x.id===run.id)?'<p>相同版本已保存</p>':'<button type="button" class="primary" data-keep>保存计算依据</button>');
   output.scrollIntoView({block:'nearest'});
   const keep=output.querySelector('[data-keep]');if(!keep)return;
   keep.onclick=async()=>{
    keep.disabled=true;
    try{
     await flushSaves();
     if(syncBusy||pending[projectId]||projectId!==currentId()||sequence!==token||versions[projectId]!==response.revision)throw Error('项目有变更，请在保存完成后重新试算');
     form.inert=true;
     const saved=await api('/api/material-analysis',{projectId,analysis:run.recipe,expectedRunId:run.id,save:true,baseRevision:response.revision,requestId:crypto.randomUUID()});
     if(currentId()!==projectId)return;
     versions[projectId]=saved.project.revision;state=saved.project.state;cacheProject();applyProjectSource();syncStatus();
     if(form.isConnected)seriesViewer(run);
     toast('计算依据已保存，可在论证关系中关联结论');
    }catch(err){notice.textContent=err.message;keep.disabled=false}
    finally{form.inert=false}
   };
  }catch(err){if(token===sequence)notice.textContent=err.message}
 };
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-series-new],[data-series-open]');if(!b)return;
 const run=state.paperRuns?.find(r=>r.id===b.dataset.seriesOpen);
 if(run){
  const project=currentId();
  try{const files=await api('/api/assets?project='+encodeURIComponent(project));if(currentId()!==project)return;assetList=files}catch{if(currentId()!==project)return}
  return seriesViewer(run);
 }
 if(b.dataset.seriesNew)seriesForm({title:'工况对照',originName:'记录起点',sources:[{assetId:b.dataset.seriesNew,label:'序列 1',sheet:b.dataset.sheet,timeColumn:+b.dataset.x,valueColumn:+b.dataset.y}]});
});
