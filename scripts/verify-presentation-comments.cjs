'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),P=require('../presentation-workspace');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'ppt-comments-')),store=require('../store').openStore(root,{skipLegacyImport:true}),id='p-1234567890abcdf1';
try{store.addProject({id,name:'PPT comments',root,input:require('../paper-presets').template('presentation')});
 const doc=P.read(store.get(id).state),slide=n=>({id:'page-'+n,nodeId:'I-0',title:'Slide '+n,screen:'same short quote',claim:'',notes:'Start KEEP end '+('long explanation '.repeat(100)),purpose:'',visual:'',transition:'',layout:'text',seconds:40,assetIds:[],sources:[]});doc.slides=[slide(1),slide(2)];
 store.mutate(id,1,'seed-ppt-comments',{},s=>{P.save(s,doc,P.base(s),[]);s.comments.push({id:'N-ppt-comment',author:'我',text:'Remove KEEP',quote:'KEEP',segments:[],status:'todo',workflowStage:'manuscript',workflowNode:'I-0',workflowTarget:{key:'rendered-draft',label:'Page 2 notes',sectionId:P.section('page-2','notes'),location:{kind:'presentation',slideId:'page-2',field:'notes'},start:6,end:10,previewSnapshot:doc.slides[1].notes}})});
 const reader=require('../comment-feed').createReader(store),args={projectId:id,ids:['N-ppt-comment'],context:'quote'};let r=reader.read(args);assert.equal(r.items[0].anchor.location.slideId,'page-2');assert(r.contexts[0].text.includes('KEEP'));assert(r.contexts[0].text.length<500);
 let row=store.get(id);store.mutate(id,row.revision,'replace-ppt-comment',{},s=>{const d=P.read(s);d.slides.reverse();d.slides[0].notes=d.slides[0].notes.replace('KEEP','');P.save(s,d,P.base(s),[])});
 r=reader.read(args);assert.equal(r.items[0].anchor.change,'deleted');assert.equal(r.items[0].anchor.start,r.items[0].anchor.end);assert.equal(r.items[0].anchor.location.slideId,'page-2');
 row=store.get(id);store.mutate(id,row.revision,'next-ppt-comment',{},s=>{const d=P.read(s);d.slides[0].notes='New prefix '+d.slides[0].notes;P.save(s,d,P.base(s),[])});r=reader.read(args);assert.equal(r.items[0].anchor.start,17);assert.equal(r.items[0].anchor.change,'deleted');
 console.log('PASS PPT comment context: stable slide/field, bounded AI context, reorder, deletion and subsequent edit tracking');
}finally{store.close()}
