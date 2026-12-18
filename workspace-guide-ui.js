// The diagrams are offline SVGs. Narrow windows get the same nodes in reading order.
function workstationDiagram(compact,paper=false){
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
  line('M88 165V187'),box(16,188,308,65,'形成结论',paper?'两轮报告保存在本地，分别验收':'把采用的研究成果保存到工作站','mint'),
  line('M170 253V273'),box(16,274,144,76,'正式写作','加载适用规则','mint'),
  line('M160 312H179'),box(180,274,144,76,'生成正文','按方案组织段落'),
  line('M252 350V372'),box(16,373,308,65,'工作站长期记录',paper?'素材、正式正文和批注':'材料、结论、方案和成稿','dark'),
  line('M88 438V460',true,true),box(16,461,144,76,'完成后学习','由你主动触发','sand'),
  line('M160 499H179'),box(180,461,144,76,'验证并升级规则','供后续写作使用','sand')
 ]:[
  box(246,5,260,70,'你与 AI 的对话','根据当前任务，按需使用工作站','dark'),
  line('M376 75V100H125V126'),line('M376 100V126'),line('M376 100H627V126'),
  box(18,127,214,78,'探索与讨论','复用对话中已知的内容','mint'),
  box(269,127,214,78,'正式写作',paper?'按本地验收版本写作':'加载写作方案和适用规则','mint'),
  box(520,127,214,78,'完成后学习','由你主动触发','sand'),
  line('M125 205V251'),line('M376 205V251'),line('M627 205V251'),
  box(18,252,214,78,'需要证据时','按需查找工作站记录'),
  box(269,252,214,78,'生成正文','按段落任务组织内容'),
  box(520,252,214,78,'验证并升级规则','在后续写作中使用','sand'),
  line('M18 291H5V166H17',true,true),line('M520 291H501V166H484',true,true),
  line('M125 330V390'),line('M376 330V390'),
  line('M627 391V331',true,true),
  `<g fill="#526f6b" font-size="13"><text x="179" y="365">${paper?"整理素材":"保存结论"}</text><text x="430" y="365">保存成稿</text><text x="681" y="365">提取案例</text></g>`,
  box(18,391,716,76,'工作站长期记录',paper?'保存素材、正式正文和批注。两轮报告留在本地，分别由你验收。':'保存材料、已采用的结论、方案和成稿','dark')
 ];
 return `<div class="ws-architecture"><svg viewBox="0 0 ${compact?'340 544':'752 474'}" text-anchor="middle" role="img" aria-label="工作站架构图" xmlns="http://www.w3.org/2000/svg">
  <desc>在对话中探索。需要证据时查询工作站。${paper?"论证草稿和写作方案在本地分别验收。":"形成结论后保存。"}正式写作加载适用规则，生成正文并保存。完成后由用户主动发起学习，验证后的规则用于后续写作。</desc>${marker}${guide.join('')}</svg></div>`;
}
// These are clipboard templates, intentionally independent of project data and saves.
const PAPER_DRAFT_PROMPT={title:'正文撰写 · 按方案成稿',prompt:`请负责当前论文的正文撰写。只执行我这次明确指定的范围。先核对本地《全文论证草稿.md》和《写作方案.md》的项目、版本、我分别验收的原话与回复定位，确认写作方案引用了本次通过的论证版本。文件改动、依据不符、缺验收或范围不明时，把受影响的部分交我裁定。没有我的指令不要开下一步。

用本地报告的结论编号和段落任务组织全文。对照前后章确定首次定义和主要展开的位置。设备随实验过程交代，关键指标能追溯到测量和处理方法。用已核实的图表和引文支撑判断。直接写科研正文，作者顾虑、推敲过程、检索任务和需要我答复的问题留在对话。遇到新的分析或表述决策，指出对应条目并等我决定。

只有我要求将正式稿写入工作站时，按我授权的版本与章节执行。用 read_section_manuscript 和 save_section_manuscript，二者都传 source=local，空章 sectionId=chapter。按读取结果中的说明提交正式稿及两次真实验收记录。分别计算两份本地报告的 SHA-256 与验收时的值逐一比对，不能用新算出的值替代原验收值。不得编造用户原话或回复定位，不复制两份报告。核对原稿、图件和保护文字，同批写入共用 editBatchId。遇到冲突立即停下，说明已完成和没完成的部分。

交回本次修改、对应依据及需要我通读的位置。保留全部批注，等我检查。不发起审查或返工。`};
const PAPER_REVIEW_PROMPT={title:'合稿检查 · 批注与全文',prompt:`请独立做本篇论文的合稿检查。只在对话中交付诊断和建议，不改正文、不写回工作站、不落标、不删除批注、不启动其他智能体或自动返工。

先核对项目和稿件版本。用 read_comments(mode=list) 查仍有效的批注，再按编号获取原选区、全部回复和 reviewHint。先回应我的批注，再独立检查未标之处。无批注也要检查。首次调用 read_final_review(includeSkill=true)，使用生效的检查方法和 reviewChecklist 合稿验收清单。未返回清单时查本地同名文件，仍找不到要注明。用 read_final_review(view=sentences) 按阅读顺序分页通读，查看实际刊用的图表。复用仍有效的内容。

对照我分别验收的本地《全文论证草稿.md》《写作方案.md》对应条目。返回 localReports 时，按每章实际引用的版本核对，发现新旧版混用先列出影响。站内方案仅在确认为同版时用 read_writing_brief(view=audit) 补查。站内记录为空不能据此判定缺失或通过。对跨章重复列两端原句，说明各自的任务、第二处新增的认识以及应当在哪里详写。区分必要回指和重复论证。

按作者标记优先判断。analysis 是第一轮论证，writing 是第二轮写作方案与表述，integration 是合稿衔接。未标时，结果、讨论、结论中的分析深度和判断归第一轮。引言、方法和全篇所有表述问题归第二轮。正文撰写负责照已定方案落实，核对明确的漏项、错值和错图。混合问题分开，标记与证据冲突交我裁定。

先说最影响论文成立的一件事，再给每个问题一条可直接转交的返工请求，按 R1、R2 编号。写明项目和版本、责任人、批注原意和编号、原句位置、验收项编号、两轮对应条目、证据与具体缺口、最小改动、交回成果、通过办法和受影响范围。让每条请求都能独立转交，无需重读本次聊天。不能定位根因时说还缺哪项信息。最后说明覆盖范围与未核事项，留下最需要我决定的问题，等我回复。

由我决定交给谁、改到哪里。前两轮的新成果和返工结果都要分别由我明确验收。保存、同步、回复和删除批注都不能代替整轮验收。`,
  action:'返工口令',sync:'只处理我本次点名的返工编号和范围。同一对话按编号取返工请求，跨对话使用我附的请求或指定的本地文件。核对项目、版本、批注与我的决定。找不到请求或版本有变化，先问我。按责任角色补做，保留其他部分。第一轮交回可复算的分析与结论变化，第二轮交回段落安排或表述修改及理由，前两轮另存本地候选版本，分别等我验收。正文撰写只落实我批准的改动。若指派的是复查，只按原验收项对照新旧证据。交代原缺口、补做内容、前后差异、依据、影响和待我决定的事项。不要自行启动其他角色或删除批注。'};
