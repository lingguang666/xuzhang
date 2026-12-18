// A reversible suggestion for one import batch. No file access or project state.
const ImageAlbumPlan=(()=>{
 'use strict';
 const minimum=3,maxMembers=300; // Each member uses one MaterialRecords link.
 const natural=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
 const compare=(a,b)=>natural.compare(a,b)||(a<b?-1:a>b?1:0);
 const clean=s=>typeof s==='string'?s.trim().replace(/\s+/g,' '):'';
 const leaf=s=>s.split(/[\\/]/).pop();
 const key=s=>s.normalize('NFKC').toLowerCase();

 function eligibleName(name){
  if(typeof name!=='string'||/^[a-z][\w+.-]*:\/\//i.test(name))return false;
  const base=leaf(name);
  if(!/\.(?:png|jpe?g|webp|gif|bmp)$/i.test(base))return false;
  const stem=key(base.slice(0,base.lastIndexOf('.')));
  if(/曲线|折线图|柱状图|散点图|条形图|箱线图|直方图|热力图|趋势图|饼图|雷达图|统计图|数据图|绘图|生成图|组合图|合成图|组图(?!片|像)|拼图|拼接图|多面板/.test(stem))return false;
  return !/(?:^|[^a-z])(?:composite|collage|montage|multi[ _-]?panel|generated|(?:line|bar|pie|scatter|box)?[ _-]?(?:chart|plot)|heat[ _-]?map|histogram|curve)(?![a-z])/.test(stem);
 }

 function series(name){
  const stem=clean(name.slice(0,name.lastIndexOf('.'))).normalize('NFKC');
  const m=stem.match(/(?:\(\s*(\d+)\s*\)|\[(\d+)\]|(\d+))$/);
  if(!m)return null;
  const prefix=stem.slice(0,m.index).replace(/[\s_.\-–—]+$/u,'');
  // Camera counters and timestamps do not tell us the subject of a photo.
  if(!/\p{L}/u.test(prefix)||/^(?:img|dsc[fn]?|pic|pxl|image|photo|screenshot|微信图片|微信截图|屏幕截图|截图|照片|图片|图)[\d\s_.-]*$/i.test(prefix))return null;
  return {prefix,key:key(prefix),number:(m[1]||m[2]||m[3]).replace(/^0+(?=\d)/,'')};
 }

 // Balance the volumes so that, e.g., 301 photos never leave an orphan.
 function split({title,ids}){
  const count=Math.ceil(ids.length/maxMembers),volumes=[];
  for(let i=0,start=0;i<count;i++){
   const end=start+Math.ceil((ids.length-start)/(count-i));
   volumes.push({title:count===1?title.slice(0,120):title.slice(0,106)+' · 第 '+(i+1)+' 册',ids:ids.slice(start,end)});
   start=end;
  }
  return volumes;
 }

 function suggest(items=[],{title}={}){
  const seen=new Map(),folders=new Map(),groups=[],loose=[];
  for(const item of items){
   if(item?.id==null||item.id==='')continue;
   if(seen.has(item.id)&&item.eligible!==false)continue;
   seen.set(item.id,item);
  }
  for(const item of seen.values()){
   const {id,name}=item;
   if(item.eligible===false||!eligibleName(name)){loose.push(id);continue;}
   const parts=String(item.relativePath||'').split(/[\\/]/).slice(0,-1).filter(s=>s&&s!=='.');
   const path=parts.join('/');
   if(!folders.has(path))folders.set(path,{parts,rows:[]});
   folders.get(path).rows.push({id,name:leaf(name),serial:series(leaf(name))});
  }
  // Use only enough of a relative folder name to distinguish repeated leaves.
  const counts=new Map();
  for(const {parts} of folders.values()){
   for(let i=1;i<=parts.length;i++){
    const suffix=parts.slice(-i).join('/');
    counts.set(suffix,(counts.get(suffix)||0)+1);
   }
  }
  const used=new Set();
  function add(label,rows){
   if(rows.length<minimum){for(const row of rows)loose.push(row.id);return;}
   for(const volume of split({title:label,ids:rows.map(r=>r.id)})){
    let name=volume.title,i=1;
    while(used.has(key(name)))name=volume.title+' ('+(++i)+')';
    used.add(key(name));
    groups.push({title:name,ids:volume.ids});
   }
  }
  for(const path of [...folders.keys()].sort(compare)){
   const {parts,rows}=folders.get(path);
   let depth=1;
   while(depth<parts.length&&counts.get(parts.slice(-depth).join('/'))>1)depth++;
   const folder=clean(parts.slice(-depth).join(' / '));
   rows.sort((a,b)=>compare(a.name,b.name)||compare(String(a.id),String(b.id)));
   const runs=new Map(),rest=[];
   for(const row of rows){
    if(!row.serial){rest.push(row);continue;}
    const k=row.serial.key;
    if(!runs.has(k))runs.set(k,[]);
    runs.get(k).push(row);
   }
   for(const run of runs.values()){
    if(new Set(run.map(r=>r.serial.number)).size<minimum){for(const row of run)rest.push(row);continue;}
    run.sort((a,b)=>compare(a.serial.number,b.serial.number));
    const subject=run[0].serial.prefix;
    add(folder&&key(subject)!==key(parts.at(-1))?folder+' · '+subject:subject,run);
   }
   if(rest.length)add(folder||clean(title)||'本批图片',rest.sort((a,b)=>compare(a.name,b.name)));
  }
  return {groups,loose};
 }
 return {eligibleName,suggest,split};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ImageAlbumPlan;
