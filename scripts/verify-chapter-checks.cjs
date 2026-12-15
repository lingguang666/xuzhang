const assert=require('node:assert/strict'),C=require('../chapter-checks');
const n={id:'R',title:'结果与讨论',claim:'观察'},other={id:'M',title:'材料与方法'},s={blueprint:{nodes:[n,other]},paperWorkflow:{nodes:{R:{sectionManuscripts:{a:{document:{draft:'原稿'}}}},M:{methodsManuscript:{draft:'其他章'}}}}};
let p=C.packet(s,n);assert(!p.complete);assert(p.items.some(x=>x.id==='results.claim'));assert(C.groups({title:'摘要与引言'}).includes('abstract'));assert(C.groups({title:'摘要与引言'}).includes('intro'));
const old=structuredClone(s),e=p.items.map(i=>({id:i.id,status:'已满足',evidence:'第3段/图2：已核对',note:''}));
assert.throws(()=>C.save(s,n,[{...e[0],evidence:''}],p.expectedBase),/证据/);assert.throws(()=>C.save(s,n,[{...e[0],status:'不适用',note:''}],p.expectedBase),/原因/);assert.throws(()=>C.save(s,n,[e[0],e[0]],p.expectedBase),/无效/);
C.save(s,n,e,p.expectedBase);assert(C.packet(s,n).complete);assert.deepEqual(s.paperWorkflow.nodes.M,old.paperWorkflow.nodes.M);assert.deepEqual(s.paperWorkflow.nodes.R.sectionManuscripts,old.paperWorkflow.nodes.R.sectionManuscripts);assert.throws(()=>C.save(s,n,e,p.expectedBase),/变化/);
s.paperWorkflow.nodes.R.supplementNotes={text:'课堂经验'};assert(!C.packet(s,n).stale);s.paperWorkflow.nodes.M.methodsManuscript.draft='其他章修订';assert(!C.packet(s,n).stale);s.paperWorkflow.nodes.R.sectionManuscripts.a.document.draft='新稿';assert(C.packet(s,n).stale);assert(!C.packet(s,n).complete);assert.equal(C.read(s,n).history.length,1);
console.log('PASS checks: evidence, NA reason, duplicate/conflict rejection, stale source, reading isolation, other chapter and manuscript preservation');
