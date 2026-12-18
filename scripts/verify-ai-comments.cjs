'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const P=require('../paper-presets'),anchors=require('../comment-anchors'),presentation=require('../presentation-workspace');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
async function run(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'ai-notes-'));
 process.env.XUZHANG_DATA_ROOT=process.env.XUZHANG_CATALOG_ROOT=root;
 const store=require('../store').openStore(root,{skipLegacyImport:true});
 const client=new Client({name:'annotations',version:'1'});let seq=0;
 try {
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve(__dirname,'../mcp-server.js')],env:process.env,stderr:'ignore'}));
  for(const [i,preset] of P.presets.entries()){
   const id='p-'+(990+i).toString(16).padStart(16,'0'),input=P.template(preset.id),draft='重复。重复。唯一现象。';
   input.内容[0].草稿=draft;
   store.addProject({id,root,name:preset.name,input});
   const {state}=store.get(id),family=P.workspaceFamily(state);
   assert.equal(P.hasMentorComments(state),['research','methods','review'].includes(preset.type));
   store.mutate(id,1,'seed-'+id,{},s=>{
    if(family==='presentation'){
     const d=presentation.read(s);d.slides=[{id:'page-1',nodeId:'I-0',title:'第一页',screen:draft,notes:'讲稿',claim:'',purpose:'',visual:'',transition:'',layout:'text',seconds:40,assetIds:[],sources:[]}];presentation.save(s,d,presentation.base(s),[]);
    }else if(family==='software'){
     require('../software-board').apply(s,{action:'task',requestId:'seed-task',title:'需求',request:draft,reason:'测试'});
    }else if(family!=='drama'){
     s.paperWorkflow={version:1,active:'manuscript',nodes:{'I-0':{introManuscript:{draft}}},history:[]};
    }
   });
   const call=async(name,args={})=>{const r=await client.callTool({name,arguments:{projectId:id,...args}});assert(!r.isError,r.content[0].text);return JSON.parse(r.content[0].text)};
   await call('select_project');
   const directory=await call('read_ai_comment_targets');
   const host=directory.items.find(h=>h.preview===draft);assert(host,preset.id+' missing target');
   assert.equal((await call('read_ai_comment_targets',{target:host.target})).text,draft);
   const item={issueKey:'verify-claim',target:host.target,quote:'唯一现象',problem:'结论没有指出比较对象。',solution:'写明与哪个工况比较。'};
   const args={baseRevision:2,requestId:'save-test-'+id,reason:'核对批注',items:[item,{...item,issueKey:'repeat',quote:'重复'},{...item,issueKey:'old',quote:'过时表述'},{issueKey:'overall',problem:'全篇顺序需要讨论。',solution:'按正文顺序调整各面板。'}]};
   const r=await call('save_ai_comments',args);
   assert.deepEqual(r.items.map(i=>i.status),['created','chat','chat','chat']);assert.equal(r.items[3].solution,args.items[3].solution);assert.equal(r.revision,3);
   assert.deepEqual(await call('save_ai_comments',args),r);
   await assert.rejects(call('save_ai_comments',{...args,requestId:'stale-'+id}),/版本冲突/);
   const list=await call('read_comments',{mode:'list'});assert.equal(list.items[0].authorRole,'ai');assert.equal(list.items[0].id,r.items[0].id);
   const review=await call('read_comments',{ids:[r.items[0].id],context:'quote'});assert.equal(review.items[0].problem,item.problem);
   const repeat=await call('save_ai_comments',{...args,requestId:'again-'+id,baseRevision:3});assert.equal(repeat.items[0].status,'existing');assert.equal(repeat.revision,3);
   const offset=await call('save_ai_comments',{...args,requestId:'repeat-'+id,baseRevision:3,items:[{...item,issueKey:'repeat',quote:'重复',start:3}]});assert.equal(offset.items[0].status,'created');
   if(host.target.kind==='manuscript'||host.target.kind==='presentation'){
    const c=store.get(id).state.comments[0],h=anchors.manuscriptHosts(store.get(id).state).find(h=>h.text===draft);
    assert.equal(anchors.resolve(c,[h]).start,draft.indexOf(c.quote));
    assert.equal(anchors.resolve(c,[{...h,text:'前缀'+draft}]).start,draft.indexOf(c.quote)+2);
    assert.equal(anchors.resolve(c,[{...h,text:c.quote+c.quote}]),null);assert.equal(anchors.resolve(c,[{...h,text:'新段落'}]),null);
   }
   const changed=store.get(id);changed.state.overrides[r.items[0].id]={deletedAt:new Date().toISOString()};
   store.save({id,state:changed.state,baseRevision:4,requestId:'del-test-'+id});
   const deleted=await call('save_ai_comments',{...args,requestId:'deleted-'+id,baseRevision:5,items:[item,{...item,issueKey:'another-key'}]});assert.deepEqual(deleted.items.map(x=>x.status),['resolved','resolved']);assert.equal(deleted.revision,5);
   assert.equal((await call('read_comments',{mode:'list'})).items.length,1);seq++;
  }
  console.log('PASS '+seq+' templates; real MCP and SQLite; exact/ambiguous/stale selection, mixed chat feedback, replay, deletion and revision conflicts');
 }finally{await client.close();store.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
