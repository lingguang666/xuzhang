'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const feed = require('./comment-feed');
const anchors = require('./comment-anchors');
const {sourceFor} = require('./relations');

const templates=require('./template-skill-catalog');
const skills=templates.names;
const fail = (message, status = 409) => { throw Object.assign(Error(message), {status}); };
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const live = (state, source) => feed.collect(state, source).filter(c => !c.deleted && c.status !== 'deleted');
const open = comment => comment.status !== 'done';
const blankBook = () => ({request: null, versions: []});
const latest = book => book.versions.at(-1)?.rules || [];

// Scan the author's own instruction clauses, never the quoted manuscript.
const recordAction = /^(?:记录一下|记录下来|记下来|记一下|记录为案例|记为案例|记录)(?:这个问题|这个错误|这条批注|这类错误|作为案例)?(?:吧|哦)?$/u;
const recordSubject = /^(?:(?:请|麻烦)(?:你)?|帮我)*(?:把(?:这个|这条|这类|上述)(?:问题|错误|批注|案例|写法)?|这里|此处|这条|这一条|这个问题|这个地方|这类错误)?(?:需要|要|请)?/u;
function recordIntent(text) {
  let answer;
  for (const part of String(text || '').normalize('NFKC').split(/[,。.!！?？;:\n，；：]/u)) {
    const clause=part.trim().replace(/^[（(]|[）)]$/gu,'').replace(recordSubject,'');
    if(recordAction.test(clause)) answer=true;
    else if(/^(?:不需要|不要|不用)(?:再)?(?:记录|记下)(?:这一条|这条|了)?$/u.test(clause)) answer=false;
  }
  return answer;
}
function explicitlyMarked(c) {
  if(typeof c.learningMarked==="boolean")return c.learningMarked;
  let answer=recordIntent(c.feedback ?? c.text);
  for (const reply of c.replies || []) {
    if (/^(?:Codex|AI|GPT|系统)(?:$|[：:])/iu.test(reply.author||reply.actor||'') || /^(?:Codex|AI|GPT|系统)[：:]/iu.test(reply.text||'')) continue;
    answer=recordIntent(reply.text) ?? answer;
  }
  return Boolean(c.recordedInChat) || answer===true;
}
function caseReady(c) {
  if(c.explicitOnly||typeof c.learningMarked==='boolean')return explicitlyMarked(c);
  return explicitlyMarked(c) || c.status === 'done' || c.wasReviewed
    || (c.result && !c.result.approximate && typeof c.quote === 'string' && c.quote !== '' && c.quote !== c.result.text);
}
function lessonContent(c) {
  return [c.quote,c.feedback,c.replies,c.recordedInChat?.text||'',c.result?.text??null,!!c.result?.approximate,c.accepted?.by??'',c.accepted?.text??null];
}
function init(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS skill_learning_cases (
    project_id TEXT NOT NULL, comment_id TEXT NOT NULL, changed_revision INTEGER NOT NULL,
    used_revision INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL, PRIMARY KEY(project_id,comment_id));
    CREATE TABLE IF NOT EXISTS skill_learning_evidence (project_id TEXT NOT NULL, round INTEGER NOT NULL,
      comment_id TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(project_id,round,comment_id));
    CREATE TABLE IF NOT EXISTS skill_learning_projects (project_id TEXT PRIMARY KEY, body TEXT NOT NULL);`);
}

function context(field, start, end, approximate = false) {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > field.length) return null;
  return {text: field.slice(start, end), before: field.slice(Math.max(0, start - 60), start),
    after: field.slice(end, end + 60), start, end, approximate};
}

// Work from the saved selection on the same surface as the annotation reader.
function locate(state, source, oldState, oldSource) {
  let hosts, paragraphs, oldParagraphs;
  const paragraphsOf = (s, src) => new Map(require('./draft-edit').currentParagraphs({paragraphs: src.paragraphs || []}, s).map(p => [p.id, p.text]));
  return (c, removed) => {
    const t = c.workflowTarget || {}, location = t.location;
    let result = null;
    if (c.segments?.length) {
      paragraphs ??= paragraphsOf(state, source);
      const pieces = c.segments.map((seg, i) => {
        const text = paragraphs.get(seg.block);
        if (typeof text !== 'string') return null;
        let range = anchors.paragraphTrace(c, i, text) || seg;
        if (removed && oldState) {
          oldParagraphs ??= paragraphsOf(oldState, oldSource);
          const old = oldParagraphs.get(seg.block);
          if (typeof old === 'string' && old !== text && seg.end <= old.length)
            range = anchors.mapSelection(old, text, seg.start, seg.end, seg.originalQuote);
        }
        return context(text, range.start, range.end, !!range.approximate);
      });
      if (pieces.every(Boolean)) result = {text: pieces.map(p => p.text).join('\n'), before: pieces[0].before,
        after: pieces.at(-1).after, approximate: pieces.some(p => p.approximate)};
    } else if (c.workflowNode) {
      if (!location || ['presentation', 'manuscript-heading'].includes(location.kind)) {
        hosts ??= anchors.manuscriptHosts(state);
        const hit = anchors.resolve(c, hosts);
        if (hit) result = context(hit.host.text, hit.start, hit.end, !!(hit.approximate || hit.relocated));
      }
      if (!result && c.quote) {
        const text = feed.fieldText(state, c, location);
        if (typeof t.previewSnapshot === 'string' && Number.isInteger(t.start) && Number.isInteger(t.end)
            && t.previewSnapshot.slice(t.start, t.end) === c.quote && (text || t.previewSnapshot === text)) {
          const range = anchors.mapSelection(t.previewSnapshot, text, t.start, t.end);
          result = context(text, range.start, range.end, !!range.approximate);
        } else {
          const at = text.indexOf(c.quote);
          if (at >= 0 && at === text.lastIndexOf(c.quote)) result = context(text, at, at + c.quote.length);
        }
      }
    }
    return result;
  };
}

// Called inside the same database transaction as the manuscript save. Keep the
// ledger outside browser state so an old page cannot replace it on autosave.
function capture(db, id, before, after, oldSource, source, revision, seed, origin) {
  const prior = new Map((seed ? [] : live(before || {}, oldSource)).map(c => [c.id, c]));
  const next = new Map((seed || live(after, source)).map(c => [c.id, c]));
  if (!prior.size && !next.size) return;
  const lookup = db.prepare('SELECT * FROM skill_learning_cases WHERE project_id=? AND comment_id=?');
  const save = db.prepare(`INSERT INTO skill_learning_cases(project_id,comment_id,changed_revision,used_revision,body) VALUES(?,?,?,?,?)
    ON CONFLICT(project_id,comment_id) DO UPDATE SET changed_revision=excluded.changed_revision,used_revision=excluded.used_revision,body=excluded.body`);
  const readAnchor = locate(after, source, before, oldSource);
  for (const commentId of new Set([...prior.keys(), ...next.keys()])) {
    const old = prior.get(commentId), current = next.get(commentId), c = current || old;
    const row = lookup.get(id,commentId), prev = row && JSON.parse(row.body);
    if (seed && row) continue;
    if (!row && !explicitlyMarked(c) && ((!before && current && !open(current)) ||
        (old && !open(old) && (!current || !open(current)) && old.text === c.text))) continue;
    const filed = row && row.used_revision >= row.changed_revision;
    const target = c.workflowTarget || {};
    const chapter = after.blueprint?.nodes?.find(n => n.id === c.workflowNode || n.comments?.includes(c.id));
    const location = {nodeId:c.workflowNode || chapter?.id || '', chapter:chapter?.part || chapter?.title || '',
      sectionId:target.sectionId || '', field:target.location || c.workflowField || null,
      paragraphs:(c.segments || []).map(seg => ({id:seg.block, start:seg.start, end:seg.end})),
      start:target.start ?? null, end:target.end ?? null, label:target.label || ''};
    const removed = !current || !!c.deletedAt || c.deleted || c.status==='deleted';
    let actual=null;
    try { actual=readAnchor(removed ? {...c,deletedAt:null,deleted:false,status:old?.status==='done'?'done':'todo'} : c,removed); }
    catch { /* Old and custom template fields can have no current text location. Preserve the original evidence. */ }
    const data = {id:commentId,
      ...((prev?.explicitOnly||(!row&&!seed&&!old&&templates.forState(after).family==='paper'))?{explicitOnly:true}:{}),
      ...(typeof c.learningMarked==='boolean'?{learningMarked:c.learningMarked}:{}),
      templateFamily:prev?.templateFamily||templates.forState(old&&before?before:after).family, author:c.author || '', originalLocation:prev?.originalLocation || location, location,
      quote:c.quote || '', feedback:c.text || '', replies:(c.replies || []).map(r => ({author:r.author || r.actor || '',text:r.text || r.body || ''})),
      result:actual || (current ? null : prev?.result) || null, status:removed ? 'removed' : c.status || 'todo', firstRevision:prev?.firstRevision || revision,
      ...(removed && (old?.status==='done' || c.status==='done' || prev?.wasReviewed) ? {wasReviewed:true}:{}),
      ...(prev?.recordedInChat ? {recordedInChat:prev.recordedInChat}:{})};
    if(data.templateFamily==='paper'&&!seed){
      // A browser can mark and delete before the debounced save runs.
      const mark=after.overrides?.[commentId]?.learningMarked;
      if(typeof mark==='boolean')data.learningMarked=mark;
      if(prev?.quote)data.quote=prev.quote;
      if(prev?.aiEdit)data.aiEdit=prev.aiEdit;
      if(origin==='mcp'&&old&&actual&&actual.text!==(prev?.result?.text??old.quote)&&data.quote){
        data.aiEdit={revision,text:actual.text,approximate:!!actual.approximate};
      }
      if(removed&&old&&(origin==='edit'||origin==='mcp')){
        // Deletion is the author's decision. Anchor accuracy describes the evidence only.
        const exact=!!actual&&!actual.approximate&&!!data.quote;
        data.accepted={revision,aiRevision:data.aiEdit?.revision||null,text:exact?actual.text:null,by:'user-deletion'};
        if(!exact)data.needsVerification=true;
      }
    }
    if (JSON.stringify(data) === row?.body) continue;
    // Closing a card or shifting its offsets does not submit the same lesson twice.
    const alreadyLearned = filed && JSON.stringify(lessonContent(prev))===JSON.stringify(lessonContent(data));
    save.run(id,commentId,revision,alreadyLearned ? revision : row?.used_revision||0,JSON.stringify(data));
  }
}

function bookOf(db, id) {
  const row = db.prepare('SELECT body FROM skill_learning_projects WHERE project_id=?').get(id);
  return row ? JSON.parse(row.body) : blankBook();
}
function keep(db, id, book) {
  db.prepare('INSERT INTO skill_learning_projects VALUES(?,?) ON CONFLICT(project_id) DO UPDATE SET body=excluded.body').run(id, JSON.stringify(book));
}
function ledgerRows(db, id, all=false) {
  const where=all?'':' AND used_revision<changed_revision';
  const rows=db.prepare('SELECT comment_id,changed_revision,used_revision,body FROM skill_learning_cases WHERE project_id=?'+where+' ORDER BY comment_id').all(id);
  return rows.map(row=>{
    const data=JSON.parse(row.body);
    return {id:row.comment_id,revision:row.changed_revision,used:row.used_revision,data,marked:explicitlyMarked(data),signature:hash([row.changed_revision,row.body])};
  }).filter(row=>all||caseReady(row.data)).sort((a,b)=>Number(b.marked)-Number(a.marked)||a.id.localeCompare(b.id));
}
function project(store,id) {
  const snap=store.get(id);
  if (!snap) fail('项目不存在',404);
  return snap;
}
function selection(rows, request) {
  if (!request) return null;
  const byId=new Map(rows.map(r=>[r.id,r]));
  const selected=request.inputs.map(([id,signature])=>byId.get(id)?.signature===signature?byId.get(id):null);
  return selected.every(Boolean)?selected:null;
}
function status(store, id) {
  const snap=project(store,id), book=bookOf(store.db,id), rows=ledgerRows(store.db,id);
  const selected=selection(rows,book.request);
  return {projectId:id,phase:book.request?(selected?'requested':'changed'):(rows.length?'ready':'idle'),
    batch:book.request?.batch || null,pendingCount:live(snap.state,sourceFor(store,snap.state)).filter(open).length,
    caseCount:rows.length,markedCount:rows.filter(r=>r.marked).length,version:book.versions.at(-1)?.version||0,
    round:book.versions.length,ruleCount:latest(book).length,revision:snap.revision};
}
function transaction(store, id, work) {
  store.db.exec('BEGIN IMMEDIATE');
  try {
    if (store.redirect?.(id)) fail('项目已迁移，请连接当前项目');
    const result = work();
    store.db.exec('COMMIT');
    return result;
  } catch (e) { store.db.exec('ROLLBACK'); throw e; }
}
// Existing projects can already contain marked or completed notes from before
// this feature. Import only when the user records a note or requests an upgrade.
function seedCases(store,id,snap,commentId) {
  const state=snap.state, source=sourceFor(store,state), notes=new Map();
  for(const raw of [...source.comments||[],...state.comments||[],...state.reviewOpinions||[]]){
    const c={...raw,...state.overrides?.[raw.id]};
    if(commentId ? c.id===commentId : explicitlyMarked(c) || (!c.deletedAt && !c.deleted && ['done','review'].includes(c.status)))notes.set(c.id,c);
  }
  if(notes.size)capture(store.db,id,state,state,source,source,snap.revision,[...notes.values()]);
}
function record(store,id,{commentId,text='',nodeId='',requestId}) {
  if(typeof text!=='string' || text.length>6000 || !commentId&&!text.trim())fail('请提供批注编号或要记录的原话',400);
  if(typeof requestId!=='string'||requestId.length<8||requestId.length>120)fail('请提供本次记录的稳定请求编号',400);
  text=text.trim();
  return transaction(store,id,()=>{
    const receipt='skill-record:'+id+':'+requestId, digest=hash([commentId||'',text,nodeId]);
    const previous=store.db.prepare('SELECT digest,result FROM requests WHERE id=?').get(receipt);
    if(previous){
      if(previous.digest!==digest)fail('本次记录编号已用于其他内容');
      return JSON.parse(previous.result);
    }
    const snap=project(store,id);
    const node=nodeId&&snap.state.blueprint.nodes.find(n=>n.id===nodeId);
    if(nodeId&&!node)fail('章节不存在',400);
    const key=commentId||'chat-'+hash([id,requestId]).slice(0,24);
    if(commentId)seedCases(store,id,snap,commentId);
    const row=store.db.prepare('SELECT body FROM skill_learning_cases WHERE project_id=? AND comment_id=?').get(id,key);
    if(commentId&&!row)fail('此项目找不到该条批注',404);
    const place={nodeId,chapter:node?.part||node?.title||'',sectionId:'',paragraphs:[]};
    const data=row?JSON.parse(row.body):{id:key,templateFamily:templates.forState(snap.state).family,author:'作者',originalLocation:place,location:place,quote:'',feedback:text,replies:[],
      result:null,status:'note',firstRevision:snap.revision};
    if(!commentId && row && (data.feedback!==text || data.location.nodeId!==nodeId))fail('本次记录编号已用于其他内容');
    const note=text||data.recordedInChat?.text||data.feedback;
    if(data.learningMarked===false||!data.recordedInChat || data.recordedInChat.text!==note){
      data.recordedInChat={text:note};data.learningMarked=true;
      store.db.prepare(`INSERT INTO skill_learning_cases VALUES(?,?,?,0,?) ON CONFLICT(project_id,comment_id)
        DO UPDATE SET changed_revision=excluded.changed_revision,used_revision=0,body=excluded.body`).run(id,key,snap.revision,JSON.stringify(data));
    }
    const result={projectId:id,caseId:key,marked:true,revision:snap.revision};
    store.db.prepare('INSERT INTO requests VALUES(?,?,?)').run(receipt,digest,JSON.stringify(result));
    return result;
  });
}
function cases(store, id, {batch,offset=0,limit=10,history=false,round}={}) {
  const s=status(store,id);
  if (!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>30)fail('批注分页无效',400);
  if (round!==undefined) {
    if(!Number.isSafeInteger(round)||round<1)fail('批注轮次无效',400);
    const saved=store.db.prepare('SELECT body,revision FROM skill_learning_evidence WHERE project_id=? AND round=? ORDER BY comment_id LIMIT ? OFFSET ?').all(id,round,limit+1,offset);
    return {...s,round,items:saved.slice(0,limit).map(r=>{const data=JSON.parse(r.body);return {...data,marked:explicitlyMarked(data),revision:r.revision,learned:true};}),nextOffset:saved.length>limit?offset+limit:null};
  }
  let rows=ledgerRows(store.db,id,history);
  if(batch){
    if(batch!==s.batch || s.phase!=='requested' || history)fail('本轮案例已更新，请按原升级请求重新开始并读取最新案例');
    rows=selection(rows,bookOf(store.db,id).request);
  }
  return {...s,items:rows.slice(offset,offset+limit).map(r=>({...r.data,marked:r.marked,revision:r.revision,learned:r.used>=r.revision})),
    nextOffset:offset+limit<rows.length?offset+limit:null};
}
function activeRules(store, id, skill, nodeId) {
  const row=store.db.prepare("SELECT json_extract(body,'$.versions[#-1].rules') AS rules FROM skill_learning_projects WHERE project_id=?").get(id);
  const rules=row?.rules ? JSON.parse(row.rules):[];
  return rules.filter(r=>(!skill||r.skill===skill)&&(!nodeId||!r.nodeId||r.nodeId===nodeId));
}
function skillText(store, id, skill, nodeId) {
  if (!Object.hasOwn(skills,skill)) fail('未知写作技能',400);
  const base = skill==='project' ? '# 项目工作方法' : fs.readFileSync(templates.factory(skill),'utf8').trimEnd();
  const rules = activeRules(store,id,skill,nodeId);
  return {skill,base, rules, markdown:base+(rules.length?'\n\n## 本项目从批注中采用的写法\n\n'+rules.map(r=>'- '+(r.nodeId?'['+r.nodeId+'] ':'')+r.text).join('\n'):'')};
}
// Learning versions are independent of manuscript revisions. Include their contents
// in the final handoff check when a legacy project moves to its own database.
function migrationFingerprint(db,id) {
  const h=crypto.createHash('sha256');
  for(const row of db.prepare('SELECT comment_id,changed_revision,used_revision,body FROM skill_learning_cases WHERE project_id=? ORDER BY comment_id').iterate(id))
    h.update(JSON.stringify(row));
  h.update(db.prepare('SELECT body FROM skill_learning_projects WHERE project_id=?').get(id)?.body||'');
  return h.digest('hex');
}
function history(store,id) {
  const book=bookOf(store.db,id);
  return {versions:book.versions.map(({round,version,at,changed,caseCount,restoredFrom})=>({round,version,at,changed,caseCount,restoredFrom})),
    rules:latest(book), skills};
}
function restore(store,id,expected,version) {
  return transaction(store,id,()=>{
    const s=status(store,id),book=bookOf(store.db,id);
    if(expected!==s.version || !Number.isSafeInteger(version) || version<0 || version>=expected) fail('请选择当前版本之前的有效技能版本');
    const source=book.versions.find(v=>v.version===version);
    if(version && !source)fail('历史技能版本不存在');
    book.versions.push({round:book.versions.length+1,version:expected+1,at:new Date().toISOString(),restoredFrom:version,
      changed:true,caseCount:0,rules:structuredClone(source?.rules||[])});
    book.request=null;
    keep(store.db,id,book);
    return status(store,id);
  });
}
const instruction='按用户主动提出的升级请求，优先阅读标记为“明确记录”的意见，逐页读取指定 batch 的案例，核对原句、意见和实际改稿。对话单独记录的意见属于作者要求。适用于任意模板的工作方法用 project，写作专用改进可选择相应的写作技能。对照该技能及已采用的规则。区分作者明确要求与 AI 推断，写出下一次可执行且有适用范围的写法。单次数值修正、撤回的意见、定位不确定的替换不得概括成通则。已有写法足够时保留案例。每条新增或修订规则提交真实的 sourceIds，修改已有规则时附 ruleId。没有新规则可提交空 changes。';
function inputs(store,id,caseIds) {
  return transaction(store,id,()=>{
    const snap=project(store,id);seedCases(store,id,snap);
    const rows=ledgerRows(store.db,id,!!caseIds?.length).filter(r=>!(r.data.explicitOnly||typeof r.data.learningMarked==='boolean')||r.marked);
    if(!caseIds?.length)return rows;
    const index=new Map(rows.map(r=>[r.id,r]));
    return [...new Set(caseIds)].map(k=>{if(!index.has(k))fail('找不到选定批注 '+k);return index.get(k);});
  });
}
function consumed(store,id,fingerprints) {
  return transaction(store,id,()=>{
    const rows=new Map(ledgerRows(store.db,id,true).map(r=>[r.id,r.signature]));
    const set=store.db.prepare("UPDATE skill_learning_cases SET used_revision=changed_revision WHERE project_id=? AND comment_id=?");
    for(const [k,sig] of fingerprints)if(rows.get(k)===sig)set.run(id,k);
  });
}
module.exports={inputs,consumed,init,capture,status,record,cases,skills,skillText,activeRules,history,restore,migrationFingerprint,instruction};
