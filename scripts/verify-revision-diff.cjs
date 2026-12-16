'use strict';
const assert=require('node:assert/strict');
const {revisionDiff}=require('../revision-diff');

// Reconstruct the old draft using only deletion anchors and the clean new
// draft. This checks range ordering, exact offsets, and lossless old text.
function verify(before,after,expectedRanges,expectedDeletions){
 const {ranges,deletions}=revisionDiff(before,after);
 if(expectedRanges){
  assert.deepEqual(ranges,expectedRanges);
  assert.deepEqual(deletions,expectedDeletions.map(([at,text])=>({at,text})));
 }
 let old='',i=0,j=0;
 for(let pos=0;pos<=after.length;){
  if(deletions[j]?.at===pos){
   const removed=deletions[j++].text;
   assert.ok(removed&&removed.isWellFormed());old+=removed;
  }
  if(ranges[i]?.[0]===pos){
   const end=ranges[i++][1];
   assert.ok(end>pos&&end<=after.length&&after.slice(pos,end).isWellFormed());
   pos=end;
  }else old+=after.charAt(pos++);
 }
 assert.equal(i,ranges.length);
 assert.equal(j,deletions.length);
 assert.ok(old===before,'replaying revisions must recover the exact original');
}

verify('','',[],[]);
verify('未修改。','未修改。',[],[]);
verify('','新增。',[[0,3]],[]);
verify('整段删除。','',[],[[0,'整段删除。']]);
verify('旧句。','新句。',[[0,1]],[[0,'旧']]);
verify('先甲，后乙。','先丙，后丁。',[[1,2],[4,5]],[[1,'甲'],[4,'乙']]);
verify('删首句。中间。删末句。','中间。',[],[[0,'删首句。'],[3,'删末句。']]);
verify('中间。','加首句。中间。加末句。',[[0,4],[7,11]],[]);
verify('第一段。第二段删除。第三段。','第一段。第三段。',[],[[4,'第二段删除。']]);
verify('第一段。\r\n\r\n第二段。\r\n\r\n第三段。','第一段。\r\n\r\n第三段。',[],[[8,'第二段。\r\n\r\n']]);
verify('第一段旧话。第二段删除。第三段旧话。','第一段新话。第三段新话。',
 [[3,4],[9,10]],[[3,'旧'],[6,'第二段删除。'],[9,'旧']]);
verify('第一段旧话。第三段旧话。','第一段新话。第二段新增。第三段新话。',
 [[3,4],[6,12],[15,16]],[[3,'旧'],[15,'旧']]);
verify('重复。重复。末句。','重复。末句。',[],[[3,'重复。']]);
verify('重复。中间。重复。','重复。重复。',[],[[3,'中间。']]);
verify('abcXdefYghi','abcdefghi',[],[[3,'X'],[6,'Y']]);
verify('A old B old C.','A new B new C.',[[2,5],[8,11]],[[2,'old'],[8,'old']]);
verify('The result was red.The result was blue.The result was green.',
 'The result was red.The result was green.',[],[[19,'The result was blue.']]);
verify('🙂温度旧。','🙂温度新。',[[4,5]],[[4,'旧']]);
verify('测量👨🏻‍🚒温度。','测量👩🏽‍🚒温度。',[[2,9]],[[2,'👨🏻‍🚒']]);
verify('cafe\u0301','cafe',[[3,4]],[[3,'e\u0301']]);

// Exercise crossed matches, repeated characters and runs merged across
// deletions. The seed is fixed so regressions reproduce on every platform.
const parts=['中','文','，','。','A','B','\r\n','\n',' ','👌🏽','👩‍🦯','x\u0301','🇨🇳'];
let seed=302;
function random(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;}
const sample=()=>Array.from({length:random(60)},()=>parts[random(parts.length)]).join('');
for(let k=0;k<600;k++)verify(sample(),sample());

// Near the editor limit, sparse edits should preserve large identical spans.
// A complete rewrite must still be reversible without a quadratic matrix.
const start=Date.now(),middle='中间不变。'.repeat(45000),at=middle.length+4;
verify('旧。'+middle+'结束旧。','新。'+middle+'结束新。',[[0,1],[at,at+1]],[[0,'旧'],[at,'旧']]);
verify('甲'.repeat(300000),'乙'.repeat(300000),[[0,300000]],[[0,'甲'.repeat(300000)]]);
console.log('revision diff: round trips and visible anchors passed, long drafts in '+(Date.now()-start)+' ms');
