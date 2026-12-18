'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../material-records'),G=require('../material-card-groups');
const file=(id,name,extra={})=>({id,name,sha256:'hash-'+id,...extra});
const link=(kind,targetId)=>({kind,targetId,label:''});
const ids=rows=>rows.map(r=>r.id);
const records=(files,edits={})=>M.list({materialRecords:edits},files);
function rows(files,edits={}){
 return records(files).map(r=>({...r,...edits[r.id]}));
}
const testRows=rows([
 file('photo','现场照片.png'),file('all','拼图.png'),file('sheet','表面温度.xlsx'),
 file('plot','第一张温度曲线.png'),file('second','第二张温度曲线.png'),file('csv','补测.tsv'),
 file('renderer','生成.py'),file('old','旧图.jpg'),file('unused','待整理.r'),
 file('pdf','参考论文.pdf'),file('extra','other.txt')
],{
 all:{links:[link('component','photo'),link('component','plot'),link('data','sheet')]},
 sheet:{links:[link('preview','plot'),link('preview','second')],coverId:'second'},
 csv:{dataCategory:'测点对照',links:[link('script','renderer')]},
 plot:{links:[link('data','csv'),link('script','renderer')]},
 old:{lifecycle:'retired'}
});
const snapshot=JSON.stringify(testRows);
let view=G.build(testRows);
const sheet=view.byId.get('sheet'),all=view.byId.get('all');
assert.deepEqual(ids(view.cards),['photo','all','sheet','csv','pdf','extra']);
assert.deepEqual(ids(view.unboundScripts),['unused']);
assert.equal(sheet.groupingKey,'温度');
assert.deepEqual(ids(sheet.previews),['second','all','plot']);
assert.deepEqual(ids(sheet.scripts),['renderer']);
assert.equal(view.byId.get('csv').groupingKey,'测点对照');
assert.deepEqual(ids(view.byId.get('csv').previews),['plot']);
assert.equal(all.type,'图片');assert.equal(all.category,'组合图');
assert.deepEqual(ids(all.data),['sheet']);
assert.deepEqual(ids(all.components),['photo','plot']);
assert.equal(view.byId.get('photo').id,'photo');
assert.equal(view.byId.get('plot').id,'sheet');
assert.equal(view.byId.get('pdf').type,'文献');
assert.equal(view.byId.get('pdf').record,testRows.find(r=>r.id==='pdf'));
assert(!view.byId.has('old'));
assert(G.build(testRows,{},{history:true}).byId.has('old'));
assert.equal(JSON.stringify(testRows),snapshot,'projection must not modify saved records');

// Album members keep their files, order, and search targets, with one card.
const albumRows=rows([file('first','001.jpg'),file('last','002.jpg'),file('extra','003.jpg')]);
albumRows.push({...M.empty('album'),type:'图片',title:'实验照片',galleryCoverId:'last',
 links:[link('component','first'),link('component','last')]});
const gallery=G.build(albumRows);
assert.deepEqual(ids(gallery.cards),['extra','album']);
assert.equal(gallery.byId.get('first').id,'album');
assert.equal(gallery.byId.get('album').cover.id,'last');
assert.deepEqual(ids(gallery.byId.get('album').components),['first','last']);
assert.equal(G.build(albumRows,{}, {sources:true}).cards.length,4);
assert.equal(G.build(albumRows.slice(0,1).concat(albumRows[3])).cards[0].cover.id,'first');
assert.deepEqual(ids(G.build(albumRows.map(r=>r.id==='album'?{...r,lifecycle:'retired'}:r)).cards),['first','last','extra']);

const sourceRows=rows([
 file('src','气体浓度.xls'),file('img','气体实验绘图.png'),file('code','制图.py'),
 file('missing','无原始文件.png'),file('photo','设备曲线.png'),file('mix','图组三.png'),
 file('foreign','温升表.csv',{category:'数据'})
]);
const state={project:{id:'demo'},paperWorkflow:{nodes:{n:{figureWorkspace:{document:{items:[
 {kind:'line',sources:'气体浓度.xls、code',output:'/api/image-preview?project=demo&id=img'},
 {kind:'line',sources:'未知文件.csv',materialId:'missing'},
 {kind:'photo',sources:'src',materialId:'photo'},
 {kind:'composite',sources:'src',materialId:'mix'},
 {kind:'line',sources:'foreign',output:'/api/file?project=other&id=img'},
 {kind:'line',status:'omit',sources:'foreign',output:'img'}
]}}}}}};
view=G.build(sourceRows,state);
assert.equal(view.byId.get('src').category,'浓度');
assert.equal(view.byId.get('img').id,'src');
assert.deepEqual(ids(view.byId.get('src').scripts),['code']);
assert.equal(view.byId.get('missing').type,'数据');
assert(view.byId.get('missing').missingData);
assert.deepEqual(ids(view.byId.get('missing').previews),['missing']);
assert.equal(view.byId.get('photo').type,'图片');
assert.equal(view.byId.get('mix').category,'组合图');
assert.deepEqual(view.byId.get('foreign').previews,[]);

// A saved output and the source files must be an exact hash match.
view=G.build(sourceRows,{figureCards:[{outputs:[{
 outputHash:'hash-img',sourceFiles:[{role:'data',sha256:'hash-src'},{role:'script',sha256:'hash-code'}]
},{outputHash:'hash-photo',stale:true,sourceFiles:[{role:'data',sha256:'hash-foreign'}]}]}]});
assert.deepEqual(ids(view.byId.get('src').previews),['img']);
assert.deepEqual(ids(view.byId.get('src').scripts),['code']);
assert.deepEqual(view.byId.get('foreign').previews,[]);

