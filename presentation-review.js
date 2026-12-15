// Screen text and speaker notes share stable slide IDs. Page numbers follow the current order.
const PresentationReview = (() => {
  const guidance = '逐页对照屏幕判断与讲稿所讲的对象、条件、方向和结论，允许讲稿增加背景和解释。跨页核对术语指代是否统一，并核实图表编号确实对应画面。需要核对的页可用 read_presentation(slideIds) 单独读取。';
  const fields = {title:'标题',claim:'关键判断',screen:'屏幕',notes:'讲稿'};
  const quantities = /(-?\d+(?:\.\d+)?)\s*(℃|°C|MPa|kPa|Pa|ppm|kW|kWh|MW|mL|mm|cm|kg|%|％|秒|分钟|小时|毫秒|°)(?![a-zA-Z])/g;
  function scan(document) {
    const findings = [], definitions = new Map(), spellings = new Map(), seen = {图:new Set(),表:new Set()}, highest = {图:0,表:0};
    document.slides.forEach((slide,index) => {
      const refs = {screen:new Set(),notes:new Set()}, amounts = {screen:new Map(),notes:new Map()};
      const directions = {screen:new Map(),notes:new Map()};
      const add = (kind,field,message,relatedSlideId) => findings.push({kind,slideId:slide.id,page:index+1,field,message,...(relatedSlideId?{relatedSlideId}:{})});
      if(!slide.notes.trim())add('讲稿','notes','本页缺少讲稿');
      if(!slide.screen.trim() && !slide.assetIds.length)add('页面','screen','本页缺少上屏文字或图片');
      if(!slide.title.trim())add('页面','title','本页缺少标题');
      for(const field of Object.keys(fields)){
        const text=slide[field] || '', side=field==='notes'?'notes':'screen';
        for(const match of text.matchAll(/(?:^|[，。；：、\s])([\p{Script=Han}]{2,24})[（(]([A-Z][A-Za-z0-9-]{1,11})[）)]/gu)){
          const [,name,abbr]=match, old=definitions.get(abbr);
          if(old && old.name!==name && old.id!==slide.id)add('术语',field,abbr+' 在第'+old.page+'页写作“'+old.name+'”，本页写作“'+name+'”，请核对全称',old.id);
          else if(!old)definitions.set(abbr,{name,id:slide.id,page:index+1});
        }
        for(const match of text.matchAll(/\b[A-Z]{2,8}[-‐‑]?\d{1,3}\b/g)){
          const spelling=match[0], key=spelling.replace(/[-‐‑]/g,''), old=spellings.get(key);
          if(!old)spellings.set(key,{spelling,id:slide.id,page:index+1});
          else if(old.spelling!==spelling && old.id!==slide.id)add('术语',field,'第'+old.page+'页使用 '+old.spelling+'，本页使用 '+spelling+'，请核对是否为同一编号',old.id);
        }
        for(const match of text.matchAll(/(图|表|Fig(?:ure)?\.?|Table)\s*(\d{1,4}(?:[.-]\d+)?)/gi)){
          const type=/^(?:图|Fig)/i.test(match[1])?'图':'表',number=match[2],label=type+number;
          refs[side].add(label);
          if(side==='notes'||seen[type].has(number))continue;
          seen[type].add(number);
          if(/^\d+$/.test(number)){
            const n=Number(number),previous=highest[type];
            if(n!==previous+1)add('图表编号',field,label+' 首次上屏，'+(previous?'此前出现的最大编号为 '+previous:'本组从此编号开始')+'，请核对编号顺序');
            highest[type]=Math.max(previous,n);
          }
        }
        for(const [,value,u] of text.matchAll(quantities)){
          const unit=u==='°C'?'℃':u==='％'?'%':u;
          if(!amounts[side].has(unit))amounts[side].set(unit,new Set());
          amounts[side].get(unit).add(Number(value));
        }
        for(const [,subject,trend] of text.matchAll(/(温度|压力|浓度|流量|质量|速度|效率|时长|强度|频率|高度|成本|收入|产量|风险)(?:明显|显著|持续|逐渐|有所|保持)?(升高|上升|增加|增大|提高|降低|下降|减少|减小)/g)){
          if(!directions[side].has(subject))directions[side].set(subject,new Set());
          directions[side].get(subject).add(/升高|上升|增加|增大|提高/.test(trend)?'上升':'下降');
        }
      }
      if(refs.screen.size && [...refs.notes].some(ref=>!refs.screen.has(ref)))
        add('图表编号','notes','屏幕提到'+[...refs.screen].join('、')+'，讲稿提到'+[...refs.notes].join('、')+'，请核对所指图表');
      for(const [unit,screen] of amounts.screen){
        const notes=amounts.notes.get(unit);
        if(screen.size===1 && notes?.size===1 && !notes.has([...screen][0]))add('屏幕与讲稿','notes','屏幕写 '+[...screen][0]+unit+'，讲稿写 '+[...notes][0]+unit+'，请核对是否描述同一条件');
      }
      for(const [subject,screen] of directions.screen){
        const notes=directions.notes.get(subject);
        if(screen.size===1 && notes?.size===1 && !notes.has([...screen][0]))add('屏幕与讲稿','notes',subject+'在屏幕上为“'+[...screen][0]+'”，讲稿中为“'+[...notes][0]+'”，请核对对象与阶段');
      }
    });
    return {pages:document.slides.length,findings,guidance};
  }
  function packet(row,options){
    const scanResult=scan(row.state.presentation||{slides:[]}), offset=options.offset||0,limit=options.limit||15;
    const findings=scanResult.findings.filter(f=>!options.nodeId||row.state.presentation.slides.some(p=>p.id===f.slideId&&p.nodeId===options.nodeId));
    return {mode:'presentation',revision:row.revision,pages:scanResult.pages,total:findings.length,findings:findings.slice(offset,offset+limit),
      nextOffset:offset+limit<findings.length?offset+limit:null,guidance};
  }
  return {scan,packet};
})();
if(typeof module!=='undefined' && module.exports)module.exports=PresentationReview;
