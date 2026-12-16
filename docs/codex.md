# 连接 Codex 与跨对话使用

## 一次性连接

1. 解压运行包并双击 `Start-Xuzhang.cmd`，确认工作站能打开。
2. 双击 `Open-Data.cmd`，在打开的数据目录找到 `codex-mcp.toml`。
3. 将其中 `[mcp_servers.xuzhang]` 和 `[mcp_servers.xuzhang.env]` 两段合并到用户配置 `%USERPROFILE%\.codex\config.toml`。也可让 Codex 读取该文件并帮你合并。已有同名配置时先备份并更新该段，保留其他配置，不能重复添加。
4. 重新加载MCP连接或重启Codex。在新对话说“通过续章列出项目”，能返回列表就连接成功。

配置使用启动器生成的绝对路径。`command` 指向运行包自带Node，`args` 指向mcp-server.js，`XUZHANG_DATA_ROOT` 是与网页相同的数据库目录。不要照抄别人的电脑路径。配置格式见 [官方MCP说明](https://developers.openai.com/codex/mcp)。

续章不会自动改动Codex配置，不捆绑个人skills、账号或模型。普通网页管理不要求API密钥。

## 新项目、新对话

在Codex选择创作文件夹并开始新对话，发送：


可用模板：

| templateId | 用途 |
| --- | --- |
| paper-research | 研究论文 |
| paper-methods | 方法论文 |
| paper-review | 综述论文 |
| software-board | 编程轻量进度看板 |

`create_project` 必须使用用户确认的 `projectDirectory` 和 `storageConfirmed: true`。不能从MCP服务所在目录猜测用户创作目录。素材保存到该文件夹下的 `续章资料/<项目编号>`，数据库仍在统一数据目录。返回 `workstationEntry` 是项目专用启动入口。

创建需要唯一 `requestId`，重试沿用同一请求和内容。同名项目默认提示已有项目，不自动合并；只有明确要求同名独立项目才允许。新项目不会继承旧正文、决定、素材或批注。

## 换对话，继续已有项目

发送：

> 列出续章项目，找到并选择“我的项目”，核对编号后打开。这次要做的是【具体任务】。只读相关内容，完成后保存成果并更新进度，不重复创建项目。

普通讨论留在对话中。需要核对资料、提交修改或记录结论时再连接。已有明确记录约定的项目沿用约定。

- 已绑定时用 `read_project(mode=current)` 核对项目和版本。未绑定时按需用 `read_project(mode=list)` 查编号，再用 `select_project` 取得当前版本。
- 单纯记录结论时，给 `submit_discussion` 传 `noteOnly=true`、项目编号、最新版本、唯一请求编号、原因、标题和摘要。工作站沿用上一轮的待核问题和下一步。记录仍为待检查，不改变正文、批注或已采用决定。成功后核对回执即可。
- 需要改待办或正文时，先核对相关记录再完整提交。不要把未读内容当作空白。编程项目使用 `save_software_design`。

### 讨论时复用材料

在同一对话里，只要所需原文仍可见、覆盖当前问题且没有变化，就直接沿用。继续提问、切换到 grill 或开始下一轮讨论都不要求重新加载材料。文件导入回执只说明文件已保存。材料目录、材料说明和抽样预览各有自己的范围。

例如，讨论上一轮已经读过的三张图时，直接沿用图像和已有分析。要核查第四张图或某个未读的表格单元格时，只补充相应内容。

- 如果需要确认资料有无变化，向同一范围的 `read_task_context` 传入上轮完整响应的 `readVersion`，参数名为 `knownVersion`。返回 `notModified` 时复用已有内容，有变化时将新条目按编号替换，停止沿用 `noLongerInScope` 列出的条目。切换范围时可用 `knownVersions` 指定仍可见的单项版本。
- 未读完的分页或超出预算的部分会标记 `complete=false` 或 `deferred`。新对话、上下文压缩后缺少原文、只有摘要时，重新请求需要的部分。导入文件的 sha256 不能作为已读版本。索引仅在当前连接内保留最近 48 组版本，失效后会重新返回请求的内容。
- 只查一段正文时使用 `read_manuscript_section`，修改前按需核对原文保护与有效规则。用 `read_task_context(include=["rules"])` 获取规则。正式成稿使用 `read_chapter_workflow(trigger="compose")` 获取完整写作依据，已有整份响应时可带 `knownVersion`。

### 论文的两次 grill

从模板顶部的“工作站架构”打开图示。论文模板可在同一个窗口切换到“论文写作流程”。两轮分别提供“复制提示词”和“复制同步口令”。点击标题可先看全文。复制本身不会写入项目。

收到同步指令后，第一轮可用 `save_argument_draft` 单独提交 `wholePaper.research`、`wholePaper.report` 或 `zones.whole`。第二轮可用 `save_writing_brief` 单独提交全文方案 `studio`。无需为了保存全文再读取或提交某一章。更新章节时同时提供 `nodeId`、`expectedBase` 和 `document`。章节写作方案按字段合并，省略表示保留，空字符串表示清空。更新数组仍需提交完整列表。两轮都需要项目当前版本。

1. 第一次讨论全文论证。将已整理的观察串成证据和结论，明确每张图表要比较什么。证据不足的地方留在待核清单。
2. 第二次讨论写作方案。明确全文目标，引言提出的每个问题由哪项方法、哪组结果和哪条结论回答，再落实章节目标、段落任务和结束位置。写作指导和作者顾虑单独放置。

讨论由你发起。先复用对话。信息不足时才用 `read_task_context` 的 `query` 查当前项目，例如 `{"projectId":"项目编号","query":"温度 对照组","limit":3}`。多个关键词需同时命中。默认每次最多五条，按 `nextOffset` 续查，必要时加 `nodeId`。结果是已整理记录的局部摘录，保留来源定位。讨论摘要标明已采纳或待验收。待验收摘要和章节主张都不能直接当作已核实的事实。未查到时列为待核，可请你补充。两次讨论都不自行翻阅原始数据、附件或文献。要重新核查原件，可另行安排材料整理。

#### 主动同步

- 你可以说“将第一轮已确认的结论同步到工作站和项目文档”。据此更新全文论证草稿，约定用语写入该论文项目的 `GLOSSARY.md`，需要保留理由与取舍的决定写入 `docs/adr/`。待核事项留在草稿中。第二轮同理，更新全文与章节写作方案。
- 也可以指定一个方向，例如“我改了术语表，只把变化同步到工作站”或“把工作站已确认的写作决定同步回项目文档”。按目标项目对比差异，保留既有记录和手工修改。重复同步不重复添加，两边发生冲突的条目单独列出，等你裁决。
- 只讨论时不建立、改写或扫描这些文件。术语和决策文档归当前论文项目，工作站程序目录里的同名文档专门说明软件设计。后续的正文、批注修改、检查、翻译按任务进行。论文完成后由你决定何时开始批注学习。

### 可选的精简工具列表

如果客户端会预加载全部工具，可在该连接的 `[mcp_servers.xuzhang.env]` 下加入 `XUZHANG_MCP_PROFILE = "notes"`，重新连接后生效。默认配置继续显示各模板常用工具。精简列表保留项目查找与选择、打开工作站、记录结论、编程设计读写和工具查询。

需要编辑、批注或完整提交时先调用 `read_template_capabilities(view="interfaces",groups=["writing"])`，其他功能使用对应组。传空数组或重新选择项目恢复默认列表。精简列表依赖客户端支持工具列表动态刷新。

绑定按MCP连接隔离，不按网页标签或聊天名称隔离。客户端复用连接时会共享选择，因此每次开始都核对目标。网页切换项目不替AI切换，AI选项目也不会自动切换所有网页。写入需项目编号、最新版本及唯一请求编号，冲突时重新读取，不能覆盖重试。

## 打开网页与保存成果

打开用 `open_workstation(projectId)`，它会启动或复用正确数据库的服务，再打开返回URL。不要猜固定端口。关网页不停止服务；Stop-Xuzhang停止后，再调用本工具或双击项目入口即可。

续章不监听全部聊天。你可以说：

> 把这条要求记到当前项目。完成工作后保存修改、验证依据和下一步，并更新进度。

- 论文：按需读取思路和草稿，用 `submit_discussion` 保存整组讨论；`submit_draft` 修订正文、`reply_comment` 回复批注，作者确认保留给用户。
- 编程：`read_project` 默认只给计数。先 `search_requirements` 定位，再 `read_requirement` 读单项；`update_requirement` 写任务及验证依据，`update_software_goal` 写目标和决定。系统只校验验证记录齐全，不替AI执行测试。

默认不读所有历史。论文可通过 `task` 和 `nodeIds` 唤醒相关资料；需要时按项或段落读取。旧决定退出默认接续，但保留历史。

## 版本与故障

当前源码 MCP **1.16.0**，实际工具以客户端目录及 `read_paper_capabilities` 为准。升级后重新连接以加载新模板与工具。

- 看不到续章工具：检查配置路径、重新连接或重启Codex。
- 网页和AI看见不同项目/数据：核对项目编号及双方 `XUZHANG_DATA_ROOT`，不要重新建一份来掩盖问题。
- 程序移动后：启动新版，重新合并生成的配置；旧项目入口引用旧位置，保留旧程序直到更新入口。
- AI没有保存：请它调用写入工具并报告返回版本，“已讨论”不等于已入库。

论文影响提醒的可选API预检查见 [使用说明](usage.md#ai-预检查影响提醒)。它不改变Codex当前模型，需要单独授权外发和费用，密钥在网页配置，不放进对话。

### 引言成稿编排
读取 read_project_section argument 的 introManuscript：source 是唯一当前论证；document 是独立段落安排和草稿。段落与问题卡允许多对多关联，连接词只表达已成立的逻辑。用 save_intro_manuscript 提交完整 document JSON、expectedBase 和最新 baseRevision；不调用 submit_draft 回填论文。旧 expression 不作为当前草稿。既有 MCP 进程需重连以加载新工具。

### 双线论证与直接成稿（替代段落安排流程）
argument.dualArgument提供两线规则、字段、汇合记录及缺失关联。两线同等重要，不能制造缺口；通过update_blueprint保存现有v2文档的dual字段，保留旧卡、全文和批注。汇合判断可为不能回应、必要性待建立或问题不同；核对两侧关联后记录basis，依据变化需复核。argument.introManuscript.convergence供成稿读取。直接保存独立草稿，无段落安排界面；旧paragraphs由保存端原样保留，不需AI提交。不得回填正文或自动验收。

### 论文工作区按需读取
read_argument_draft/read_supplement_notes及read_project_section返回短expectedBase/sourceSnapshot，保存时原样回传。方法章优先read_methods_workspace(stage=argument/manuscript/review)。历史用list_workspace_history及read_workspace_history按章节、类型、字段分页读取；不默认加载旧正文。read_project_section comments默认paper且排除deletedAt，核查意见指定commentScope=review，历史追溯显式includeDeleted=true。超过24000字符的上述读取返回packetId；用read_workspace_packet按nextOffset拼接完整JSON，缓存只在当前连接保留最近12包，过期重新读取。缓存内容为读取时不可变快照，写入仍核对版本，不能把目录或片段当完整内容。

## 全文框架与统一写作方案

论文的全文框架整合写作总览、论证关系和章节关系。写作总览、章节关系和成稿读取同一份全文目标和章节任务。优先使用已保存的 `studio.objective` 和 `document.task`。旧项目缺字段时沿用原有记录，遇到不同版本可展开“核对旧记录”查看来源。已明确清空的字段保持为空。

两轮讨论均由用户主动同步。只写用户确认的结论、依据和写作安排。提问、讨论过程、未决定的选项以及下次要问什么都留在对话里。已有数据足够时直接沿用，需要查证时才用 `read_task_context(query)` 按编号或关键词查项目记录。

第一轮用 `save_argument_draft` 的 `conclusions` 增量更新。例如一条记录可以是 `{"id":"C1","claim":"两组峰值接近","evidence":"表 1 第 2、3 行","figures":"图 2","status":"confirmed"}`。编号在项目内稳定。可用 `question` 标识研究问题，用 `materialIds` 关联素材，用 `dependsOn` 引用其他结论编号。新增和修改都要带 `confirmed` 和有效依据。不要用空的假设填补材料缺口。

第二轮只维护一份写作方案。通过 `save_writing_brief` 更新全文目标、章节任务和段落设计。`document.paragraphPlan` 是段落数组的 JSON 字符串，每段用 `conclusionIds` 关联编号，多个编号以逗号分隔。结论或其关联材料记录变化时，下游结论与引用段落提示复核。正文生成只接收通过核对的结论内容。核对关联后再提交段落数组，普通字段更新省略 `paragraphPlan`。网页中核对完本章段落依据后点击对应按钮并保存。

章节关系可按需用 `read_thought_map` 查看。用 `propose_thought_map` 提交跨章联系的调整，用户在“全文框架 → 章节关系”查看差异并采纳。已绑定的正式目标和章节任务在写作方案中修改。图中的提议不能改写这些字段。


## 论文导航与素材管理

左侧“论文工作区”先列全文预览，随后是已有章节和参考文献。摘要在最前，其他章节遵循稿件顺序。全文框架、术语与翻译和规则中心与素材管理一样在主内容区切换，项目管理与连接操作在顶部“工具与连接”。论文、通用写作和汇报在预览原位显示最近一轮 AI 改稿。新增文字标红，旧字显示删除线。再次打开项目遇到新改稿时会进入预览，之后可自行切换章节。手工批注与文字标记仍可单独使用。

同一轮尽量一次批量写入。正文跨工具或多次保存时，各请求用不同的 `requestId`，重试使用原编号。首笔实际改稿默认返回以其请求号为值的 `editBatchId`，后续同轮写入沿用此值，换客户端时也要传递。也可从第一笔起指定一个唯一的批次编号。下一轮省略或更换批次编号。只改批注、仅同步方案和手工保存不会开启新一批。标记由工作站计算，无需 AI 手动插入颜色、删除线或旧文。旧客户端没传批次时每笔独立改稿分别计算。

- **图片**放实物照片、示意图和组合图。打开组合图可以查看对应原图。
- **数据**按指标归类。点击表格卡查看生成图、源数据、脚本和使用章节。可在“编辑完整信息”里修正数据分类，在“关联图件与来源”里指定生成图、原图或脚本。找不到来源的曲线图显示“源数据待关联”。未绑定的脚本收在列表底部，选择对应图件后即随图保存。浏览卡片不会运行脚本。
- **文献**对照论文书目、文献材料和项目内的 PDF。进入素材管理或刷新文件时，核对项目目录和文献相关子目录中的明确匹配项。可归档的原件存于该项目的 `02_参考资料`。卡片显示路径，点击可打开 PDF 或复制路径。无唯一匹配、文件损坏或缺失时可在卡片中补传原件。每份不超过 20 MB。相同内容复用已有文件，用户指定的本地 PDF 也可通过 `import_material_file` 归档。
- 工作站保留原有文件和正文。未在本项目找到原件时不会联网搜索或遍历其他项目。文献的“原件缺失”只表示未核对到对应的 PDF。

## 最新批注与文字颜色

用户要求查看最新批注时，先 `list_comments`（默认全部来源，可按章节、paper/review、状态筛选），再 `read_comments` 按编号读取原话。目录摘要不能当成已读全文。完整分页结束才返回 cursor；同一上下文下将 cursor 作为下次 since，仅取新增/更新。无变化时 items 为空；已删除批注不返回，也不返回删除标记。新对话缺少旧内容时不带 since，重新读当前目录。pageToken 限当前连接，cursor 可跨连接复用，均绑定项目和筛选范围。

`read_comments` 默认不返回历史回复、整份成稿快照；context 可选 paragraph/neighbors，replies 可选 latest/all；重复原稿段落去重。成稿批注按章节/小节定位，无法唯一定位会返回 contextNeedsRelocation，必须重新核对。knownVersions 填此前同一读取范围的 readVersion，不是用于写入的 version。

依据批注修改时，将实际读取的 `{id, version}` 放入写入接口的 commentRefs。工作站在事务内校验批注仍有效且版本一致。读取不改处理状态，不代用户确认。超预算批注包在项目变化后失效，需重新读取。

文字颜色：先 read_text_colors，kind=paragraph 时传 paragraphId；kind=manuscript 时传 nodeId，分节稿另传 sectionId。再 set_text_colors，带当前 revision、expectedVersion、requestId、reason 和 edits（quote、color；原稿重复文字可指定 start）。color 用 #RRGGBB，null 恢复原色。只改文字颜色，正文和写作方案保持不变。成稿引用须为唯一文字；正文变化后旧成稿颜色失效，重新读取再设置，避免错位。

新建论文需与保存位置一起询问workflowMode：guided为argument-refinement（目标、材料与图表完整性、解释及论证）→argument-to-manuscript（承接有效论证、方案确认、成稿与复核）；flexible按用户当次任务处理，不强制阶段顺序。create_project缺少该选择将拒绝创建；旧项目兼容按guided读取，不自动改项目状态。

草稿阅读预览支持红色删除线：手动选中文字后点击“红色删除线”或“取消删除线”。AI先read_text_strikes，后set_text_strikes，edits含quote与enabled（true添加、false取消），携带revision/expectedVersion/requestId。支持整章及sectionId分节，原文与文字颜色保留；原文变化后旧删除线停用，需要重新核对。

## 独立书目与正文引用同步
先 read_bibliography 读当前参考文献和章节目录，read_manuscript_section 按 nodeId/sectionId 读当前成稿；save_bibliography 携带 baseRevision、唯一 requestId、expectedText、text 和可选 edits，一次事务保存。任一原文或版本冲突整次回滚。保存后回读核验正文与书目并报告版本。接口不自动核验文献真实性或重编号；勿用 submit_draft 修改旧导入稿代替当前预览。更新后需要重新连接 MCP 才能发现新工具。


## 当前目录创建（现行约定）
用户要求创建新项目时，未另指定位置就使用当前对话环境提供的cwd，传projectDirectory与storageConfirmed=true。无需重复确认，也无需当前目录存在工作站数据库。MCP 在指定位置创建续章资料/续章.sqlite，按项目编号路由后续调用。移动后用 relocate_project 更新位置；在另一台已安装工作站的电脑，用 open_project_directory 登记已有目录，然后 select_project。不得用MCP进程cwd冒充对话目录。若客户端没有提供工作目录，才询问实际路径。此约定优先于上文旧的重复确认说明。

## 按写作问题读取导师案例

旧项目迁移请先读[项目迁移说明](project-migration.md)：`preview_project_migration` → `migrate_project` → `read_project_migration`。任务完成后才报告成功；可用 `verify_project_migration` 复核。该说明含其他对话可直接使用的提示词和配套命令行。旧项目拆库与独立库的打开/重定位是两种操作。

导师案例保存在使用者本机。公开源码不含个人论文、导师批注、课堂笔记或学习记录。已有本地案例时，可用 `read_writing_cases` 先找相关标题，再按编号读一两例。

在同一上下文已读取的案例，传 `knownVersions: {案例编号: version}`，未改变时只返回短回执。目录的 `indexVersion` 不会替代完整正文的 `version`。新对话缺少旧正文时不传已知版本。案例是写作方法参考，不是项目实验依据；使用后仍对照当前材料。更新程序后重新加载MCP连接，才能发现新增接口。
