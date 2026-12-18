// The dictionary identifies words and their lexical class. Only identified nouns
// and qualified noun phrases enter the automatic catalog; source text stays local.
const TermNouns = (() => {
  const server = typeof module !== 'undefined' && module.exports;
  let dictionary, loading;
  const words = text => new Set(text.split(/\s+/));
  // Several frequent discourse/verb senses are tagged n in the default dictionary.
  const prose = words('面向 记录 保持稳定 有所 根据 基于 利用 通过 提出 开展 进行 包括 采用 使用 表明 因此 其中 同时 此外 分别 进一步 大量 相关 有关 上述 以下 以上 本文 本章 本节 本课题 目前 拟定 能够 得到 需要 之一 方面 总体 来看 中的 文中 前述 下列 所需 可见 如下 无法 不得 只能 专用');
  const singleNouns = words('泵 阀 冰 烟 水 火 油 气 盐 酸 碱 酶 菌 土 岩 桥 舱 船 桩 管 钢 铜 铝 舵 锚');
  // A modifier is admitted only with a noun head. In isolation many are verbs.
  const modifiers = words('供液 供水 供气 供电 供热 喷射 喷施 喷淋 喷雾 点火 起火 灭火 控火 排烟 冷却 燃烧 投放 装填 快装 快拆 装载 储存 传热 导热 放热 吸热 加热 加压 减压 测温 测压 测量 探测 采样 采集 检测 采光 录制 制备 分解 吸附 萃取 反应 加载 卸载 注入 输入 输出 驱动 输送 运输 救援 监测 控制 应急 对照 试验 实验 观测 统计 预测 评价 评估 暴露 接触 拉伸 压缩 剪切 滴定 呼吸 培养 响应 灌溉 降雨 排水 进水 出水 教学 学习 就业 消费 顶面 正面 侧面 后段 前段 出口 入口 表面 中心 峰值 平均');
  const qualifiers = words('轻型 重型 小型 大型 微型 轻量化 高层 低层 初起 移动式 便携式 履带式 轮式 开放式 密闭式 非接触式 接触式 局部 相对 额定 临界 初始 有效 最大 最小');
  const heads = words('机器人 模块 平台 系统 装置 设备 仪器 探头 测点 传感器 热电偶 检测器 探测器 电极 喷头 喷嘴 试样 试片 电池 试剂 灭火剂 水合物 浓缩液 合金 材料 介质 颗粒 质量 密度 浓度 压力 压强 温度 湿度 风速 流量 速度 速率 高度 面积 体积 尺寸 粒径 孔径 深度 射程 距离 角度 热流 张力 剂量 用量 时长 时间 频率 波长 响应时间 效率 性能 能力 阈值 系数 比例 指标 强度 寿命 曲线 波形 图谱 信号 网络 模型 矩阵 样本 群体 土壤 生物 植被 灾害 火灾 火源 建筑 线路 管道 荷载 载荷 成本 周期 课程 政策 指挥中心 光谱 活性剂 径流 分子');
  const additions = words('高层建筑 热失控 工况 复燃 测点 拉曼光谱 磁共振成像 表面活性剂 指挥中心');
  const predicatePhrase = /^(?:结果|研究|试验|实验|数据|调查|分析)(?:表明|显示|发现|证明|指出|认为|说明|提示)$/;
  const predicateCue = /(?:正在|已经|可以|需要|能够|开始|继续|进行了?|正在进行|应当|必须)$/;
  // In “测量土壤含水率” the noun phrase starts at 土壤. Treat a measurement
  // or evaluation verb as a modifier only with a head naming its method or setup.
  const transitive = words('测量 检测 采集 评价 评估 预测 观测 监测');
  const processHeads = words('方法 方案 设备 仪器 装置 系统 平台 模型 指标 标准 系数 精度 误差 范围 原理 点位 位置 频率 周期 时长');
  function parse(text) {
    const freq=new Map();
    let total=0, longest=1;
    for(const line of text.split('\n')){
      const [word,count,tag]=line.trimEnd().split(' ');
      if(!word||!tag)continue;
      // Some low-frequency dictionary entries include a trailing conjunction or
      // a complete subject and predicate. Let the normal word boundaries win.
      if(predicatePhrase.test(word)||(+count<=10&&word.length>=3&&/[及与]$/.test(word)&&tag==='n'))continue;
      const f=Number(count);
      const noun=/^(?:n(?:r(?:fg|t)?|s|t|z)?|j)$/.test(tag);
      freq.set(word,noun?f:-f);
      total+=f;longest=Math.max(longest,word.length);
    }
    // Ensure bound modifiers such as 供液 are not split into individual characters.
    for(const word of [...modifiers,...qualifiers,...heads,...additions]){
      if(!freq.has(word)||additions.has(word))freq.set(word,(heads.has(word)||additions.has(word)?1:-1)*3000);
      longest=Math.max(longest,word.length);
    }
    dictionary={freq,longest,logTotal:Math.log(total)};
  }
  function getDictionary(){
    if(!dictionary && server){
      const path=require('node:path'),fs=require('node:fs'),zlib=require('node:zlib');
      parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'term-pos.txt.gz'))).toString('utf8'));
    }
    if(!dictionary)throw Error('名词词典尚未加载');
    return dictionary;
  }
  async function ready(){
    if(dictionary)return;
    if(server){getDictionary();return;}
    if(!loading)loading=(async()=>{
      // The local build supplies the compressed data. No manuscript or dictionary
      // requests leave the workstation, including on an already running server.
      const data=Uint8Array.from(atob(bundledTermDictionary()),c=>c.charCodeAt(0));
      const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
      parse(await new Response(stream).text());
    })().catch(error=>{loading=null;throw error;});
    return loading;
  }

  // Choose the most likely complete segmentation of this contiguous Han run.
  // Non-nouns participate too: a verb inside a sentence is a real word boundary.
  function segment(run,lexicon){
    const end=new Int32Array(run.length),best=new Float64Array(run.length+1);
    for(let i=run.length-1;i>=0;i--){
      let score=-Infinity;
      for(let j=i+1;j<=Math.min(run.length,i+lexicon.longest);j++){
        const value=lexicon.freq.get(run.slice(i,j));
        if(!value && j>i+1)continue;
        const candidate=Math.log(Math.abs(value)||1)-lexicon.logTotal+best[j];
        if(candidate>=score){score=candidate;end[i]=j;}
      }
      best[i]=score;
    }
    const tokens=[];
    for(let i=0;i<run.length;i=end[i])tokens.push(run.slice(i,end[i]));
    return tokens;
  }
  function isNoun(word,lex){
    return !!word&&!prose.has(word)&&(word.length>1||singleNouns.has(word))&&lex.freq.get(word)>0;
  }
  function isHead(word){
    return heads.has(word)||/(?:传感器|探测器|检测仪|分析仪|发生器|温度|压力|含量|含水率|可靠性)$/.test(word);
  }
  function han(run,lex,found){
    const tokens=segment(run,lex);
    for(let i=0;i<tokens.length;i++){
      const prefix=qualifiers.has(tokens[i])?tokens[i]:'';
      const start=prefix?i+1:i;
      let name=tokens[start],last=start;
      if(!name)break;
      const head=tokens[start+1];
      const usedAsVerb=modifiers.has(name)&&predicateCue.test(tokens.slice(Math.max(0,start-2),start).join(''))
        ||transitive.has(name)&&!processHeads.has(head);
      if(usedAsVerb)continue;
      if(head&&(isHead(head)||transitive.has(name)&&processHeads.has(head))&&!prose.has(name)&&(isNoun(name,lex)||modifiers.has(name))){
        name+=head;last++;
      }else if(!isNoun(name,lex)){
        if(prefix&&heads.has(name)){found.add(prefix+name);i=start;}
        continue;
      }
      found.add(name);
      if(prefix)found.add(prefix+name);
      i=last;
    }
  }
  const units=words('MPa GPa kPa Pa Hz kHz MHz GHz mL dB kW MW kJ MJ Wh Ah mAh pA mA mV kV mW MW ppm ppb rpm min mm cm m kg ms DOI FIG ISBN');
  const englishHeads=words('robot robots module modules battery batteries sensor sensors temperature pressure concentration density speed velocity time duration flow rate area volume mass angle distance height flame heat hydrate hydrates carbon dioxide methane water gas foam surface tension efficiency electrode electrodes apparatus device system model polymer protein cell cells tissue signal signals spectrum spectra sample samples dataset matrix catalyst chamber material materials soil population population ecology climate transport');
  const englishModifiers=words('fire thermal lithium lithium-ion carbon dioxide fluid surface gas ambient inlet outlet supply spray peak average mass heat flow release particle response control water');
  function latin(text,found){
    let previous=null;
    for(const match of text.matchAll(/(?:\d+-)?[A-Za-z][A-Za-z0-9₀-₉]*(?:[-‐‑][A-Za-z0-9][A-Za-z0-9₀-₉]*)*/g)){
      const name=match[0],i=match.index,lower=name.toLowerCase();
      const short=!units.has(name)&&!/^(?:[IVX]+|Fig(?:ure)?|Table|Case|chapter|TODO|the|and|of|for|with|from|abstract)$/i.test(name)&&!/^(?:Fig(?:ure)?|Table|Case|I+)[.-]?\d+$/i.test(name)&&
        (/^[A-Z]{2,}[A-Z0-9₀-₉-]*$/.test(name)||/[A-Z]/.test(name)&&/[\d₀-₉]/.test(name)||/^(?:[A-Z][a-z]?){2,}$/.test(name));
      if(name.length<=100 && !/[a-z0-9]/i.test(text[i-1]||'') && (short||englishHeads.has(lower))){
        found.add(name);
        if(previous && englishModifiers.has(previous.name.toLowerCase()) && /^ +$/.test(text.slice(previous.end,i)) && englishHeads.has(lower))
          found.add(text.slice(previous.start,i+name.length));
        if(short){
          const tail=text.slice(i+name.length).match(/^(?:水合物|浓度|传感器|电池|通道)/);
          if(tail)found.add(name+tail[0]);
        }
      }
      previous={name,start:i,end:i+name.length};
    }
  }
  function candidates(text){
    const found=new Set(),lex=getDictionary();
    for(const [run] of text.matchAll(/[\p{Script=Han}]+/gu))han(run,lex,found);
    latin(text,found);
    return found;
  }
  return {ready,candidates};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=TermNouns;
