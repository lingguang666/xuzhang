// Browser and MCP use the same catalog. Count user operations, not individual buttons.
const TemplateFeatures = (() => {
  const presets = typeof module !== 'undefined' && module.exports ? require('./paper-presets') : PaperPresets;
  const families = {paper:'论文', general:'通用文稿', presentation:'PPT', software:'编程'};
  const documents = ['paper','general'];
  const writing = [...documents,'presentation'];
  const text = writing;
  const all = Object.keys(families);
  const boards = ['software'];
  const policy = '所有内容修改都保存在工作站。用户在对话中要求导出或点击导出按钮，即可从已保存版本生成 Word、PPT 或讲解稿。';
  function feature(id, name, group, supported, location, extend = []) {
    return {id, name, group, supported, location, extend};
  }
  const rows = [
    feature('projects','创建、打开与切换项目','项目',all,'顶栏的项目切换入口和初始化导入'),
    feature('storage','保存、备份与恢复','项目',all,'保存与恢复'),
    feature('history','版本记录与载入新版本','项目',all,'修改阶段、更新并查看改动'),
    feature('assets','素材导入与查找','项目',all,'素材管理或素材库'),
    feature('relocate','迁移独立项目库与重新定位','项目',all,'切换项目，或通过 AI 预检迁移'),
    feature('annotate','选中文字添加批注','文字审阅',text,'文稿预览、汇报页面与讲稿、剧本与批注'),
    feature('quick','删除、后加、替换快捷意见','文字审阅',text,'添加批注时选取快捷意见'),
    feature('ai-comments','AI 批注与原文定位','文字审阅',all,'全文预览、剧本原文或需求卡片；每条意见写明问题和解决办法'),
    feature('locate','批注与原文定位','文字审阅',text,'原文标记与旁栏批注'),
    feature('comment-learning','记录反馈与升级模板技能','项目',all,'在批注或对话中说“记录一下”，在对话中说“升级技能”。批注学习记录里可导入外部批注，采用后的写法供同类模板共用'),
    feature('removed','用删除线显示被批注的已删原文','文字审阅',text,'修改并保存后查看原批注位置'),
    feature('color','标记选区颜色或恢复原色','文字审阅',text,'文稿与汇报先选中文字，再点“批注 → 标记选中文字”。剧本使用颜色按钮'),
    feature('strike','手动添加或取消审阅删除线','文字审阅',writing,'批注菜单中的选区标记'),
    feature('latest','本轮新增和修改的文字标红','文字审阅',writing,'保存修改后查看工作站预览'),
    feature('comments-panel','按作者显示批注与批量删除','文字审阅',writing,'批注设置与右侧批注栏'),
    feature('chapters','按章节持续切换工作视图','写作',writing,'章节导航与章节页签'),
    feature('evidence','材料用途、来源关系与数据预览','写作',writing,'论证材料、素材管理的完整信息'),
    feature('argument','章节论证草稿','写作',['paper','presentation'],'章节的论证草稿'),
    feature('analysis','单份及跨资料分析','写作',writing,'通用文稿的资料分析，或论文与 PPT 的论证材料 → 资料分析'),
    feature('rules','项目与章节写作规则','写作',writing,'左栏的写作规则'),
    feature('chapter-check','章节材料完整性检查','写作',writing,'在对话里按章节核对材料'),
    feature('plan','章节写作方案与全文框架','写作',documents,'写作方案、全文框架'),
    feature('manuscript','章节成稿与全文预览','写作',documents,'成稿内容、全文预览'),
    feature('references','文献与文中引用同步','写作',documents,'参考文献、全文预览末尾'),
    feature('final-check','合稿检查、术语表与蓝色标记','写作',documents,'全文预览上排的术语表，右侧阅读检查中的全文检查结果'),
    feature('word-import','导入 Word 正文与批注','写作',documents,'通过 AI 预览并导入 Word'),
    feature('word','导出文稿 Word','交付',documents,'导出 Word'),
    feature('ppt-review','PPT 终稿检查','汇报',['presentation'],'汇报总览或页面与讲稿 → PPT 终稿检查'),
    feature('slides','汇报方案、页面与逐页讲稿','汇报',['presentation'],'汇报方案、页面与讲稿'),
    feature('slide-notes','整页或图片批注','汇报',['presentation'],'页面与讲稿中的本页 / 图片批注'),
    feature('pptx','生成 PPT','交付',['presentation'],'生成 PPT'),
    feature('speaker-docx','导出 Word 讲解稿','交付',['presentation'],'导出讲解稿'),
    feature('board','设计说明','编程设计',boards,'设计总览、对象详情、数值与规则'),
  ];
  const family = presets.workspaceFamily;
  const available = (row, kind) => row.supported === all || row.supported.includes(kind);
  const supports = (state, id) => rows.some(row => row.id === id && available(row, family(state)));
  function current(state) {
    const kind = family(state);
    const features = rows.filter(r => available(r, kind)).map(({id, name, group, location}) => ({id, name, group, location}));
    return {family:kind, label:families[kind]||'自定义模板', count:features.length, features, commentRoles:presets.commentRoles(state), policy};
  }
  const matrix = () => ({templateCount:presets.presets.length, featureCount:rows.length, families,
    templates:presets.presets.map(p=>({id:p.id,name:p.name,family:presets.presetFamily(p.id)})), features:rows, policy});
  return {families, rows, family, supports, current, matrix, policy};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = TemplateFeatures;
