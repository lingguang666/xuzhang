// Generic introduction composition contract, shared by UI and MCP.
const IntroManuscript=(()=>{
 const isIntro=n=>/引言|绪论|introduction/i.test((n?.part||'')+' '+(n?.title||''));
 const source=(s,n)=>n.logic||s.paperWorkflow?.nodes?.[n.id]?.argumentDraft||'';
 const dualApi=()=>typeof module!=='undefined'&&module.exports?require('./dual-argument'):DualArgument;
 const policy=typeof module!=='undefined'&&module.exports?require('./paper-presets').reasoningPolicy:PaperPresets.reasoningPolicy;
 const rules=[];
 const checks=[];
 const paragraph=(id)=>({id,title:'新段落',question:'',claim:'',evidence:'',bridge:'',sourceIds:[]});
 const empty=()=>({version:1,goal:'',paragraphs:[],draft:'',gaps:'',checks:'',sourceSnapshot:''});
 function validate(d){if(!d||d.version!==1||!Array.isArray(d.paragraphs)||d.paragraphs.length>100)throw Error('段落安排格式无效');for(const k of ['goal','draft','gaps','checks','sourceSnapshot'])if(typeof d[k]!=='string')throw Error('成稿字段无效：'+k);const ids=new Set();for(const p of d.paragraphs){for(const k of ['id','title','question','claim','evidence','bridge'])if(typeof p[k]!=='string')throw Error('段落字段无效：'+k);if(!p.id||ids.has(p.id)||!Array.isArray(p.sourceIds)||!p.sourceIds.every(x=>typeof x==='string'))throw Error('段落标识或关联无效');ids.add(p.id)}if(JSON.stringify(d).length>200000)throw Error('成稿记录过长');return d}
 const read=(s,n)=>structuredClone(s.paperWorkflow?.nodes?.[n.id]?.introManuscript||empty());
 const base=(s,n)=>JSON.stringify([source(s,n),s.paperWorkflow?.nodes?.[n.id]?.introManuscript||null]);
 function merge(d,id){const i=d.paragraphs.findIndex(p=>p.id===id);if(i<0||i===d.paragraphs.length-1)return;const a=d.paragraphs[i],b=d.paragraphs[i+1];for(const k of ['title','question','claim','evidence','bridge'])a[k]=[a[k],b[k]].filter(Boolean).join('\n');a.sourceIds=[...new Set([...a.sourceIds,...b.sourceIds])];d.paragraphs.splice(i+1,1)}
 function save(s,n,d,expected){if(!isIntro(n))throw Error('请选择引言章节');(typeof module!=='undefined'&&module.exports?require('./chapter-composition'):ChapterComposition).guardDraft(s,n,d.draft,read(s,n).draft);d={...d,paragraphs:structuredClone(s.paperWorkflow?.nodes?.[n.id]?.introManuscript?.paragraphs||[])};validate(d);if(base(s,n)!==expected)throw Error('论证或成稿已更新，已保留本地草稿，请重新核对后保存');if(s.blueprint.drafts?.[n.id])throw Error('本节有未提交论证，请先处理');s.paperWorkflow||={version:1,active:'argument',nodes:{},history:[]};const w=s.paperWorkflow;w.nodes[n.id]||={};const r=w.nodes[n.id];w.history.push({kind:'intro-manuscript',nodeId:n.id,at:new Date().toISOString(),before:structuredClone(r.introManuscript||null)});if(r.argumentDraft!==source(s,n)){w.history.push({kind:'argument-compatibility',nodeId:n.id,at:new Date().toISOString(),argumentDraft:r.argumentDraft||''});r.argumentDraft=source(s,n)}r.introManuscript=structuredClone(d)}
 function packet(s,n){const document=read(s,n);delete document.paragraphs;return {convergence:dualApi().packet(source(s,n)),rules,checks,checkInstruction:'逐项记录通过／未通过／待事实核对／不适用，并注明段落、依据或理由。填写完整不等于通过；缺口记录到document.gaps，检查记录到document.checks，不自动验收。',document,source:source(s,n),expectedBase:base(s,n),sourceChanged:!!read(s,n).sourceSnapshot&&read(s,n).sourceSnapshot!==source(s,n),instruction:'以source作为唯一当前论证，旧expression不作为当前成稿。两条线同样重要。读取convergence用于内部查漏与推导，为实质论文表达准备材料；不把汇合对应本身当作论文重点，不预先压低结论和贡献。先通过read_chapter_composition整理并确认具体写作方案，再按方案组织独立草稿；历史paragraphs由保存逻辑自动保留。应用价值—问题重要性—解决难点—已有方法及不足的推进与实验必要性相互校验，避免由指标和测点主导背景。用save_intro_manuscript保存完整document及expectedBase，保留未解决项，不调用submit_draft回填正文。'};}
 return {isIntro,source,rules,checks,paragraph,empty,validate,read,base,merge,save,packet};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=IntroManuscript;
