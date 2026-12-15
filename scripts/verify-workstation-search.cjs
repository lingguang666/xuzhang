'use strict';
const assert=require('node:assert/strict');
const M=require('../material-records');
const {search}=require('../workstation-search');
const {receiptIndex}=require('../task-context');

const projectId='own',hidden='隔离标记';
const main={...M.empty('main'),title:'响应曲线',description:'自变量与响应',uses:[{nodeId:'a',purpose:'验证变化规律'}]};
const finding={id:'f',finding:'曲线随时间上升',reason:'逐点对比',evidence:[{materialId:'main',version:M.version(main),observation:'曲线初值为零'}]};
const confirmed={id:'yes',kind:'决定',status:'已确认',title:'统一口径',body:'采用绝对值'};
const chapter={
 materialAnalysis:[finding,{...finding,id:'old',finding:hidden,evidence:[{materialId:'main',version:'old'}]}],
 explanationDraft:{goal:'解释变化',checks:hidden,gaps:hidden,units:[{id:'u',title:'起始阶段',explanation:'响应缓慢',attachments:[{name:hidden}]}]},
 writingBrief:{recognition:'总结趋势',paragraphPlan:JSON.stringify([{purpose:'比较两组',stop:'给出结果'}]),feedback:hidden}
};
const state={
 project:{id:projectId},assetsProject:'other',
 blueprint:{nodes:[{id:'a',part:'结果',logic:hidden},{id:'b',part:'方法'},{id:'old',mergedInto:'a'}]},
 materialRecords:{
  main,
  other:{...M.empty('other'),title:'另一章材料',uses:[{nodeId:'b'}]},
  gone:{...M.empty('gone'),title:hidden,lifecycle:'retired'},
  merged:{...M.empty('merged'),title:hidden,uses:[{nodeId:'old'}]},
  orphan:{...M.empty('orphan'),title:hidden,assetId:'missing'}
 },
 paperWorkflow:{nodes:{a:chapter,b:{writingBrief:{recognition:'另一章目标'}},old:{writingBrief:{order:hidden}}}},
 paperStudio:{report:'简报结论',research:'全文论证',objective:'总体目标',glossary:[{zh:'二氧化碳',en:'carbon dioxide',abbr:'CO₂'}],translations:[{text:hidden}]},
 argumentZones:{entries:{whole:{content:'全文判断',guidance:hidden,concerns:hidden},'chapter:a':{content:'本章判断',concerns:hidden}}},
 knowledge:[
  confirmed,{...confirmed,id:'fact',kind:'事实',body:'初始数值'},
  ...[{status:'待确认'},{lifecycle:'retired'},{enabled:false},{supersededBy:'yes'},{kind:'写作原则'},{nodeId:'old'},{},{}]
   .map((flags,i)=>({...confirmed,body:hidden,id:'hide'+i,...flags}))
 ],
 contextRules:{'knowledge:hide6':{mode:'archive'}},approvalRules:{'decision:hide7':{action:'defer'}},
 terminology:{manual:['公称压力'],groups:[{id:'g',preferred:'曲线斜率',terms:['梯度','曲线斜率']}],confirmed:[{name:'相对速度',evidence:[{quote:hidden}]}],analysis:{concepts:[{name:hidden}]}},
 discussions:[
  {id:'d1',summary:'实验时长判断',status:'submitted',openQuestions:[hidden],nextSteps:[hidden]},
  {id:'d2',summary:'汇报意见',status:'submitted',references:[{kind:'blueprint',id:'b'}]},
  {id:'d3',summary:hidden,status:'submitted'},
  {id:'d4',summary:hidden,status:'submitted'}
 ],
 discussionReviews:[{discussionId:'d1',action:'accepted',note:hidden},{discussionId:'d3',action:'accepted'},{discussionId:'d3',action:'restored'},{discussionId:'d4',action:'needs_changes'}],
 comments:[{body:hidden}],learning:[{text:hidden}]
};
function forbidden(){throw Error('检索不可访问原文或附件');}
Object.defineProperty(state,'importedDocument',{get:forbidden});
const asset={project:projectId,id:'file',name:'测定.csv',note:'已登记说明',get path(){return forbidden();}};
const store={
 get:id=>id===projectId?{id,state,revision:4}:undefined,
 assets:id=>{assert.equal(id,projectId);return [asset,{project:'other',id:'private',name:hidden}];},
 readAsset:forbidden,readFile:forbidden,learning:forbidden
};
const find=(query,options={})=>search(store,{projectId,query,...options});
const saved=JSON.stringify(state);
assert.equal(find(hidden).total,0);
assert.equal(find('实验时长判断').items[0].content.status,'accepted');
assert.equal(find('汇报意见',{nodeId:'a'}).total,0);
assert.equal(find('汇报意见',{nodeId:'b'}).items[0].content.status,'submitted');
assert.equal(find('已登记说明').items[0].content.materialId,'file');
assert.equal(find('自变量 验证').items[0].content.materialId,'main');
assert.equal(find('自变量 缺失').total,0);
assert.equal(find('上升').items[0].content.findingId,'f');
assert.equal(find('响应缓慢').items[0].content.unitId,'u');
assert.equal(find('比较两组').items[0].content.paragraph,1);
assert.equal(find('总体目标').items[0].content.field,'objective');
assert.equal(find('简报结论').items[0].kind,'report');
assert.equal(find('全文论证').items[0].kind,'argument');
assert.equal(find('本章判断').items[0].content.nodeId,'a');
assert.equal(find('另一章',{nodeId:'a'}).total,0);
assert.equal(find('另一章',{nodeId:'b'}).total,2);
assert.equal(find('全文判断',{nodeId:'b'}).total,1);
assert.equal(find('co2').items[0].content.title,'二氧化碳');
for(const q of ['梯度','公称压力','相对速度'])assert.equal(find(q).items[0].kind,'term');
assert.equal(find('绝对值').items[0].kind,'decision');
assert.equal(find('初始数值').items[0].kind,'fact');
assert.throws(()=>find('x',{projectId:'other'}),/项目不存在/);
assert.throws(()=>find('x',{nodeId:'old'}),/章节不存在/);
assert.throws(()=>find('   '),/检索词/);
assert.throws(()=>find('字'.repeat(101)),/检索词/);
assert.throws(()=>find('x',{limit:11}),/分页/);
assert.throws(()=>find('x',{offset:-1}),/分页/);
assert.throws(()=>find('x',{maxChars:999}),/预算/);

