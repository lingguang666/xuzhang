function templateFeaturesOpen() {
  const modal = $('#modal'), current = TemplateFeatures.current(state), catalog = TemplateFeatures.matrix();
  const groups = new Map();
  for (const row of current.features) {
    if (!groups.has(row.group)) groups.set(row.group, []);
    groups.get(row.group).push(row);
  }
  const list = [...groups].map(([group, rows]) =>
    `<details class="tf-group"${group === '文字审阅' ? ' open' : ''}><summary>${esc(group)} · ${rows.length} 项</summary><dl>${rows.map(row =>
      `<dt>${esc(row.name)}</dt><dd>${esc(row.location)}</dd>`).join('')}</dl></details>`).join('');
  const columns = Object.entries(catalog.families);
  const groupedTemplates = columns.map(([id,label]) => {
    const names = catalog.templates.filter(t=>t.family===id).map(t=>t.name);
    return names.length>1 ? `“${label}”列含${names.join('、')}。` : '';
  }).join('');
  const matrix = `<div class="tf-table"><table><thead><tr><th scope="col">功能</th>${columns.map(([,name]) =>
    `<th scope="col">${esc(name)}</th>`).join('')}</tr></thead><tbody>${catalog.features.map(row =>
      `<tr><th scope="row">${esc(row.name)}</th>${columns.map(([id])=>`<td>${row.supported.includes(id)?'可用':row.extend.includes(id)?'可扩展':'—'}</td>`).join('')}</tr>`
    ).join('')}</tbody></table></div>`;
  modal.innerHTML = `<h2>模板功能</h2><p>${esc(TemplateFeatures.policy)}</p>
    <h3>${esc(current.label)} · ${current.count} 项</h3>${list}
    <details class="tf-group"><summary>全部 ${catalog.templateCount} 个模板的功能对照</summary>
    <p>按用户可完成的操作归为 ${catalog.featureCount} 项。${esc(groupedTemplates)}“可扩展”表示建议的后续功能。</p>${matrix}</details>
    ${btn('批注学习记录','learning-open')} ${btn('关闭','close')}`;
  if (!modal.open) modal.showModal();
}
document.addEventListener('click', event => {
  if (event.target.closest('[data-action="template-features"]')) templateFeaturesOpen();
});
