# 写作方案与成稿专用资料包
结果工作区的写作方案同时维护成稿资料关联；AI整理，用户审阅，不要求用户重填资料。

1. read_writing_sources读取当前事实字段、有效用户解释、图件及各自sourceToken；read_results_workspace(stage=plan)取得当前方案和expectedBase。资料目录不是全部正文候选。先按研究目标作取舍，说明图组/段落要建立的认识。
2. 在原plan中保留既有字段，增加可选composition字符串（JSON数组）。每项字段为id、sectionId、claim、conditions、counterEvidence、sourceToken、factFields数组、decisionIds数组、figureIds数组、figureTokens对象。sourceToken来自对应小节；figureTokens按图件id保存对应sourceToken。factFields只可选observations/findings/evidence/conclusion。decisionIds只引用当前有效采用解释。conditions与counterEvidence保存必要条件和反例，可无则空；不得借筛选隐藏反证。小节necessaryIssues自动随包保留。
3. claim写具体认识，不能写“分析曲线”。按需合并多个解释，段落不是现象清单的机械复制。保存方案并在对话展示待确认内容，复用有效授权；修改具体方案须按已有方案确认规则处理。关联修改也属于方案版本，不自动确认。
4. read_writing_packet返回所选事实、采用解释、图件、条件/反例及逐项缺口。未关联小节、未安排用户要求图件、失效解释、来源版本变化、图件未ready或文件不可用、方案未确认均报告。ready=false先处理具体缺项；不改真实资料绕过。只重新核对受影响关联；既有研究确认是否仍有效由原模型判断。
5. 图件output填写单个实际绝对文件路径或本项目/api/file、/api/image-preview链接，勿写多文件说明。文件存在/哈希核对不能代替实际看图，起草前打开图像。新组合方案仍按figure-production讨论。
6. 起草优先读取此包，历史、未采用候选、核查经过按lookup按需获取；必要定义、条件、反例仍保留并决定正文/方法/图注/补充位置。以研究对象为主体，解释针对具体差异，减少汇报式过程说明。

旧方案没有composition时保持可读，不自动填充或转移确认。新读取包标待关联；首次使用由AI整理并展示。该功能检查资料关联与就绪，不是独立语义审稿，也不会自行调用AI或制作图片。


## 按已确认小节同步图文
用户逐节确认具体方案/图文时，允许仅同步该小节，无需等待其他小节或整章确认。read_section_manuscript读取对应sectionId的当前关联、来源和expectedBase，实际核验图件；save_section_manuscript提交document={draft,review}及真实userConfirmation、conversationRef、baseRevision、requestId。确认范围必须覆盖本次图文，不能用某张图的确认冒充全节写作授权。
本路径只要求目标小节的材料、解释、关联资料和必要图件有效；其他小节待办不构成本节阻塞。局部授权优先于旧参考的结果章全章放行要求，不以部分同步伪称整章完成。分节稿独立保存并在成稿页展示，原整章稿及其他分节稿保留。来源变化只使对应分节稿待复核，不清除确认历史。read_results_workspace(stage=manuscript)返回分节稿索引；后续整章整合必须先读取这些最新分节稿，不能只沿用旧整章稿覆盖已确认成果。
