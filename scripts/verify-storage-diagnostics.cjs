'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),cp=require('node:child_process'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite'),doctor=require('../storage-diagnostics.cjs');
const area=fs.mkdtempSync(path.join(os.tmpdir(),'storage-doctor-')),home=path.join(area,'db');fs.mkdirSync(home);
const file=path.join(home,'续章.sqlite'),db=new DatabaseSync(file);db.exec('CREATE TABLE example(id TEXT); INSERT INTO example VALUES(\'preserved\')');db.close();
const digest=()=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),before=digest();
const normal=doctor.inspect({dataRoot:home});assert(normal.ready&&normal.source.sqliteReadable&&normal.source.databaseWritable);assert.equal(digest(),before);assert(!fs.readdirSync(home).some(x=>x.startsWith('.xuzhang-write-probe-')));
const open=fs.openSync;fs.openSync=(p,...args)=>{if(String(p).includes('.xuzhang-write-probe-'))throw Object.assign(Error('sandbox denied'),{code:'EACCES'});return open(p,...args)};
try{const restricted=doctor.inspect({dataRoot:home});assert(!restricted.ready&&restricted.source.sqliteReadable&&!restricted.source.directoryWritable);assert(!restricted.source.probeCleanupError)}finally{fs.openSync=open}
const missing=path.join(area,'missing-root');const r=cp.spawnSync(process.execPath,[path.join(__dirname,'../project-migration-worker.cjs'),'doctor'],{encoding:'utf8',env:{...process.env,XUZHANG_DATA_ROOT:missing,XUZHANG_CATALOG_ROOT:missing}});assert.equal(r.status,0,r.stderr);assert(!JSON.parse(r.stdout).ready);assert(!fs.existsSync(missing));
const bad=path.join(area,'bad');fs.mkdirSync(path.join(bad,'续章.sqlite'),{recursive:true});assert.throws(()=>require('../store').openStore(bad),e=>e.message.includes(path.join(bad,'续章.sqlite'))&&e.code==='ERR_SQLITE_ERROR'&&e.message.includes('unable to open database file'));
const store=require('../store').openStore(path.join(area,'legacy'),{skipLegacyImport:true}),id='p-7234567890abcdef',work=path.join(area,'missing-work');
store.addProject({id,name:'missing target',root:path.join(area,'assets'),projectDirectory:work,input:require('../paper-presets').template('paper-research')});
process.env.XUZHANG_CATALOG_ROOT=path.join(area,'new-catalog-root');const catalog=require('../project-catalog.cjs').catalog(store);assert(fs.existsSync(path.join(process.env.XUZHANG_CATALOG_ROOT,'项目索引.sqlite')));
const preview=require('../project-migration.cjs').create(store,catalog).preview({projectId:id});assert(!preview.ready);assert.equal(preview.issueCode,'target-directory-missing');assert.equal(preview.registeredProjectDirectory,work);assert.equal(preview.revision,1);assert(!fs.existsSync(work));store.close();
console.log('PASS storage diagnosis: exact paths, real write probe, read-only DB integrity, no empty replacement database, explicit SQLite startup error, missing catalog init and structured missing target');
