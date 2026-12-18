const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const http=require('node:http'),{Readable}=require('node:stream');
async function main(){
 const area=fs.mkdtempSync(path.join(os.tmpdir(),'directory-web-'));
 process.env.XUZHANG_CATALOG_ROOT=process.env.XUZHANG_DATA_ROOT=path.join(area,'index');
 const folder=path.join(area,'project');fs.mkdirSync(folder);
 let handler;
 http.createServer=fn=>{handler=fn;return {on(){},listen(){}}};
 require('../server');
 async function request(url,data){
  const req=Readable.from(data?[Buffer.from(JSON.stringify(data))]:[]);
  Object.assign(req,{url,method:data?'POST':'GET',headers:{host:'127.0.0.1:4318',origin:'http://127.0.0.1:4318','content-type':'application/json','x-xuzhang-client':'local-ui'}});
  let status,body;await handler(req,{writeHead(n){status=n},end(data){body=JSON.parse(data)}});
  assert(status>=200&&status<300,JSON.stringify(body));return body;
 }
 const project=await request('/api/projects',{format:'xuzhang-project-v1',目标:'验收',项目名称:'网页初始化验收',内容:[{名称:'引言',草稿:'网页创建的独立初稿'}],workflowMode:'flexible',projectDirectory:folder,storageConfirmed:true,requestId:'web-initialize-project'});
 assert.equal(project.root,path.join(folder,'续章资料'));
 assert.equal((await request('/api/project-directories')).find(x=>x.id===project.id).dir,project.root);
 assert.equal((await request('/api/project-directories/attach',{projectDirectory:folder})).id,project.id);
 const store=require('../store').openStore(project.root);
 try{assert.equal(store.get(project.id).state.project.input.内容[0].草稿,'网页创建的独立初稿');assert.equal(store.list().length,1)}finally{store.close()}
 console.log('PASS web request handlers: initialize at chosen directory, list and attach same database');
}
main().catch(e=>{console.error(e);process.exitCode=1});
