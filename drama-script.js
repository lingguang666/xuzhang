'use strict';
const crypto=require('node:crypto');
const fail=m=>{throw Object.assign(Error(m),{status:400})};
function isDrama(s){return s?.project?.input?.模板==='drama-board'}
function initial(input){return {scenes:input.内容.map((n,i)=>({id:'scene-'+i,title:n.名称,text:n.草稿||''}))}}
function scenes(s){return s.drama?.scenes||initial(s.project.input).scenes}
function source(s){return {title:s.project.name,comments:[],paragraphs:scenes(s).flatMap(n=>[{id:n.id+'-heading',type:'heading',text:n.title},{id:n.id+'-text',type:'paragraph',text:n.text}])}}
function write(store,a,actor='Codex'){
 if(!Number.isSafeInteger(a.baseRevision)||typeof a.requestId!=='string'||a.requestId.length<8||a.requestId.length>120)fail('版本或请求编号无效');
 for(const k of ['title','text','reason'])if(typeof a[k]!=='string'||a[k].length>(k==='text'?100000:3000))fail('剧本字段无效');
 if(!a.title.trim()||!a.reason.trim())fail('请填写场次标题与修改说明');
 const id=a.sceneId||'scene-'+crypto.createHash('sha256').update(a.requestId).digest('hex').slice(0,12);
 const result=store.mutate(a.projectId,a.baseRevision,a.requestId,{tool:'drama-scene',actor,...a},s=>{
  if(!isDrama(s))fail('此操作仅用于漫剧模板');s.drama||=initial(s.project.input);
  const scene=s.drama.scenes.find(x=>x.id===id);
  if(a.sceneId&&!scene)fail('找不到当前项目的场次');
  if(scene){const current=s.manuscript?.edits?.[id+'-text']?.text??scene.text;if(current!==a.expectedText)fail('剧本已有变化，请重新读取后核对');
   if(current!==a.text)require('./draft-edit').applyDraft(s,source(s),{baseRevision:a.baseRevision,reason:a.reason,edits:[{paragraphId:id+'-text',expectedText:current,text:a.text}],commentIds:[],blueprintChangeIndices:[]});
   scene.title=a.title.trim();
  }else{if(s.drama.scenes.length>=200)fail('单项目最多200个场次');s.drama.scenes.push({id,title:a.title.trim(),text:a.text})}
  s.events.unshift({time:new Date().toISOString(),text:actor+'保存剧本场次：'+a.title+'；'+a.reason});
 });return {projectId:a.projectId,sceneId:id,revision:result.revision,message:'剧本已保存'};
}
module.exports={isDrama,initial,scenes,source,write};
