'use strict';
const crypto = require('node:crypto');
const anchors = require('./comment-anchors');
const {collect} = require('./comment-feed');
const presets = require('./paper-presets');
const policy = '成稿检查以当前保存版本为准。先核对旧建议与现稿。需要定位时用 read_ai_comment_targets 读取现稿原句。原句可准确定位的意见用 save_ai_comments，每条写明具体问题和可执行的解决办法。跨段、涉及整篇、需讨论或定位失败的意见在对话逐条写明位置、问题和方案，用户需要时沿用 Markdown。不要省略未能挂到原文的建议。只处理现存批注，删除即解决；复查同一问题沿用同一 issueKey。';
function targets(state, source) {
 const family = presets.workspaceFamily(state);
 if (family === 'software' || family === 'drama') {
  const tasks = (state.software?.tasks || []).flatMap(task =>
   ['title','request','criteria','next'].map(field => ({target:{kind:'task',taskId:task.id,field},text:[].concat(task[field] || []).join('\n'),label:task.title})));
  if (family === 'software') return tasks;
  const paragraphs = require('./draft-edit').currentParagraphs(source,state);
  return tasks.concat(paragraphs.map(p => ({target:{kind:'paragraph',paragraphId:p.id},text:p.text,label:p.id})));
 }
 return anchors.manuscriptHosts(state).filter(h => family === 'presentation' ? h.location?.kind === 'presentation' : !h.section?.startsWith('ppt:')).map(h => {
  const target = h.location?.kind === 'presentation' ? {kind:'presentation',slideId:h.location.slideId,field:h.location.field}
   : {kind:'manuscript',nodeId:h.node,sectionId:h.section || '',...(h.heading ? {heading:h.heading} : {})};
  return {target,text:h.text,host:h,label:state.blueprint.nodes.find(n=>n.id===h.node)?.part || h.node};
 });
}
function sameTarget(a,b) {
 return !!a && !!b && a.kind===b.kind && ['nodeId','sectionId','heading','slideId','field','paragraphId','taskId'].every(k=>(a[k]??'')===(b[k]??''));
}
function apply(store,state,args) {
 const source = require('./relations').sourceFor(store,state);
 const available = targets(state,source);
 const active = collect(state,source).filter(c=>c.authorRole==='ai');
 const deletedId=store.db.prepare('SELECT 1 FROM project_deleted_comments WHERE project_id=? AND comment_id=? AND end_revision IS NULL');
 const deletedText=store.db.prepare("SELECT 1 FROM project_deleted_comments WHERE project_id=? AND comment_id GLOB 'AI-*' AND end_revision IS NULL AND json_extract(body,'$.raw.quote')=? AND json_extract(body,'$.raw.problem')=? AND json_extract(body,'$.raw.aiTarget')=? LIMIT 1");
 const items = [];
 for (const [index,item] of args.items.entries()) {
  const {issueKey,problem,solution,quote,target} = item;
  const sameIssue = c=>sameTarget(c.aiTarget,target) && (c.issueKey===issueKey || (quote && c.quote===quote && c.problem===problem));
  const candidates=target ? available.filter(h=>sameTarget(h.target,target)) : [];
  const host=candidates.length===1 ? candidates[0] : null;
  const address=host?.target||target;
  const id='AI-'+crypto.createHash('sha256').update(JSON.stringify([address,issueKey])).digest('hex').slice(0,32);
  if(target&&(deletedId.get(args.projectId,id)||(quote&&deletedText.get(args.projectId,quote,problem,JSON.stringify(address))))){items.push({index,status:'resolved'});continue;}
  const start=host ? anchors.exactQuoteStart(host.text,quote,item.start) : -1;
  if (start<0) {
   items.push({index,status:'chat',reason:target?'现稿中无法唯一核对该选区':'需在对话中说明'});
   continue;
  }
  const current=active.find(sameIssue);
  if(current){items.push({index,status:'existing',id:current.id});continue;}
  const end=start+quote.length;
  const comment={id,author:'AI',authorRole:'ai',issueKey,aiTarget:host.target,date:new Date().toISOString(),status:'todo',quote,problem,solution,...Object.fromEntries(['basis','alternative','question'].filter(k=>item[k]?.trim()).map(k=>[k,item[k]])),text:'问题：'+problem+'\n建议：'+solution,segments:[],replies:[]};
  if (target.kind==='paragraph') comment.segments=[{block:target.paragraphId,start,end}];
  else if (target.kind==='task') comment.taskId=target.taskId;
  else {
   const h=host.host;
   Object.assign(comment,{workflowNode:h.node,workflowStage:'manuscript',workflowTarget:{key:'ai-review',label:host.label,sectionId:h.section,start,end,...(h.heading ? {location:{kind:'manuscript-heading',field:h.heading}} : h.location ? {location:h.location} : {})},currentAnchor:{start,end,sectionId:h.section,version:anchors.fingerprint(h.text)}});
  }
  state.comments.push(comment);active.push(comment);items.push({index,status:'created',id});
 }
 return {changed:items.some(i=>i.status==='created'),items};
}
function readTargets(store,row,args){
 const available=targets(row.state,require('./relations').sourceFor(store,row.state));
 if(args.target){
  const h=available.find(row=>sameTarget(row.target,args.target));
  if(!h)throw Error('未找到该原文位置，请重新读取当前目录');
  const end=Math.min(args.offset+args.limit,h.text.length);
  return {revision:row.revision,target:h.target,label:h.label,start:args.offset,text:h.text.slice(args.offset,end),nextOffset:end<h.text.length?end:null};
 }
 const list=available.filter(h=>h.text.trim()),end=Math.min(args.offset+25,list.length);
 return {revision:row.revision,items:list.slice(args.offset,end).map(h=>({target:h.target,label:h.label,preview:h.text.slice(0,100)})),nextOffset:end<list.length?end:null};
}
module.exports={policy,targets,apply,readTargets};