const page=find('曲线',{limit:1});
assert.equal(page.total,3);
assert.equal(page.nextOffset,1);
assert.equal(page.complete,false);
const rest=find('曲线',{offset:page.nextOffset});
assert.equal(rest.items.length,2);
assert.equal(rest.complete,true);
assert(!rest.items.some(item=>item.id===page.items[0].id));
const {id,version}=page.items[0];
assert.deepEqual(find('曲线',{knownVersions:{[id]:version}}).unchanged,[id]);
assert.equal(JSON.stringify(state),saved);

const prepare=receiptIndex();
function request(knownVersion){
 const op=prepare({projectId,query:'上升',knownVersion});
 return op.finish(search(store,op.args));
}
const first=request();
assert(first.readVersion);
assert.equal(request(first.readVersion).notModified,true);
main.description='补充描述';
const missing=request(first.readVersion);
assert.equal(missing.total,0);
assert.deepEqual(missing.noLongerInScope,[first.items[0].id]);
state.paperStudio.research='甲'.repeat(400)+'目标片段'+'乙'.repeat(400);
const clip=find('目标片段').items[0].content.snippet;
assert(clip.includes('目标片段')&&clip.length<=178);
const short=find('目',{maxChars:1000});
assert(short.contentChars<=1000&&short.items.length>0);
const seen=new Set();
let offset=0;
do{
 const batch=find('目',{maxChars:1000,offset});
 assert(batch.contentChars<=1000);
 assert(batch.nextOffset===null||batch.nextOffset>offset);
 batch.items.forEach(item=>seen.add(item.id));
 offset=batch.nextOffset;
}while(offset!==null);
assert.equal(seen.size,short.total);
chapter.explanationDraft.units.push({id:'u'.repeat(1000),title:'长定位符'});
const oversized=find('长定位符',{maxChars:1000});
assert(!oversized.complete&&oversized.nextOffset===null&&oversized.deferred[0].chars>1000);
assert.equal(find('长定位符',{maxChars:oversized.deferred[0].chars}).items.length,1);
chapter.explanationDraft.sourceSnapshot='stale';
assert.equal(find('响应缓慢').total,0);
state.project.input={模板:'software-board'};
state.software={decisions:['采用本地数据'],designRecords:[
 {id:'d',status:'confirmed',title:'离线运行'},
 {id:'draft',status:'draft',title:hidden}
]};
assert.equal(find('本地数据').items[0].kind,'decision');
assert.equal(find('离线运行').items[0].content.designId,'d');
assert.equal(find(hidden).total,0);
console.log('workstation search passed');
