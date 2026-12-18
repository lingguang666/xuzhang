'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const area=fs.mkdtempSync(path.join(os.tmpdir(),'migration-failures-')),home=path.join(area,'legacy'),folder=path.join(area,'work');fs.mkdirSync(folder);
process.env.XUZHANG_CATALOG_ROOT=home;
const store=require('../store').openStore(home,{skipLegacyImport:true}),catalog=require('../project-catalog.cjs').catalog(store),migration=require('../project-migration.cjs').create(store,catalog);
const id='p-3234567890abcdef',other='p-4234567890abcdef',file=path.join(area,'data.txt'),text='original evidence',sha=crypto.createHash('sha256').update(text).digest('hex');
store.addProject({id,name:'migration failure fixture',root:path.join(area,'assets'),projectDirectory:folder,input:require('../paper-presets').template('paper-research')});
store.addAsset({id:'a-3234567890abcdef',project:id,name:'data.txt',category:'参考资料',path:file,sha256:sha});
const args=(p,requestId)=>({projectId:id,baseRevision:p.revision,previewToken:p.previewToken,requestId});
try{
 assert(!migration.preview({projectId:id}).ready);fs.writeFileSync(file,text);
 const occupied=path.join(area,'occupied');fs.mkdirSync(occupied);const target=require('../store').openStore(path.join(occupied,'续章资料'),{skipLegacyImport:true});target.addProject({id:other,name:'already here',root:'.',storageLayout:'project-relative-v1',input:require('../paper-presets').template('paper-research')});target.close();
 assert(!migration.preview({projectId:id,projectDirectory:occupied}).ready);
 const stale=migration.preview({projectId:id});store.mutate(id,stale.revision,'migration-change-before-start',{},s=>s.events.push({text:'new decision'}));
 assert.throws(()=>migration.execute(args(stale,'migration-stale-test')),/变化/);assert(!fs.existsSync(stale.database));
 fs.writeFileSync(file,'changed evidence');const bad=migration.preview({projectId:id});assert(bad.ready);
 assert.throws(()=>migration.execute(args(bad,'migration-bad-file')),/指纹/);assert(!store.redirect(id));assert(!fs.existsSync(bad.database));fs.writeFileSync(file,text);
 const p=migration.preview({projectId:id});let changed=false;
 assert.throws(()=>migration.execute(args(p,'migration-during-copy'),phase=>{if(phase==='copying-files'&&!changed){changed=true;store.mutate(id,p.revision,'migration-concurrent-change',{},s=>s.events.push({text:'concurrent change'}))}}),/变化/);
 assert(!store.redirect(id));assert(!fs.existsSync(p.database));assert(fs.readdirSync(path.join(folder,'续章资料','迁移备份')).some(x=>x.startsWith('未激活-')));
 // Simulate interruption just after the authoritative source fence committed.
 const next=migration.preview({projectId:id}),a=args(next,'migration-recover-handoff'),original=catalog.registerMigration;
 catalog.registerMigration=()=>{throw Error('simulated catalog interruption')};assert.throws(()=>migration.execute(a),/simulated/);catalog.registerMigration=original;
 assert(store.redirect(id));assert(catalog.lookup(id));assert(catalog.list().some(x=>x.id===id));
 const recovered=migration.execute(a);assert(recovered.replayed&&recovered.verified);assert.equal(recovered.currentRevision,next.revision);
 assert.throws(()=>migration.execute({...a,requestId:'different-request'}),/已迁移/);
 assert.throws(()=>store.db.prepare('DELETE FROM assets WHERE project_id=?').run(id),/已迁移/);
 const copied=require('../store').openStore(path.join(folder,'续章资料'),{skipLegacyImport:true});const asset=copied.assets(id)[0];copied.close();fs.writeFileSync(asset.path,'local file edit');
 const verified=migration.verify({projectId:id});assert(!verified.verified&&verified.issues.some(x=>x.includes('已变化')));
 console.log('PASS migration failures: missing files, occupied target, stale preview, checksum failure, concurrent update, interrupted handoff recovery, old-SQL write fence and copied-file verification');
}finally{store.close()}