const LOCAL_SYNC='只按我指定的范围和方向同步已经明确验收的条目。若已有 SPEC.md 或 CONTEXT.md，按编号更新指向本地报告的引用、版本与验收范围。术语归 GLOSSARY.md，重要取舍归 docs/adr/。保留已有手工修改，冲突单列。讨论过程留在对话里。不要把报告复制到工作站，不外发，不启动下一步。';
const LOCAL_DELIVERY='在当前论文的本地目录保存完整报告，标明项目、版本及条目编号，正文自由组织。不要为适配工作站字段删减分析。保留旧版，返工另存候选版。给我文件路径、SHA-256、关键发现和待我回复的问题。先交付，等我明确验收。验收后在对话中给一条可转交的简短记录，保留项目、报告路径、摘要值、我同意的范围、验收原话和回复定位。未验收不得进入下一阶段。仅按我的要求同步其他文档。';
const WORKSPACE_GRILLS=[
 {title:'第一次 grill · 论证草稿',prompt:`$grill-with-docs
现在进行第一次论文讨论。请和我从整篇论文已整理的材料出发，一起判断数据能说明什么，形成一份全文论证草稿。这一轮不按章节写作，不起草正文。

先复用当前对话中仍然可见、足够且没有变化的内容。只在缺信息时用当前项目的 read_task_context(query) 检索工作站已有记录。只补缺项，不因切换技能重新读取材料。未命中就列为待核，不查原件、外网或其他项目，也不委托别人去查。不要把已导入、文件名、摘要、待验收意见当成已经核实的数据。

沿用材料阶段已做的独立探索。优先汇报最可能改变结论的差异，给出原指标、分阶段或分测点结果、对照、反例和候选图。并列时追问分布和连续性，先说明不同选择的代价，再等我决定。没有稳定差异也要直说。若需新计算，先列明相关场次与原因，等我要求后回到材料分析，仅补算指定输入。

先用很短的清单列出已有的实验系列、图片、文献和已知缺口。给每组材料一个去向，标清待分析、已采用、暂不用或待核。接着从最能改变判断的一组对照开始。每轮只问现在已有条件回答、且会影响结论的选择题。按 Q1、Q2 编号，每题先给推荐判断和依据，让我可以直接回答“同意”。依赖本轮回答的问题留到下一轮。等我回答再推进。

对每个研究问题，带我走完以下过程。
1. 说明比较对象、条件、时间基准和指标。指明数据、图片或文献的记录编号及位置。指出可比与不可比之处。
2. 先说直接观察到什么，再给解释。找出与解释不符的数据和可替代的解释。已有记录能区分的，先实际比较，再说明结果怎样改变判断。
3. 把多组材料串起来。逐项说明合看后多知道了什么，哪些结论可成立，哪些只能提出可能性。不要为使故事完整而补写证据。
4. 决定哪些结果用图、用表或只用文字。若两种表现方式都合理，先用已有数据做最小对比。如果只有摘要，先给结构草图，不制造数值。记录图表要回答的问题、源数据或图片编号、坐标与单位、分组、比较重点和读者应看出的结论。

讨论收束时，在对话中交付一份按研究问题组织的全文论证草稿。先把准备写入正文的认识、只用于指导写作的判断、内部顾虑与待核事项分开。每项给出“问题、证据、观察、解释、结论、图表”，给结论分配稳定编号（C1、C2 等），注明素材编号和依赖的其他结论。另列尚未解决且会改变结论的问题。最后检查，有没有遗漏的数据组、没有证据的结论、没有用途的图表。让我判断哪些结论可以采用。

报告名为《全文论证草稿.md》。说明每项判断如何从已有记录复算，保留关键对照、反例、尚不能判断的原因和备选解释。${LOCAL_DELIVERY}`,
  sync:'同步第一轮已确认的论证与图表计划。以本地《全文论证草稿.md》的结论编号、素材编号和已有计算版本为准。'+LOCAL_SYNC},
 {title:'第二次 grill · 写作方案',prompt:`$grill-with-docs
现在进行第二次论文讨论。以我已经确认的全文论证草稿为依据，和我设计一份可以直接用于成稿的方案。先不要写正式正文。

先核对本地《全文论证草稿.md》版本及我的第一轮验收范围。未验收则停下。复用当前对话里仍有效的内容，按结论编号查本地报告，缺什么才用 read_task_context(query) 查已有素材记录。查不到就单列待核，不调查原件，不重复第一轮已经确认的判断。若某个缺口会改变论文主张，只退回讨论受影响的那一项。

第一问只确认正文章节。根据第一轮结论推荐章数、章名、先后顺序及每章一句职责，说明哪些内容适合拆章或合章。{{当前目录}} 以上是讨论起点，可按证据增减。摘要、关键词、参考文献和附录另列。等我确认目录后再问其他问题，后续可回调。

先反推论文最终要回答的问题，再正向检查读者能否顺着全文得到答案。每轮按 Q1、Q2 编号提出当前能决定的问题，给推荐答案和理由，让我可以回答“同意”。我回复后再问下一个层级。能用现有材料试出来的安排，请先做短样稿或两种局部顺序的对照，说明哪一版更容易从证据推到结论，偏好问题由我决定。

请和我逐步确定以下内容。
1. 全文目标、核心研究问题、主要贡献和读者理解顺序。用一句话说清读完全文应建立什么认识。
2. 引言沿两条线推敲。一条从现实需求、已有研究及其进展走到尚未回答的问题。另一条从我们实际完成的试验、可比较的条件和能得到的结果倒推本研究能回答什么。两条线交汇处就是本文任务。逐项对齐“引言提出的问题、方法或对照、结果和图表、结论的回答”。删除后文无法兑现的承诺，查找结果中突然出现且没有引入的问题。
3. 列出各章的目标、前提、要建立的认识、证据和图表位置、内容取舍、交给下一章的内容。标清跨章依赖和分工，避免同一认识重复论证。按实际研究和模板安排章节。
   引言先讨论现实问题、需求、研究路线、已有进展及适用条件与缺口。等几轮讨论把论述顺序理清，再与我逐段商量缺哪条文献，合并相同问题。
   实验论文沿一次真实实验走完材料与方法。复用已核实的数据，按需查 read_writing_brief(view=experiment) 的复现项。设备随操作交代，少用三级标题。检查别人能否还原一次实验、判断各组为何可比、用原始记录复算指标。章末由你拟三线工况表交我确认。Case 1 起，一行一种条件组合，变量与单位放表头，独立重复另记，正文解释对照逻辑和共同条件。缺项问我，非实验研究跳过。
   结果与讨论先说具体现象和本研究证据，再区分候选解释、替代解释和需要文献支持的因果环节。机理不明时列出图号、工况、时点和观察到的变化，问相似条件下是否见过此现象、什么证据能区分原因。禁止只留【】或把推测当结论。
   汇总文献检索清单（引言 L1、讨论 M1 等）。逐条写明章节与段落、具体要查的问题、用途、中英文检索词、何种证据有用。默认我检索，除非我委托你。已核对的只引用出处实际支持的一步，不重复索要。
4. 将各章方案落实到段落。每段写清任务、读者已经知道什么、要建立的认识、证据和结论编号、推进顺序、在哪里结束、下一段接什么。先拿最容易写散的一段试写几句，逐句指出推进了哪一步。哪句单独成立却放错了位置，就移到承担这个任务的段落，或收进写作指导。段落任务一完成就停。
5. 每项认识分别归入正文内容、写作指导、顾虑与待核事项。决定性条件应随判断保留。防御性解释、作者自我提醒、为假想质疑预先辩解的句子留在正文之外。标出需要统一的术语和已认可的固定表达，译名未确定就保持待定。

收束时只交一份写作方案，包含全文与引言的对应关系、章节任务和段落设计。框架和关系图由这些信息汇总，不另写两套。验收时任选一个结论反查它的图表和引言问题，再任选一段，说明删掉末句会少掉哪一步推理。如果讲不清，先调整方案。

报告名为《写作方案.md》。注明依据的第一轮验收版本与 SHA-256。给段落编号，按结论编号关联，明确每条认识在哪一处主要展开、哪些地方仅回指。全篇表述由本轮负责。${LOCAL_DELIVERY}`,
  sync:'同步第二轮已确认的写作方案与跨章关系。以本地《写作方案.md》的章节、段落编号和引用的第一轮结论版本为准。'+LOCAL_SYNC}
];
function mountPaperPrompts(panel){
 const outline=PaperDesign.outline(state);
 const directory='当前'+(outline.confirmed?'已确认':'预设')+'的正文共 '+outline.chapters.length+' 章，依次为 '+outline.chapters.map(r=>r.title.replace(/\s+/g,' ')).join('、')+'。';
 function promptRow(round,i){
  const kinds=round.sync?[['prompt','提示词'],['sync',round.action||'同步口令']]:[['prompt','提示词']];
  return `<div class="ws-grill">
   <div class="ws-grill-row">
    <button type="button" class="ws-grill-preview" aria-controls="ws-grill-${i}" aria-expanded="false" title="查看${kinds.map(([,label])=>label).join('与')}">${round.title}</button>
    <div class="ws-grill-actions">${kinds.map(([key,label])=>`<button type="button" data-grill-copy="${key}" aria-label="${round.title}，复制${label}">复制${label}</button>`).join('')}</div>
   </div>
   <div class="ws-grill-status" role="status"></div>
   <div id="ws-grill-${i}" class="ws-grill-text" hidden>${kinds.map(([key,label])=>`<label>${label}<textarea data-grill-text="${key}" spellcheck="false" readonly>${esc(round[key].replace('{{当前目录}}',()=>directory))}</textarea></label>`).join('')}</div>
  </div>`;
 }
 panel.insertAdjacentHTML('afterbegin',`<section class="ws-grills" aria-label="两轮讨论、正文撰写与合稿检查">
  ${[...WORKSPACE_GRILLS,PAPER_DRAFT_PROMPT,PAPER_REVIEW_PROMPT].map(promptRow).join('')}
  <p>两轮报告留在本地，由你分别验收。合稿检查后，点名返工编号和范围，再按需使用返工口令。</p>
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
  panel.innerHTML=tab==='writing'?paperFlowDiagram(layout.matches):workstationDiagram(layout.matches,paper);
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
