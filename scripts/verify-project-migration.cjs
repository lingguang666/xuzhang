'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),cp=require('node:child_process');
const {DatabaseSync}=require('node:sqlite'),{Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'old-project-migration-')),legacy=path.join(root,'legacy'),folder=path.join(root,'work'),moved=path.join(root,'moved');fs.mkdirSync(folder);
 const id='p-1234567890abcdef',other='p-2234567890abcdef',input=require('../paper-presets').template('paper-research');
 const store=require('../store').openStore(legacy,{skipLegacyImport:true});
 store.addProject({id,name:'旧项目',root:path.join(root,'old-assets'),projectDirectory:folder,input});store.addProject({id:other,name:'其他项目',root:path.join(root,'other-assets'),projectDirectory:folder,input});
 const file=path.join(root,'data.csv'),data=Buffer.from('time,temp\n0,100\n1,200');fs.writeFileSync(file,data);
 store.addAsset({id:'a-1234567890abcdef',project:id,name:'data.csv',category:'数据',sha256:hash(data),path:file});
 const code=path.join(root,'plot.py');fs.writeFileSync(code,'print("not executed")');const material=require('../material-files').importFile(store,{projectId:id,path:code});
 cp.execFileSync(require('../runtime.cjs').python,[path.join(__dirname,'docx-fixture.py'),root]);
 const paper=require('../paper-docx'),preview=await paper.preview(store,{projectId:id,path:path.join(root,'fixture.docx')});
 await paper.commit(store,{projectId:id,path:path.join(root,'fixture.docx'),previewToken:preview.previewToken,baseRevision:preview.revision,requestId:'migration-import-document',reason:'fixture',acknowledgeWarnings:true});
 const imageBytes=Buffer.from(store.db.prepare('SELECT bytes FROM paper_docx_images WHERE project_id=? LIMIT 1').get(id).bytes),imageFile=path.join(root,'raw.png');fs.writeFileSync(imageFile,imageBytes);
 const media=await require('../paper-media').importImage(store,{projectId:id,path:imageFile});
 const out=path.join(root,'figure-run');fs.mkdirSync(out);fs.writeFileSync(path.join(out,'figure.svg'),'<svg xmlns="http://www.w3.org/2000/svg"/>');fs.writeFileSync(path.join(out,'figure.pdf'),'%PDF fixture');
 const initial=store.get(id);
 store.mutate(id,initial.revision,'migration-figure-source',{},s=>{s.events.push({text:'用户已确认的事实：本次记录850 s'});s.figureCards=[{id:'figure-1',outputs:[{id:'out-1',svg:'<svg/>',runDirectory:out,sourceFiles:[{path:code}]}]}]});
 const learning=require('../comment-learning');
 const recorded=learning.record(store,id,{requestId:'migration-skill-feedback',text:'图表说明先说比较对象。'});
 // Simulate the old database format, whose publisher has been retired.
 const legacyVersion={round:1,version:1,caseCount:1,rules:[{skill:'project',id:'r1',text:'图表说明先说比较对象。',sourceIds:[recorded.caseId]}]};
 const legacyBook={versions:[legacyVersion],request:null};
 store.db.prepare('INSERT INTO skill_learning_projects VALUES(?,?)').run(id,JSON.stringify(legacyBook));
 store.db.prepare('INSERT INTO skill_learning_evidence SELECT project_id,1,comment_id,changed_revision,body FROM skill_learning_cases WHERE project_id=? AND comment_id=?').run(id,recorded.caseId);
 learning.record(store,id,{requestId:'migration-next-feedback',text:'组合图中共用图例。'});
 const importedBefore=store.get(id).state.importedDocument;
 const beforeState=store.db.prepare('SELECT body FROM states WHERE id=?').get(id).body,beforeRevision=store.get(id).revision;
 const client=new Client({name:'migration-live',version:'1'}),fresh=new Client({name:'fresh',version:'1'});
 const transport=home=>new StdioClientTransport({command:process.execPath,args:[path.join(__dirname,'../mcp-server.js')],env:{...process.env,XUZHANG_DATA_ROOT:home,XUZHANG_CATALOG_ROOT:home},stderr:'pipe'});
 await client.connect(transport(legacy));
 const call=async(name,args={})=>{const r=await client.callTool({name,arguments:args});assert(!r.isError,r.content[0].text);return JSON.parse(r.content[0].text)};
 try{
  await call('select_project',{projectId:id});await call('read_template_capabilities',{view:'interfaces',groups:['maintenance']});
  const prior=await call('preview_project_migration',{projectId:id});
  const nextBatch={batch:'a'.repeat(64),inputs:[]};legacyBook.request=nextBatch;
  store.db.prepare('UPDATE skill_learning_projects SET body=? WHERE project_id=?').run(JSON.stringify(legacyBook),id);
  const p=await call('preview_project_migration',{projectId:id});
  assert.equal(p.revision,prior.revision);assert.deepEqual(p.counts,prior.counts);assert.notEqual(p.previewToken,prior.previewToken);
  const stale=await client.callTool({name:'migrate_project',arguments:{projectId:id,baseRevision:prior.revision,previewToken:prior.previewToken,requestId:'stale-learning-migration'}});assert(stale.isError);
  assert(p.ready);assert.equal(p.revision,beforeRevision);assert(!fs.existsSync(p.database));assert(p.counts.paper_docx_images>0&&p.counts.material_files===1);assert(!JSON.stringify(p).includes('用户已确认的事实'));
  const args={projectId:id,baseRevision:p.revision,previewToken:p.previewToken,requestId:'migration-first-request'};
  const invalid=await client.callTool({name:'migrate_project',arguments:{...args,previewToken:'0'.repeat(64)}});assert(invalid.isError);
  const job=await call('migrate_project',args),duplicate=await call('migrate_project',args);assert.equal(duplicate.jobId,job.jobId);
  let status;for(let i=0;i<200;i++){status=await call('read_project_migration',{projectId:id,jobId:job.jobId});if(['completed','failed'].includes(status.status))break;await new Promise(r=>setTimeout(r,100))}
  assert.equal(status.status,'completed',JSON.stringify(status));assert(status.result.verified);assert(fs.existsSync(status.result.backup));
  assert.equal(store.db.prepare('SELECT body FROM states WHERE id=?').get(id).body,beforeState);assert.equal(store.get(id).revision,beforeRevision);
  assert.throws(()=>store.db.prepare('UPDATE states SET revision=revision+1 WHERE id=?').run(id),/已迁移/);
  assert.throws(()=>store.mutate(id,beforeRevision,'old-writer-test',{},s=>s.events.push({text:'bad'})),/已迁移/);
  // The unrelated project remains writable in the same old database.
  store.mutate(other,store.get(other).revision,'other-writer-test',{},s=>s.events.push({text:'other'}));
  const target=require('../store').openStore(path.join(folder,'续章资料'),{skipLegacyImport:true});
  try{
   assert.equal(target.list().length,1);assert.equal(target.get(id).revision,beforeRevision);assert.deepEqual(target.get(id).state.importedDocument,importedBefore);
   assert.equal(learning.activeRules(target,id,'project')[0].text,'图表说明先说比较对象。');
   assert.equal(learning.status(target,id).batch,nextBatch.batch);
   assert(learning.cases(target,id,{round:1}).items.some(c=>c.id===recorded.caseId));
   assert.deepEqual(learning.record(target,id,{requestId:'migration-skill-feedback',text:'图表说明先说比较对象。'}),recorded);
   assert.equal(target.get(id).state.events.at(-1).text,'用户已确认的事实：本次记录850 s');
   assert.equal(target.db.prepare('SELECT count(*) n FROM revisions').get().n,p.counts.revisions);
   const asset=target.assets(id).find(a=>a.name==='data.csv');assert.deepEqual(fs.readFileSync(asset.path),data);
   assert(require('../material-files').get(target,id,material.assetId).bytes.equals(fs.readFileSync(code)));
   assert(Buffer.from(paper.stored(target,id,preview.sha256,true).bytes).equals(fs.readFileSync(path.join(root,'fixture.docx'))));
   assert(require('../paper-media').get(target,id,media.assetId,'original').bytes.equals(imageBytes));
   assert(fs.existsSync(path.join(target.get(id).state.figureCards[0].outputs[0].runDirectory,'figure.pdf')));
   assert.equal(target.db.prepare('SELECT count(*) n FROM requests WHERE instr(result,?)>0').get(other).n,0);
  }finally{target.close()}
  const refs=await call('read_bibliography',{projectId:id});
  await call('save_bibliography',{projectId:id,baseRevision:refs.revision,requestId:'post-migration-write',reason:'fixture',expectedText:refs.text,text:'[1] 新独立库文献'});
  const listed=await call('read_project',{mode:'list'});assert.equal(listed.filter(x=>x.projectId===id).length,1);assert.equal(listed.find(x=>x.projectId===id).revision,beforeRevision+1);
  assert.equal((await call('read_project',{mode:'current'})).revision,beforeRevision+1);assert.equal(store.get(id).revision,beforeRevision);
  const verified=await call('verify_project_migration',{projectId:id});assert(verified.verified);assert.equal(verified.currentRevision,beforeRevision+1);
  const already=await call('preview_project_migration',{projectId:id});assert(already.alreadyMigrated&&!already.ready&&already.issueCode==='already-migrated');
  const repeated=await call('migrate_project',args);assert.equal(repeated.jobId,job.jobId);assert.equal(repeated.status,'completed');
  await fresh.connect(transport(path.join(root,'fresh-registry')));
  const attach=await fresh.callTool({name:'open_project_directory',arguments:{projectDirectory:folder}});assert(!attach.isError,JSON.stringify(attach));
  await fresh.callTool({name:'select_project',arguments:{projectId:id}});const read=await fresh.callTool({name:'read_bibliography',arguments:{projectId:id}});assert(read.content[0].text.includes('新独立库文献'));
  fs.renameSync(folder,moved);await call('relocate_project',{projectId:id,projectDirectory:moved});
  assert((await call('read_bibliography',{projectId:id})).text.includes('新独立库文献'));
  const relocated=require('../store').openStore(path.join(moved,'续章资料'),{skipLegacyImport:true});try{
   const output=relocated.get(id).state.figureCards[0].outputs[0];assert(fs.existsSync(path.join(output.runDirectory,'figure.pdf')));assert(fs.existsSync(output.sourceFiles[0].path));
  }finally{relocated.close()}
  // Exercise the fallback CLI itself, not a second hand-written migration path.
  const cliId='p-6234567890abcdef',cliFolder=path.join(root,'cli-work');fs.mkdirSync(cliFolder);
  store.addProject({id:cliId,name:'CLI fixture',root:path.join(root,'cli-assets'),projectDirectory:cliFolder,input});
  const cli=(command,args=[])=>{const r=cp.spawnSync(process.execPath,[path.join(__dirname,'../project-migration-worker.cjs'),command,'--project',cliId,...args],{encoding:'utf8',env:{...process.env,XUZHANG_DATA_ROOT:legacy,XUZHANG_CATALOG_ROOT:legacy}});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout)};
  const cliPreview=cli('preview');assert(cliPreview.ready);const cliStart=cli('start',['--revision',String(cliPreview.revision),'--token',cliPreview.previewToken,'--request','cli-migration-request']);
  let cliStatus;for(let i=0;i<60;i++){cliStatus=cli('status',['--job',cliStart.jobId]);if(['completed','failed'].includes(cliStatus.status))break;await new Promise(r=>setTimeout(r,100))}
  assert.equal(cliStatus.status,'completed',JSON.stringify(cliStatus));assert(cli('verify').verified);
  console.log('PASS old-project migration: compact preflight, background/retry, source write fence, exact manuscript/comments, history and DOCX blobs, files/scripts/figure outputs, new-route write, isolation, fresh registry and relocation');
 }finally{await client.close();await fresh.close();store.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
