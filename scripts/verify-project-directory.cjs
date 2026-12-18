'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const area=fs.mkdtempSync(path.join(os.tmpdir(),'global-directory-'));process.env.XUZHANG_CATALOG_ROOT=path.join(area,'global');
const cp=require('node:child_process'),defaultHome=dataRoot=>{const env={...process.env,XUZHANG_DATA_ROOT:dataRoot};delete env.XUZHANG_CATALOG_ROOT;return cp.execFileSync(process.execPath,['-e',"process.stdout.write(require('./runtime.cjs').catalogRoot)"],{cwd:path.resolve(__dirname,'..'),env,windowsHide:true,encoding:'utf8'})};assert.equal(defaultHome(path.join(area,'one')),defaultHome(path.join(area,'two')));
const {openStore}=require('../store'),{catalog}=require('../project-catalog.cjs');
const center=openStore(path.join(area,'central'),{skipLegacyImport:true}),legacy='p-1234567890abcdef';center.addProject({id:legacy,name:'Legacy paper',input:require('../paper-presets').template('paper-research')});
const first=catalog(center);const create=name=>{const folder=path.join(area,name);fs.mkdirSync(folder);const input=require('../paper-presets').template('presentation');input.项目名称=name;return first.create(input,'create-global-'+name,true,folder)};
const a=create('Alpha'),b=create('Beta'),child=openStore(a.project.root,{skipLegacyImport:true}),second=catalog(child);
try{
 assert.equal(second.home,first.home);assert.deepEqual(new Set(second.entries().map(r=>r.id)),new Set([legacy,a.project.id,b.project.id]));
 assert.equal(second.lookup(legacy).dir,path.dirname(center.dbPath));assert(second.remote(second.lookup(b.project.id)));assert(!second.remote(second.lookup(a.project.id)));
 second.preference(b.project.id,true);second.touch(a.project.id);assert.equal(first.entries()[0].id,b.project.id);assert(first.entries().find(r=>r.id===a.project.id).lastOpened);
 const old=path.dirname(b.project.root),moved=path.join(area,'Beta-moved');assert(path.relative(area,old)&&!path.relative(area,old).startsWith('..'));fs.renameSync(old,moved);assert(second.entries().find(r=>r.id===b.project.id).needsRelocation);second.relocate(b.project.id,moved);assert(!first.entries().find(r=>r.id===b.project.id).needsRelocation);
 assert.throws(()=>second.relocate(a.project.id,moved));assert.equal(child.list().length,1);assert.equal(center.list().length,1);
 const fresh=path.join(area,'new-import');fs.mkdirSync(fresh);const own=openStore(path.join(fresh,'续章资料'),{skipLegacyImport:true}),pid='p-1234567890abcde0';own.addProject({id:pid,name:'Imported',root:'.',storageLayout:'project-relative-v1',input:require('../paper-presets').template('writing-general')});own.close();assert.equal(second.attach(fresh).id,pid);assert(first.entries().some(r=>r.id===pid));
 console.log('PASS global project directory: two independent roots share projects, legacy compatibility, pin/recent metadata, relocation, conflict protection, attach and database isolation');
}finally{child.close();center.close()}
