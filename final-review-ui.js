// Review results belong to the currently displayed manuscript. Native highlight
// ranges leave annotations, manual colours, selection offsets and Word export intact.
let finalReviewSession = null;
let finalReviewObserver = null;
let finalReviewFrame = 0;
let finalReviewRanges = new Map();

function finalReviewSnapshot() {
  const chapters = FullManuscript.entries(state);
  return {
    project: currentId(),
    semanticVersion: JSON.stringify([state.finalReviewFindings?.items,state.terminology,FullManuscript.title(state),chapters.map(c=>[c.title,c.rows.map(r=>r.title)])]),
    rows: chapters.flatMap(c => c.rows.map(row => ({...row, chapterTitle:c.part || c.title}))),
    bibliography: FullManuscript.references(state)
  };
}

function finalReviewSame(a, b) {
  return a.project === b.project && a.bibliography === b.bibliography && a.semanticVersion === b.semanticVersion &&
    a.rows.length === b.rows.length && a.rows.every((row, i) => {
      const next = b.rows[i];
      return row.nodeId === next.nodeId && row.sectionId === next.sectionId && row.text === next.text;
    });
}

function finalReviewKey(item) {
  return JSON.stringify([item.nodeId, item.sectionId || '', item.field, item.start, item.end, item.kind, item.quote, item.message]);
}

function finalReviewCollect(snapshot) {
  const items = [...FinalReview.scan(snapshot.rows, snapshot.bibliography), ...FinalReviewFindings.active(state)];
  if(PaperPresets.workspaceFamily(state)==='paper')items.push(...FinalReview.issues(snapshot.rows,state));
  if(state.terminology?.groups?.length)items.push(...Terminology.findings(Terminology.blocks(state),state.terminology));
  const unique = new Map();
  for (const item of items) {
    const key = finalReviewKey(item);
    if (!unique.has(key)) unique.set(key, item);
  }
  return [...unique.values()];
}

function finalReviewExportNotice() {
  const snapshot = finalReviewSnapshot();
  const remaining = finalReviewCollect(snapshot).filter(item => item.kind === 'internal').length;
  return remaining ? '正文中还有 ' + remaining + ' 处疑似作者待办。导出的 Word 会包含这些原句。' : '';
}

function finalReviewClearHighlights() {
  window.CSS?.highlights?.delete('fr-author-notes');
  window.CSS?.highlights?.delete('fr-current');
  finalReviewRanges.clear();
}

function finalReviewPaint() {
  finalReviewClearHighlights();
  if (!finalReviewSession || !document.querySelector('.fm-paper')) return;
  const hosts = new Map();
  for (const el of document.querySelectorAll('.fm-paper [data-manuscript-preview]')) {
    hosts.set(JSON.stringify([el.dataset.manuscriptNode, el.dataset.resultsSection || '']), el);
  }
  hosts.set(JSON.stringify(['@references','']), document.querySelector('[data-fm-references]'));
  const blue = [];
  finalReviewSession.items.forEach((item, i) => {
    const draftHost=hosts.get(JSON.stringify([item.nodeId, item.sectionId || '']));
    const host = item.field==='title'?document.querySelector('.fm-paper > h1'):item.field==='chapter'?
      document.getElementById('fm-'+item.nodeId)?.querySelector('h2'):item.field==='section'?
      draftHost?.closest('.fm-section')?.querySelector('h3'):draftHost;
    if (!host || !item.quote || host.textContent.slice(item.start, item.end) !== item.quote) return;
    const range = pnRange(host, item.start, item.end);
    if (!range) return;
    finalReviewRanges.set(i, range);
    if (item.kind === 'internal') blue.push(range);
  });
  if (!window.CSS?.highlights || !window.Highlight) return;
  if (blue.length) CSS.highlights.set('fr-author-notes', new Highlight(...blue));
  const current = finalReviewRanges.get(finalReviewSession.selected);
  if (current) CSS.highlights.set('fr-current', new Highlight(current));
}

function finalReviewSchedule() {
  cancelAnimationFrame(finalReviewFrame);
  finalReviewFrame = requestAnimationFrame(finalReviewPaint);
}

