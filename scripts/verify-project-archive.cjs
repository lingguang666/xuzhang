'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openStore}=require('../store'),archive=require('../project-archive'),presets=require('../paper-presets');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'archive-projects-'));
const store=openStore(root,{skipLegacyImport:true}),versions=require('../version-history');
try{
 // Older catalogs may list their demonstration even when its source was never imported.
 const demo={comments:[],overrides:{},events:[],blueprint:{goal:'旧演示',nodes:[]}};
 store.db.prepare('INSERT INTO states VALUES(?,?,?,?,?)').run('demo',1,JSON.stringify(demo),new Date().toISOString(),'legacy');
 assert.deepEqual(store.list().find(row=>row.id==='demo').state,demo);
 assert.equal(store.db.prepare('SELECT body FROM states WHERE id=?').get('demo').body,JSON.stringify(demo));
 presets.presets.push({...presets.get('writing-general'),id:'custom',name:'自定义模板',workspaceFamily:'custom'});
 for(const [i,template] of presets.presets.map(p=>p.id).entries()){
  const id='p-'+(700+i).toString(16).padStart(16,'0');
  const input=presets.template(template);
  input.项目名称=template;
  store.addProject({id,name:template,input});
  const write=(r,req,fn)=>store.mutate(id,r,id+req,{},fn);
  const source={comment:'待处理',text:'原文'};
  write(1,'init',s=>{
   s.comments.push({id:'test',text:source.comment,quote:source.text,segments:[{block:'original',start:0,end:2}],replies:[{text:'保留回复'}]});
   s.blueprint.nodes[0].comments=['test'];
   s.impacts=[['a','comment','test'],['b','comment','test'],['c','paragraph','original']].map(([key,kind,target],i)=>({id:key,revision:i+1,title:'提醒',source:{kind:'blueprint',id:'I-0'},target:{kind,id:target}}));
   if(template==='paper-research'){
    s.importedDocument={sha256:'1'.repeat(64),paragraphs:[{id:'original',text:source.text}],comments:[{id:'base',text:'来自原稿',segments:[]}]};
    s.paperWorkflow={version:1,active:'argument',nodes:{'I-0':{plan:'保存这个方案'}},history:[{at:'昨天',kind:'plan',nodeId:'I-0',before:{text:'旧方案'}}]};
   }
  });
  const before=store.get(id).state;
  assert.equal(before.impacts.length,1);assert.equal(before.impacts[0].target.id,'test');
  assert(['a','b','c'].every(key=>archive.snapshotImpacts(store.db,id,2).some(i=>i.id===key)));
  const client=archive.wire(before);
  if(template==='paper-research'){
   assert.equal(client.paperWorkflow.history[0].before,undefined);
   assert.equal(archive.loadPart(store.db,id,'workflow',client.paperWorkflow.history[0].archiveKey).before.text,'旧方案');
   assert.equal(versions.read(store,id,2).state.importedDocument.paragraphs[0].text,'原文');
   delete client.importedDocument;
  }else assert(!client.paperWorkflow);
  client.overrides.test={deletedAt:'2026-11-25',text:'修改后的意见'};
  if(template==='paper-research')client.overrides.base={deletedAt:'2026-11-25'};
  const job={id,baseRevision:2,requestId:id+'delete',state:client};
  assert.deepEqual(store.save(job),store.save(job));
  assert.equal(store.get(id).state.comments.length,0);
  assert.equal(store.get(id).state.impacts.length,0);
  assert(archive.comments(store.db,id,'保留回复').some(c=>c.id==='test'));
  assert.equal(archive.currentRecord(store.db,id,'test').override.text,'修改后的意见');
  assert.equal(archive.impactPage(store.db,id,3,'test',0).total,3);
  let a={projectId:id,baseRevision:3,requestId:id+'restore',commentId:'test'};
  if(template!=='paper-research'){
   assert.throws(()=>archive.restore(store,a),/重新核对/);
   assert.equal(store.get(id).revision,3);a={...a,confirmAnchorReview:true};
  }
  assert.equal(archive.restore(store,a).revision,4);
  assert.equal(archive.restore(store,a).revision,4);
  const after=store.get(id).state;
  assert.equal(after.comments[0].replies[0].text,'保留回复');
  assert(!archive.comments(store.db,id).some(c=>c.id==='test'));
  assert.equal(after.overrides.test.anchorNeedsReview||false,template!=='paper-research');
  assert.deepEqual(after.blueprint.nodes[0].comments,['test']);
  if(template==='paper-research'){
   assert.equal(after.overrides.base.deletedAt,'2026-11-25');
   assert.equal(archive.currentRecord(store.db,id,'base').kind,'source');
   assert.equal(store.db.prepare('SELECT count(*) n FROM project_parts WHERE project_id=?').get(id).n,2);
   assert.equal(after.paperWorkflow.nodes['I-0'].plan,'保存这个方案');
   assert.equal(after.paperWorkflow.history[0].before.text,'旧方案');
  }
  assert.throws(()=>write(4,'too-large',s=>{s.extra='a'.repeat(16*1024*1024)}),/15MB/);
  assert.equal(store.get(id).revision,4);
  console.log('PASS '+template);
 }
 assert.equal(store.db.prepare('pragma quick_check').get().quick_check,'ok');
}finally{store.close()}
