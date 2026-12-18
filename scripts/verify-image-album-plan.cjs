'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {suggest,eligibleName,split}=require('../image-album-plan');
const files=(names,dir='',id='')=>names.map((name,i)=>({id:id+i,name,relativePath:dir+name}));
const inspect=(items,options)=>{
 const copy=structuredClone(items),plan=suggest(items,options);
 assert.deepEqual(items,copy);
 const ids=[...plan.loose,...plan.groups.flatMap(g=>g.ids)];
 assert.equal(new Set(ids).size,ids.length);
 assert.deepEqual(new Set(ids),new Set(items.map(r=>r.id)));
 return plan;
};
assert.deepEqual(suggest([]),{groups:[],loose:[]});
assert.equal(inspect(files(['1.png','2.png'])).groups.length,0);
for(const name of ['原图.PNG','b.jpg','a.JPEG','photo.webp','scan.GIF','图.BMP','有 空格 (1).jpg']){
 assert(eligibleName(name),name);
}
for(const name of [null,1,'','1.tiff','场景.tif','无后缀','结果.pdf','表.xlsx','a.py','x.jpg.exe','图.svg','a.png?x=1','https://example.invalid/1.png',
 '温度曲线1.png','不同组折线图.jpg','结果散点图2.png','生成图_2.png','多面板1.png','拼接图22.jpg','组合图.webp','合成图.jpg',
 'summary_LINE-CHART01.webp','barplot.jpg','heatmap-1.png','plots/plot12.png','Photo_composite.png','generated-08.jpg']){
 assert.equal(eligibleName(name),false,String(name));
}
const names=['远景_10.jpg','远景_2.jpg','远景_1.jpg','内部（3）.png','内部 (1).PNG','内部(02).png'];
const series=inspect(files(names));
assert.deepEqual(series.groups.find(g=>g.title==='远景').ids,['2','1','0']);
assert.deepEqual(series.groups.find(g=>g.title==='内部').ids,['4','5','3']);
const similar=files(['1.jpg','2.jpg','10.jpg','3.jpg','4.jpg','温度曲线.png','柱状图.jpg','拼图.png','readme.txt']);
similar[3].eligible=false;
similar.push({...similar[0]},{...similar[4],eligible:false});
assert.deepEqual(inspect(similar),{groups:[{title:'本批图片',ids:['0','1','2']}],loose:['3','4','5','6','7','8']});
const nested=['采样/区域10/细节/','采样\\区域2\\细节\\','其他/区域2/细节/'].flatMap((dir,i)=>files(['10.jpeg','2.jpeg','1.jpeg'],dir,'G'+i));
const groups=inspect(nested).groups;
assert.equal(groups.length,3);
assert.equal(new Set(groups.map(g=>g.title)).size,3);
for(let i=0;i<3;i++)assert.deepEqual(groups.find(g=>g.ids.includes('G'+i+'0')).ids,['G'+i+'2','G'+i+'1','G'+i+'0']);
assert.equal(inspect(files(['1.png','2.png'],'甲/','a').concat(files(['1.png','2.png'],'乙/','b'))).groups.length,0);
const same=files(['局部1.png','局部1.png','局部1.png']);
assert.deepEqual(inspect(same,{title:'同批素材'}).groups,[{title:'同批素材',ids:['0','1','2']}]);
const batch=files(Array.from({length:240},(_,i)=>'IMG_'+(240-i)+'.jpg'));
const large=inspect(batch,{title:'现场照片'});
assert.equal(large.groups.length,1);
assert.equal(large.groups[0].title,'现场照片');
assert.deepEqual(large.groups[0].ids,batch.map(r=>r.id).reverse());
assert.deepEqual(inspect([...batch].reverse(),{title:'现场照片'}),large);
for(const n of [300,301,302,600,601,901]){
 const members=files(Array.from({length:n},(_,i)=>'第1组图片_'+(i+1)+'.jpg'));
 const ids=members.map(r=>r.id);
 const expected=split({title:'第1组图片',ids});
 assert.deepEqual(inspect(members).groups,expected);
 assert.deepEqual(expected.flatMap(g=>g.ids),ids);
 assert(expected.every(g=>g.ids.length>=3&&g.ids.length<=300));
 assert.equal(new Set(expected.map(g=>g.title)).size,Math.ceil(n/300));
}
assert.deepEqual(split({title:'手动图集',ids:[1,2]}),[{title:'手动图集',ids:[1,2]}]);
const browser=vm.runInNewContext(fs.readFileSync(require.resolve('../image-album-plan'),'utf8')+'\nImageAlbumPlan');
assert.deepEqual(structuredClone(browser.suggest(nested)),{groups,loose:[]});
console.log('PASS image album suggestions: names, separate folders, numeric order, exclusions, duplicates, large batch, browser parity');

// A full-size project view uses one card (and one short catalog entry) per
// volume. Full resolution assets and previous material records stay intact.
const albums=require('../image-albums'),records=require('../material-records');
const groupsAPI=require('../material-card-groups');
const state={blueprint:{nodes:[{id:'intro',part:'引言'}]}};
const assets=Array.from({length:601},(_,i)=>({id:'a-'+String(i+1).padStart(16,'0'),name:'IMG_'+i+'.png',part:'intro',category:'图片',sha256:String(i)}));
const input=[{title:'整体记录',ids:assets.map(a=>a.id)}];
const result=albums.create(state,assets,input);
assert.deepEqual(result.created.map(c=>c.count),[201,200,200]);
assert.equal(albums.create(state,assets,input).created.length,0);
const record=records.packet(state,assets,result.created[0].id);
assert.equal(record.staleSources.length,0);
const catalog=require('../task-context').catalog(record);
assert.equal(catalog.album.count,201);
assert.equal(catalog.uses[0].nodeId,'intro');
assert(JSON.stringify(catalog).length<650);
assert.equal(groupsAPI.build(records.list(state,assets),state).cards.length,3);
console.log('PASS 601 photos, 3 reversible volumes and a compact material catalog');