function finalReviewReport(root=document.getElementById('fr-review')) {
  if (!root) return;
  const session = finalReviewSession;
  const body = root.querySelector('.fr-results');
  root.hidden = !session || session.snapshot.project!==currentId() || !session.items.length;
  body.replaceChildren();
  if(root.hidden)return;
  root.querySelector('summary').textContent='全文检查结果（'+session.items.length+'）';
  if(!root.open)return;
  const list = document.createElement('ol');
  const titles = new Map(session.snapshot.rows.map(row => [JSON.stringify([row.nodeId,row.sectionId||'']),
    [row.chapterTitle,row.sectionId].filter(Boolean).join(' · ')]));
  session.items.forEach((item, i) => {
    const row = document.createElement('li');
    const location = item.title || (item.nodeId === '@references' ? '参考文献' :
      titles.get(JSON.stringify([item.nodeId,item.sectionId||''])) || item.nodeId);
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.frIndex = String(i);
    button.textContent = location + ' · ' + item.quote;
    if (item.kind === 'internal') button.className = 'fr-author-link';
    const reason = document.createElement('span');
    reason.textContent = item.message;
    row.append(button, reason); list.append(row);
  });
  body.append(list);
}

function finalReviewRail(box){
  if(!fmActive()||Presentation.active(state))return;
  let details=document.getElementById('fr-review');
  if(!details){
    details=document.createElement('details');details.id='fr-review';
    details.innerHTML='<summary>全文检查结果</summary><div class="fr-results"></div>';
    details.open=finalReviewSession?.snapshot.project===currentId()&&!!finalReviewSession.expanded;
    details.addEventListener('toggle',()=>{
      if(!details.isConnected)return;
      if(finalReviewSession)finalReviewSession.expanded=details.open;
      finalReviewReport(details);
    });
  }
  box.append(details);
  finalReviewReport(details);
}

function finalReviewSync() {
  if(!fmActive()||Presentation.active(state)||!document.querySelector('.fm-paper'))return;
  const snapshot=finalReviewSnapshot();
  if(!finalReviewSession||!finalReviewSame(finalReviewSession.snapshot,snapshot)){
    const expanded=finalReviewSession?.snapshot.project===snapshot.project&&finalReviewSession.expanded;
    finalReviewSession={snapshot,items:finalReviewCollect(snapshot),selected:-1,expanded};
  }
  finalReviewReport();
  finalReviewSchedule();
}

function finalReviewMount() {
  finalReviewObserver?.disconnect(); cancelAnimationFrame(finalReviewFrame);
  finalReviewClearHighlights();
  const paper = document.querySelector('.fm-paper');
  if(!fmActive()||!paper||Presentation.active(state)){finalReviewSession=null;return;}
  finalReviewSync();
  finalReviewObserver = new MutationObserver(changes => {
    if (changes.some(({target}) => (target.nodeType === 1 ? target : target.parentElement)?.closest('[data-manuscript-preview], [data-fm-references]'))) finalReviewSchedule();
  });
  finalReviewObserver.observe(paper,{childList:true,subtree:true,characterData:true});
}

function finalReviewGoTo(index) {
  const selected=finalReviewSession?.items[index];
  if(!selected)return;
  const key=finalReviewKey(selected);
  finalReviewSync();
  index=finalReviewSession?.items.findIndex(item=>finalReviewKey(item)===key)??-1;
  if(index<0)return;
  finalReviewSession.selected = index;
  finalReviewPaint();
  const range = finalReviewRanges.get(index);
  if (!range) { toast('这一处预览已变化，请重新检查'); return; }
  // Scroll the exact word, including inside a long paragraph or scrollable table.
  const caret = range.cloneRange(); caret.collapse(true);
  const marker = document.createElement('span');
  marker.setAttribute('aria-hidden','true');
  caret.insertNode(marker);
  marker.scrollIntoView({block:'center',inline:'nearest'});
  marker.remove();
  if (!window.CSS?.highlights || !window.Highlight) {
    const selection = getSelection();
    selection.removeAllRanges(); selection.addRange(range);
  }
  finalReviewSchedule();
}

document.addEventListener('click', event => {
  const target = event.target.closest('#fr-review [data-fr-index]');
  if (target) finalReviewGoTo(Number(target.dataset.frIndex));
});
