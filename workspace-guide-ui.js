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
