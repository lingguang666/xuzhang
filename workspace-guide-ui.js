// The diagrams are offline SVGs. Narrow windows get the same nodes in reading order.
function workstationDiagram(compact){
 const marker=`<defs><marker id="ws-tip" markerWidth="6" markerHeight="6" refX="5.2" refY="3" orient="auto-start-reverse"><path d="M0 0L6 3L0 6Z" fill="#5c8b82"/></marker></defs>`;
 const line=(d,end=true,dashed=false)=>`<path d="${d}" fill="none" stroke="#5c8b82" stroke-width="1.8" stroke-linejoin="round" ${end?'marker-end="url(#ws-tip)"':''} ${dashed?'stroke-dasharray="4 4"':''}/>`;
 const box=(x,y,w,h,title,detail,skin='white')=>`<g transform="translate(${x} ${y})" class="ws-box ws-${skin}">
  <rect width="${w}" height="${h}" rx="11"/>
  <text x="${w/2}" y="${h/2-3}" font-size="${compact?15:17}" font-weight="650">${title}</text>
  <text class="ws-detail" x="${w/2}" y="${h/2+19}" font-size="${compact?12:14}">${detail}</text></g>`;
 const guide=compact?[
  box(16,4,308,65,'你与 AI 的对话','根据当前任务，按需使用工作站','dark'),
  line('M170 69V88'),box(16,89,144,76,'探索与讨论','复用已知内容','mint'),
  box(180,89,144,76,'需要证据','按需查工作站'),line('M180 127H161'),
  line('M88 165V187'),box(16,188,308,65,'形成结论','把采用的研究成果保存到工作站','mint'),
  line('M170 253V273'),box(16,274,144,76,'正式写作','加载适用规则','mint'),
  line('M160 312H179'),box(180,274,144,76,'生成正文','按方案组织段落'),
  line('M252 350V372'),box(16,373,308,65,'工作站长期记录','材料、结论、方案和成稿','dark'),
  line('M88 438V460',true,true),box(16,461,144,76,'完成后学习','由你主动触发','sand'),
  line('M160 499H179'),box(180,461,144,76,'验证并升级规则','供后续写作使用','sand')
 ]:[
  box(246,5,260,70,'你与 AI 的对话','根据当前任务，按需使用工作站','dark'),
  line('M376 75V100H125V126'),line('M376 100V126'),line('M376 100H627V126'),
  box(18,127,214,78,'探索与讨论','复用对话中已知的内容','mint'),
  box(269,127,214,78,'正式写作','加载写作方案和适用规则','mint'),
  box(520,127,214,78,'完成后学习','由你主动触发','sand'),
  line('M125 205V251'),line('M376 205V251'),line('M627 205V251'),
  box(18,252,214,78,'需要证据时','按需查找工作站记录'),
  box(269,252,214,78,'生成正文','按段落任务组织内容'),
  box(520,252,214,78,'验证并升级规则','在后续写作中使用','sand'),
  line('M18 291H5V166H17',true,true),line('M520 291H501V166H484',true,true),
  line('M125 330V390'),line('M376 330V390'),
  line('M627 391V331',true,true),
  '<g fill="#526f6b" font-size="13"><text x="179" y="365">保存结论</text><text x="430" y="365">保存成稿</text><text x="681" y="365">提取案例</text></g>',
  box(18,391,716,76,'工作站长期记录','保存材料、已采用的结论、方案和成稿','dark')
 ];
 return `<div class="ws-architecture"><svg viewBox="0 0 ${compact?'340 544':'752 474'}" text-anchor="middle" role="img" aria-label="工作站架构图" xmlns="http://www.w3.org/2000/svg">
  <desc>在对话中探索。需要证据时查询工作站，形成结论后保存。正式写作加载适用规则，生成正文并保存。完成后由用户主动发起学习，验证后的规则用于后续写作。</desc>${marker}${guide.join('')}</svg></div>`;
}
// These are clipboard templates, intentionally independent of project data and saves.
const WORKSPACE_GRILLS=[
 {title:'第一次 grill · 论证草稿',prompt:`$grill-with-docs
现在进行第一次论文讨论。请和我从整篇论文已整理的材料出发，一起判断数据能说明什么，形成一份全文论证草稿。这一轮不按章节写作，不起草正文。

先复用当前对话中仍然可见、足够且没有变化的内容。只在缺信息时用当前项目的 read_task_context(query) 检索工作站已有记录。只补缺项，不因切换技能重新读取材料。未命中就列为待核，不查原件、外网或其他项目，也不委托别人去查。不要把已导入、文件名、摘要、待验收意见当成已经核实的数据。

先用很短的清单列出已有的实验系列、图片、文献和已知缺口。给每组材料一个去向，标清待分析、已采用、暂不用或待核。接着从最能改变判断的一组对照开始。每轮只问现在已有条件回答、且会影响结论的选择题。按 Q1、Q2 编号，每题先给推荐判断和依据，让我可以直接回答“同意”。依赖本轮回答的问题留到下一轮。等我回答再推进。

对每个研究问题，带我走完以下过程。
1. 说明比较对象、条件、时间基准和指标。指明数据、图片或文献的记录编号及位置。指出可比与不可比之处。
2. 先说直接观察到什么，再给解释。找出与解释不符的数据和可替代的解释。已有记录能区分的，先实际比较，再说明结果怎样改变判断。
3. 把多组材料串起来。逐项说明合看后多知道了什么，哪些结论可成立，哪些只能提出可能性。不要为使故事完整而补写证据。
4. 决定哪些结果用图、用表或只用文字。若两种表现方式都合理，先用已有数据做最小对比。如果只有摘要，先给结构草图，不制造数值。记录图表要回答的问题、源数据或图片编号、坐标与单位、分组、比较重点和读者应看出的结论。

讨论收束时，在对话中交付一份按研究问题组织的全文论证草稿。先把准备写入正文的认识、只用于指导写作的判断、内部顾虑与待核事项分开。每项给出“问题、证据、观察、解释、结论、图表”，给结论分配稳定编号（C1、C2 等），注明素材编号和依赖的其他结论。另列尚未解决且会改变结论的问题。最后检查，有没有遗漏的数据组、没有证据的结论、没有用途的图表。让我判断哪些结论可以采用。

本次使用工作站的主动同步约定。讨论阶段只在对话中工作，不自动修改 GLOSSARY.md、docs/adr/ 或工作站。等我明确说“同步”再按我指定的范围保存已确认的内容。`,
  sync:'同步第一轮已确认的全文论证草稿与图表计划到工作站。用 save_argument_draft 的 conclusions 按编号记录结论、证据、图表与依赖，每条须经我确认并标为 confirmed。讨论过程和未决问题留在对话里。将约定的术语和重要决定分别同步到本论文的 GLOSSARY.md 和 docs/adr/。只合并变化，冲突交给我处理，不写正文。'},
 {title:'第二次 grill · 写作方案',prompt:`$grill-with-docs
现在进行第二次论文讨论。以我已经确认的全文论证草稿为依据，和我设计一份可以直接用于成稿的方案。先不要写正式正文。

直接沿用当前对话中仍可用的第一轮成果。缺什么才用 read_task_context(query) 按结论编号或关键词查项目记录。查不到就单列待核，不调查原件，不重复第一轮已经确认的判断。若某个缺口会改变论文主张，只退回讨论受影响的那一项。

先反推论文最终要回答的问题，再正向检查读者能否顺着全文得到答案。每轮按 Q1、Q2 编号提出当前能决定的问题，给推荐答案和理由，让我可以回答“同意”。我回复后再问下一个层级。能用现有材料试出来的安排，请先做短样稿或两种局部顺序的对照，说明哪一版更容易从证据推到结论，偏好问题由我决定。

请和我逐步确定以下内容。
1. 全文目标、核心研究问题、主要贡献和读者理解顺序。用一句话说清读完全文应建立什么认识。
2. 引言沿两条线推敲。一条从现实需求、已有研究及其进展走到尚未回答的问题。另一条从我们实际完成的试验、可比较的条件和能得到的结果倒推本研究能回答什么。两条线交汇处就是本文任务。逐项对齐“引言提出的问题、方法或对照、结果和图表、结论的回答”。删除后文无法兑现的承诺，查找结果中突然出现且没有引入的问题。
3. 列出各章的目标、前提、要建立的认识、证据和图表位置、内容取舍、交给下一章的内容。标清跨章依赖和分工，避免同一认识重复论证。按实际研究和模板安排章节。
4. 将各章方案落实到段落。每段写清任务、读者已经知道什么、要建立的认识、证据和结论编号、推进顺序、在哪里结束、下一段接什么。先拿最容易写散的一段试写几句，逐句指出推进了哪一步。哪句单独成立却放错了位置，就移到承担这个任务的段落，或收进写作指导。段落任务一完成就停。
5. 每项认识分别归入正文内容、写作指导、顾虑与待核事项。决定性条件应随判断保留。防御性解释、作者自我提醒、为假想质疑预先辩解的句子留在正文之外。标出需要统一的术语和已认可的固定表达，译名未确定就保持待定。

收束时只交一份写作方案，包含全文与引言的对应关系、章节任务和段落设计。框架和关系图由这些信息汇总，不另写两套。验收时任选一个结论反查它的图表和引言问题，再任选一段，说明删掉末句会少掉哪一步推理。如果讲不清，先调整方案。

本次仅在对话里讨论。只有我明确说“同步”才回填工作站和我指定的文档，保留旧字段和手工修改，冲突单列。确认方案后再按我指定的章节成稿。`,
  sync:'同步第二轮已确认的全文与章节写作方案、段落设计和跨章关系。用 save_writing_brief 的 studio 和 document.task 维护正式目标，用段落的 conclusionIds 关联第一轮结论。讨论过程和未决问题留在对话里。按已确认的变化更新本论文的术语与决策文档。保留已有字段和手工修改，冲突单列。不要开始成稿或批注学习。'}
];
function mountPaperPrompts(panel){
 const kinds=[['prompt','提示词'],['sync','同步口令']];
 panel.insertAdjacentHTML('afterbegin',`<section class="ws-grills" aria-label="两次论文讨论">
  ${WORKSPACE_GRILLS.map((round,i)=>`<div class="ws-grill">
   <div class="ws-grill-row">
    <button type="button" class="ws-grill-preview" aria-controls="ws-grill-${i}" aria-expanded="false" title="查看提示词与同步口令">${round.title}</button>
    <div class="ws-grill-actions">${kinds.map(([key,label])=>`<button type="button" data-grill-copy="${key}" aria-label="${round.title}，复制${label}">复制${label}</button>`).join('')}</div>
   </div>
   <div class="ws-grill-status" role="status"></div>
   <div id="ws-grill-${i}" class="ws-grill-text" hidden>${kinds.map(([key,label])=>`<label>${label}<textarea data-grill-text="${key}" spellcheck="false" readonly>${esc(round[key])}</textarea></label>`).join('')}</div>
  </div>`).join('')}
  <p>把提示词粘贴到对话中。确认本轮结果后，再发送同步口令。</p>
 </section>`);
 panel.querySelectorAll('.ws-grill').forEach(row=>{
  const toggle=row.querySelector('.ws-grill-preview'),body=row.querySelector('.ws-grill-text'),status=row.querySelector('.ws-grill-status');
  function expand(open){
   toggle.setAttribute('aria-expanded',String(open));
   body.hidden=!open;
   status.textContent='';
  }
  toggle.onclick=()=>expand(body.hidden);
  row.querySelectorAll('[data-grill-copy]').forEach(button=>{
   const label=button.textContent,field=row.querySelector(`[data-grill-text="${button.dataset.grillCopy}"]`);
   let timer;
   button.onclick=async()=>{
    clearTimeout(timer);
    status.textContent='';
    try{
     await navigator.clipboard.writeText(field.value);
     button.textContent='已复制';
     timer=setTimeout(()=>{button.textContent=label},1700);
    }catch{
     if(!row.isConnected)return;
     button.textContent=label;
     expand(true);
     status.textContent='自动复制不可用，已选中相应文字，请手动复制。';
     field.focus();
     field.select();
    }
   };
  });
 });
}
function openWorkspaceGuide(){
 const modal=$('#modal'),paper=TemplateFeatures.family(state)==='paper';
 const layout=window.matchMedia('(max-width:630px)');
 const tabs=[['architecture','工作站架构'],['writing','论文写作流程']];
 const switcher=paper?`<div role="tablist" aria-label="工作指南">${tabs.map(([key,label])=>`<button type="button" id="guide-tab-${key}" data-guide-tab="${key}" role="tab" aria-controls="guide-panel">${label}</button>`).join('')}</div>`:'<h2>工作站架构</h2>';
 modal.innerHTML=`<section class="ws-guide" aria-label="工作站指南"><div class="ws-guide-bar">${switcher}<button type="button" data-guide-close aria-label="关闭" title="关闭">×</button></div>
 <div id="guide-panel" ${paper?'role="tabpanel"':''} tabindex="0"></div></section>`;
 const panel=modal.querySelector('#guide-panel'),buttons=Array.from(modal.querySelectorAll('[data-guide-tab]'));
 let current='architecture';
 function render(tab){
  current=tab;
  buttons.forEach(b=>{
   const active=b.dataset.guideTab===tab;
   b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;
  });
  if(paper)panel.setAttribute('aria-labelledby','guide-tab-'+tab);
  panel.innerHTML=tab==='writing'?paperFlowDiagram(layout.matches):workstationDiagram(layout.matches);
  if(tab==='writing')mountPaperPrompts(panel);
  panel.scrollTop=0;
 }
 buttons.forEach((button,index)=>{
  button.onclick=()=>render(button.dataset.guideTab);
  button.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
   e.preventDefault();
   const next=buttons[e.key==='Home'?0:e.key==='End'?1:1-index];
   next.click();next.focus();
  };
 });
 modal.querySelector('[data-guide-close]').onclick=()=>modal.close();
 const refresh=()=>render(current);
 layout.addEventListener('change',refresh);
 modal.addEventListener('close',()=>layout.removeEventListener('change',refresh),{once:true});
 refresh();modal.showModal();modal.scrollTop=0;
}
document.addEventListener('click',event=>{
 if(event.target.closest('[data-action="workspace-architecture"]'))openWorkspaceGuide();
});
