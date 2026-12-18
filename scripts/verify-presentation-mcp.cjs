'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js'),{StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'presentation-mcp-')),store=require('../store').openStore(root,{skipLegacyImport:true}),id='p-1122334455667801';
 store.addProject({id,name:'MCP presentation fixture',root,input:require('../paper-presets').template('presentation')});
 const client=new Client({name:'presentation-test',version:'1'});
 try{await client.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve(__dirname,'../mcp-server.js')],env:{...process.env,XUZHANG_DATA_ROOT:root,XUZHANG_CATALOG_ROOT:root},stderr:'ignore'}));
  const call=async(name,args)=>{const r=await client.callTool({name,arguments:args});let data;try{data=JSON.parse(r.content[0].text)}catch{data=r.content[0].text}return {error:!!r.isError,data}};
  await call('select_project',{projectId:id});let read=await call('read_presentation',{projectId:id});assert(!read.error,JSON.stringify(read));
  const page=n=>({id:'page-'+n,nodeId:'I-0',title:'Page '+n,claim:'',screen:'Screen '+n,notes:'Long notes '+n,purpose:'Question',visual:'Text',transition:'',layout:'text',seconds:35,assetIds:[],sources:[]});
  let result=await call('save_presentation',{projectId:id,baseRevision:read.data.revision,expectedVersion:read.data.expectedVersion,requestId:'create-presentation-1',reason:'fixture',patches:[page(1),page(2)]});assert(!result.error,JSON.stringify(result));
  read=await call('read_presentation',{projectId:id});assert.equal(read.data.slides.length,2);assert(!('notes' in read.data.slides[0]));
  const args={projectId:id,baseRevision:read.data.revision,expectedVersion:read.data.expectedVersion,requestId:'patch-presentation-1',reason:'fixture patch',patches:[{id:'page-1',notes:'Changed only this page'}],order:['page-2','page-1']};
  result=await call('save_presentation',args);assert(!result.error,JSON.stringify(result));assert.deepEqual(await call('save_presentation',args),result);
  const details=await call('read_presentation',{projectId:id,slideIds:['page-1']});assert.equal(details.data.slides.length,1);assert.equal(details.data.slides[0].notes,'Changed only this page');
  assert.equal(store.get(id).state.presentation.slides[0].notes,'Long notes 2');
  const snapshot=JSON.stringify(store.get(id));assert((await call('save_presentation',{...args,requestId:'stale-presentation-1'})).error);assert.equal(JSON.stringify(store.get(id)),snapshot);
  const ctx={projectId:id,nodeId:'I-0',sectionId:'ppt:page-1:notes'};
  const patch=await call('save_presentation',{projectId:id,baseRevision:store.get(id).revision,expectedVersion:details.data.expectedVersion,requestId:'patch-presentation-marks',reason:'duplicate words',patches:[{id:'page-1',notes:'same / same'}]});
  assert(!patch.error,JSON.stringify(patch));
  for(const [mode,edits] of [['color',{start:7,quote:'same',color:'#346cbd'}],['strike',{start:7,quote:'same',enabled:true}]]){
   const target=mode==='color'?{...ctx,kind:'manuscript',mode}:{...ctx,mode};
   const original=await call('read_text_marks',target);assert(!original.error,JSON.stringify(original));
   const result=await call('set_text_marks',{...target,baseRevision:original.data.revision,expectedVersion:original.data.version,requestId:'test-ppt-'+mode,reason:'mark second occurrence',edits:[edits]});
   assert(!result.error,JSON.stringify(result));
   const marked=await call('read_text_marks',target);assert.equal((marked.data.colors||marked.data.strikes)[0].start,7);
   const other=await call('read_text_marks',{...target,sectionId:'ppt:page-2:notes'});assert.equal((other.data.colors||other.data.strikes).length,0);
  }
  const reviewed=await call('save_presentation',{projectId:id,baseRevision:store.get(id).revision,expectedVersion:require('../presentation-workspace').base(store.get(id).state),requestId:'set-review-data',reason:'review fixtures',patches:[
    {id:'page-2',title:'表面温度（ST）',screen:'图1 温度下降，200 ℃',notes:'图1显示温度下降到200 °C。观察持续。'},
    {id:'page-1',title:'表层温度（ST）',screen:'图3 温度上升，250 ℃',notes:'见图4，温度下降到200 ℃。'}]});
  assert(!reviewed.error,JSON.stringify(reviewed));
  const findings=await call('read_final_review',{projectId:id});assert(!findings.error);
  for(const kind of ['术语','图表编号','屏幕与讲稿'])assert(findings.data.findings.some(f=>f.kind===kind&&f.page===2&&f.slideId==='page-1'));
  assert(!findings.data.findings.some(f=>f.page===1));
  const first=await call('read_presentation',{projectId:id,review:true,limit:1});
  assert.deepEqual(first.data.findings,findings.data.findings.slice(0,1));assert.equal(first.data.nextOffset,1);
  assert(!JSON.stringify(first.data).includes('观察持续'));
  const exported=await call('export_document',{projectId:id,revision:store.get(id).revision,format:'pptx',outputDirectory:root});
  assert(!exported.error,JSON.stringify(exported));assert.equal(fs.readFileSync(exported.data.path).subarray(0,2).toString(),'PK');
  console.log('PASS PPT colors/strikes read and write through MCP on repeated words within a slide field');
  console.log('PASS presentation MCP: compact directory, selected full pages, partial merges, ordering, replay and stale-write rejection');
 }finally{await client.close();store.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
