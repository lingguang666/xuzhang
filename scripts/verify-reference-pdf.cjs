'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const crypto=require('node:crypto');
const {openStore}=require('../store');
const {catalog,open,attach}=require('../reference-pdf');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const id='p-1234567890abcdef',other='p-234567890abcdef1';
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'paper-pdf-'));
const paper=path.join(temp,'paper'),root=path.join(paper,'续章资料');
const title='Comparing the development of two patterns';
function file(target,bytes){fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes);return target;}
function pdf(label){
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>'];
 let text='%PDF-1.4\n%'+label+'\n',table='0000000000 65535 f \n';
 objects.forEach((o,i)=>{table+=String(text.length).padStart(10,'0')+' 00000 n \n';text+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});
 const offset=text.length;
 return Buffer.from(text+'xref\n0 4\n'+table+'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n'+offset+'\n%%EOF\n');
}
const input={目标:'test',内容:[{名称:'引言',草稿:''}]};
const get=(s,n)=>catalog(s,id,{collect:true}).items.find(r=>r.number===n);
function test(){
 let store=openStore(root);
 try{
  store.addProject({id,name:'paper',root:'.',storageLayout:'project-relative-v1',input});
  const bib=['[1] Doe J. '+title+'[J]. A Journal, 2025.',
   '[2] Li H. Original requiring manual upload[J]. A Journal, 2024.',
   '[3] Zhang X. A report concerning exchange rates[J]. doi:10.1234/publication.31.',
   '[4] Wang R. 一个存在两个可能原件的题目[J]. 学报, 2022.',
   '[5] Liu X. This belongs to another project[J]. A Journal, 2023.'];
  store.mutate(id,1,'fixture-bibliography',{},s=>{
   s.paperWorkflow={version:1,active:'manuscript',nodes:{},history:[],references:bib.join('\n')};
   const M=require('../material-records'),r={...M.empty('m-reference-one'),type:'文献',title:'已知的材料记录条目'};
   s.materialRecords={[r.id]:r};
  });
  const original=file(path.join(paper,'文献',title+'.pdf'),pdf('a'));
  file(path.join(paper,'文献','10.1234_publication.31.pdf'),pdf('b'));
  file(path.join(paper,'文献','A','一个存在两个可能原件的题目.pdf'),pdf('c'));
  file(path.join(paper,'文献','B','一个存在两个可能原件的题目.pdf'),pdf('d'));
  file(path.join(paper,'文献','1.pdf'),pdf('number'));
  file(path.join(paper,'文献','Original requiring manual upload.pdf'),Buffer.from('not-a-PDF'));
  file(path.join(paper,'文献','保存的无关文档.pdf'),pdf('other'));
  file(path.join(temp,'other','This belongs to another project.pdf'),pdf('e'));
  file(path.join(root,'02_参考资料','已知的材料记录条目.pdf'),pdf('f'));
  const value=catalog(store,id,{collect:true});
  assert.equal(value.collected,3);
  assert.equal(value.items.length,6);
  assert.equal(get(store,3).status,'ready');
  assert.equal(get(store,4).status,'missing');
  assert.equal(get(store,5).status,'missing');
  assert.equal(value.items.find(r=>r.materialId==='m-reference-one').status,'ready');
  assert.equal(catalog(store,id,{collect:true}).collected,0);
  assert.equal(store.assets(id).length,3);
  const first=get(store,1),second=get(store,2);
  assert.equal(first.status,'ready');assert.equal(second.status,'missing');
  assert(first.path.startsWith(value.folder+path.sep));assert.notEqual(first.path,original);
  assert.deepEqual(open(store,id,first.assetId).bytes,pdf('a'));assert.deepEqual(fs.readFileSync(original),pdf('a'));
  file(original,pdf('revised elsewhere'));
  assert.equal(get(store,1).assetId,first.assetId);
  assert.deepEqual(open(store,id,first.assetId).bytes,pdf('a'));
  assert.equal(first.url,'/api/reference-pdf?project='+id+'&assetId='+first.assetId);
  assert.throws(()=>open(store,other,first.assetId));
  for(const name of ['../x.pdf','..\\x.pdf','x:foo.pdf','CON.pdf','file.txt']){
   assert.throws(()=>attach(store,id,{name,bytes:pdf('x')}));
  }
  for(const bytes of [Buffer.from('bad'),Buffer.from('%PDF-1.4\n1 0 obj\nendobj\n'),Buffer.alloc(0)]){
   assert.throws(()=>attach(store,id,{name:'a.pdf',bytes}));
  }
  assert.throws(()=>attach(store,id,{name:'x.pdf',bytes:pdf('x'),id:'not-a-card'}));
  const upload={name:'manual.pdf',bytes:pdf('manual'),id:second.id};
  const saved=attach(store,id,upload);
  assert.equal(saved.collected,1);assert.equal(attach(store,id,upload).collected,0);
  assert.equal(get(store,2).status,'ready');assert.equal(store.assets(id).length,4);
  assert.equal(attach(store,id,{name:'same.pdf',bytes:upload.bytes}).collected,0);
  assert.equal(store.assets(id).length,4);assert.equal(store.get(id).revision,2);
  assert.throws(()=>attach(store,id,{...upload,bytes:pdf('other')}));
  const before=store.get(id).revision;
  store.mutate(id,before,'reorder-refs',{},s=>{s.paperWorkflow.references=bib.map(line=>line.replace('[2]','[22]')).join('\n');});
  assert.equal(get(store,22).id,second.id);assert.equal(get(store,22).status,'ready');
  const stored=store.db.prepare('SELECT body FROM assets').all().map(r=>JSON.parse(r.body));
  assert(stored.every(a=>!path.isAbsolute(a.path)));
  store.close();store=null;
  const moved=path.join(temp,'moved','续章资料');fs.mkdirSync(path.dirname(moved));
  assert([root,moved].every(dir=>path.resolve(dir).startsWith(path.resolve(temp)+path.sep)));
  fs.renameSync(root,moved);
  store=openStore(moved);
  const transfer=get(store,22);
  assert(transfer.path.startsWith(moved+path.sep));
  assert.deepEqual(open(store,id,transfer.assetId).bytes,pdf('manual'));
  file(transfer.path,pdf('changed'));
  assert.throws(()=>open(store,id,transfer.assetId));
  assert.equal(get(store,22).status,'missing');
  fs.unlinkSync(transfer.path);assert.equal(get(store,22).status,'missing');
  assert.equal(attach(store,id,upload).collected,1);
  assert.equal(get(store,22).status,'ready');
  assert.equal(catalog(store,id,{collect:true}).items.length,6);
  const sameTitle='Two references with identical titles';
  store.mutate(id,store.get(id).revision,'same-title',{},s=>{
   s.paperWorkflow.references='[1] Doe J. '+sameTitle+'[J]. 2025.\n[2] Yang J. '+sameTitle+'[J]. 2024.';
  });
  attach(store,id,{id:get(store,1).id,name:sameTitle+'.pdf',bytes:pdf('only one reference')});
  assert.equal(get(store,1).status,'ready');assert.equal(get(store,2).status,'missing');
 }finally{store?.close();}
}
function legacy(){
 const base=path.join(temp,'legacy'),store=openStore(base);
 try{
  for(const project of [id,other]){
   store.addProject({id:project,name:project,root:path.join(base,project),input});
  }
  const fileA=file(path.join(base,id,'02_参考资料','a-0000000000000001','原文件','paper.pdf'),pdf('legacy'));
  const a={project:id,id:'a-0000000000000001',path:fileA,name:'paper.pdf',category:'参考资料',sha256:hash(pdf('legacy'))};
  store.addAsset(a);
  assert.equal(catalog(store,id,{collect:true}).collected,0);
  assert.equal(catalog(store,id).items[0].assetId,a.id);assert.deepEqual(open(store,id,a.id).bytes,pdf('legacy'));
  const extra=file(path.join(base,id,'06_其他','a-0000000000000003','原文件','source.pdf'),pdf('extra'));
  store.addAsset({...a,id:'a-0000000000000003',name:'source.pdf',path:extra,category:'其他',sha256:hash(pdf('extra'))});
  const recovered=catalog(store,id,{collect:true});
  assert.equal(recovered.collected,1);assert.equal(recovered.items.length,2);
  assert(recovered.items.find(x=>x.name==='source.pdf').path.includes('02_参考资料'));
  assert.equal(catalog(store,id,{collect:true}).collected,0);
  assert.equal(catalog(store,id).items.filter(x=>x.status==='ready').length,2);
  const source=file(path.join(temp,'selected.pdf'),pdf('selected'));
  const args={projectId:id,path:source,note:'来自指定的文件'};
  const imported=require('../reference-pdf').importFile(store,args);
  assert(imported.path.startsWith(path.join(base,id,'02_参考资料')));
  assert.deepEqual(open(store,id,imported.assetId).bytes,pdf('selected'));
  assert(!imported.reused);assert.deepEqual(require('../reference-pdf').importFile(store,args),{...imported,reused:true});
  assert.throws(()=>require('../reference-pdf').importFile(store,{...args,path:'selected.pdf'}));
  assert.throws(()=>open(store,other,a.id));
  store.addAsset({...a,id:'a-0000000000000002',project:other});
  assert.equal(catalog(store,other,{collect:true}).items[0].status,'missing');
  assert.throws(()=>open(store,other,'a-0000000000000002'));
  const folder=path.join(base,other,'02_参考资料');
  fs.mkdirSync(path.dirname(folder),{recursive:true});
  const realpath=fs.realpathSync;
  try{
   try{fs.symlinkSync(path.dirname(fileA),folder,'junction');}
   catch(e){
    if(e.code!=='EPERM')throw e;
    // Restricted Windows sessions cannot create junctions. Exercise the same
    // realpath check with an equivalent out-of-project resolution.
    fs.mkdirSync(folder);fs.realpathSync=(p,...args)=>p===folder?path.dirname(fileA):realpath(p,...args);
   }
   assert.throws(()=>attach(store,other,{name:'unsafe.pdf',bytes:pdf('x')}),/不属于本项目/);
  }finally{fs.realpathSync=realpath;}
  assert.equal(fs.readdirSync(path.dirname(fileA)).length,1);
 }finally{store.close();}
}
try{test();legacy();console.log('PASS scoped PDF collection, manual attachment, ambiguous matches, stale files, deduplication and relocation');}
finally{fs.rmSync(temp,{recursive:true,force:true,maxRetries:3});}
