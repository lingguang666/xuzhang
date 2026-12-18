'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFile}=require('node:child_process'),F=require('./full-manuscript'),M=require('./manuscript-preview'),R=require('./results-workspace');
function cleanTitle(value){return String(value||'').replace(/\*\*/g,'').trim().replace(/^(\d+(?:\.\d+)*)\s+\1(?=\s|$)/,'$1');}
function titleKey(value){return cleanTitle(value).replace(/^(?:第[一二三四五六七八九十0-9]+章|\d+(?:\.\d+)*[.、]?)\s*/,'').replace(/\s+/g,'');}
function chapterTitle(c){const title=cleanTitle(c.part||c.title),key=titleKey(title);if(c.general)return title;if(c.ordinal)return c.ordinal+' '+title.replace(/^(?:第[一二三四五六七八九十0-9]+章|\d+[.、]?)\s*/,'');return ({'摘要':'摘要','引言':'1 引言','绪论':'1 引言','材料与方法':'2 材料与方法','结果与讨论':'3 结果与讨论'})[key]||title;}
function exportSection(c,row){
 let html=M.render(row.text),heading='',first;
 const chapter=chapterTitle(c),placeholder=t=>/^(?:chapter(?:\s+chapter)*|\d+(?:\.\d+)*(?:\s+\d+(?:\.\d+)*)*)$/i.test(t);
 // Remove only leading title blocks; never remove matching words in body paragraphs.
 while((first=html.match(/^\s*<(h[1-6]|p)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/i))){
  const inner=first[2],text=cleanTitle(inner.replace(/<[^>]*>/g,''));
  const isHeading=first[1][0]==='h'||/^\s*<(?:strong|b)>[\s\S]*<\/(?:strong|b)>\s*$/.test(inner);
  if(!isHeading)break;
  if(placeholder(text)||titleKey(text)===titleKey(chapter)||titleKey(text)===titleKey(c.title)){html=html.slice(first[0].length);continue;}
  if(!heading){heading=text;html=html.slice(first[0].length);continue;}
  if(titleKey(text)===titleKey(heading)){html=html.slice(first[0].length);continue;}break;
 }
 if(!heading){const title=cleanTitle(row.title);if(title&&!placeholder(title)&&titleKey(title)!==titleKey(chapter)&&titleKey(title)!==titleKey(c.title))heading=/^\d/.test(title)?title:(/^\d+(?:\.\d+)+$/.test(row.sectionId)?row.sectionId+' ':'')+title;}
 return {heading,html};
}
const {exportSnapshot,savedVersion}=require('./export-confirmation.cjs');
function manuscriptComment(c){
 const target=c.workflowTarget;
 return !c.deletedAt&&!c.deleted&&c.status!=='deleted'&&(!c.workflowStage||c.workflowStage==='manuscript')&&
  target?.location?.kind!=='presentation'&&!target?.sectionId?.startsWith('ppt:');
}
async function exportWord(store,id,revision){
 const record=exportSnapshot(store,id,revision,'word');
 const state=record.state,sections=[],images={},preview=require('./image-preview').createPreview(store),comments=[...(state.importedDocument?.comments||[]),...(state.comments||[])].map(c=>({...c,...state.overrides?.[c.id]})).filter(manuscriptComment);
 const usedComments=new Set(),headings=comments.filter(c=>c.workflowTarget?.location?.kind==='manuscript-heading');
 function onHeading(field,node,section=''){
  const matched=headings.filter(c=>c.workflowTarget.location.field===field&&c.workflowNode===node&&(c.workflowTarget.sectionId||'')===section);
  for(const c of matched)usedComments.add(c.id);
  return matched;
 }
 const titleComments=onHeading('title','@title');
 const design=require('./paper-design'),numbering=design.numbering(state);
 for(const c of F.entries(state)){
  c.ordinal=numbering.get(c.nodeId);
  c.general=require('./paper-presets').generalWriting(state);
  sections.push({heading:chapterTitle(c),level:1,comments:onHeading('chapter',c.nodeId)});
  for(const row of c.rows){
   const key='manuscript:'+row.nodeId+':'+row.sectionId,prepared=exportSection(c,row),marks=[];
   for(const kind of ['textColors','textStrikes'])if(state[kind]?.[key]?.version===R.token(row.text))marks.push(...state[kind][key].ranges.map(x=>({...x,strike:kind==='textStrikes'})));
   const notes=comments.filter(x=>{
    if(usedComments.has(x.id)||x.workflowTarget?.location?.kind==='manuscript-heading')return false;
    const belongs=x.workflowNode===row.nodeId&&(!x.workflowTarget?.sectionId||x.workflowTarget.sectionId===row.sectionId)||!x.workflowNode&&x.quote&&row.text.includes(x.quote);
    if(belongs)usedComments.add(x.id);
    return belongs;
   });
   sections.push({heading:prepared.heading,level:2,html:prepared.html,marks,comments:[...onHeading('section',c.nodeId,row.sectionId),...notes]});
  }
  const cases=design.endTable(state,c);
  if(cases)sections.push({html:cases,comments:[]});
 }
 sections.push({heading:'参考文献',level:1,html:M.render(F.references(state)),comments:[...onHeading('references','@references'),...comments.filter(c=>!usedComments.has(c.id))]});
 // Resolve only project-scoped local image endpoints. Never fetch arbitrary URLs or files.
 for(const section of sections)for(const match of (section.html||'').matchAll(/data-mp-original="([^"]+)"/g)){const src=match[1].replace(/&amp;/g,'&');if(images[src])continue;const u=new URL(src,'http://export.local');if(!['http://export.local','http://127.0.0.1:4318','http://localhost:4318'].includes(u.origin)||u.searchParams.get('project')!==id)throw Object.assign(Error('存在未导入当前项目的图片，请先导入图片再导出 Word'),{status:422});let item;if(['/api/file','/api/image-preview'].includes(u.pathname))item=await preview.get(id,u.searchParams.get('id'),'original');else if(u.pathname==='/api/paper-docx-image')item=require('./paper-docx').stored(store,id,u.searchParams.get('sha'),false);else throw Object.assign(Error('此图片来源暂不支持 Word 导出：'+u.pathname),{status:422});const bytes=item.bytes?Buffer.from(item.bytes):fs.readFileSync(item.file);images[src]=bytes.toString('base64');}
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'xuzhang-export-')),input=path.join(dir,'input.json'),output=path.join(dir,'manuscript.docx');
 try{fs.writeFileSync(input,JSON.stringify({title:F.title(state),titleComments,sections,images}));await new Promise((ok,no)=>execFile(require('./runtime.cjs').python,[path.join(__dirname,'export-word.py'),input,output],{windowsHide:true,timeout:60000,maxBuffer:100000,encoding:'utf8'},(e,out,err)=>e?no(Object.assign(Error('Word导出失败：'+(err||e.message).slice(-1500)),{status:422})):ok()));savedVersion(store,id,revision);return {bytes:fs.readFileSync(output),name:'论文成稿.docx',revision};}finally{if(path.dirname(path.resolve(dir))===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('xuzhang-export-'))fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports={exportWord,exportSection,chapterTitle};
