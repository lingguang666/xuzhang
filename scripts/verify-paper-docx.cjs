const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'docx-test-')),id='p-0123456789abcdef',other='p-1123456789abcdef';
process.env.XUZHANG_CATALOG_ROOT=process.env.XUZHANG_DATA_ROOT=path.join(dir,'db');
(async()=>{
 cp.execFileSync(require('../runtime.cjs').python,[path.join(__dirname,'docx-fixture.py'),dir]);
 const store=require('../store').openStore(path.join(dir,'db')),api=require('../paper-docx');
 for(const projectId of [id,other])store.addProject({id:projectId,name:'fixture',input:require('../paper-presets').template('paper-research')});
 const group=await api.preview(store,{projectId:id,path:path.join(dir,'group.docx')});
 assert.equal(group.counts.images,2);assert.equal(group.counts.uniqueImages,1);
 assert.equal(group.counts.missingImages,1);assert.equal(group.counts.figures,1);
 assert.deepEqual(group.imageUses.map(x=>[x.figure,x.subcaption]),[['图4','(a) 左'],['图4','(b) 右']]);
 assert.equal(store.assets(id).length,0);
 const file=path.join(dir,'fixture.docx'),a={projectId:id,path:file};
 let p=await api.preview(store,a);assert(p.ready);assert.equal(p.counts.comments,3);assert.equal(p.counts.images,2);assert.equal(p.counts.tables,1);assert.equal(p.counts.equations,1);assert.equal(store.get(id).revision,1);
 const write={...a,previewToken:p.previewToken,baseRevision:p.revision,requestId:'docx-test-first',reason:'fixture'};
 await assert.rejects(api.commit(store,write),/警告/);assert.equal(store.get(id).revision,1);
 await assert.rejects(api.commit(store,{...write,previewToken:'bad',acknowledgeWarnings:true}),/预检/);
 const saved=await api.commit(store,{...write,acknowledgeWarnings:true});assert.equal(saved.revision,2);
 const replay=await api.commit(store,{...write,acknowledgeWarnings:true});assert.equal(replay.revision,2);assert.equal(store.get(id).revision,2);
 const doc=store.get(id).state.importedDocument;
 assert.equal(store.assets(id).length,2);
 const figures=store.get(id).state.documentFigures.manuscript;
 assert.equal(figures.sha256,p.sha256);
 assert.deepEqual(figures.items.map(x=>x.assetId),doc.imageUses.map(x=>x.assetId));
 assert(figures.items.every(x=>x.locator.includes('正文第 ')));
 for(const ref of doc.imageUses){
  const img=doc.images[ref.key],raw=require('../paper-media').get(store,id,ref.assetId,'original').bytes;
  assert.equal(require('node:crypto').createHash('sha256').update(raw).digest('hex'),img.sha256);
  assert.equal(ref.section,'3 结果与讨论');
 }
 assert.equal(doc.comments[0].segments[0].start,4);assert.equal(doc.comments[0].segments.length,2);assert.equal(doc.comments[1].anchorMethod,'reference');assert.equal(doc.comments[2].anchorMethod,'unanchored');assert(doc.comments.every(c=>c.status==='imported'));assert(doc.paragraphs.some(p=>p.text.includes('新增')));assert(!doc.paragraphs.some(p=>p.text.includes('删除')));
 assert(Buffer.from(api.stored(store,id,p.sha256,true).bytes).equals(fs.readFileSync(file)));
 for(const image of Object.values(doc.images)){const url=new URL(image.data,'http://localhost');const bytes=api.stored(store,id,url.searchParams.get('sha')).bytes;assert.equal(Buffer.from(bytes).toString('hex',0,8),'89504e470d0a1a0a');assert.throws(()=>api.stored(store,other,url.searchParams.get('sha')));}
 p=await api.preview(store,{...a,path:path.join(dir,'plain.docx')});assert(!p.ready);await assert.rejects(api.commit(store,{...write,path:path.join(dir,'plain.docx'),baseRevision:2,previewToken:p.previewToken,requestId:'replace-rejected'}),/另一份/);assert.equal(store.get(id).revision,2);
 p=await api.preview(store,{projectId:other,path:path.join(dir,'plain.docx')});assert.equal(p.counts.comments,0);store.mutate(other,1,'concurrent',{},s=>s.events.push({text:'concurrent'}));await assert.rejects(api.commit(store,{projectId:other,path:path.join(dir,'plain.docx'),previewToken:p.previewToken,baseRevision:1,requestId:'stale-rejected',reason:'fixture'}),/版本冲突/);assert.equal(store.get(other).state.importedDocument,undefined);
 store.close();
 const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');const c=new Client({name:'docx-test',version:'1'},{capabilities:{}});
 try{await c.connect(new StdioClientTransport({command:process.execPath,args:[path.join(root,'mcp-server.js')],env:{...process.env,XUZHANG_CATALOG_ROOT:path.join(dir,'db'),XUZHANG_DATA_ROOT:path.join(dir,'db')},stderr:'inherit'}));const call=async(name,args)=>{const r=await c.callTool({name,arguments:args});if(r.isError)throw Error(r.content[0].text);return JSON.parse(r.content[0].text)};
 await call('read_project',{mode:'list'});await call('select_project',{projectId:id});const text=await call('read_text',{projectId:id,commentId:'W-0'});assert.equal(text.comment.text,'意见0');assert(text.paragraphs.some(p=>p.text.includes('数据结论')));
 await call('select_project',{projectId:other});const preview=await call('preview_paper_docx',{projectId:other,path:path.join(dir,'plain.docx')});await call('import_paper_docx',{projectId:other,path:path.join(dir,'plain.docx'),previewToken:preview.previewToken,baseRevision:preview.revision,requestId:'mcp-docx-import',reason:'test'});assert.equal((await call('read_text',{projectId:other})).paragraphs[0].text,'无批注正文');
 }finally{await c.close();}


 const routeStore=require('../store').openStore(path.join(dir,'db'));let handler;
 const baseRequire=require('node:module').createRequire(path.join(root,'server.js'));
 const mockRequire=name=>name==='node:http'?{createServer:fn=>{handler=fn;return {on(){},listen(){}}}}:name==='./store'?{openStore:()=>routeStore}:name==='./runtime.cjs'?{...baseRequire(name),dataRoot:path.join(dir,'db'),videoConfig:path.join(dir,'no-video.json')}:baseRequire(name);
 const context={require:mockRequire,__dirname:root,process:{env:{PORT:'4318'}},console,Buffer,URL,setTimeout,clearTimeout,setInterval,clearInterval};
 require('node:vm').runInNewContext(fs.readFileSync(path.join(root,'server.js'),'utf8'),context,{filename:'server.js'});
 const request=async url=>{let status,headers,bytes;await handler({method:'GET',url,headers:{host:'127.0.0.1:4318'}},{writeHead:(s,h)=>{status=s;headers=h},end:b=>{bytes=b}});return {status,headers,bytes};};
 for(const image of Object.values(doc.images)){const r=await request(image.data);assert.equal(r.status,200);assert.equal(r.headers['Content-Type'],'image/png');assert.equal(Buffer.from(r.bytes).toString('hex',0,8),'89504e470d0a1a0a');}
 const original=await request(saved.originalUrl);assert.equal(original.status,200);assert(Buffer.from(original.bytes).equals(fs.readFileSync(file)));routeStore.close();
 console.log('PASS offline HTTP handlers: image responses and exact original download bytes');
 if(process.env.XUZHANG_TEST_HTTP==='1'){
 const probe=require('node:net').createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
 const server=cp.spawn(process.execPath,[path.join(root,'server.js')],{env:{...process.env,XUZHANG_CATALOG_ROOT:path.join(dir,'db'),XUZHANG_DATA_ROOT:path.join(dir,'db'),PORT:String(port)},windowsHide:true,stdio:['ignore','pipe','pipe']});
 try{
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('HTTP startup timeout')),10000);server.stdout.on('data',d=>{if(d.toString().includes('Local:')){clearTimeout(timer);resolve();}});server.on('exit',code=>{clearTimeout(timer);reject(Error('HTTP exit '+code));});});
 for(const image of Object.values(doc.images)){const r=await fetch('http://127.0.0.1:'+port+image.data);assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'image/png');assert.equal(Buffer.from(await r.arrayBuffer()).toString('hex',0,8),'89504e470d0a1a0a');}
 const original=await fetch('http://127.0.0.1:'+port+saved.originalUrl);assert.equal(original.status,200);assert(Buffer.from(await original.arrayBuffer()).equals(fs.readFileSync(file)));
 }finally{server.kill();}
 console.log('PASS HTTP: database image URLs and original Word download');
 }else console.log('HTTP live smoke not requested; run with XUZHANG_TEST_HTTP=1 in a network-enabled environment');
 console.log('PASS DOCX: counts, UTF16/cross-paragraph/reference/orphan anchors, PNG/JPEG, equations/tables, tracked changes, original bytes, isolated images, warning/token/replay/conflict/overwrite guards and fresh MCP import/read');
})().catch(e=>{console.error(e);process.exitCode=1});
