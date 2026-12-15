'use strict';
const crypto=require('node:crypto'),relations=require('./relations'),claims=require('./claims'),impacts=require('./impact-precheck');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fail=(m,status=400)=>{throw Object.assign(new Error(m),{status})};
function list(store,pid){const r=store.get(pid);if(!r)fail('项目不存在',404);const s=r.state,source=relations.sourceFor(store,s),rows=[];
 const add=(type,id,title,value,positive,effect,extra={})=>{const key=type+':'+id,fingerprint=hash(value),saved=s.approvalRules?.[key],policy=saved?.fingerprint===fingerprint?saved:null;rows.push({key,type,id,title,fingerprint,positive,effect,ready:true,batchType:type,detail:value,...extra,policy,hidden:['defer','reject'].includes(policy?.action)})};
 for(const k of s.knowledge.filter(k=>k.lifecycle==='candidate'))add('decision',k.id,k.title,{candidate:k,replaces:s.knowledge.find(v=>v.id===k.supersedes)||null},'采用这个决定',k.supersedes?'采用新决定并替代原决定；保留历史，正文不自动重写':'采用为当前决定；正文不自动重写');
 const suggestions=new Map(impacts.read(store,pid).groups.map(g=>[g.id,g.suggestion]));
 for(const g of impacts.groups(store,pid)){const suggestion=suggestions.get(g.id),change=suggestion?.recommendation==='needs_changes';add('impact',g.id,g.title,{current:g.current,fingerprint:g.fingerprint,suggestion},change?'同意修改建议':'确认一致',change?'保留具体修改待办，不关闭提醒':'将本组 '+g.count+' 条提醒标为已核对，退出接续',{batchType:'impact:'+(change?'change':'resolve'),impactFingerprint:g.fingerprint,count:g.count,sourcePolicy:g.policy,hidden:g.policy?.action==='sleep'});const row=rows.at(-1);row.hidden=row.hidden||['defer','reject'].includes(row.policy?.action);}
 for(const c of [...source.comments,...s.comments].map(c=>({...c,...s.overrides[c.id]})).filter(c=>c.status!=='done'))add('comment',c.id,c.text?.slice(0,100)||c.quote||c.id,{comment:c,currentText:(c.segments||[]).map(v=>s.manuscript?.edits?.[v.block]?.text??source.paragraphs.find(p=>p.id===v.block)?.text??'')},'确认已落实','批注变为已确认，退出未完成批注',{ready:c.status==='review',batchType:'comment:'+c.status});
 for(const d of s.discussions||[]){const review=(s.discussionReviews||[]).filter(v=>v.discussionId===d.id).at(-1);if(['accepted','restored'].includes(review?.action))continue;add('discussion',d.id,d.title,{discussion:d,review},'接受这组成果','记录接受原提交，不覆盖后续编辑，也不自动确认批注');}
 for(const c of claims.inspect(s,source,store.assets(s.assetsProject||pid))){if(c.reviewComplete)continue;const active=c.id==='paper'||s.blueprint.nodes.some(n=>n.id===c.id);add('claim',c.id,c.id==='paper'?'全篇主张的证据关联':(s.blueprint.nodes.find(n=>n.id===c.id)?.part||c.id)+' · 证据关联',c,'确认关联','记录已核查这些关联及适用范围，不表示论证成立',{ready:active&&!c.sourceChanged&&(c.support.length+c.counter.length>0)});}
 const completed=[];const done=(type,id,title,detail)=>completed.push({key:type+':'+id,type,id,title,detail});
 for(const k of s.knowledge.filter(k=>['active','superseded'].includes(k.lifecycle)))done('decision',k.id,k.title,k);
 for(const c of [...source.comments,...s.comments].map(c=>({...c,...s.overrides[c.id]})).filter(c=>c.status==='done'))done('comment',c.id,c.text?.slice(0,100)||c.id,c);
 for(const d of s.discussions||[]){const review=(s.discussionReviews||[]).filter(v=>v.discussionId===d.id).at(-1);if(['accepted','restored'].includes(review?.action))done('discussion',d.id,d.title,{discussion:d,review});}
 for(const c of claims.inspect(s,source,store.assets(s.assetsProject||pid)))if(c.reviewComplete)done('claim',c.id,c.id==='paper'?'全篇主张的证据关联':c.id+' · 证据关联',c);
 const resolved=new Map();for(const i of s.impacts||[]){if(i.status!=='resolved')continue;const k=JSON.stringify(i.target);if(!resolved.has(k))resolved.set(k,[]);resolved.get(k).push(i)}
 for(const [id,items]of resolved)done('impact',id,items.at(-1).title,{count:items.length,note:items.at(-1).note,history:items});
 return {projectId:pid,revision:r.revision,items:rows,completed};
}
function preview(store,a){if(!['positive','needs_changes','defer','reject','reactivate'].includes(a.action))fail('请选择处理操作');if(!Array.isArray(a.items)||a.items.length<1||a.items.length>100||new Set(a.items.map(i=>i.key)).size!==a.items.length)fail('请选择1—100条不重复事项');
 const view=list(store,a.projectId);if(view.revision!==a.baseRevision)fail('项目已有新版本，请更新待确认列表',409);
 const selected=a.items.map(v=>{const row=view.items.find(r=>r.key===v.key);if(!row||row.fingerprint!==v.fingerprint)fail('事项已有变化，请更新列表',409);return row});
 if(new Set(selected.map(r=>r.batchType)).size!==1)fail('批量处理只能选择同类型、相同处理结果的事项');
 if(a.action==='positive'&&selected.some(r=>!r.ready))fail('所选内容尚不能确认：请先处理批注，或更新已变化的证据定位');
 if(a.action==='positive'&&selected.some(r=>r.hidden))fail('请先从稍后列表重新启用事项');
 const note=typeof a.note==='string'?a.note.trim():'';if(note.length>3000)fail('说明最多3000字');if(a.action==='needs_changes'&&!note)fail('请填写需要修改的内容');
 const defaultNotes={positive:'用户已查看并确认',defer:'暂缓，相关内容变化后重新提醒',reject:'用户明确选择不采用或已不适用',reactivate:'用户重新启用此事项'};
 const effects={needs_changes:'留下修改要求，保留待办，不标为完成',defer:'移入稍后，不进入接续；相关内容变化时重新提醒',reactivate:'重新放回待确认与接续'};
 const rejection=r=>r.type==='decision'?'不采用这个候选决定，原决定保持有效':r.type==='impact'?'本组标为已不适用，退出接续':r.type==='comment'?'批注标为已不适用并结束，保留原文和处理记录':r.type==='claim'?'记录关联不适用的修改要求，保留关联供重新处理':'记录不接受并要求继续修改，不恢复或覆盖正文';
 const operations=selected.map(r=>({key:r.key,title:r.title,positive:r.positive,effect:a.action==='positive'?r.effect:a.action==='reject'?rejection(r):effects[a.action]}));
 const token=hash({projectId:a.projectId,revision:view.revision,items:a.items,action:a.action,note});return {count:selected.length,operations,note:note||defaultNotes[a.action],token,selected,revision:view.revision};
}
function apply(store,a){return store.mutate(a.projectId,a.baseRevision,a.requestId,{tool:'approval-inbox',...a},s=>{const p=preview(store,a);if(a.previewToken!==p.token)fail('请先查看本次处理数量与结果，再确认提交');const source=relations.sourceFor(store,s),time=new Date().toISOString();s.approvalRules||={};s.approvalHistory||=[];
 for(const r of p.selected){const note=p.note,action=a.action;let policyAction=action;
 if(action==='reactivate'){delete s.approvalRules[r.key];if(r.type==='impact'&&s.impactTriage?.[r.id]?.action==='sleep')delete s.impactTriage[r.id];continue}
 if(r.type==='impact'){
 const choice=action==='positive'?(r.batchType==='impact:change'?'needs_changes':'resolved'):action==='reject'?'irrelevant':action==='defer'?'sleep':'needs_changes';
 const suggestionNote=action==='positive'&&choice==='needs_changes'?r.detail.suggestion.reason:note;
 impacts.apply(store,s,{projectId:a.projectId,items:[{id:r.id,fingerprint:r.impactFingerprint,action:choice,note:suggestionNote}]});
 if(choice==='needs_changes')policyAction='needs_changes';
 }else if(action==='positive'){
 if(r.type==='decision')relations.perform(s,{action:'adopt',id:r.id},{source,assets:[],actor:'用户'});
 if(r.type==='comment'){s.overrides[r.id]={...s.overrides[r.id],status:'done'};}
 if(r.type==='discussion'){s.discussionReviews||=[];s.discussionReviews.push({discussionId:r.id,action:'accepted',note,time,revision:a.baseRevision+1,actor:'用户'});}
 if(r.type==='claim'){const c=s.claimLinks[r.id];claims.update(s,{...c,reason:note,reviewed:true,reviewNote:note},source,'用户');}
 }else if(action==='needs_changes'||action==='reject'){
 if(r.type==='comment'){const c=r.detail.comment;s.overrides[r.id]={...s.overrides[r.id],status:action==='reject'?'done':'todo',replies:[...(c.replies||[]),{text:note,author:'用户',time}]};}
 if(r.type==='discussion'){s.discussionReviews||=[];s.discussionReviews.push({discussionId:r.id,action:'needs_changes',note,time,revision:a.baseRevision+1,actor:'用户'});policyAction='needs_changes';}
 if(r.type==='claim')policyAction='needs_changes';
 }
 // The fingerprint is refreshed below after all effects so new feedback remains visible.
 s.approvalRules[r.key]={fingerprint:r.fingerprint,action:policyAction,note:action==='positive'&&r.batchType==='impact:change'?r.detail.suggestion.reason:note,time,actor:'用户'};
 }
 // Comment and discussion feedback changes their content; bind the policy to the resulting content.
 for(const row of p.selected){const rule=s.approvalRules[row.key];if(!rule)continue;if(row.type==='comment'){const c=[...source.comments,...s.comments].find(c=>c.id===row.id);rule.fingerprint=hash({comment:{...c,...s.overrides[row.id]},currentText:row.detail.currentText})}if(row.type==='discussion')rule.fingerprint=hash({discussion:row.detail.discussion,review:s.discussionReviews.filter(v=>v.discussionId===row.id).at(-1)});}
 s.approvalHistory.push({time,actor:'用户',action:a.action,note:p.note,items:p.operations,revision:a.baseRevision+1});s.events.unshift({time,text:'用户处理 '+p.count+' 项待确认事项：'+({positive:'确认',needs_changes:'需要修改',defer:'稍后处理',reject:'不采用或不适用',reactivate:'重新启用'}[a.action])});
 });}
module.exports={list,preview,apply};
