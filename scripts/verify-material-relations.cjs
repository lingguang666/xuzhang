'use strict';
const assert=require('node:assert/strict'),M=require('../material-records');
const s={blueprint:{nodes:[{id:'I-0'}]},materialRecords:{}},assets=[];
function add(id,type='图片'){const d={...M.empty('m-'+id.padEnd(8,'0')),title:id,type};M.save(s,assets,d,'');return d.id;}
const raw=add('raw'),plot=add('plot'),data=add('data','数据'),composite=add('composite'),old=add('old');
function edit(id,f){const p=M.packet(s,assets,id);f(p.record);M.save(s,assets,p.record,p.expectedBase,true);}
edit(data,r=>{r.links=[{kind:'preview',targetId:plot,label:'温度图'}];r.coverId=plot;});
edit(composite,r=>{r.links=[{kind:'component',targetId:raw,label:'a 实拍'},{kind:'component',targetId:plot,label:'b 曲线'}];});
edit(old,r=>r.lifecycle='retired');
assert.deepEqual(M.visible(M.list(s,assets)).map(r=>r.id),[data,composite]);
assert.equal(M.visible(M.list(s,assets),{history:true,sources:true}).length,5);
assert.throws(()=>edit(raw,r=>r.links=[{kind:'component',targetId:composite,label:''}]),/循环/);
assert.throws(()=>edit(data,r=>r.coverId=old),/封面/);
assert.throws(()=>edit(composite,r=>r.links.push({kind:'component',targetId:'m-missing0',label:''})),/目标/);
edit(raw,r=>r.description='原图修订');assert(M.packet(s,assets,composite).staleSources.includes(raw));
assert.equal(M.packet(s,assets,raw).record.lifecycle,undefined,'hidden source is not retired');
console.log('PASS material graph: nested sources, preview cover, lifecycle, cycle/target validation, freshness');

edit(raw,r=>r.writingNote='只给作者的原始观察');
edit(composite,r=>{r.shortCaption='组合图题';r.writingNote='面板之间的关系';});
edit(old,r=>r.writingNote='已淘汰的解释');
const writing=M.attachWritingNotes(s,{blocks:[{figures:[{id:'selectedFigure',materialId:composite}]},{figures:[{id:raw}]}]});
assert.deepEqual(writing.figureWritingNotes.map(x=>x.materialId),[composite,raw]);
assert.deepEqual(writing.figureWritingNotes[0].components[0],{materialId:raw,label:'a 实拍'});
assert.deepEqual(writing.blocks[0].figures[0].writingNoteIds,[composite,raw]);
assert.equal(writing.blocks[0].figures[0].caption,'组合图题');
assert(!writing.blocks[0].figures[0].caption.includes('观察'));
assert.deepEqual(M.attachWritingNotes(s,{blocks:[]}),{blocks:[]});
console.log('PASS selected composite hands off caption, original notes and panel mapping, with deduplication');
