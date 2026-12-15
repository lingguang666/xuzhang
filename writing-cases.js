'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const topics = ['reader', 'figures', 'reasoning', 'consistency', 'author-notes'];
const directory = path.join(__dirname, 'skills', 'argument-to-manuscript', 'references', 'mentor-cases');

function catalog(folder) {
  const cases = new Map();
  if (!fs.existsSync(folder)) return cases; // A share installation can start without private reference cases.
  for (const topic of topics) {
    const file = path.join(folder, topic + '.md');
    const markdown = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
    const markers = Array.from(markdown.matchAll(/^<!--\s*case:([\w-]+)\s*-->[ \t]*$/gm));
    if (!markers.length) throw Error('案例文件缺少条目：' + topic);
    markers.forEach((marker, index) => {
      const id = marker[1];
      const start = marker.index + marker[0].length;
      const text = markdown.slice(start, markers[index+1]?.index ?? markdown.length).trim();
      const titleLine = text.split('\n',1)[0].match(/^###\s+([\w-]+)\s+(.+)$/);
      if (titleLine?.[1] !== id || cases.has(id)) throw Error('案例标题或编号重复/不一致：' + id);
      const title = titleLine[2].trim();
      const version = crypto.createHash('sha256').update(topic+'\n'+text).digest('hex').slice(0,24);
      cases.set(id, {id,topic,title,text,version});
    });
  }
  return cases;
}

function read(request = {}, folder = directory) {
  const cases = catalog(folder);
  const ids = [...new Set(request.caseIds || [])];
  const detailed = ids.length > 0;
  if (request.topic && !topics.includes(request.topic)) throw Error('未知案例主题：' + request.topic);
  const selected = detailed ? ids.map(id => {
    const item = cases.get(id);
    if (!item) throw Error('找不到案例：' + id);
    if (request.topic && item.topic !== request.topic) throw Error('案例与指定主题不一致：' + id);
    return item;
  }) : [...cases.values()].filter(item => !request.topic || item.topic === request.topic);
  const offset = request.offset ?? 0;
  const limit = Math.min(request.limit ?? (detailed ? 3 : 12), detailed ? 3 : 30);
  if (!Number.isSafeInteger(offset) || offset<0 || !Number.isSafeInteger(limit) || limit<1) throw Error('案例分页参数无效');
  const items = selected.slice(offset,offset+limit).map(({id,topic,title,version,text}) => {
    const known = request.knownVersions?.[id];
    const indexVersion = 'i:'+version, contentVersion = 'c:'+version;
    if (detailed) return known === contentVersion ? {id,version:contentVersion,unchanged:true}
      : {id,topic,title,version:contentVersion,text};
    return known===indexVersion || known===contentVersion ? {id,indexVersion,unchanged:true} : {id,topic,title,indexVersion};
  });
  const next = offset+items.length;
  const complete = next>=selected.length;
  return {mode:detailed?'cases':'index',offset,total:selected.length,complete,nextOffset:complete?null:next,items};
}
module.exports = {topics,read};
