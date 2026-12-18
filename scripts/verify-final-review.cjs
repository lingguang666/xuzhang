'use strict';
const assert = require('node:assert/strict');
const {scan} = require('../final-review');
const preview = require('../manuscript-preview');
const row = (nodeId, text) => ({nodeId, sectionId: '', text});

const sound = [
  row('A', '见图1。数据见表1。引文[1–2]。\n\n图1 测试装置\n表1 工况设置\n\n由图1可知，图1中温度仍在升高。该判断仅适用于本试验的压力范围，现有数据尚不能区分两种原因。'),
  row('B', '图1显示相同的结果。按式（1）计算。\n\ny = x + 1 （1）\n\n另见附录A。\n\n附录A 推导\n\n补充曲线见图S1。\n\n图S1 原始曲线。')
];
assert.deepEqual(scan(sound,'[1] 文献甲\n[2] 文献乙'),[], 'valid re-citations, captions, equation, appendix, supplement and limitations');

const docs = [
  row('A', '蓝标测试\n\n请参见**图2**，按[3,1]计算。\n\n图2 装置\n图2 第二处装置\n表1 条件\n\n试验在XXX（看箱体的名称）下进行。\n同一条件下需谨慎外推。'),
  row('B', '待作者核对仪器型号。由图4(h)可见。')
];
const biblio = '[1] 文献一\n[2] 文献二';
const bad = scan(docs,biblio);
for (const f of bad) {
  const source = f.nodeId==='@references' ? biblio : docs.find(x=>x.nodeId===f.nodeId).text;
  assert.equal(preview.visibleText(source).slice(f.start,f.end),f.quote);
}
assert.ok(bad.some(f=>f.kind==='internal' && f.quote==='XXX（看箱体的名称）'));
assert.deepEqual(bad.filter(f=>f.kind==='internal').map(f=>f.nodeId),['A','B']);
for (const key of ['首次引用','多处题注','有题注，未找到正文引用','未找到可识别的题注','倒序','未找到该编号','未找到数字式正文引用'])
  assert.ok(bad.some(f=>f.message.includes(key)),key);
assert.deepEqual(scan([row('N','参考资料[1]。')], '1. 文献标题'),[]);
assert.deepEqual(scan([row('N','见图1至3。区间为[1,2]。方式1显示可信。\n\n图1 甲\n图2 乙\n图3 丙')]),[]);
assert.ok(scan([row('N','根据图1(c)判断。\n\n图1 曲线，(a) 左侧，(b) 右侧。')]).some(f=>f.message.includes('未见 (c)')&&f.quote==='图1(c)'));
const notes='煤气变换反应（式(X)）。40°使用原图894 s候选点火。试验电池（哪家公司？），布置位置（谁的布置位置？）待查。（示意图画的不对，1.5和1.2应该是同一物体，比如喷头）。';
const checked=scan([row('N',notes)]);
assert.equal(checked.filter(x=>x.kind==='number').length,0);
assert.deepEqual(checked.filter(x=>x.kind==='internal').map(x=>x.quote).sort(),['式(X)','（哪家公司？）','（谁的布置位置？）','（示意图画的不对，1.5和1.2应该是同一物体，比如喷头）'].sort());
const order=scan([row('N','见[1][4][5][2][3]。')],Array.from({length:5},(_,i)=>'['+(i+1)+'] 资料').join('\n'));
assert.deepEqual(order.map(x=>x.quote),['[4]']);
console.log('PASS final review: numbering, references and recitations, edit notes and counterexamples, anchors in rendered Markdown');

const reviewSentences=require('../final-review').sentences;
for(const [line,expected] of [
 ['文中另述个别样本的变化，不能据此认定总体趋势发生逆转。','defense'],
 ['由此尚不能直接推断所有处理组均有改善。','defense'],
 ['不能仅据此断定存在普遍差异。','defense'],
 ['然而，达到峰值并不意味着过程已经结束。',''],
 ['受采样频率限制，两次峰值的先后顺序无法确定。',''],
 ['在相同装填质量下，两组样品的释气量有何差异？','']
]){
 const [sentence]=reviewSentences([{nodeId:'N',text:line}],{});
 assert.equal(sentence.code,expected,line);
 assert.equal(sentence.quote,line);
}
console.log('PASS qualification prompts and retained scientific conditions');
