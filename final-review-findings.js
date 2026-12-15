const FinalReviewFindings = (() => {
 const server = typeof module !== 'undefined' && module.exports;
 const full = () => server ? require('./full-manuscript') : FullManuscript;
 const preview = () => server ? require('./manuscript-preview') : ManuscriptPreview;
 const versions = () => server ? require('./results-workspace') : ResultsWorkspace;
 const key = (nodeId, sectionId) => JSON.stringify([nodeId, sectionId]);
 function sections(state, chapters = full().entries(state)) {
  return chapters.flatMap(chapter => chapter.rows.map(row => ({
   nodeId: row.nodeId, sectionId: row.sectionId, title: chapter.title,
   sourceVersion: versions().token(row.text), visible: preview().visibleText(row.text)
  })));
 }
 function active(state, rows) {
  const items = state.finalReviewFindings?.items;
  if (!Array.isArray(items) || !items.length) return [];
  const byKey = new Map((rows || sections(state)).map(row => [key(row.nodeId,row.sectionId), row]));
  return items.filter(item => {
   const row = byKey.get(key(item.nodeId,item.sectionId));
   return row && item.sourceVersion === row.sourceVersion &&
    row.visible.slice(item.start,item.end) === item.quote;
  });
 }
 return {active,sections,key};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = FinalReviewFindings;
