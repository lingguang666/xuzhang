// Display project records and controls; generic guidance is owned by installed skills.
function projectContentOnly(){
 const left=$('#pw-left');if(!left)return;
 for(const d of left.querySelectorAll('details')){
  const title=d.querySelector(':scope > summary')?.textContent||'';
  if(/^(新项目引导|通用规则|论文类型规则|本章规则|遇到这些内容怎样写|论证材料完整性核查|执行规则与常用句式)/.test(title))d.remove();
 }
 const layers=$('#pw-rule-layers');if(layers){
  for(const child of [...layers.children])if(child.tagName!=='DETAILS'||!child.querySelector(':scope > summary')?.textContent.includes('本项目规则'))child.remove();
 }
 // Labels and user-editable fields remain. Only known static instruction blocks are removed.
 for(const el of left.querySelectorAll('.ip-template,.pw-rules'))el.remove();
}
