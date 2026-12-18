'use strict';
// Isolated store and synthetic pixels. This test never starts a workstation server.
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');

async function verify(){
 const temp=fs.mkdtempDisposableSync(path.join(os.tmpdir(),'album-import-'));
 const root=temp.path;
 process.env.XUZHANG_DATA_ROOT=process.env.XUZHANG_CATALOG_ROOT=process.env.XUZHANG_WIKI_ROOT=root;
 const store=require('../store').openStore(root),media=require('../paper-media'),{importBatch}=require('../image-album-import');
 const projectId='p-1234123412341234',other='p-5656565656565656';
 const call=patch=>importBatch(store,{projectId,...patch});
 const get=()=>store.get(projectId),assets=()=>store.assets(projectId);
 const picture=(name,tag=name)=>{
  const target=path.join(root,'sources',name);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  fs.writeFileSync(target,Buffer.concat([pixel,Buffer.from(tag)]));
  return target;
 };
 const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
 function web(file,id,missing=false){
  const src=path.join(root,'web',id,path.basename(file));
  fs.mkdirSync(path.dirname(src),{recursive:true});
  if(!missing)fs.copyFileSync(file,src);
  store.addAsset({project:projectId,id,category:'图片',name:path.basename(file),path:src,sha256:hash(file),size:fs.statSync(file).size});
 }
 const canDecode=spawnSync(require('../runtime.cjs').python,['-c','from PIL import Image'],{windowsHide:true}).status===0;
 try{
  for(const id of [projectId,other])store.addProject({id,root,name:'图集测试',input:require('../paper-presets').template('paper-research')});
  const untouched=store.get(other),original=get();
  const groups=['甲/现场','乙/现场'].map(d=>[10,1,2].map(i=>picture(d+'/IMG_'+i+'.png')));
  const directory=path.join(root,'sources');
  fs.writeFileSync(path.join(directory,'note.txt'),'not an image');
  const folder={directory,recursive:true,previewOnly:true};
  assert.equal((await call(folder)).planned,2);
  await assert.rejects(call({...folder,recursive:false}),/没有/);
  await assert.rejects(call({...folder,paths:groups[0]}),/单独/);
  assert.deepEqual(get(),original);assert.equal(assets().length,0);
  const duplicate=picture('副本.png','甲/现场/IMG_1.png'),curve=picture('温度曲线.png');
  const missing=path.join(root,'缺失.png'),paths=[...groups.flat(),duplicate,curve,missing];
  web(groups[0][1],'a-1234123412341234');
  web(groups[1][0],'a-5656565656565656',true);
  const batch={paths,baseRevision:original.revision,requestId:'paper-batch-0001',reason:'按文件夹整理图集'};
  const preview=await call({paths,previewOnly:true});
  assert.equal(preview.planned,2);
  assert.deepEqual(preview.groups.map(g=>g.count),[3,3]);
  assert.equal(new Set(preview.groups.map(g=>g.title)).size,2);
  assert(preview.groups.every(g=>g.first==='IMG_1.png'));
  assert.equal(preview.loose,1);assert.equal(preview.failed,1);
  assert.equal(preview.reused,1);assert.equal(preview.duplicates,1);
  assert(!JSON.stringify(preview).includes(root));
  const one=await call({paths,albumTitle:'整合图集',previewOnly:true});
  assert.equal(one.planned,1);assert.equal(one.groups[0].count,6);
  await assert.rejects(call({path:paths[0],previewOnly:true}),/paths/);
  await assert.rejects(call({path:paths[0],...batch}),/paths/);
  await assert.rejects(call({paths}),/requestId/);
  await assert.rejects(call({...batch,baseRevision:3}),/版本/);
  assert.equal(assets().length,2);assert.deepEqual(get(),original);
  if(!canDecode){
   assert(!process.env.CI,'Pillow is required for CI thumbnail checks');
   console.log('PASS album grouping preview and stale-request guards. Install Pillow to verify thumbnail imports.');
   return;
  }
  const first=await call(batch);
  assert.equal(first.imported,6);assert.equal(first.reused,1);
  assert.equal(first.duplicates,1);assert.equal(first.failed,1);
  assert.equal(first.revision,original.revision+1);assert.equal(first.created.length,2);
  const records=get().state.materialRecords,byId=new Map(assets().map(a=>[a.id,a]));
  for(const item of first.created){
   const album=records[item.id],ids=album.links.map(e=>e.targetId);
   assert.equal(album.galleryCoverId,ids[0]);
   assert.deepEqual(ids.map(id=>byId.get(id).name),['IMG_1.png','IMG_2.png','IMG_10.png']);
   assert(!ids.includes('a-5656565656565656'));
  }
  for(const a of assets().filter(a=>a.storage==='sqlite'))assert(media.metadata(store,projectId,a.id).thumbnailSize>0);
  const count=assets().length;
  assert.equal(count,8);
  const repeatedPreview=await call({paths,previewOnly:true});
  assert.equal(repeatedPreview.planned,0);
  assert.equal(repeatedPreview.reused,7);
  const replay=await call(batch);
  assert.deepEqual(replay,first);
  await assert.rejects(call({...batch,paths:[picture('冲突.png')]}),/请求编号/);
  const same=await call({...batch,baseRevision:first.revision,requestId:'paper-batch-repeat'});
  assert.equal(same.imported,0);assert.equal(same.created.length,0);assert.equal(same.revision,first.revision);
  assert.equal(assets().length,count);
  const ref=await call({path:groups[0][0]});
  assert(ref.reused&&ref.url&&ref.markdown);
  const broken=picture('破损.png');
  fs.writeFileSync(broken,fs.readFileSync(broken).subarray(0,24));
  const two=[picture('一张.png'),picture('另一张.png'),broken,curve];
  const explicit=await call({...batch,paths:two,albumTitle:'组合检查',requestId:'paper-batch-explicit',baseRevision:same.revision});
  assert.equal(explicit.albumCount,1);assert.equal(explicit.created[0].title,'组合检查');
  assert.equal(explicit.created[0].count,2);assert.equal(explicit.failed,1);
  assert.equal(explicit.errors[0].index,3);assert.equal(explicit.loose,1);
  assert.deepEqual(get().state.blueprint,original.state.blueprint);
  // Simulate an unrelated edit between the last file write and album save.
  const pending={...batch,requestId:'paper-batch-stale',baseRevision:get().revision,
   paths:[picture('新增A.png'),picture('新增B.png')],albumTitle:'补充'};
  const beforeAlbums=structuredClone(get().state.materialRecords);
  const importOne=media.importImage;
  let changed=false;
  media.importImage=async(...args)=>{
   const result=await importOne(...args);
   if(!changed){
    changed=true;
    store.mutate(projectId,get().revision,'paper-test-edit',{},s=>{s.blueprint.goal='另一处改动'});
   }
   return result;
  };
  try{await assert.rejects(call(pending),/未完成组册.*版本/)}
  finally{media.importImage=importOne}
  assert.deepEqual(get().state.materialRecords,beforeAlbums);
  const recovered=await call({...pending,baseRevision:get().revision,requestId:'retry-grouped-01'});
  assert.equal(recovered.reused,2);assert.equal(recovered.imported,0);assert.equal(recovered.albumCount,1);
  assert.equal(get().state.blueprint.goal,'另一处改动');
  assert.deepEqual(store.get(other),untouched);assert.equal(store.assets(other).length,0);
  // A real MCP client should be able to send one folder name in place of a file list.
  const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
  const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
  const client=new Client({name:'album-test',version:'1'});
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve(__dirname,'../mcp-server.js')],env:{...process.env},stderr:'inherit'}));
  try{
   const invoke=async(name,fields={})=>{
    const res=await client.callTool({name,arguments:{projectId:other,...fields}});
    assert(!res.isError,name+' '+res.content[0].text.slice(0,150));return JSON.parse(res.content[0].text);
   };
   await invoke('select_project');
   const source=path.dirname(groups[0][0]);
   const planned=await invoke('import_paper_image',{directory:source,previewOnly:true});
   assert.equal(planned.planned,1);assert.equal(store.assets(other).length,0);
   const saved=await invoke('import_paper_image',{directory:source,baseRevision:planned.revision,requestId:'mcp-image-folder',reason:'整理指定文件夹'});
   assert.equal(saved.albumCount,1);assert.equal(saved.imported,3);
   const catalog=await invoke('read_materials');
   const item=catalog.records.find(r=>r.id===saved.created[0].id);
   assert.equal(item.album.count,3);assert(!item.links);
   const detail=await invoke('read_materials',{materialId:item.id});
   assert.equal(detail.record.links.length,3);
  }finally{await client.close()}
  console.log('PASS image album preview, natural order, thumbnails, cross-channel dedup, unavailable files, replay and project isolation');
 }finally{store.close();temp.remove()}
}
verify().catch(error=>{console.error(error);process.exitCode=1});
