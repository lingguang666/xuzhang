// Chapter-scoped explanation view; no automatic copy or generation.
function adKey(){return currentId()+':'+bpNode().id}
function adOpen(){return pw.view==='argument'&&pw.explanationOpen?.[adKey()]===true}
function adDoc(){return pw.explanationEdits?.[adKey()]?.doc||ArgumentDraft.read(state,bpNode())}
function adEdit(){pw.explanationEdits||={};return pw.explanationEdits[adKey()]||={doc:adDoc(),base:ArgumentDraft.base(state,bpNode())}}
function adField(key,label,value,id='',rows=3){return `<label>${esc(label)}<textarea data-ad-field="${key}" data-ad-unit="${esc(id)}" rows="${rows}">${esc(value||'')}</textarea></label>`}
function adTabs(){return `<nav class="mr-tabs" aria-label="章节内容切换">${btn(pw.view==='manuscript'?'成稿内容':'论证材料','ad-material',`aria-pressed="${!adOpen()&&!(mwActive()&&mrOpen())}"`)}${pw.view==='argument'?btn('论证草稿','ad-open',`aria-pressed="${adOpen()}"`):''}${mwActive()?btn('论证材料完整性检查','ad-review',`aria-pressed="${!adOpen()&&!!mrOpen()}"`):''}</nav>`}
function adAttachment(a){let body='';if(a.kind==='image'){const q=new URLSearchParams({project:currentId(),id:a.assetId});body=`<button type="button" class="mp-image" data-mp-original="/api/image-preview?${q}&size=original" data-mp-name="${esc(a.title)}"><img src="/api/image-preview?${q}&size=thumb" alt="${esc(a.title)}" loading="lazy"><span>查看原图</span></button>`}else body=ManuscriptPreview.render(a.content);return `<figure class="ad-evidence"><figcaption>${esc(a.title||'关联资料')}</figcaption>${body}${a.kind==='image'&&a.content?`<p class="ad-caption">${esc(a.content)}</p>`:''}<small>${esc(a.locator)}</small></figure>`}
function adMount(){return adRenderContent()}
function adRenderContent(legacy){if(page!=='review'||!$('.pw-grid')||!bpNode())return;const paper=legacy||$('.paper');if(!paper)return;
 if(!legacy&&page==='review'&&wlTab()==='plan'&&paper.querySelector('[data-legacy-body]'))return adRenderContent(paper.querySelector('[data-legacy-body]'));
 if(!legacy&&TemplateFeatures.family(state)==='paper'&&adOpen())return;
 paper.querySelector(':scope > .mr-tabs')?.remove();
 if(adOpen()&&MaterialAnalysis.primary(state)){mountArgumentZones(paper);return;}
 if(legacy||adOpen()){if(!legacy)$('.pw-control-center strong').textContent='论证草稿';const d=adDoc(),n=bpNode(),saved=ArgumentDraft.packet(state,n);
  paper.innerHTML=`<h2>${esc(n.part||n.title)} · 论证草稿</h2>${adField('goal','章节目标',d.goal)}<p role="status">${saved.sourceChanged?'论证材料已有变化，待核对关联内容':d.sourceSnapshot?'已记录材料依据版本':'尚未记录材料依据版本'}</p>${btn('核对后同步依据','ad-sync')}
  ${d.units.length?'':'<p class="empty">尚无论证草稿。</p>'}
  ${d.units.map((u,i)=>`<section class="ad-unit ${u.attachments.some(a=>a.kind==='image'||a.kind==='table')?'ad-visual-first':''}" id="ad-unit-${esc(u.id)}"><div class="ad-explanation">
   <h3>${i+1}. ${esc(u.title||'未命名解释')}</h3>
   ${adField('title','解释标题',u.title,u.id,1)}
   ${ResultsWorkspace.config(state,n)?`<label>所属小节<select data-ad-field="sectionId" data-ad-unit="${esc(u.id)}"><option value="">待关联</option>${[...ResultsWorkspace.config(state,n).sections,{id:'chapter',title:'整章综合'}].map(t=>`<option value="${esc(t.id)}" ${u.sectionId===t.id?'selected':''}>${esc(t.title)}</option>`).join('')}</select></label><label>分析层级<select data-ad-field="analysisLevel" data-ad-unit="${esc(u.id)}">${Object.entries({single:'单图分析',within:'同组综合',cross:'跨组比较',insight:'本节认识'}).map(([v,t])=>`<option value="${v}" ${(u.analysisLevel||'single')===v?'selected':''}>${t}</option>`).join('')}</select></label>${adField('phenomenonIds','关联现象编号（逗号分隔；属于所选小节）',(u.phenomenonIds||[]).join(','),u.id,1)}`:''}

   <label>承接的解释<select data-ad-field="parentId" data-ad-unit="${esc(u.id)}"><option value="">章节目标</option>${d.units.filter(x=>x.id!==u.id).map(x=>`<option value="${esc(x.id)}" ${x.id===u.parentId?'selected':''}>${esc(x.title||x.id)}</option>`).join('')}</select></label>
   ${adField('purpose','本项要解释什么',u.purpose,u.id)}
   ${adField('explanation','解释过程与具体内容',u.explanation,u.id,8)}
   ${adField('introduces','新引入的对象、操作或指标',u.introduces,u.id)}
   ${adField('sources','依据位置与来源版本',u.sources,u.id)}
   <details><summary>交叉引用</summary>${d.units.filter(x=>x.id!==u.id).map(x=>`<label><input type="checkbox" data-ad-ref="${esc(x.id)}" data-ad-unit="${esc(u.id)}" ${u.relatedIds.includes(x.id)?'checked':''}>${esc(x.title||x.id)}</label>`).join('')}</details>
   <div class="actions">${btn('上移','ad-move',`data-id="${esc(u.id)}" data-step="-1" ${i?'':'disabled'}`)}${btn('下移','ad-move',`data-id="${esc(u.id)}" data-step="1" ${i===d.units.length-1?'disabled':''}`)}${btn('移除解释','ad-remove',`data-id="${esc(u.id)}"`)}</div>
  </div><aside class="ad-related" aria-label="${esc(u.title||'本项')}的图表与依据"><h4>对应图表与依据</h4>${u.attachments.map(a=>adAttachment(a)+`<details><summary>编辑资料关联</summary>${['title','assetId','content','locator'].map(k=>`<label>${{title:'资料标题',assetId:'项目素材编号（图片）',content:a.kind==='image'?'独立图注':'表格或摘录',locator:'来源位置'}[k]}<textarea data-ad-attachment="${esc(a.id)}" data-ad-unit="${esc(u.id)}" data-ad-property="${k}">${esc(a[k])}</textarea></label>`).join('')}${btn('移除关联','ad-unlink',`data-id="${esc(u.id)}" data-attachment="${esc(a.id)}"`)}</details>`).join('')||'<p>尚未关联图表。</p>'}
   <div class="actions">${btn('关联项目图片','ad-image',`data-id="${esc(u.id)}"`)}${btn('添加表格','ad-table',`data-id="${esc(u.id)}"`)}${btn('添加来源摘录','ad-source',`data-id="${esc(u.id)}"`)}</div></aside></section>`).join('')}
  ${btn('增加解释单元','ad-add')}${btn('撤销结构调整','ad-undo',pw.explanationUndo?.[adKey()]?.length?'':'disabled')}
  <details><summary>连贯性检查记录</summary>${adField('checks','检查结果与关联位置',d.checks)}</details>
  <details open><summary>未解决事项与限制</summary>${adField('gaps','未解决事项、影响与对应解释',d.gaps)}</details>
  <details><summary>论证草稿历史 · ${saved.history.length}</summary>${saved.history.slice().reverse().map(h=>`<details><summary>${esc(h.at)}</summary>${h.archiveKey?workflowHistoryButton(h):'<pre>'+esc(JSON.stringify(h.before,null,2))+'</pre>'}</details>`).join('')}</details>
  <footer>${btn('保存论证草稿','ad-save')}${btn('导出论证草稿','ad-export')}${btn('放弃本地修改','ad-discard',pw.explanationEdits?.[adKey()]?'':'disabled')}<span id="ad-status">${pw.explanationEdits?.[adKey()]?'本地修改待保存':'已读取项目记录'}</span></footer>`;
 }
 if(legacy)return;
 if(adOpen())mountArgumentZones(paper);
 paper.insertAdjacentHTML('afterbegin',adTabs());projectContentOnly();
}
function adChange(e){const el=e.target;if(!el.dataset.adField&&!el.dataset.adAttachment&&!el.dataset.adRef)return;const d=adEdit().doc,u=el.dataset.adUnit?d.units.find(u=>u.id===el.dataset.adUnit):d;
 if(el.dataset.adAttachment)u.attachments.find(a=>a.id===el.dataset.adAttachment)[el.dataset.adProperty]=el.value;
 else if(el.dataset.adRef){u.relatedIds=u.relatedIds.filter(id=>id!==el.dataset.adRef);if(el.checked)u.relatedIds.push(el.dataset.adRef)}
 else u[el.dataset.adField]=el.dataset.adField==='phenomenonIds'?el.value.split(/[,，]/).map(x=>x.trim()).filter(Boolean):el.value;
 pwSave();if($('#ad-status'))$('#ad-status').textContent='本地修改待保存';const b=$('[data-action="ad-discard"]');if(b)b.disabled=false;
}
document.addEventListener('input',adChange);document.addEventListener('change',e=>{if(e.target.tagName==='SELECT'||e.target.type==='checkbox')adChange(e)});
document.addEventListener('click',async e=>{const b=e.target.closest('[data-action]'),a=b?.dataset.action;if(!a?.startsWith('ad-'))return;
 try{if(['ad-material','ad-open','ad-review'].includes(a)){pw.explanationOpen||={};pw.explanationOpen[adKey()]=a==='ad-open';pw.reviewOpen||={};pw.reviewOpen[mrKey()]=a==='ad-review';pwSave();if(mwActive())mwMount();else if(imActive())imMount();else if(ipActive())ipMount();else renderContent();adMount();return}
 if(a==='ad-discard'){delete pw.explanationEdits?.[adKey()];pwSave();adMount();return}
 const key=adKey(),edit=adEdit(),d=edit.doc,n=bpNode(),u=d.units.find(x=>x.id===b.dataset.id);
 if(['ad-add','ad-remove','ad-move','ad-image','ad-table','ad-source','ad-unlink'].includes(a)){pw.explanationUndo||={};(pw.explanationUndo[key]||=[]).push(structuredClone(d));}
 if(a==='ad-add')d.units.push(ArgumentDraft.unit(crypto.randomUUID()));
 if(a==='ad-remove'){d.units=d.units.filter(x=>x.id!==u.id);for(const x of d.units){if(x.parentId===u.id)x.parentId=u.parentId;x.relatedIds=x.relatedIds.filter(id=>id!==u.id)}}
 if(a==='ad-move'){const i=d.units.indexOf(u),j=i+Number(b.dataset.step);if(j>=0&&j<d.units.length)[d.units[i],d.units[j]]=[d.units[j],d.units[i]]}
 if(a==='ad-unlink')u.attachments=u.attachments.filter(x=>x.id!==b.dataset.attachment);
 if(a==='ad-table'||a==='ad-source')u.attachments.push({id:crypto.randomUUID(),kind:a==='ad-table'?'table':'source',title:'',assetId:'',content:'',locator:''});
 if(a==='ad-image'){const images=await pvList(currentId());if(adKey()!==key)return;const modal=$('#modal');modal.innerHTML='<h2>选择项目图片</h2>'+images.map((img,i)=>`<button type="button" data-ad-pick="${i}">${esc(img.name)}</button>`).join('')+btn('取消','close');modal.showModal();modal.onclick=e=>{const pick=e.target.closest('[data-ad-pick]');if(!pick)return;if(adKey()!==key){modal.close();return}const img=images[Number(pick.dataset.adPick)],url=new URL(img.original,location.href);u.attachments.push({id:crypto.randomUUID(),kind:'image',title:img.name,assetId:img.id||url.searchParams.get('id'),content:'',locator:img.name});pwSave();modal.close();modal.onclick=null;adMount()};return}
 if(a==='ad-undo'&&pw.explanationUndo?.[key]?.length)edit.doc=pw.explanationUndo[key].pop();
 if(a==='ad-sync'){if(edit.base!==ArgumentDraft.base(state,n))throw Error('来源已变化，请先重新读取');d.sourceSnapshot=ArgumentDraft.source(state,n)}
 if(a==='ad-save'){ArgumentDraft.save(state,n,d,edit.base);delete pw.explanationEdits[key];pwSave();save('保存论证草稿，原论证与论文未改');toast('已记录，保存结果见顶部')}
 if(a==='ad-export'){const url=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='论证草稿.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 pwSave();adMount();
 }catch(err){toast(err.message)}
});
const adMWBase=mwMount;mwMount=function(){adMWBase();adMount()};
const adIPBase=ipMount;ipMount=function(){adIPBase();adMount()};
const adIMBase=imMount;imMount=function(){adIMBase();adMount()};

// Keep comments on explanation units separate from manuscript comments.
document.addEventListener('click',e=>{
 if(!adOpen()||e.target.closest('[data-action]')?.dataset.action!=='pw-note'||e.target.closest('[data-action]')?.dataset.noteCheck!==undefined)return;
 e.preventDefault();e.stopImmediatePropagation();
 const n=bpNode(),d=adDoc(),modal=$('#modal');
 const analysis=MaterialAnalysis.primary(state);
 const targets=analysis?maNoteTargets(n):[{label:'章节目标',key:'explanation:goal',quote:d.goal},...d.units.map(u=>({label:u.title||'未命名解释',key:'explanation:'+u.id,quote:u.explanation}))];
 modal.pwNote={project:currentId(),node:n.id,stage:'explanation',targets};
 modal.innerHTML=`<h2>${analysis?'添加资料分析批注':'添加论证草稿批注'}</h2><form id="pw-note-form"><label for="pw-note-target">批注对象</label><select id="pw-note-target">${targets.map((x,i)=>`<option value="${i}">${esc(x.label)}</option>`).join('')}</select><label for="pw-note-text">我的批注</label>${commentQuickActions("pw-note-text")}<textarea id="pw-note-text" required></textarea><div class="actions"><button type="submit">保存批注</button>${btn('取消','close')}</div></form>`;
 modal.showModal();$('#pw-note-text').focus();
},true);
function mountArgumentZones(paper){
 if(TemplateFeatures.family(state)!=='paper')return;
 const node=bpNode(),pid=currentId(),data=ArgumentDraft.zones(state,node.id);
 paper.querySelector('#argument-zones')?.remove();
 const names={content:'正文内容',guidance:'写作指导',concerns:'顾虑与待核事项'};
 const hints={content:'写下要建立的认识、观察和数据依据',guidance:'安排段落任务、先后顺序和结束位置',concerns:'仅用于讨论与核实，成稿接口不提供这里的文字'};
 const section=document.createElement('section');
 section.id='argument-zones';section.className='card';
 section.innerHTML=Object.entries(data).map(([scope,z])=>`<details ${scope==='chapter'?'open':''}><summary><strong>${scope==='whole'?'全文写作方案':'当前章节 · '+esc(node.part||node.title)}</strong></summary>${Object.keys(names).map(k=>`<label>${names[k]}<textarea style="width:100%" rows="3" maxlength="60000" data-zone="${scope}-${k}" placeholder="${hints[k]}">${esc(z[k])}</textarea></label><small>${hints[k]}</small>`).join('')}</details>`).join('')+
 '<p>移到其他区域时，先选中文字，再选择目标。分区内容自动保存。</p><div class="actions">'+Object.entries(names).map(([key,name])=>`<button type="button" data-transfer="${key}">移至${name}</button>`).join('')+'</div><details><summary>分区修改历史</summary><div class="zone-history"></div></details>';
 const fields=Array.from(section.querySelectorAll('textarea'));
 let active;
 function history(){
  const rows=(state.argumentZones?.history||[]).slice().reverse().flatMap(h=>h.updates.filter(u=>u.scope==='whole'||h.nodeId===node.id).map(u=>`<details><summary>${esc(h.at)} · ${u.scope==='whole'?'全文':'本章'} · ${names[u.key]}</summary><p>修改前</p><pre style="white-space:pre-wrap">${esc(u.before)}</pre><p>修改后</p><pre style="white-space:pre-wrap">${esc(u.after)}</pre></details>`));
  section.querySelector('.zone-history').innerHTML=rows.join('')||'尚无修改';
 }
 function persist(){
  if(pid!==currentId()||node.id!==bpNode()?.id)return;
  const changes={whole:{},chapter:{}};
  for(const el of fields){const [scope,key]=el.dataset.zone.split('-');changes[scope][key]=el.value}
  ArgumentDraft.updateZones(state,node.id,changes);save('更新论证分区');history();
 }
 fields.forEach(el=>{el.onfocus=()=>active=el;el.onchange=persist});
 section.querySelectorAll('[data-transfer]').forEach(b=>b.onclick=()=>{
  if(!active||active.selectionStart===active.selectionEnd)return toast('请先选中要移动的文字');
  const scope=active.dataset.zone.split('-')[0],to=fields.find(el=>el.dataset.zone===scope+'-'+b.dataset.transfer);
  if(to===active)return toast('内容已在该区域');
  const text=active.value.slice(active.selectionStart,active.selectionEnd);
  const next=[to.value,text].filter(Boolean).join('\n');
  if(next.length>60000)return toast('目标区域超过 60000 字');
  active.setRangeText('');to.value=next;persist();to.focus();
 });
 history();paper.prepend(section);
}
