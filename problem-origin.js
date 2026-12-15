// Shared generic entry check for introduction reasoning, UI and AI context.
const ProblemOrigin=(()=>{
 const fields=[['object','研究对象','对象是什么？用途、价值和应用情境是什么？'],['problem','核心问题','关键概念是什么意思？问题如何出现和发展？'],['harm','危害或不利后果','问题通过什么过程影响哪些对象、功能或需求？'],['target','干预目标','准备干预哪个环节，改变什么状态，用什么观察判断改善？']];
 const rules='';
 const empty=()=>Object.fromEntries(fields.map(([k])=>[k,'']));
 function normalize(v){const o=empty();for(const [k] of fields)if(typeof v?.[k]==='string')o[k]=v[k];return o}
 const missing=v=>fields.filter(([k])=>!normalize(v)[k].trim()).map(([key,label])=>({key,label}));
 function fromText(text){const o=empty();for(const [k,label] of fields){const re=new RegExp('^'+label+'[：:]\\s*([\\s\\S]*?)(?=\\n(?:研究对象|核心问题|危害或不利后果|干预目标)[：:]|\\n\\s*\\n|$)','m');const m=text.match(re);if(m)o[k]=m[1].trim()}return o}
 function inspect(text=''){let o;try{if(text.startsWith('# 引言论证 v2\n'))o=JSON.parse(text.slice('# 引言论证 v2\n'.length)).origin}catch{}o=normalize(o||fromText(text));return {rules,fields:fields.map(([key,label,prompt])=>({key,label,prompt})),values:o,missing:missing(o),status:missing(o).length?'需补充问题起点':'已记录，待核查论证',instruction:'先读取并保存问题起点，再拆问题卡。结构化文本使用origin对象；自由文本可用上述四个标签。保存到node.logic；保留已有卡片及全文，不自动修改论文正文。'};}
 return {fields,rules,empty,normalize,missing,fromText,inspect};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ProblemOrigin;
