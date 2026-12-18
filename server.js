const http=require('node:http'),fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),crypto=require('node:crypto');
const PORT=Number(process.env.PORT||4318), ROOT=require('./runtime.cjs').dataRoot;
const store=require('./store').openStore(ROOT,{sourceFile:path.join(__dirname,'manuscript.json')});
const directoryCatalog=require('./project-catalog.cjs').catalog(store);
const relations=require('./relations');
const assetSearch=require('./asset-search').createSearch(store);
const imagePreview=require('./image-preview').createPreview(store);
const claims=require('./claims'),discussionReview=require('./discussion-review');
const paperPresets=require('./paper-presets');
const learning=require('./comment-learning'), learningService=require('./comment-learning-service');
const categories={'参考资料':'02_参考资料','数据':'03_数据','图片':'04_图片','音视频':'05_音视频','其他':'06_其他'};
const staticFiles={'/':['index.html','text/html; charset=utf-8'],'/index.html':['index.html','text/html; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8']};
function fail(msg,status=400){throw Object.assign(new Error(msg),{status})}
function id(v){if(typeof v!=='string'||!/^p-[a-f0-9]{16}$/.test(v))fail('无效项目标识');return v}
function safeName(v){if(typeof v!=='string'||!v.trim()||v.length>160||/[<>:"/\\|?*\x00-\x1f]/.test(v)||/[. ]$/.test(v)||/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(v))fail('文件名包含不支持的字符');return v}
const {validateProject}=require('./project-input');
async function body(req){let chunks=[],length=0;for await(const c of req){length+=c.length;if(length>30*1024*1024)fail('单次请求过大，单文件上限20MB',413);chunks.push(c)}try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{fail('无法读取JSON内容')}}
async function manifest(pid){const m=store.projects().find(p=>p.id===id(pid));if(!m?.root)fail('项目资料库不存在',404);return m}
const storage=require('./project-storage.cjs');
function reply(res,status,data){
 const wire=res.archiveClient?require('./project-archive').wire:s=>s;
 if(data?.state?.blueprint)data={...data,state:wire(data.state)};
 if(data?.project?.state)data={...data,project:{...data.project,state:wire(data.project.state)}};
 if(Array.isArray(data?.projects))data={...data,projects:data.projects.map(r=>r.state?{...r,state:wire(r.state)}:r)};
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data))}
let stopping=false;
const server=http.createServer(async(req,res)=>{try{
 res.archiveClient=req.headers['x-xuzhang-archive']==='1';
 if(stopping){res.setHeader('Connection','close');fail('工作站正在停止，请稍后重新打开',503)}
 const host=req.headers.host;if(!['127.0.0.1:'+PORT,'localhost:'+PORT].includes(host))fail('不支持的访问地址',403);
 const u=new URL(req.url,'http://'+host),route=u.pathname;
 const requested=u.searchParams.get('project'),destination=requested&&directoryCatalog.lookup(requested);
 if(directoryCatalog.remote(destination)){if(req.method==='GET'&&(route==='/'||route==='/index.html')){res.writeHead(302,{Location:await directoryCatalog.open(requested),'Cache-Control':'no-store'});res.end();return}fail('项目已迁移，请通过项目文件夹中的迁移后入口重新打开工作站',409)}
 if(req.method==='GET'&&route==='/api/presentation-image'){const image=require('./presentation-export.cjs').image(store,id(u.searchParams.get('project')),u.searchParams.get('asset'));res.writeHead(200,{'Content-Type':image.type,'X-Content-Type-Options':'nosniff'});res.end(image.bytes);return}
 if(req.method==='GET'&&route==='/api/project-images')return reply(res,200,{images:imagePreview.list(u.searchParams.get('project'))});
 if(req.method==='GET'&&route==='/api/image-preview'){const item=await imagePreview.get(u.searchParams.get('project'),u.searchParams.get('id'),u.searchParams.get('size')||'thumb',req.headers['if-none-match']);const headers={'Content-Type':item.type,'Cache-Control':'private, max-age=3600','ETag':item.etag,'X-Content-Type-Options':'nosniff'};if(req.headers['if-none-match']===item.etag){res.writeHead(304,headers);res.end();return}res.writeHead(200,headers);if(item.bytes){res.end(item.bytes);return}const stream=fs.createReadStream(item.file);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);return}
 if(req.method==='GET'&&route==='/api/figure-cards'){const r=store.get(u.searchParams.get('project'));if(!r)fail('项目不存在',404);return reply(res,200,{revision:r.revision,cards:require('./figure-cards').list(r.state)})}
 if(req.method==='GET'&&route==='/api/figure-recipes')return reply(res,200,{recipes:require('./figure-files').recipes().map(r=>({id:r.id,title:r.title}))});
 if(req.method==='POST'&&route==='/api/figure-cards'){if(req.headers.origin!=='http://'+host||!req.headers['content-type']?.startsWith('application/json')||req.headers['x-xuzhang-client']!=='local-ui')fail('请从本机工作台提交',403);const a=await body(req);delete a.generated;const input={tool:'figure-card',...a};const prior=store.db.prepare('SELECT * FROM requests WHERE id=?').get('mcp:'+a.requestId);if(prior){const expected=crypto.createHash('sha256').update(JSON.stringify({id:a.projectId,baseRevision:a.baseRevision,input})).digest('hex');if(prior.digest!==expected)fail('请求编号已用于其他操作',409);return reply(res,200,{...JSON.parse(prior.result),project:store.get(a.projectId)})}const current=store.get(a.projectId);if(!current)fail('项目不存在',404);if(current.revision!==a.baseRevision)fail('项目已更新，请重新读取',409);const card=current.state.figureCards?.find(c=>c.id===a.id);if(a.action==='generate'&&card?.current.recipeId){a.generated=await require('./figure-files').generate(card.current.recipeId,ROOT);}const r=store.mutate(a.projectId,a.baseRevision,a.requestId,input,s=>require('./figure-cards').change(s,a));return reply(res,200,{...r,project:store.get(a.projectId)})}
 if(req.method==='GET'&&route==='/api/figure-output'){const r=store.get(u.searchParams.get('project'));const o=r?.state.figureCards?.find(c=>c.id===u.searchParams.get('card'))?.outputs.find(o=>o.id===u.searchParams.get('output'));if(!o)fail('输出不存在',404);const format=u.searchParams.get('format');if(format){if(!['png','pdf'].includes(format)||!o.runDirectory)fail('输出格式不存在',404);const file=path.join(o.runDirectory,'figure.'+format);res.writeHead(200,{'Content-Type':format==='png'?'image/png':'application/pdf','X-Content-Type-Options':'nosniff'});res.end(fs.readFileSync(file));return}res.writeHead(200,{'Content-Type':'image/svg+xml','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'",'X-Content-Type-Options':'nosniff'});res.end(o.svg);return}
 if(req.method==='POST'&&route==='/api/runtime/restart'){if(req.headers.origin!=='http://'+host||req.headers['x-xuzhang-client']!=='local-ui'||!req.headers['content-type']?.startsWith('application/json'))fail('请从本机工作台重启',403);if(!process.env.XUZHANG_STOP_TOKEN)fail('当前由终端启动，请先在原终端停止，再用 Start-Xuzhang.cmd 启动；之后可使用页面重启',409);const child=require('node:child_process').spawn(process.execPath,[path.join(__dirname,'launcher.cjs'),'restart'],{cwd:__dirname,env:{...process.env,XUZHANG_NO_BROWSER:'1'},detached:true,windowsHide:true,stdio:'ignore'});await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject)});child.unref();return reply(res,202,{restarting:true});}
 if(req.method==='GET'&&route==='/api/health')return reply(res,200,{app:'xuzhang',archiveFormat:1,version:require('./package.json').version,instance:require('./runtime.cjs').instance,workflowVersion:require('./paper-capabilities').workflowVersion,sourceRoot:__dirname});
 if(req.method==='POST'&&route==='/api/runtime/stop'){if(!process.env.XUZHANG_STOP_TOKEN||req.headers.authorization!=='Bearer '+process.env.XUZHANG_STOP_TOKEN)fail('无效停止请求',403);stopping=true;res.setHeader('Connection','close');reply(res,200,{stopped:true});server.close(()=>{store.db.close();process.exit(0)});server.closeIdleConnections();return}
 if(req.method==='POST'){if(req.headers.origin!=='http://'+host||!((route==='/api/media-upload'||route==='/api/paper-docx')?req.headers['content-type']==='application/octet-stream':req.headers['content-type']?.startsWith('application/json'))||req.headers['x-xuzhang-client']!=='local-ui')fail('请从本机工作台提交',403)}
 if(req.method==='POST'&&route==='/api/document-figures'){
  const {sourceId,baseRevision,requestId}=await body(req);
  if(typeof sourceId!=='string'||!sourceId||!Number.isSafeInteger(baseRevision)||typeof requestId!=='string'||requestId.length<8||requestId.length>120)fail('请核对文档编号、版本和请求编号');
  const result=await require('./document-figures').web(store,{projectId:id(requested),sourceId,baseRevision,requestId});
  return reply(res,200,result);
 }
 if(route==='/api/paper-expressions'&&['GET','POST'].includes(req.method)){
  const record=store.get(id(requested));if(!record||require('./paper-presets').workspaceFamily(record.state)!=='paper')fail('仅限论文项目',400);
  if(req.method==='POST'&&(req.headers.origin!=='http://'+host||!req.headers['content-type']?.startsWith('application/json')||req.headers['x-xuzhang-client']!=='local-ui'))fail('请从本机工作台提交',403);
  return reply(res,200,require('./paper-expressions').library(req.method==='POST'?await body(req):null));
 }
 if(route==='/api/rule-center'&&['GET','POST'].includes(req.method)){
  try{
   const center=require('./rule-center'),pid=id(requested);
   const before=center.resolve(store,pid);
   if(req.method==='GET'&&u.searchParams.has('mentor'))return reply(res,200,{audit:require('./paper-feedback').audit(pid)});
   if(req.method==='GET'&&u.searchParams.has('trace'))return reply(res,200,require('./paper-rule-trace').report(store,pid));
   if(req.method==='GET'&&u.searchParams.has('feedback'))return reply(res,200,require('./paper-feedback').search(pid,u.searchParams.get('feedback'),Number(u.searchParams.get('offset'))));
   if(req.method==='GET')return reply(res,200,u.searchParams.has('compare')?center.compare(u.searchParams.get('compare')):before);
   const data=await body(req);
   center.change(data);
   return reply(res,200,center.resolve(store,pid));
  }catch(e){return reply(res,400,{error:e.message})}
 }
 if(req.method==='POST'&&route==='/api/paper-docx'){
  const q=u.searchParams,projectId=id(requested),name=q.get('name')||'';
  if(!name||name!==path.basename(name)||!name.toLowerCase().endsWith('.docx'))fail('请选择 Word .docx 文件');
  const chunks=[];let length=0;
  for await(const c of req){length+=c.length;if(length>200*1024*1024)fail('Word 文件不能超过 200 MB',413);chunks.push(c)}
  const bytes=Buffer.concat(chunks),docx=require('./paper-docx'),a={projectId,path:path.join(__dirname,name)};
  try{
   if(q.get('mode')==='preview')return reply(res,200,await docx.preview(store,a,bytes));
   if(q.get('mode')!=='commit'||!/^[a-f0-9-]{36}$/.test(q.get('requestId')||''))fail('导入请求无效');
   const result=await docx.commit(store,{...a,baseRevision:Number(q.get('revision')),previewToken:q.get('token'),requestId:q.get('requestId'),acknowledgeWarnings:q.get('ack')==='1',reason:'网页导入论文及正文图片'},bytes);
   return reply(res,200,{revision:result.revision,counts:result.counts});
  }catch(e){return reply(res,400,{error:e.message})}
 }
 if(req.method==='POST'&&route==='/api/presentation'){const a=await body(req),result=store.mutate(a.projectId,a.baseRevision,a.requestId,{...a,tool:'web-presentation'},s=>require('./presentation-workspace').save(s,a.document,a.expectedVersion,store.assets(a.projectId)));return reply(res,200,{...result,project:store.get(a.projectId)})}
 if(route==='/api/export-word'||route==='/api/presentation-export'){
  if(req.method!=='POST'){res.setHeader('Allow','POST');fail('请使用 POST 导出已保存版本',405)}
  const input=await body(req);
  if(!input||Array.isArray(input)||typeof input!=='object'||Object.keys(input).some(k=>!['projectId','revision','format','confirmed'].includes(k)))fail('请先在工作站保存修改，导出请求只接受项目、版本和格式');
  const pid=input.projectId==='demo'?'demo':id(input.projectId);
  if(directoryCatalog.remote(directoryCatalog.lookup(pid)))fail('请从该项目所在的工作站导出',409);
  const manuscript=route==='/api/export-word',format=manuscript?(input.format??'docx'):input.format;
  if(manuscript&&format!=='docx')fail('文稿导出格式须为 docx');
  const result=manuscript?await require('./word-export').exportWord(store,pid,input.revision):
   await require('./presentation-export.cjs').exportFile(store,pid,input.revision,format);
  const type=format==='pptx'?'application/vnd.openxmlformats-officedocument.presentationml.presentation':'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  res.writeHead(200,{'Content-Type':type,'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(result.name),'Cache-Control':'no-store','X-Xuzhang-Revision':String(result.revision),'X-Content-Type-Options':'nosniff'});
  res.end(result.bytes);return;
 }
 if(req.method==='GET'&&route==='/api/software'){const r=store.get(u.searchParams.get('project'));if(!r)fail('项目不存在',404);require('./software-board').board(r.state);return reply(res,200,r)}
 if(req.method==='POST'&&route==='/api/software'){const a=await body(req);const result=require('./software-board').write(store,a,'用户');return reply(res,200,{...result,project:store.get(a.projectId)})}
 if(req.method==='GET'&&route==='/api/approvals')return reply(res,200,require('./approval-inbox').list(store,u.searchParams.get('project')));
 if(req.method==='POST'&&route==='/api/approvals-preview'){const {selected,...preview}=require('./approval-inbox').preview(store,await body(req));return reply(res,200,preview)}
 if(req.method==='POST'&&route==='/api/approvals'){const a=await body(req);if(!Number.isInteger(a.baseRevision)||typeof a.requestId!=='string'||a.requestId.length<8)fail('请求无效');const result=require('./approval-inbox').apply(store,a);return reply(res,200,{...result,project:store.get(a.projectId)})}
 if(req.method==='GET'&&route==='/api/impact-precheck')return reply(res,200,{...require('./impact-precheck').read(store,u.searchParams.get('project')),settings:require('./precheck-settings').status()});
 if(req.method==='POST'&&route==='/api/impact-precheck')return reply(res,200,await require('./impact-precheck').precheck(store,await body(req)));
 if(route==='/api/comment-learning'&&req.method==='GET'){
   const projectId=u.searchParams.get('project'),view=u.searchParams.get('view')||'status';
   const input={projectId,view,topic:u.searchParams.get('topic'),targetTemplateId:u.searchParams.get('targetTemplateId'),skill:u.searchParams.get('skill'),history:u.searchParams.get('history')==='1',offset:Number(u.searchParams.get('offset')||0)};
   if(u.searchParams.has('round'))input.round=Number(u.searchParams.get('round'));
   return reply(res,200,learningService.read(store,input));
 }
 if(route==='/api/comment-learning'&&req.method==='POST'){
   const a=await body(req);
   if(a.action==='import-feedback')return reply(res,200,require('./wikiskill-workstation').importFeedback(store,a));
   if(a.action==='restore')return reply(res,200,learning.restore(store,a.projectId,a.expectedVersion,a.version));
   fail('未知的技能记录操作');
 }
 if(req.method==='POST'&&route==='/api/terminology-analysis')return reply(res,200,await require('./terminology-service').run(store,await body(req)));
 if(req.method==='POST'&&route==='/api/impact-settings')return reply(res,200,await require('./precheck-settings').save(await body(req)));
 if(req.method==='POST'&&route==='/api/impact-resolve'){const a=await body(req);if(!Number.isInteger(a.baseRevision)||typeof a.requestId!=='string'||a.requestId.length<8)fail('请求无效');const result=store.mutate(a.projectId,a.baseRevision,a.requestId,{tool:'web-impact-resolve',...a},s=>require('./impact-precheck').apply(store,s,a));return reply(res,200,{...result,project:store.get(a.projectId)})}
 if(req.method==='GET'&&route==='/api/context-item')return reply(res,200,require('./context-packet').read(store,u.searchParams.get('project'),u.searchParams.get('key')));
 if(req.method==='GET'&&route==='/api/context'){return reply(res,200,require('./context-packet').build(store,u.searchParams.get('project'),{task:u.searchParams.get('task')||'',nodeIds:u.searchParams.getAll('node'),detail:u.searchParams.get('detail')==='1'}))}
 if(req.method==='POST'&&route==='/api/context'){const a=await body(req);if(!Number.isInteger(a.baseRevision)||typeof a.requestId!=='string')fail('请求无效');const result=store.mutate(a.projectId,a.baseRevision,a.requestId,{tool:'web-context',...a},s=>require('./context-packet').update(s,a,'用户'));return reply(res,200,{...result,project:store.get(a.projectId)})}
 if(req.method==='GET'&&route==='/api/claims'){const project=u.searchParams.get('project'),r=store.get(project);if(!r)fail('项目不存在',404);return reply(res,200,{revision:r.revision,claims:claims.inspect(r.state,relations.sourceFor(store,r.state),store.assets(r.state.assetsProject||project))})}
 if(req.method==='POST'&&route==='/api/claims'){const a=await body(req);if(!Number.isInteger(a.baseRevision)||typeof a.requestId!=='string')fail('请求无效');const result=store.mutate(a.projectId,a.baseRevision,a.requestId,{tool:'web-claims',...a},s=>claims.update(s,a,relations.sourceFor(store,s),'用户'));return reply(res,200,{...result,project:store.get(a.projectId)})}
 if(req.method==='GET'&&route==='/api/discussion-review')return reply(res,200,discussionReview.info(store,u.searchParams.get('project'),u.searchParams.get('id')));
 if(req.method==='POST'&&route==='/api/discussion-review'){const a=await body(req);if(!Number.isInteger(a.baseRevision)||typeof a.requestId!=='string')fail('请求无效');const result=discussionReview.perform(store,a);return reply(res,200,{...result,project:store.get(a.projectId)})}
 if(req.method==='GET'&&route==='/api/asset-index')return reply(res,200,assetSearch.list(u.searchParams.get('project')));
 if(req.method==='POST'&&route==='/api/asset-index'){const b=await body(req);return reply(res,200,await assetSearch.index(b.project,b.assetId))}
 if(req.method==='GET'&&route==='/api/asset-search')return reply(res,200,assetSearch.search(u.searchParams.get('project'),u.searchParams.get('q')));
 if(req.method==='GET'&&route==='/api/asset-text')return reply(res,200,assetSearch.read(u.searchParams.get('project'),Number(u.searchParams.get('chunkId'))));
 if(req.method==='GET'&&route==='/api/asset-pdf'){const a=assetSearch.asset(u.searchParams.get('project'),u.searchParams.get('assetId'));if(path.extname(a.name).toLowerCase()!=='.pdf')fail('此文件不是PDF');const fp=assetSearch.check(a);res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':'inline','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});fs.createReadStream(fp).pipe(res);return}
 if(req.method==='GET'&&route==='/api/project-archive'){
  const pid=u.searchParams.get('project'),row=store.get(pid);if(!row)fail('项目不存在',404);
  const archive=require('./project-archive'),kind=u.searchParams.get('kind'),cid=u.searchParams.get('id');
  if(kind==='originals'){
   const available=store.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='paper_docx_originals'").get();
   return reply(res,200,{items:available?store.db.prepare('SELECT name,sha256 FROM paper_docx_originals WHERE project_id=?').all(pid):[]});
  }
  if(kind==='workflow')return reply(res,200,archive.loadPart(store.db,pid,'workflow',u.searchParams.get('key')));
  if(kind==='deleted')return reply(res,200,{items:archive.comments(store.db,pid,u.searchParams.get('q')||'')});
  if(kind==='comment'){
   const record=archive.currentRecord(store.db,pid,cid);
   const impacts=archive.impactPage(store.db,pid,record.revision,cid,Number(u.searchParams.get('offset')||0));
   return reply(res,200,{record,impacts});
  }
  const rev=Number(u.searchParams.get('revision'));
  if(!Number.isSafeInteger(rev)||rev<1||rev>row.revision)fail('项目版本无效');
  if(kind==='journal'){
   const legacy=u.searchParams.get('format')==='legacy',snapshot=require('./version-history').read(store,pid,rev,!legacy);
   return reply(res,200,{revision:rev,contents:legacy?snapshot.state:archive.wire(snapshot.state)});
  }
  if(kind==='impacts')return reply(res,200,archive.impactPage(store.db,pid,rev,null,Number(u.searchParams.get('offset')||0)));
  fail('未知归档类别');
 }
 if(req.method==='POST'&&route==='/api/restore-archived-comment'){
  const a=await body(req),result=require('./project-archive').restore(store,a);
  return reply(res,200,{...result,project:store.get(a.projectId)});
 }
 if(req.method==='GET'&&route==='/api/version-history'){const h=require('./version-history'),project=u.searchParams.get('project'),revision=u.searchParams.get('revision');return reply(res,200,revision!==null?h.detail(store,project,revision==='latest'?undefined:revision,u.searchParams.has('from')?u.searchParams.get('from'):undefined):h.list(store,project,u.searchParams.has('before')?u.searchParams.get('before'):undefined))}
 if(req.method==='GET'&&route==='/api/versions')return reply(res,200,{projects:store.db.prepare('SELECT id,revision FROM states').all()});
 if(req.method==='GET'&&route==='/api/project-directories')return reply(res,200,directoryCatalog.entries());
 if(req.method==='POST'&&['/api/project-directories/open','/api/project-directories/relocate','/api/project-directories/attach','/api/project-directories/preference','/api/project-directories/recent'].includes(route)){
  if(req.headers.origin!=='http://'+host||req.headers['x-xuzhang-client']!=='local-ui')fail('请从本机工作台提交',403);
  const a=await body(req);if(route.endsWith('/recent')){if(!directoryCatalog.lookup(id(a.id)))fail('Unknown project',404);directoryCatalog.touch(a.id);return reply(res,200,{id:a.id})}if(route.endsWith('/preference'))return reply(res,200,directoryCatalog.preference(id(a.id),a.pinned));if(route.endsWith('/attach'))return reply(res,200,directoryCatalog.attach(a.projectDirectory));return reply(res,200,route.endsWith('/open')?{url:await directoryCatalog.open(id(a.id))}:directoryCatalog.relocate(id(a.id),a.projectDirectory));
 }
 if(req.method==='GET'&&route==='/api/state')return reply(res,200,{archiveFormat:1,projects:store.list().filter(r=>!directoryCatalog.remote(directoryCatalog.lookup(r.id))),database:store.dbPath,migratedProjects:directoryCatalog.list().filter(r=>directoryCatalog.remote(r))});
 if(req.method==='GET'&&route==='/api/connection'){
  let configured=false;try{configured=JSON.parse(await fsp.readFile(path.join(__dirname,'codex-connection.json'),'utf8')).configured===true}catch{}
  const exists=store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='mcp_connections'").get();
  const clients=exists?store.db.prepare('SELECT client,seen,last_tool FROM mcp_connections WHERE seen>?').all(new Date(Date.now()-90000).toISOString()):[];
  const hasSelection=store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='mcp_project_selection'").get();
  const active=exists?store.db.prepare('SELECT id,client,seen FROM mcp_connections WHERE seen>?').all(new Date(Date.now()-90000).toISOString()):[];
  for(const c of active){const selection=hasSelection?store.db.prepare('SELECT project_id FROM mcp_project_selection WHERE connection_id=?').get(c.id):null;c.projectId=selection?.project_id||null;const p=c.projectId?store.get(c.projectId):null;c.projectName=p?(p.state.project?.name||'未命名项目'):null;}
  return reply(res,200,{configured,clients:active});
 }
 if(req.method==='POST'&&route==='/api/migrate')return reply(res,200,store.migrate(await body(req)));
 if(req.method==='POST'&&route==='/api/state'){
  const b=await body(req),result=store.save(b);
  if(!b.compactResponse)return reply(res,200,result);
  const snap=require('./version-history').read(store,b.id,result.revision,true).state;
  return reply(res,200,{...result,latestManuscriptMarks:snap.latestManuscriptMarks||{},commentUpdates:snap.commentUpdates,history:require('./project-archive').wire(snap).paperWorkflow?.history,
   archivedIds:store.db.prepare('SELECT comment_id FROM project_deleted_comments WHERE project_id=? AND start_revision<=? AND (end_revision IS NULL OR end_revision>?)').all(b.id,result.revision,result.revision).map(x=>x.comment_id),
   sourceDeleted:Object.fromEntries(Object.entries(snap.overrides).filter(([,o])=>o.deletedAt).map(([id,o])=>[id,o.deletedAt]))});
 }
 if(req.method==='POST'&&route==='/api/relations'){
  const a=await body(req);if(!Number.isSafeInteger(a.baseRevision)||typeof a.requestId!=='string'||a.requestId.length<8)fail('请求无效');
  const result=store.mutate(a.projectId,a.baseRevision,a.requestId,{tool:'web-relations',...a},s=>relations.perform(s,a,{source:relations.sourceFor(store,s),assets:store.assets(s.assetsProject||a.projectId),actor:'用户',assetSearch,projectId:a.projectId}));
  return reply(res,200,{...result,project:store.get(a.projectId)});
 }
 if(req.method==='POST'&&route==='/api/backup')return reply(res,201,store.backup());
 if(req.method==='POST'&&route==='/api/projects'){
 const raw=await body(req);if(!['software-board','drama-board'].includes(raw.模板)&&!['guided','flexible'].includes(raw.workflowMode))fail('请选择是否按论文流程进行');const input=validateProject(raw);delete input.requestId;delete input.allowSameName;delete input.projectDirectory;delete input.storageConfirmed;const projectDirectory=storage.confirmed(raw.projectDirectory,raw.storageConfirmed);const result=directoryCatalog.create(input,raw.requestId||crypto.randomUUID(),raw.allowSameName===true,projectDirectory);return reply(res,result.replayed?200:201,{...result.project,workstationEntry:result.workstationEntry,revision:result.revision});
 }
 if(req.method==='GET'&&route==='/api/storage-defaults')return reply(res,200,{projectDirectory:process.env.XUZHANG_PROJECT_DIRECTORY||process.cwd(),database:store.dbPath,note:'浏览器无法识别 Codex 工作目录，请核对或粘贴当前创作项目文件夹。'});
 if(req.method==='POST'&&route==='/api/open-local'){const b=await body(req);const target=storage.openTarget(store,b.project,b.assetId,b.mode);await storage.launchTarget(target);return reply(res,200,{opened:true,path:target.target})}
 if(req.method==='GET'&&route==='/api/projects')return reply(res,200,store.projects().filter(p=>!directoryCatalog.remote(directoryCatalog.lookup(p.id))));
 if(req.method==='POST'&&route==='/api/reference-pdfs'){
  const project=id(requested),pdf=require('./reference-pdf'),input=await body(req);
  if(input.collect===true)return reply(res,200,pdf.catalog(store,project,{collect:true}));
  if(!input.id||typeof input.id!=='string'||typeof input.data!=='string'||input.data.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(input.data))fail('请为文献选择 PDF 原件');
  const catalog=pdf.attach(store,project,{id:input.id,name:input.name,bytes:Buffer.from(input.data,'base64')});
  return reply(res,201,catalog);
 }
 if(req.method==='GET'&&route==='/api/reference-pdf'){
  const item=require('./reference-pdf').open(store,id(requested),u.searchParams.get('assetId'));
  res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':"inline; filename*=UTF-8''"+encodeURIComponent(item.name),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
  res.end(item.bytes);return;
 }
 if(req.method==='POST'&&route==='/api/material-analysis'){
  const a=await body(req),project=id(a.projectId),engine=require('./paper-analysis');
  if(!a.save)return reply(res,200,await engine.read(store,project,a,true));
  const result=store.mutate(project,a.baseRevision,a.requestId,{...a,tool:'web-series'},
    s=>{engine.record(store,s,project,a.analysis,a.expectedRunId)});
  return reply(res,200,{...result,project:store.get(project)});
 }
 if(req.method==='GET'&&route==='/api/materials'){return reply(res,200,require('./material-service').create(store).read(u.searchParams.get('project'),u.searchParams.get('id')))}
 if(req.method==='GET'&&route==='/api/material-preview'){return reply(res,200,await require('./material-service').create(store).preview(u.searchParams.get('project'),u.searchParams.get('id')))}
 if(req.method==='POST'&&route==='/api/writing-rule'){const a=await body(req);const result=store.mutate(a.projectId,a.baseRevision,a.requestId,{tool:'web-writing-rule',...a},s=>paperPresets.organize(s,a));return reply(res,200,{...result,project:store.get(a.projectId)})}
 if(req.method==='POST'&&route==='/api/assets'){
 const b=await body(req),m=await manifest(b.project),category=categories[b.category];if(!category)fail('请选择文件类别');safeName(b.name);if(typeof b.data!=='string'||!b.data.length||b.data.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(b.data))fail('文件内容无效');const buffer=Buffer.from(b.data,'base64');if(buffer.length>20*1024*1024)fail('单文件上限20MB',413);
 if(b.reuseDocument===true&&b.category==='参考资料'){
  const prior=require('./document-figures').existingUpload(store,m.id,b,buffer);
  if(prior)return reply(res,200,{...prior,reused:true});
 }
 const aid='a-'+crypto.randomBytes(8).toString('hex'),folder=path.join(m.root,category,aid);await fsp.mkdir(folder,{recursive:true});await fsp.mkdir(path.join(folder,'原文件'));const file=path.join(folder,'原文件',b.name);await fsp.writeFile(file,buffer,{flag:'wx'});const a={id:aid,project:m.id,name:b.name,category:b.category,size:buffer.length,sha256:crypto.createHash('sha256').update(buffer).digest('hex'),path:file,part:typeof b.part==='string'?b.part.slice(0,180):'',note:typeof b.note==='string'?b.note.slice(0,2000):'',createdAt:new Date().toISOString()};await fsp.writeFile(path.join(folder,'_资产记录.json'),JSON.stringify(a,null,2),{flag:'wx'});store.addAsset(a);const textIndex=await assetSearch.index(m.id,a.id);return reply(res,201,{...a,textIndex});
 }
 if(req.method==='GET'&&route==='/api/assets'){const pid=id(u.searchParams.get('project'));await manifest(pid);return reply(res,200,store.assets(pid))}
 if(req.method==='GET'&&['/api/paper-docx-image','/api/paper-docx-original'].includes(route)){
  const original=route==='/api/paper-docx-original',item=require('./paper-docx').stored(store,u.searchParams.get('project'),u.searchParams.get('sha'),original);
  res.writeHead(200,{'Content-Type':original?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'image/png','X-Content-Type-Options':'nosniff',...(original?{'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(item.name)}:{'Cache-Control':'private, max-age=3600'})});res.end(Buffer.from(item.bytes));return;
 }
 if(req.method==='GET'&&route==='/api/file'){const a=store.assets(u.searchParams.get('project')).find(x=>x.id===u.searchParams.get('id'));if(a?.storage==='material-sqlite'){const item=require('./material-files').get(store,a.project,a.id);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(a.name),'X-Content-Type-Options':'nosniff'});res.end(item.bytes);return} if(a?.storage==='sqlite'){const item=require('./paper-media').get(store,a.project,a.id,'original',req.headers['if-none-match']);res.writeHead(item.notModified?304:200,{'Content-Type':item.type,'ETag':item.etag,'Cache-Control':'private, max-age=3600','X-Content-Type-Options':'nosniff'});res.end(item.bytes);return}if(a?.path){const m=await manifest(u.searchParams.get('project')),fp=storage.within(m.root,a.path),inline=u.searchParams.get('inline')==='1',mime=({'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp'})[path.extname(a.name).toLowerCase()];res.writeHead(200,{'Content-Type':inline&&mime?mime:'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(a.name),'X-Content-Type-Options':'nosniff'});fs.createReadStream(fp).pipe(res);return}const m=await manifest(u.searchParams.get('project')),aid=u.searchParams.get('id');if(!/^a-[a-f0-9]{16}$/.test(aid||''))fail('无效资产');for(const cat of Object.values(categories)){try{const meta=JSON.parse(await fsp.readFile(path.join(m.root,cat,aid,'_资产记录.json'),'utf8'));const fp=path.join(m.root,cat,aid,'原文件',safeName(meta.name));const inline=u.searchParams.get('inline')==='1',mime=({'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp'})[path.extname(meta.name).toLowerCase()];res.writeHead(200,{'Content-Type':inline&&mime?mime:'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(meta.name),'X-Content-Type-Options':'nosniff'});fs.createReadStream(fp).pipe(res);return}catch(e){if(e.code!=='ENOENT')throw e}}fail('文件不存在',404)}
 if(!['GET','HEAD'].includes(req.method))fail('不支持的操作',405);const item=staticFiles[route];if(!item)fail('页面不存在',404);const data=await fsp.readFile(path.join(__dirname,item[0]));res.writeHead(200,{'Content-Type':item[1],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:data);
}catch(e){reply(res,e.status||(e.code==='ENOENT'?404:500),{error:(e.status||req.url.startsWith('/api/presentation')||req.url.startsWith('/api/asset-')||req.url.startsWith('/api/reference-pdf')||req.url.startsWith('/api/material')||req.url.startsWith('/api/approvals')||req.url.startsWith('/api/claims')||req.url.startsWith('/api/discussion-review'))?e.message:e.code==='ENOENT'?'项目或文件不存在':'保存未完成，请检查本地服务'})}});
server.on('error',e=>{console.error(e.message);process.exitCode=1});server.listen(PORT,'127.0.0.1',()=>console.log('Local: http://127.0.0.1:'+PORT));