const legacy=rows([
 file('d','温度曲线.xlsx'),file('g','温度曲线.png'),file('s','温度曲线.py'),
 file('raw','温度曲线实物照片.png'),file('copy','温度曲线.csv'),
 file('named','变化曲线.png'),file('code','绘图.ipynb'),file('n','1.png'),file('number','1.py')
],{
 d:{relatedIds:['raw','named']},named:{relatedIds:['code']}
});
view=G.build(legacy);
assert.deepEqual(ids(view.byId.get('d').previews),['named']);
assert.deepEqual(ids(view.byId.get('d').scripts),['code']);
assert.equal(view.byId.get('raw').type,'图片');
assert(view.byId.get('g').missingData,'ambiguous data files must stay unbound');
assert.deepEqual(ids(view.byId.get('g').scripts),['s']);
assert.deepEqual(ids(view.unboundScripts),['number']);
view=G.build(legacy.filter(r=>r.id!=='copy'));
assert.deepEqual(ids(view.byId.get('d').previews),['named','g']);
assert.deepEqual(ids(view.byId.get('d').scripts),['code','s']);

const bundles=rows([file('workbook','data.xlsx'),file('result','结果.png'),file('source','source.m'),file('gone','old.csv')],{
 workbook:{links:[link('script','source'),link('replaces','gone')]},
 result:{links:[link('data','workbook')]}
});
bundles.unshift({...M.empty('set'),title:'压力试验',type:'数据',links:[link('data','workbook')]});
view=G.build(bundles);
assert.deepEqual(ids(view.cards),['set']);
assert.deepEqual(ids(view.cards[0].previews),['result']);
assert.deepEqual(ids(view.cards[0].scripts),['source']);
assert.equal(view.cards[0].groupingKey,'压力');
assert.deepEqual(ids(G.build(bundles,{},{sources:true}).cards),['set','workbook']);
assert(!view.byId.has('gone'));

const scriptRows=rows([file('d','电压.xlsx'),file('g','输出.png'),file('s','制图.m')],{
 s:{links:[link('data','d'),link('preview','g')]}
});
view=G.build(scriptRows);
assert.deepEqual(ids(view.byId.get('d').previews),['g']);
assert.deepEqual(ids(view.byId.get('d').scripts),['s']);
assert.deepEqual(view.unboundScripts,[]);
assert.equal(view.byId.get('d').category,'电压');
const browser=vm.runInNewContext(fs.readFileSync(require.resolve('../material-card-groups'),'utf8')+'\nMaterialCardGroups',{URLSearchParams});
assert.deepEqual(Array.from(browser.build(sourceRows,state).cards,c=>c.id),ids(G.build(sourceRows,state).cards));
console.log('PASS card groups: shared data and previews, scripts, photos, composites, inactive sources, exact references, missing and ambiguous data');

const oldReference=G.build(rows([file('old-doc','实验笔记.docx',{category:'参考资料'}),file('orig','文献.PDF',{category:'其他'})]));
assert.equal(oldReference.byId.get('old-doc').type,'其他');
assert.equal(oldReference.byId.get('orig').type,'文献');

// Deleting is scoped to this project's presentation. The original album, its
// sections, source locator and manuscript references remain reversible.
{
 const project='p-0000000000000456';
 const assets=['a','b','c'].map(x=>file('a-'+x.repeat(16),x+'.jpg',{project}));
 const [a,b,c]=ids(assets),id='m-album-0001';
 const source={...M.empty(id),type:'图片',title:'原图',galleryCoverId:a,
  gallerySections:{[a]:'第一组',[c]:'第二组'},links:[a,b,c].map(k=>link('component',k))};
 const s={project:{id:project},materialRecords:{[id]:structuredClone(source)},
  documentFigures:{manuscript:{name:'主稿',items:[{assetId:a,locator:'正文第 3 段'}]}},
  importedDocument:{imageUses:[{assetId:a,paragraph:'p0003'}]}};
 const view=()=>G.build(M.list(s,assets));
 const base=k=>M.packet(s,assets,k).expectedBase;
 const remove=k=>M.setImageDeleted(s,assets,k,base(k),true);
 const restore=k=>M.setImageDeleted(s,assets,k,base(k),false);
 const first=base(a);
 assert.throws(()=>M.setImageDeleted(s,assets,a,'old',true),/变化/);
 assert.throws(()=>M.setImageDeleted({...s,project:{id:'other'}},assets,a,first,true),/当前项目/);
 remove(a);
 assert.equal(view().byId.get(id).cover.id,b);
 assert.equal(view().byId.get(id).record.gallerySections[b],'第一组');
 assert(!M.visible(M.list(s,assets)).some(r=>r.id===a));
 assert(M.visible(M.list(s,assets),{history:true}).some(r=>r.id===a));
 assert.throws(()=>M.setImageDeleted(s,assets,a,first,true),/变化/);
 remove(b);remove(c);
 assert.equal(view().cards.length,0);
 assert.deepEqual(ids(G.build(M.list(s,assets),s,{history:true}).cards),[a,b,c]);
 assert.deepEqual(s.materialRecords[id],source);
 restore(c);restore(b);restore(a);
 assert.equal(base(a),first);
 assert.equal(view().byId.get(id).cover.id,a);
 assert.deepEqual(ids(view().byId.get(id).components),[a,b,c]);
 assert.deepEqual(view().byId.get(id).record.gallerySections,source.gallerySections);
 assert.equal(M.packet(s,assets,a).record.figureSources[0].locator,'正文第 3 段');
 assert.equal(s.importedDocument.imageUses[0].assetId,a);
 console.log('PASS reversible image deletion, stale and foreign project guards, empty albums and headings');
}
