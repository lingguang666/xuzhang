function maLegacy(node) {
  const saved = state.paperWorkflow?.nodes?.[node.id] || {};
  const local = pw.explanationEdits?.[adKey()]?.doc;
  const text = saved.argumentDraft || node.logic || '';
  const localText = pw.argumentDrafts?.[node.id];
  return {原论证草稿: saved.explanationDraft, 原有文字: text || undefined,
    章节原有论证: node.logic && node.logic !== text ? node.logic : undefined,
    本机暂存的草稿: local, 本机暂存的文字: localText !== text ? localText : undefined};
}

function maLegacyBody(value) {
  if (typeof value === 'string') return `<p class="mat-legacy">${esc(value)}</p>`;
  const units = (value.units || []).map(unit =>
    `<section><h4>${esc(unit.title || '解释单元')}</h4><p class="mat-legacy">${esc(unit.explanation)}</p></section>`
  ).join('');
  return `<p class="mat-legacy">${esc(value.goal || '')}</p>${units}<details><summary>完整旧记录</summary><pre class="mat-legacy">${esc(JSON.stringify(value, null, 2))}</pre></details>`;
}

function maNoteTargets(node) {
  return [{label:'本章资料分析', key:'material-analysis', quote:''},
    ...MaterialAnalysis.entries(state, node.id).map(item => ({
      label:item.finding, key:'material-analysis:' + item.id, quote:item.finding,
      location:{kind:'material-analysis', findingId:item.id}
    }))];
}

function maResult(item, materials) {
  const ids = [...new Set(item.evidence.map(ref => ref.materialId))];
  const title = id => materials.get(id)?.title || id;
  const rows = item.evidence.map(ref => {
    const record = materials.get(ref.materialId);
    const status = matLoaded === currentId() ? MaterialAnalysis.sourceStatus(ref, materials) : '';
    const name = record ? btn(esc(title(ref.materialId)), 'ml-detail', `data-id="${esc(ref.materialId)}"`) : esc(title(ref.materialId));
    return `<li>${name} ${esc(ref.locator)}${status === 'changed' ? ' · 资料已更新' : status === 'missing' ? ' · 来源待定位' : ''}<p>${esc(ref.observation)}</p></li>`;
  }).join('');
  return `<section class="card ma-finding"><h3>${esc(item.finding)}</h3><p class="muted">${ids.map(id=>esc(title(id))).join('、')}</p>
    <details data-ma-open="finding-${esc(item.id)}"><summary>查看依据与理由</summary><ul>${rows}</ul><p><strong>判断理由</strong> ${esc(item.reason)}</p></details>
    ${btn('复制这条判断的讨论提示', 'ma-discuss', `data-finding="${esc(item.id)}"`)}</section>`;
}

function maRender(paper, embedded=false) {
  const node = bpNode(), key = adKey();
  if(!embedded)pwNoteButton();
  const previous = paper.querySelector('.ma-view');
  const selected = new Set(), opened = new Set();
  if (previous?.dataset.key === key) {
    previous.querySelectorAll('[data-ma-material]:checked').forEach(el => selected.add(el.value));
    previous.querySelectorAll('details[open]').forEach(el => opened.add(el.dataset.maOpen));
  }
  const all = matRows(), byId = new Map(all.map(r => [r.id, r]));
  const options = MaterialRecords.visible(all).filter(r => r.uses.some(u => u.nodeId === node.id));
  const entries = MaterialAnalysis.entries(state, node.id);
  const single = [], combined = [];
  for (const item of entries) {
    const group = new Set(item.evidence.map(ref => ref.materialId)).size > 1 ? combined : single;
    group.push(maResult(item, byId));
  }
  paper.innerHTML = `<section class="ma-view" data-key="${esc(key)}"><h2>资料分析</h2>
    <p>选一份资料讨论它能说明什么，也可以选几份一起比较。讨论后采用的判断会显示在这里。</p>
    ${options.length ? `<details data-ma-open="selection"><summary>选择本轮资料</summary><div class="ma-options">${options.map(r => `<label><input type="checkbox" data-ma-material value="${esc(r.id)}" ${selected.has(r.id)?'checked':''}> ${esc(r.title)}</label>`).join('')}</div></details>` : ''}
    ${btn('复制讨论提示', 'ma-discuss')}
    ${!entries.length ? '<p class="empty">本章还没有已采用的判断。</p>' : ''}
    ${single.length ? '<h3>单份资料的发现</h3>' + single.join('') : ''}
    ${combined.length ? '<h3>多份资料合起来的发现</h3>' + combined.join('') : ''}
    ${!embedded && Object.values(maLegacy(node)).some(Boolean) ? btn('查看原论证草稿','ma-legacy') : ''}
  </section>`;
  paper.querySelectorAll('[data-ma-open]').forEach(el => { el.open = opened.has(el.dataset.maOpen); });
}

function maPrompt(button) {
  const slideId=button.closest('.ps-card')?.dataset.psId;
  const node=(slideId && state.blueprint.nodes.find(n=>n.id===psDocument().slides.find(s=>s.id===slideId)?.nodeId))||bpNode(), project=currentId();
  const lead = `一起分析项目 ${project} 的「${node.part || node.title}」章节（${node.id}）。调用 read_chapter_workflow(trigger=discuss)。`;
  if (button.dataset.finding) {
    return lead + `接着讨论判断 ${button.dataset.finding}。用 read_material_analysis 读取这一条及其来源，先说清支撑它的观察和最值得重新核对的一步，听我的意见再修正。沿用这条判断的编号。`;
  }
  const ids = [...document.querySelectorAll('.ma-view [data-ma-material]:checked')].map(el => el.value);
  const sources = ids.length ? '本轮选用 ' + ids.join('、') + '。' : '先从本章挑一份值得讨论的资料；资料还没登记时，可以请我提供。';
  const opening = ids.length > 1
    ? '先对照这几份资料的具体位置，说说每份各自显示了什么，放在一起多看出了什么，或哪里有矛盾。问我一个会影响这次比较的问题。'
    : '先指出具体位置和观察，提出一种解释，问我一个会改变判断的问题。再一起看哪份资料有助于区分其他解释。';
  return lead + sources + opening + '听完我的补充再继续。把讨论中采用的判断、简短理由和来源写入资料分析。';
}

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button || !['ma-discuss','ma-legacy'].includes(button.dataset.action)) return;
  const modal = $('#modal');
  if (button.dataset.action === 'ma-legacy') {
    const legacy = maLegacy(bpNode());
    modal.innerHTML = '<h2>原论证草稿</h2>' + Object.entries(legacy).filter(([,val]) => val).map(([label,val]) =>
      (label === '原论证草稿' ? '' : `<h3>${esc(label)}</h3>`) + maLegacyBody(val)).join('') + btn('关闭','close');
    modal.showModal();
    return;
  }
  const prompt = maPrompt(button);
  try {
    await navigator.clipboard.writeText(prompt);
    toast('已复制，粘贴到 AI 对话开始讨论');
  } catch {
    modal.innerHTML = '<h2>复制到 AI 对话</h2><textarea readonly rows="6" aria-label="讨论提示">' + esc(prompt) + '</textarea>' + btn('关闭','close');
    modal.showModal();
    modal.querySelector('textarea').select();
  }
});
