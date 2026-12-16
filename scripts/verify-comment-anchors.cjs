const assert=require('node:assert/strict'),A=require('../comment-anchors');
const hosts=[{node:'A',section:'1',text:'相同句子。第二句话。'},{node:'B',section:'1',text:'相同句子。后文。'}];
assert.equal(A.resolve({quote:'相同句子'},hosts),null,'ambiguous original comments must not attach twice');
assert.equal(A.resolve({quote:'相同句子',workflowNode:'B',workflowStage:'manuscript',workflowTarget:{sectionId:'1'}},hosts).host.node,'B');
assert.equal(A.resolve({quote:'第二句话',workflowNode:'A'},hosts).start,5);
assert.equal(A.resolve({quote:'消失的原文',workflowNode:'A'},hosts).relocated,true);
assert.equal(A.resolve({quote:'第二句话',deletedAt:'now'},hosts),null);
assert.equal(A.resolve({quote:'第二句话',workflowStage:'argument'},hosts),null);
const repeated=[{node:'A',section:'1',text:'重复。重复。'}];assert.equal(A.resolve({quote:'重复',workflowNode:'A'},repeated).relocated,true);assert.equal(A.resolve({quote:'重复',workflowNode:'A',workflowTarget:{sectionId:'1',previewSnapshot:'重复。重复。',start:3,end:5}},repeated).start,3);
const placed=A.place([{anchor:200,height:150,order:1},{anchor:220,height:90,order:2},{anchor:600,height:40,order:3}],80);assert.deepEqual(placed.map(x=>x.top),[200,362,600]);assert(placed[1].top>=placed[0].top+placed[0].height);
console.log('PASS annotation anchors: chapter scope, unique/duplicate quotes, saved offset, deletion, non-manuscript exclusion, nonoverlap placement');
const context='这是原句之前完整并且足够长的一段上下文文字。',old=context+'删除此句。后文';const relocated=A.resolve({quote:'删除此句',workflowNode:'A',workflowTarget:{sectionId:'1',previewSnapshot:old,start:context.length,end:context.length+4}},[{node:'A',section:'1',text:context+'后文'}]);assert.equal(relocated.change,'deleted');assert.equal(relocated.start,context.length);assert.equal(relocated.host.node,'A');console.log('PASS legacy selection uses its original range after deletion');

const fixture=()=>({blueprint:{nodes:[{id:'A'},{id:'B'}]},paperWorkflow:{nodes:{A:{introManuscript:{draft:'**标题**甲原句乙'}},B:{methodsManuscript:{draft:'方法'}}}},comments:[],overrides:{}});
const sameFieldText=[{node:'A',section:'',text:'题目'},{node:'A',section:'',heading:'chapter',text:'题目'}];
const headingNote={id:'head',quote:'题目',workflowStage:'manuscript',workflowNode:'A',workflowTarget:{key:'rendered-draft',location:{kind:'manuscript-heading',field:'chapter'},sectionId:'',start:0,end:2,previewSnapshot:'题目'}};
assert.equal(A.resolve(headingNote,sameFieldText).host.heading,'chapter');
assert.equal(A.resolve({quote:'题目',workflowNode:'A'},sameFieldText).host,sameFieldText[0]);
const beforeRename=fixture();beforeRename.blueprint.nodes[0].title='题目';beforeRename.comments.push(headingNote);
const afterRename=structuredClone(beforeRename);afterRename.blueprint.nodes[0].title='章名';
A.track(beforeRename,afterRename);assert.equal(afterRename.overrides.head.currentAnchor.change,'replaced');
const first=fixture(),second=structuredClone(first);
second.paperWorkflow.nodes.A.introManuscript.draft='**标题**甲新句乙';
A.track(first,second);require('../paper-edits').update(first,second,{},2,'mcp','task-2');
const k=id=>JSON.stringify([id,'']);
assert.deepEqual(second.latestManuscriptMarks[k('A')].ranges,[[3,4]]);
const third=structuredClone(second);third.paperWorkflow.nodes.B.methodsManuscript.draft='新方法';
A.track(second,third);require('../paper-edits').update(second,third,{},3,'mcp','task-3');
assert.deepEqual(Object.keys(third.latestManuscriptMarks),[k('B')]);
const fourth=structuredClone(third);fourth.paperWorkflow.nodes.B.methodsManuscript.draft='方法';
A.track(third,fourth);require('../paper-edits').update(third,fourth,{},4,'mcp','task-4');assert.deepEqual(fourth.latestManuscriptMarks[k('B')].ranges,[]);
console.log('PASS latest-only revision colors across chapters, rendered Markdown offsets and deletion-only reset');

