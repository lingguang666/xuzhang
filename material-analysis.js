// Adopted findings in general writing projects. Evidence stays in the material catalog.
const MaterialAnalysis = (() => {
  const materialRecords = typeof module !== 'undefined' && module.exports ? require('./material-records') : MaterialRecords;
  const presets = typeof module !== 'undefined' && module.exports ? require('./paper-presets') : PaperPresets;
  const primary = presets.generalWriting;
  const active = state => ['paper','general','presentation'].includes(presets.workspaceFamily(state));
  const entries = (state, nodeId) => state.paperWorkflow?.nodes?.[nodeId]?.materialAnalysis || [];
  const idPattern = /^[a-zA-Z0-9_-]{1,100}$/;
  const hasText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
  const version = item => (typeof module !== 'undefined' && module.exports ? require('./results-workspace') : ResultsWorkspace).token(JSON.stringify(item));

  function validate(item) {
    if (!item || typeof item.id !== 'string' || !idPattern.test(item.id) ||
        !hasText(item.finding, 1200) || !hasText(item.reason, 4000)) {
      throw Error('请填写分析编号、判断和简短理由');
    }
    if (!Array.isArray(item.evidence) || !item.evidence.length || item.evidence.length > 20) throw Error('请关联本次判断用到的资料');
    for (const ref of item.evidence) {
      if (!ref || !hasText(ref.materialId, 500) || !hasText(ref.observation, 2000) || !hasText(ref.version, 200) ||
          typeof ref.locator !== 'string' || ref.locator.length > 500) throw Error('资料关联需包含材料编号、版本和实际观察');
    }
  }
  function checkChapter(state, nodeId) {
    if (!active(state)) throw Error('资料分析适用于论文、通用文稿和 PPT');
    if (!state.blueprint.nodes.some(n => n.id === nodeId && !n.mergedInto)) throw Error('当前章节不存在');
  }
  function materialMap(state, assets) {
    return new Map(materialRecords.list(state, assets).map(r => [r.id, r]));
  }
  function sourceStatus(ref, materials) {
    const record = materials.get(ref.materialId);
    if (!record) return 'missing';
    return materialRecords.version(record) === ref.version ? 'current' : 'changed';
  }
  function read(state, assets, {nodeId, findingId, offset = 0, limit = 15}) {
    checkChapter(state, nodeId);
    const items = entries(state, nodeId);
    if (findingId) {
      const item = items.find(entry => entry.id === findingId);
      if (!item) throw Error('本章找不到这条分析');
      const materials = materialMap(state, assets);
      return {nodeId, item: {...item, evidence: item.evidence.map(ref => ({
        ...ref, title: materials.get(ref.materialId)?.title || ref.materialId, status: sourceStatus(ref, materials)
      }))}, expectedVersion: version(item)};
    }
    const page = items.slice(offset, offset + limit);
    return {nodeId, total: items.length, items: page.map(item => ({
      id: item.id, finding: item.finding.slice(0, 140), materialIds: [...new Set(item.evidence.map(ref => ref.materialId))]
    })), nextOffset: offset + page.length < items.length ? offset + page.length : null};
  }
  function save(state, assets, {nodeId, findingId, expectedVersion, finding, reasonText, evidence, remove = false}) {
    checkChapter(state, nodeId);
    const items = entries(state, nodeId), index = items.findIndex(x => x.id === findingId);
    if ((index < 0 ? '' : version(items[index])) !== expectedVersion) throw Error('这条分析已更新，请重读后合并');
    if (remove) {
      if (index < 0) throw Error('本章找不到要移除的分析');
      items.splice(index, 1);
      return;
    }
    const item = {id: findingId, finding, reason: reasonText, evidence};
    validate(item);
    const materials = materialMap(state, assets);
    for (const ref of evidence) {
      if (sourceStatus(ref, materials) !== 'current') throw Error('资料不存在或版本已变化，请核对资料：' + ref.materialId);
    }
    const workflow = state.paperWorkflow ||= {version: 1, active: 'argument', nodes: {}, history: []};
    const chapter = workflow.nodes[nodeId] ||= {};
    chapter.materialAnalysis = items;
    if (index < 0) items.push(item);
    else items[index] = item;
  }
  const sourceText = item => [item.finding, item.reason, ...item.evidence.map(ref =>
    [ref.materialId, ref.locator, ref.observation].filter(Boolean).join(' · ')
  )].join('\n');
  return {active, primary, entries, version, validate, read, save, sourceStatus, sourceText};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MaterialAnalysis;
