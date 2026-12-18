'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),cp=require('node:child_process');
const P=require('../presentation-workspace');
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'presentation-test-')),store=require('../store').openStore(root,{skipLegacyImport:true}),id='p-1122334455667800';
 try{
  store.addProject({id,name:'Presentation fixture',root,input:require('../paper-presets').template('presentation')});
  const png=path.join(root,'evidence.png');fs.writeFileSync(png,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lL8AAAAASUVORK5CYII=','base64'));
  const asset=await require('../paper-media').importImage(store,{projectId:id,path:png});
  let row=store.get(id),doc=P.read(row.state);assert(P.active(row.state));
  doc.slides=[{id:'page-1',nodeId:'I-0',title:'Evidence first',claim:'A test claim',screen:'Visible text',notes:'Matching spoken explanation.',purpose:'Explain evidence',visual:'Photo',transition:'Next question',layout:'split',seconds:50,assetIds:[asset.assetId],sources:['fixture-source']},{id:'page-2',nodeId:'I-1',title:'Second page',claim:'',screen:'Second text',notes:'Second explanation.',purpose:'Compare',visual:'Text',transition:'',layout:'text',seconds:40,assetIds:[],sources:[]}];
  const stale=P.base(row.state);store.mutate(id,row.revision,'presentation-save-fixture',{},s=>P.save(s,doc,stale,store.assets(id)));
  row=store.get(id);assert.throws(()=>P.save(structuredClone(row.state),doc,stale,store.assets(id)),/更新/);
  const bad=structuredClone(doc);bad.slides[1].id=bad.slides[0].id;assert.throws(()=>P.validate(row.state,bad,store.assets(id)));
  bad.slides[1].id='page-2';bad.slides[1].assetIds=['a-other-project'];assert.throws(()=>P.validate(row.state,bad,store.assets(id)));
  const empty=structuredClone(doc);empty.slides[1].notes='';assert(P.issues(empty).items.length);
  for(const format of ['pptx','docx']){await assert.rejects(require('../presentation-export.cjs').exportFile(store,id,undefined,format),e=>e.status===400);const out=await require('../presentation-export.cjs').exportFile(store,id,row.revision,format);assert(out.bytes.length>1000);fs.writeFileSync(path.join(root,'actual.'+format),out.bytes)}
  const verify=`from pptx import Presentation\nfrom docx import Document\nfrom pathlib import Path\np=Path(__import__('sys').argv[1])\nd=Presentation(p/'actual.pptx')\nassert len(d.slides)==2\nassert d.slides[0].notes_slide.notes_text_frame.text=='Matching spoken explanation.'\nassert d.slides[1].notes_slide.notes_text_frame.text=='Second explanation.'\nassert any(s.shape_type==13 for s in d.slides[0].shapes)\nassert any(s.has_text_frame and s.text=='Visible text' for s in d.slides[0].shapes)\ntext='\\n'.join(x.text for x in Document(p/'actual.docx').paragraphs)\nassert 'Matching spoken explanation.' in text and 'Second explanation.' in text\n`;
  fs.writeFileSync(path.join(root,'verify.py'),verify);cp.execFileSync(require('../runtime.cjs').python,[path.join(root,'verify.py'),root],{windowsHide:true});
  await assert.rejects(require('../presentation-export.cjs').exportFile(store,id,row.revision-1,'pptx',true),/版本/);
  const localId='a-1222334455667808',hash=require('node:crypto').createHash('sha256').update(fs.readFileSync(png)).digest('hex');
  store.addAsset({id:localId,project:id,path:png,name:'evidence.png',sha256:hash});
  const exporter=require('../presentation-export.cjs');
  assert.deepEqual(exporter.image(store,id,localId).bytes,fs.readFileSync(png));
  fs.writeFileSync(png,'测试已被本地替换的来源');
  assert.throws(()=>exporter.image(store,id,localId),e=>e.status===409);
  console.log('PASS presentation: validation, ownership, version conflicts, real PPTX editable text/images/notes and paired Word script');
 }finally{store.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
