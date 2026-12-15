(function(root){
'use strict';
const token=x=>(typeof module!=='undefined'&&module.exports?require('./results-workspace'):ResultsWorkspace).token(JSON.stringify(x));
const active=s=>(typeof module!=='undefined'&&module.exports?require('./paper-presets'):PaperPresets).workspaceFamily(s)==='presentation';
const empty=s=>({version:1,title:s.project?.name||'汇报',audience:'',duration:15,slides:[]});
const read=s=>structuredClone(s.presentation||empty(s));
const base=s=>token(read(s));
function validate(s,d,assets){
 if(!d||d.version!==1||typeof d.title!=='string'||d.title.length>500||typeof d.audience!=='string'||d.audience.length>2000||!Number.isFinite(d.duration)||d.duration<=0||!Array.isArray(d.slides)||d.slides.length>150)throw Error('汇报设置无效');
 const ids=new Set(),nodes=new Set(s.blueprint.nodes.map(n=>n.id)),owned=assets&&new Map(assets.map(a=>[a.id,a]));
 for(const p of d.slides){if(!p||typeof p.id!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(p.id)||ids.has(p.id)||!nodes.has(p.nodeId)||!['text','split','image'].includes(p.layout)||!Number.isFinite(p.seconds)||p.seconds<0||!Array.isArray(p.assetIds)||p.assetIds.length>12||!Array.isArray(p.sources))throw Error('页面编号、章节、布局或时长无效');ids.add(p.id);
  for(const k of ['title','claim','screen','notes','purpose','visual','transition'])if(typeof p[k]!=='string'||p[k].length>100000)throw Error('页面字段无效：'+k);
  if(p.sources.some(x=>typeof x!=='string')||p.assetIds.some(x=>typeof x!=='string'||(owned&&(!owned.has(x)||!/^image\/(png|jpeg|gif|webp|bmp)$/.test(owned.get(x).mime||'')&&!/\.(png|jpe?g|gif|webp|bmp)$/i.test(owned.get(x).name||'')))))throw Error('请关联本项目已有素材');
 }
 if(JSON.stringify(d).length>1500000)throw Error('汇报内容过长');return d;
}
function save(s,d,expected,assets){if(expected!==base(s))throw Error('汇报内容已更新，请重新读取后合并');validate(s,d,assets);s.presentation=structuredClone(d);}
function issues(d){const out=[];for(const p of d.slides){if(!p.notes.trim())out.push(p.title+'：缺少讲解稿');if(!p.title.trim())out.push(p.id+'：缺少标题');if(!p.screen.trim()&&!p.assetIds.length)out.push(p.title+'：页面为空');}const seconds=d.slides.reduce((n,p)=>n+p.seconds,0);if(seconds>d.duration*60)out.push('预计讲述用时超过设定总时长');return {seconds,items:out};}
const section=(id,field)=>'ppt:'+id+':'+field;
const hosts=s=>(s.presentation?.slides||[]).flatMap(p=>['title','screen','claim','notes','purpose','visual','transition'].map(field=>({node:p.nodeId,section:section(p.id,field),text:p[field]||'',location:{kind:'presentation',slideId:p.id,field}})));
const api={active,empty,read,base,validate,save,issues,section,hosts};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Presentation=api;
})(typeof globalThis!=='undefined'?globalThis:this);
