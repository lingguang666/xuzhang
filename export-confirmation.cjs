'use strict';

function savedVersion(store, id, revision) {
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw Object.assign(Error('请提供已保存的项目版本'), {status: 400});
  }
  if (store.redirect?.(id)) throw Object.assign(Error('项目已迁移，请在新位置查看并确认版本'), {status: 409});
  const row = store.get(id);
  if (!row) throw Object.assign(Error('项目不存在'), {status: 404});
  if (row.revision !== revision) {
    throw Object.assign(Error('项目版本已变化，请读取最新版本后再导出'), {status: 409});
  }
  return row;
}

function exportSnapshot(store, id, revision, feature) {
  const row = savedVersion(store, id, revision);
  if (!require('./template-features').supports(row.state, feature)) {
    throw Object.assign(Error('该输出与当前工作视图不符，请在对应模板中导出'), {status: 409});
  }
  return row;
}

module.exports = {exportSnapshot, savedVersion};