const removedSecond={author:'我',quote:'电池',workflowStage:'manuscript',workflowNode:'A',workflowTarget:{key:'rendered-draft',sectionId:'1',previewSnapshot:'电池在前，末尾电池',start:7,end:9}};
const snapshot='甲'.repeat(1600)+'唯一邻近原句，定位请看这里'+'需要去掉'+'乙'.repeat(1600);
const edited='丙'.repeat(1600)+'唯一邻近原句，定位请看这里'+'丁'.repeat(1600);
const from=snapshot.indexOf('需要去掉'),longComment={...removedSecond,quote:'需要去掉',workflowTarget:{...removedSecond.workflowTarget,previewSnapshot:snapshot,start:from,end:from+4}};
const rough=A.resolve(longComment,[{node:'A',section:'1',text:edited}]);
assert(rough.approximate);assert.equal(rough.start,from);assert.equal(rough.change,'deleted');
const afterDelete=A.resolve(removedSecond,[{node:'A',section:'1',text:'电池在前，末尾'}]);
assert.equal(afterDelete.change,'deleted');assert.equal(afterDelete.start,7);assert.equal(afterDelete.end,7);
assert.equal(A.resolve({...removedSecond,deletedAt:'now'},[afterDelete.host]),null);

const unchangedMiddle='abcdefgh'.repeat(260);
for(const plain of [true,false]){
 const marks=require('../full-manuscript').revisionRanges('A'+unchangedMiddle+'B','C'+unchangedMiddle+'D',plain);
 assert.deepEqual(marks.ranges,[[0,1],[2081,2082]]);
}

const oldSelection={id:'N-old',author:'研究者',workflowNode:'A',workflowStage:'manuscript',quote:'旧词',workflowTarget:{sectionId:'chapter',start:4,end:6,previewSnapshot:'开头。甲旧词乙。'}};
const root={node:'A',section:'',text:'开头。甲新词乙。'};
const sameRoot=A.resolve(oldSelection,[root]);assert.equal(sameRoot.change,'replaced');assert.equal(sameRoot.start,4);
const split=A.resolve(oldSelection,[{node:'A',section:'one',text:'开头。'},{node:'A',section:'two',text:'甲新词乙。'}]);
assert.equal(split.host.section,'two');assert.equal(split.start,1);assert.equal(split.change,'replaced');
assert.equal(A.resolve(oldSelection,[{...root,node:'B'}]),null);
assert.equal(A.resolve(oldSelection,[{...root,section:'ppt:p1:notes'}]),null);
const inner=A.mapRange('前二氧化碳后','前二氧化碳气体后',1,5);assert.equal(inner.change,undefined);
const inserted=A.mapRange('前旧原句后','前旧的原句后',1,4);assert.equal(inserted.change,'replaced');
const empty=A.resolve(oldSelection,[{...root,text:''}]);assert.equal(empty.start,0);assert.equal(empty.end,0);assert.equal(empty.change,'deleted');
const legacyParagraph={id:'N-source',quote:'删掉',segments:[{block:'p1',start:0,end:0}],anchorNeedsReview:true,anchorHistory:[{paragraphId:'p1',text:'前删掉后',segments:[{block:'p1',start:1,end:3}]}]};
assert.deepEqual(A.paragraphTrace(legacyParagraph,0,'前后'),{start:1,end:1,quote:'删掉',change:'deleted',approximate:false});
assert.equal(A.paragraphTrace(legacyParagraph,0,'前删掉后'),null);
console.log('PASS whole chapter aliases, split sections, restored words, within-selection insertions and legacy paragraph history');

const original=fixture(),chapter=original.paperWorkflow.nodes.A.introManuscript;
chapter.draft='旧句在前，甲旧句乙';
const selection={id:'N-repeat',author:'我',quote:'旧句',workflowNode:'A',workflowStage:'manuscript',workflowTarget:{
 key:'rendered-draft',sectionId:'',previewSnapshot:chapter.draft,start:6,end:8}};
original.comments.push(selection);
const deleted=structuredClone(original);deleted.paperWorkflow.nodes.A.introManuscript.draft='旧句在前，甲乙';A.track(original,deleted);
assert.equal(deleted.overrides[selection.id].currentAnchor.start,6);assert.equal(deleted.overrides[selection.id].currentAnchor.change,'deleted');
const restored=structuredClone(deleted);restored.paperWorkflow.nodes.A.introManuscript.draft=chapter.draft+'。';A.track(deleted,restored);
const restoredHit=restored.overrides[selection.id].currentAnchor;
assert.deepEqual([restoredHit.start,restoredHit.end,restoredHit.change],[6,8,undefined]);
const later=structuredClone(deleted);later.paperWorkflow.nodes.A.introManuscript.draft='旧句在前，甲新写法乙';A.track(deleted,later);
const changed=later.overrides[selection.id].currentAnchor;
assert.deepEqual([changed.start,changed.end,changed.change],[6,9,'replaced']);
const subsection={...oldSelection,workflowTarget:{sectionId:'2.1',previewSnapshot:'原来小节的固定前文旧词此后还有稳定的后文',start:9,end:11}};
const merged={node:'A',section:'',text:'其他章节内容。原来小节的固定前文新词此后还有稳定的后文'};
const mergedHit=A.resolve(subsection,[merged]);assert.equal(mergedHit.host,merged);assert.equal(merged.text.slice(mergedHit.start,mergedHit.end),'新词');
assert.equal(A.resolve(subsection,[{...merged,text:'完全不同的正文'}]),null);
console.log('PASS merged chapter scope, restoring the annotated occurrence and inserting replacement text after a deletion');
