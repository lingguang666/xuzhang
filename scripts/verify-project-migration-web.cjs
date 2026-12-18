'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),http=require('node:http'),{Readable}=require('node:stream');
async function main(){
 const area=fs.mkdtempSync(path.join(os.tmpdir(),'migration-web-')),home=path.join(area,'legacy'),folder=path.join(area,'project');fs.mkdirSync(folder);
 process.env.XUZHANG_CATALOG_ROOT=process.env.XUZHANG_DATA_ROOT=home;
 const store=require('../store').openStore(home,{skipLegacyImport:true}),id='p-5234567890abcdef';
 store.addProject({id,name:'web source',root:path.join(area,'assets'),projectDirectory:folder,input:require('../paper-presets').template('paper-research')});
 const catalogModule=require('../project-catalog.cjs'),real=catalogModule.catalog,catalog=real(store),migration=require('../project-migration.cjs').create(store,catalog),p=migration.preview({projectId:id});
 const saved=store.get(id);migration.execute({projectId:id,baseRevision:p.revision,previewToken:p.previewToken,requestId:'web-migration-fixture'});
 let handler;http.createServer=fn=>{handler=fn;return {on(){},listen(){}}};catalogModule.catalog=s=>{const c=real(s);c.open=async()=>`http://127.0.0.1:5555/?project=${id}`;return c};
 require('../server');
 async function request(url,data){const req=Readable.from(data?[Buffer.from(JSON.stringify(data))]:[]);Object.assign(req,{url,method:data?'POST':'GET',headers:{host:'127.0.0.1:4318',origin:'http://127.0.0.1:4318','content-type':'application/json','x-xuzhang-client':'local-ui'}});let code,headers,value;await handler(req,{writeHead(n,h){code=n;headers=h},end(v){value=v?JSON.parse(v):null}});return {code,headers,value}}
 const page=await request('/?project='+id);assert.equal(page.code,302);assert(page.headers.Location.includes(':5555/'));
 const state=await request('/api/state');assert(!state.value.projects.some(x=>x.id===id));assert(state.value.migratedProjects.some(x=>x.id===id));
 assert.equal((await request('/api/version-history?project='+id)).code,409);
 const write=await request('/api/state',{id,baseRevision:saved.revision,requestId:'old-browser-writer',state:saved.state});assert.equal(write.code,409);assert(write.value.error.includes('已迁移'));
 console.log('PASS migration HTTP handlers: old project redirects to independent UI, old state excludes migrated project, stale reads and writes rejected');store.close();
}
main().catch(e=>{console.error(e);process.exitCode=1});
