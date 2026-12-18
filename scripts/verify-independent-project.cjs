const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
(async()=>{
 const base=fs.mkdtempSync(path.join(require('os').tmpdir(),'portable-project-')),home=path.join(base,'registry'),folder=path.join(base,'原位置'),moved=path.join(base,'移动后');fs.mkdirSync(folder);
 const client=new Client({name:'acceptance',version:'1'});
 const tool=async(name,args)=>{const r=await client.callTool({name,arguments:args});assert(!r.isError,r.content[0].text);return JSON.parse(r.content[0].text)};
 await client.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve(__dirname,'../mcp-server.js')],env:{...process.env,XUZHANG_DATA_ROOT:home,XUZHANG_CATALOG_ROOT:home},stderr:'pipe'}));
 try{
 const input={requestId:'independent-test',name:'独立库验收',projectDirectory:folder,storageConfirmed:true,workflowMode:'flexible'};
 const result=await tool('create_project',input);const projectId=result.projectId;
 assert(fs.existsSync(result.database));assert.equal((await tool('create_project',input)).projectId,projectId);
 assert.equal((await tool('read_project',{mode:'current'})).projectId,projectId);
 const dataFile=path.join(base,'points.csv');fs.writeFileSync(dataFile,'time,value\n0,42');
 const imported=await tool('import_material_file',{projectId,path:dataFile});
 assert(imported.assetId||JSON.stringify(imported).includes('a-'));
 const csvDir=path.join(folder,'续章资料','03_数据');assert(fs.readFileSync(path.join(csvDir,fs.readdirSync(csvDir)[0],'points.csv'),'utf8').includes('42'));
 const trial=await tool('read_argument_draft',{projectId,view:'analysis',analysis:{title:'独立项目',originName:'记录起点',unit:'u',start:0,end:1,interval:1,threshold:42,sources:[{assetId:imported.assetId,label:'样本',caseId:'A',timeColumn:1,valueColumn:2}]}});
 assert.equal(trial.run.result.series[0].duration,1);
 const r=await tool('read_bibliography',{projectId});
 await tool('save_bibliography',{projectId,baseRevision:r.revision,requestId:'write-test-local',reason:'验收',expectedText:'',text:'[1] 本地文献'});
 assert.equal(path.dirname(folder),base);assert.equal(path.dirname(moved),base);fs.renameSync(folder,moved);
 await tool('read_template_capabilities',{groups:['maintenance']});
 await tool('relocate_project',{projectId,projectDirectory:moved});
 assert(JSON.stringify(await tool('read_bibliography',{projectId})).includes('本地文献'));
 const old=new(require('node:sqlite').DatabaseSync)(path.join(home,'续章.sqlite'),{readOnly:true});assert(!old.prepare('select id from states where id=?').get(projectId));old.close();
 const secondHome=path.join(base,'fresh-install');const second=new Client({name:'fresh-install',version:'1'});
 await second.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve(__dirname,'../mcp-server.js')],env:{...process.env,XUZHANG_DATA_ROOT:secondHome,XUZHANG_CATALOG_ROOT:secondHome},stderr:'pipe'}));
 try{const attached=await second.callTool({name:'open_project_directory',arguments:{projectDirectory:moved}});
  assert(!attached.isError,attached.content[0].text);assert.equal(JSON.parse(attached.content[0].text).id,projectId);
  await second.callTool({name:'select_project',arguments:{projectId}});const read=await second.callTool({name:'read_bibliography',arguments:{projectId}});assert(read.content[0].text.includes('本地文献'));
 }finally{await second.close()}
 console.log('PASS public create, retry, auto-select, separate db, live MCP write and reopen after move');
 }finally{await client.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
