/* Whole-manuscript checks over rendered text. Coordinates match DOM textContent. */
const FinalReview = (() => {
  const preview = typeof module !== 'undefined' && module.exports
    ? require('./manuscript-preview') : ManuscriptPreview;

  // Every part is text that is visible in the preview. Keep block boundaries for
  // distinguishing a caption from a mention without introducing offset characters.
  function lines(source) {
    const html = preview.render(source);
    const pieces = html.split(/<br\s*\/?>|<\/(?:p|h[1-6]|li|td|th|pre)>/gi);
    const entities = {'&amp;':'&', '&quot;':'"', '&#39;':"'", '&lt;':'<', '&gt;':'>'};
    let offset = 0;
    return pieces.map(piece => {
      const text = piece.replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt|quot|#39);/g, key => entities[key]);
      const start = offset;
      offset += text.length;
      return {text, start};
    }).filter(line => line.text.trim());
  }

  const authorNotes = [
    /[（(](?:哪家(?:公司|厂商)|谁的(?:布置位置|测量结果|数据)|(?:这是|这里指的(?:是)?)(?:谁|哪个仪器|哪种方法))[？?][)）]/g,
    /[（(](?:示意图|这张图|图中标注)(?:画的|画得|标的|标得)?(?:不对|有误|需改)[^()（）\n]{0,72}[)）]/g,
    /(?:公式|式|图|表)\s*[（(]\s*[Xx?？]\s*[)）]/g,
    /(?:X{2,}|×{3,}|待填)(?:\s*[（(](?:请|看|查|核|待|补|填|确|问)[^()（）\n]{1,48}[)）])?/g,
    /(?:请(?:作者|导师|用户)|需要(?:作者|导师|用户)|待(?:作者|导师|用户))\s*(?:确认|核对|补充|填写|决定|提供)[^，。！？；\n]{0,35}/g,
    /(?:这里|此处|这段|本段|这句)(?:还需|需要|先|待|请|记得)(?:和导师|与导师|作者|用户|再)?(?:确认|核对|补充|填写|删除|改写)[^，。！？；\n]{0,35}/g,
    /[（(](?:看(?:一下)?[^()（）]{0,20}(?:的名称|的型号|对不对)|请核对[^()（）]{0,28}|待(?:核实|补充|填写|确认)[^()（）]{0,22})[)）]/g,
    /(?:按(?:照)?(?:导师批注|你的要求)|根据(?:这条批注|导师批注)|请在此(?:填写|补充)|待补(?:图号|表号|文献|数据)|待核对(?:原始数据|文献编号))/g,
    /\b(?:TODO|FIXME)\b(?:[：:][^，。！？；\n]{1,36})?/g
  ];

  const idPattern = '(?:S\\s*)?\\d{1,4}(?:[.．-]\\d{1,3})?';
  const objectRE = new RegExp('(补充材料|附录|附图|附表|图|表|公式|方程|式)\\s*[（(]?\\s*(' +
    idPattern + '|[A-Z](?![A-Za-z0-9]))\\s*[)）]?', 'gi');

  function normalized(type, value) {
    const id = value.replace(/\s/g, '').replace('．','.').toUpperCase();
    const kind = ({方程:'式',公式:'式',附图:'图',附表:'表'})[type] || type;
    const number = /^附[图表]$/.test(type) && !id.startsWith('S') ? 'S' + id : id;
    return {key:kind + number, kind, number};
  }

  function sequenceParts(number) {
    const parts = /^(S?)(?:(\d+)[.-])?(\d+)$/.exec(number);
    if (parts) return {series:parts[1]+(parts[2] || ''), n:Number(parts[3])};
    return {series:'letters', n:number.charCodeAt(0) - 64};
  }

  function scan(rows, bibliography = '') {
    const findings = [], definitions = new Map(), uses = new Map(), sequences = new Map();
    const citations = new Set(), listed = new Map(), listedEntries = [];
    const panelsByObject = new Map(), panelUses = [];
    const seenFindings = new Set();
    const refs = {nodeId:'@references',sectionId:''};
    function location(row,start,quote) {
      return {nodeId:row.nodeId,sectionId:row.sectionId || '',start,end:start+quote.length,quote};
    }
    function report(kind, at, message) {
      const id = JSON.stringify([kind,at.nodeId,at.sectionId,at.start,message]);
      if (!seenFindings.has(id)) findings.push({id,kind,...at,message});
      seenFindings.add(id);
    }
    function sequence(series, number, at, label) {
      const sequence = sequences.get(series) || {seen:new Set(), next:1};
      if (sequence.seen.has(number)) return;
      if (number !== sequence.next && number !== sequence.lastNumber + 1) report('number',at,label+'次序需核对，按首次出现顺序此处应为第 '+sequence.next+' 项，实际为第 '+number+' 项。');
      sequence.seen.add(number);
      sequence.lastNumber = number;
      while (sequence.seen.has(sequence.next)) sequence.next++;
      sequences.set(series, sequence);
    }
    function recordObject(type, number, at, caption) {
      const obj = normalized(type,number), where = caption ? definitions : uses;
      if (caption && where.has(obj.key)) report('number',at,obj.key+' 有多处题注，请核对是否重号。');
      if (!where.has(obj.key)) where.set(obj.key,at);
      const seq = sequenceParts(obj.number);
      sequence((caption?'caption:':'use:')+obj.kind+':'+seq.series,seq.n,at,obj.kind+(caption?'题注':'首次引用'));
      if (!caption && definitions.has(obj.key) && where.get(obj.key)===at && /^(图|表)$/.test(obj.kind))
        report('number',at,obj.key+' 的首次正文说明位于题注之后，请核对图表放置位置。');
    }
    function scanLine(row,line) {
      const {text,start} = line;
      const covered = [];
      for (const pattern of authorNotes) {
        for (const match of text.matchAll(pattern)) {
          if (covered.some(([a,b])=>a<=match.index && b>=match.index+match[0].length)) continue;
          covered.push([match.index,match.index+match[0].length]);
          report('internal',location(row,start+match.index,match[0]),'这段文字可能在提醒作者核查或补写。确认所需事实后，决定移至对话还是改成读者可用的表述。');
        }
      }
      for (const match of text.matchAll(objectRE)) {
        const type = match[1], prefix = text.slice(0,match.index);
        if (type==='式' && /[方模形款样格]$/.test(prefix)) continue;
        const tail = text.slice(match.index+match[0].length);
        // Alphabetic labels are valid for appendices. Manuscripts sometimes
        // contain “式(X)” as an unresolved equation number.
        if (/^[a-z]$/i.test(match[2]) && !/^(附录|补充材料)$/.test(type)) continue;
        if (type==='图' && /(?:原|实测|曲线)$/.test(prefix) &&
            /^\s*(?:s\b|s(?=[\u3400-\u9fff])|秒|分钟|min\b|℃|°C|mm\b)/i.test(tail)) continue;
        const clean = match[0].trimEnd();
        const isSentence = /^(?:[（(][a-z][）)]\s*)?(?:中|所示|显示|表明|给出|列出|展示|可见|为|说明|总结|呈现|对比了|和|及|与|以及|[，。；、])/.test(tail.trimStart());
        const hasSeparator = /\s$/.test(match[0]) || /^[：:\s]/.test(tail);
        const caption = !prefix.trim() && !isSentence && (hasSeparator || !tail || type==='附录');
        recordObject(type,match[2],location(row,start+match.index,clean),caption);
        if (/^(?:图|附图)$/.test(type)) {
          const {key} = normalized(type,match[2]);
          if (caption) {
            const labels = Array.from(tail.matchAll(/[（(]\s*([a-z])\s*[)）]/gi), hit=>hit[1].toLowerCase());
            if (labels.length) panelsByObject.set(key,new Set(labels));
          } else {
            const suffix=/^[（(]\s*([a-z](?:\s*[、,，]\s*[a-z])*)\s*[)）]/i.exec(tail);
            if (suffix) {
              const at=location(row,start+match.index,match[0]+suffix[0]);
              for (const letter of suffix[1].toLowerCase().match(/[a-z]/g)) panelUses.push({key,letter,at});
            }
          }
        }
        // Also catch omitted repeated labels in “图1、2及3” and “图1至3”.
        // A dash in “图2-1” is left available for chapter-based numbering.
        if (!caption && (type==='图'||type==='表')){
          const extra=/^\s*(、|和|及|与|至|～|~)\s*(S?\d{1,4}(?:[.．-]\d{1,3})?)(?![\d.])/i;
          let remaining=tail, position=start+match.index+match[0].length, previous=match[2].trim();
          for(let item=extra.exec(remaining);item;item=extra.exec(remaining)){
            const next=item[2], itemOffset=position+item[0].lastIndexOf(next);
            const loc=location(row,itemOffset,next);
            if (['至','～','~'].includes(item[1]) && /^\d+$/.test(previous) && /^\d+$/.test(next) && +next>+previous && +next-previous<=100){
              for(let n=+previous+1;n<+next;n++)recordObject(type,String(n),loc,false);
            }
            recordObject(type,next,loc,false);
            previous=next;position+=item[0].length;remaining=remaining.slice(item[0].length);
          }
        }
      }
      const equation = /[（(](\d{1,3}(?:[.-]\d{1,3})?)[)）]\s*$/.exec(text);
      if (equation && /[=≈≡≤≥]/.test(text.slice(0,equation.index)))
        recordObject('式',equation[1],location(row,start+equation.index,equation[0].trimEnd()),true);
      for (const match of text.matchAll(/[\[［](\s*\d{1,4}(?:\s*[，,、–—－-]\s*\d{1,4})*\s*)[\]］]/g)) {
        if (/^(?:0\b|.*[，,、]\s*0\b)/.test(match[1].trim()) || /(?:区间|范围|向量|坐标|矩阵|数组|∈)\s*[是为]?\s*$/.test(text.slice(0,match.index))) continue;
        const at = location(row,start+match.index,match[0]);
        const numbers=[];
        for (const part of match[1].split(/[，,、]/)) {
          const [lo,hi] = part.trim().split(/[–—－-]/).map(Number);
          if (hi!==undefined && (hi<lo || hi-lo>500)) {report('number',at,'文献编号范围反向或过长，请核对。');continue;}
          for (let n=lo;n<=(hi??lo);n++) numbers.push(n);
        }
        if (numbers.some((n,i)=>i>0 && n<=numbers[i-1])) report('number',at,'同一组文献引用含倒序或重复编号。');
        for (const n of numbers) {
          citations.add(n);
          sequence('citations',n,at,'文献首次引用');
          if (!listed.has(n)) report('number',at,'正文引用 ['+n+']，在独立书目中未找到该编号。');
        }
      }
    }
    // The preview turns “1. Title” into an ordered-list item with an implicit
    // marker; use its title for navigation when the number is absent in textContent.
    const biblioText = String(bibliography || '');
    const visible = preview.visibleText(biblioText);
    let cursor = 0;
    for (const raw of biblioText.split(/\r?\n/)) {
      const m = /^\s*(?:[\[［](\d{1,4})[\]］]|(\d{1,4})[.．、])\s*/.exec(raw);
      if (!m) continue;
      const n=Number(m[1]||m[2]),item = preview.visibleText(raw);
      const at = visible.indexOf(item,cursor);
      if (!item || at<0) continue;
      cursor=at+item.length;
      const loc=location(refs,at,item.slice(0,Math.min(item.length,30)));
      if (listed.has(n)) report('number',loc,'书目编号 ['+n+'] 重复。');
      listed.set(n,loc);listedEntries.push([n,loc]);
      sequence('bibliography',n,loc,'书目条目');
    }
    for (const row of rows) for (const line of lines(row.text)) scanLine(row,line);
    for (const [n,at] of listedEntries)
      if (!citations.has(n)) report('number',at,'书目 ['+n+'] 未找到数字式正文引用。');
    for (const [key,at] of uses)
      if (!definitions.has(key)) report('number',at,key+' 未找到可识别的题注或编号对象，请核对原图、公式或附录。');
    for (const [key,at] of definitions)
      if (!uses.has(key)) report('number',at,key+' 有题注，未找到正文引用。');
    for (const {key,letter,at} of panelUses) {
      const labels=panelsByObject.get(key);
      if (labels && !labels.has(letter)) report('number',at,key+' 的题注中列有分图字母，但未见 ('+letter+')，请核对实际图像。');
    }
    return findings;
  }
  function sentences(rows,state){
    const brief=typeof module!=='undefined'&&module.exports?require('./writing-brief'):globalThis.WritingBrief||(typeof WritingBrief==='undefined'?null:WritingBrief);
    const out=[],plans=new Map(),counts=new Map();
    for(const row of rows){
      if(!plans.has(row.nodeId)){
        const node=state.blueprint?.nodes?.find(n=>n.id===row.nodeId);
        // The local report owns paragraph ordering once this chapter uses local delivery.
        const local=state.paperWorkflow?.nodes?.[row.nodeId]?.localDeliveries?.length;
        plans.set(row.nodeId,!local&&node&&brief?brief.paragraphs(brief.read(state,row.nodeId)):[]);
      }
      const blocks=lines(row.text).filter(l=>!/^\s*(?:图|表|Fig\.?|Table)\s*\d+[.：:\s]/i.test(l.text));
      for(const line of blocks){
        const pieces=[...line.text.matchAll(/[^。！？!?]+[。！？!?]*[”’」]?/gu)].filter(m=>m[0].trim());
        if(!pieces.length)continue;
        const number=(counts.get(row.nodeId)||0)+1;counts.set(row.nodeId,number);
        const plan=plans.get(row.nodeId)[number-1];
        for(const [index,m] of pieces.entries()){
          const quote=m[0].trim(),start=line.start+m.index+m[0].indexOf(quote);
          const previous=pieces[index-1]?.[0]?.trim()||'',following=pieces[index+1]?.[0]?.trim()||'';
          let code='',message='';
          if(/(?:请|尚需|待)(?:作者|导师|后续)?(?:核实|核对|补充数据|确认数据)|审稿人可能|此处待补|需与导师讨论/.test(quote)){
            code='author';message='疑似作者待办。核实后写入事实，将待办移到顾虑区。';
          }else if(/(?:(?:不能|无法|不宜|不可)(?:仅|单)?(?:据此|由此)|(?:据此|由此)(?:尚|仍)?(?:不能|无法|不宜|不可))(?:直接|简单|就|进一步)*(?:认定|断定|推断|推定|得出|证明)/.test(quote)){
            code='defense';message='核对这句否定是否回应了前文的具体判断。若只在反驳未提出的说法，将核查依据移到顾虑区。若影响结论成立的条件，保留必要限定。';
          }else if(/(?:不能|无法|不宜|不可)(?:据此|由此|直接|简单|完全|任意|将其|再|进一步)*(?:推广至|推广到|外推至|外推到|认定所有|证明所有|代表所有)|(?:仍需|尚需|有待)(?:通过)?进一步(?:研究|验证|探讨)/.test(quote)){
            code='defense';message='核对前文是否作出相应断言。若删去不影响结论，删去防御性说明；必要条件融入判断。';
          }else if(/^(?:上述|以上|该|本研究的?)(?:研究|分析|结果|发现|研究结果).{0,12}为.{0,16}提供了?(?:重要|一定|有益)?(?:依据|参考|基础)[。！]?$/.test(quote)){
            code='empty';message='核对本句增加了哪项认识。没有新信息时结束本段。';
          }else if((/无干预|自然冷却/.test([plan?.purpose,plan?.claim,previous].join(' '))||/灭火剂/.test(plan?.next||''))&&/灭火剂.{0,12}(?:应具|需要|应当|必须|应体现在)/.test(quote)){
            code='order';message='可能提前讨论灭火剂要求。核对本段终点，把后续研究问题留给对应段落。';
          }else if(previous&&quote===previous){
            code='repeat';message='与上一句完全相同，核对是否重复。';
          }
          out.push({nodeId:row.nodeId,sectionId:row.sectionId||'',paragraph:number,sentence:index+1,start,end:start+quote.length,quote,previous,following,plan,code,message});
        }
      }
    }
    const seenFigures=new Set(),priorStatements=new Map();
    const checkAcross=!!state.blueprint?.nodes&&(typeof module!=='undefined'&&module.exports?require('./paper-presets').workspaceFamily(state)==='paper':typeof PaperPresets!=='undefined'&&PaperPresets.workspaceFamily(state)==='paper');
    for(let i=0;i<out.length;i++){
      const cur=out[i];
      if(checkAcross){
        const key=cur.quote.normalize('NFKC').replace(/[\s，。！？、,.!?]/gu,'');
        const old=priorStatements.get(key);
        if(!cur.code&&old&&old.nodeId!==cur.nodeId&&!['共用对照','补充比较','归纳'].includes(cur.plan?.useRole)){
          const n=state.blueprint.nodes.find(x=>x.id===old.nodeId);
          cur.code='repeat';
          cur.message='与'+(n?.part||n?.title||old.nodeId)+'第'+old.paragraph+'段有相同表述。复用对照时保留必要基线，若无新问题或新认识请合并。';
        }
        if(key.length>=16&&!old)priorStatements.set(key,cur);
      }
      const first=cur.quote.match(/^(?:由|从)图\s*(\d+)(?!\d)(?:[（(][a-zA-Z、,，\s]+[）)])?[^。；，]{0,22}(?:可知|可见|可以看出|表明)/);
      if(!cur.code&&first&&!seenFigures.has(first[1])){
        cur.code='figureIntro';cur.message='首次提及该图就给出判断。核对前文是否已说明图中比较对象与观察指标。';
      }
      for(const m of cur.quote.matchAll(/图\s*(\d+)/g))seenFigures.add(m[1]);
      const prev=out[i-1],next=out[i+1];
      if(prev?.nodeId===cur.nodeId&&!cur.previous)cur.previous=prev.quote;
      if(next?.nodeId===cur.nodeId&&!cur.following)cur.following=next.quote;
      if(!cur.code&&cur.previous===cur.quote){cur.code='repeat';cur.message='与上一句重复，核对段落衔接。'}
      if(!cur.code&&cur.sentence===1&&prev?.nodeId===cur.nodeId&&prev.sectionId===cur.sectionId
        &&/无干预|自然冷却/.test([prev.quote,prev.plan?.purpose,prev.plan?.claim].join(' '))
        &&/^(据此|因此|由此).{0,6}灭火剂.{0,14}(?:应具|应体现在|需要|应当|必须)/.test(cur.quote)){
        cur.code='order';cur.message='上段讨论无干预过程。核对是否已进入灭火剂比较，若仍在本节请后移。';
      }
    }
    return out;
  }
  function issues(rows,state){
    return sentences(rows,state).filter(x=>x.code).map(({nodeId,sectionId,start,end,quote,code,message})=>({
      id:JSON.stringify(['sentence',nodeId,sectionId,start,code]),kind:'sentence',nodeId,sectionId,start,end,quote,code,message
    }));
  }
  return {scan,sentences,issues};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = FinalReview;
