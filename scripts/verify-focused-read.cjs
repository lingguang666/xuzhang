const assert=require('node:assert/strict'),F=require('../focused-read');
const n={id:'N',title:'引言',logic:'完整证据'},s={blueprint:{nodes:[n]},paperWorkflow:{nodes:{N:{figureWorkspace:{document:{items:[{id:'f1',title:'图一',caption:'图注1',sources:'原始数据'},{id:'f2',title:'图二',caption:'不应返回'}]}}}}}};
const a={projectId:'p',nodeId:'N',kind:'figure',id:'f1',fields:['caption']};let p=F.item(s,a);assert.deepEqual(p.document,{caption:'图注1'});assert(!JSON.stringify(p).includes('不应返回'));assert(F.item(s,{...a,knownVersion:p.version}).unchanged);assert(!F.item(s,{...a,fields:['sources'],knownVersion:p.version}).unchanged);assert(!F.item(s,{...a,projectId:'q',knownVersion:p.version}).unchanged);assert.throws(()=>F.item(s,{...a,id:'missing'}));assert.throws(()=>F.item(s,{...a,fields:['missing']}));s.paperWorkflow.nodes.N.figureWorkspace.document.items[0].caption='新图注';assert(!F.item(s,{...a,knownVersion:p.version}).unchanged);
const raw={revision:1,documents:{plan:{document:{goal:'方案'},expectedBase:'guard'}},writingPreparation:{ready:false,issues:['待检查'],blocks:[{facts:'大正文'}]},readiness:{confirmed:false}};
const q=F.project('read_results_workspace',{nodeId:'N',sectionId:'chapter',stage:'plan'},raw,s);assert.equal(q.documents.plan.expectedBase,'guard');assert.equal(q.writingPreparation.ready,false);assert(!q.writingPreparation.blocks);assert.deepEqual(F.project('read_results_workspace',{nodeId:'N',view:'full'},raw,s),raw);console.log('PASS focused read: single item, field selection, scope-bound versions, changed data, errors, guards retained, explicit full compatibility');

const scoped={blueprint:{nodes:[{id:'R',title:'结果与讨论'}]},paperWorkflow:{nodes:{R:{resultsConfig:{version:2,sections:[{id:'a',title:'A',enabled:true},{id:'b',title:'B',enabled:true}]},resultsSections:{},figureWorkspace:{document:{items:[{id:'fa',title:'A图',location:'a',status:'draft'},{id:'fb',title:'B图',location:'b',status:'draft'},{id:'unknown',title:'未关联',location:''}]}}}}}};
const refs=F.related(scoped,scoped.blueprint.nodes[0],'a');assert.deepEqual(refs.arguments.map(x=>x.id),['a']);assert.deepEqual(refs.figures.map(x=>x.id),['fa']);assert(refs.arguments[0].validity);assert.equal(refs.judgment.validity.hasDecision,false);assert.equal(refs.figures[0].validity.ready,false);
const req={projectId:'p',nodeId:'R',stage:'plan',view:'focused'},first=F.conditional('read_results_workspace',req,{revision:2,documents:{plan:'text'}});assert(F.conditional('read_results_workspace',{...req,knownVersion:first.readVersion},{revision:2,documents:{plan:'text'}}).unchanged);assert(!F.conditional('read_results_workspace',{...req,stage:'logic',knownVersion:first.readVersion},{revision:2,documents:{plan:'text'}}).unchanged);assert(!F.conditional('read_results_workspace',{...req,knownVersion:first.readVersion},{revision:3,documents:{plan:'text'}}).unchanged);console.log('PASS scoped references, explicit validity, workspace conditional reads, parameter and revision invalidation');

for(const name of ['read_writing_sources','read_writing_packet','read_chapter_composition']){
 const scope={projectId:'p',nodeId:'I-0',view:'focused'},data={revision:2,rows:['one']};
 const {readVersion}=F.conditional(name,scope,data);
 const again=F.conditional(name,{...scope,knownVersion:readVersion,knownVersions:{other:'key'}},{...data,revision:3});
 assert(again.unchanged);assert.equal(again.revision,3);
 assert(!F.conditional(name,{...scope,knownVersion:readVersion},{...data,rows:['two']}).unchanged);
 assert(!F.conditional(name,{...scope,knownVersion:readVersion,nodeId:'I-1'},data).unchanged);
}
