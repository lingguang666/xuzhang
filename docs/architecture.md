# 当前工作站的代码职责

- `workspace-render-ui.js` 拥有页面渲染生命周期；功能文件不得重新赋值 `renderContent`，构建时检查。
- `workspace-response.js` 拥有工作区响应的补充字段、完整/聚焦读取、条件版本和分块策略。MCP 注册只负责连接选择、调用与错误封装。一次响应共享项目快照，投影不修改输入结果。
- `state-transition.js` 为网页整包保存和专用命令执行共同的请求及最终状态校验。身份不可变、状态形状与素材校验一致；网页对专用记录的保护是明确的入口策略，专用命令仍由所属领域验证修改。事务、版本冲突、请求重放和批注前置守卫由 `store.js` 负责。
- `MaterialRecords.snapshot` 一次组装材料并建立索引，按需缓存版本。`material-service.read` 一次读取状态和文件，单条与列表读取共用这一行为；每次调用重新建立快照，不跨请求缓存。

## 验证入口

`node scripts/test.cjs` 自动发现根目录 `verify_*.cjs` 与 `scripts/verify-*.cjs`，构建后执行全部验证，失败后继续汇总。新增符合命名的脚本无需维护白名单。结果保存在 `.build/test-results.json`。

`node scripts/test.cjs --list` 显示发现的完整清单。

`node scripts/test.cjs --offline` 显式排除需要启动和连接本地 HTTP 服务的三个集成测试，结果保存在 `.build/test-results-offline.json`，报告明确列出跳过项。离线通过不能替代这三项验证。

测试使用隔离项目与 `.build/test-temp`，不读取真实论文。`verify-architecture.cjs` 覆盖材料读取次数、快照隔离、来源变化、两个保存入口的共同不变量与回滚，以及最终工具响应的条件版本。

## 按任务精简读取

优先 `read_task_context`：指定项目与章节，默认给证据及未完成批注的分页目录；用 `materialIds`、`commentIds` 展开选定条目，用 `textTargets` 读取当前成稿的指定段落。仅 `include: ['plan','rules']` 才带方案或有效项目规则；确认事实仅采用明确标记“事实 / 已确认”的记录，不把候选解释转换成事实。

保留返回条目的 `id/version`。当前对话仍持有内容时，通过 `knownVersions` 传回；未变化只返回编号，变化按条目返回。工作站不替模型猜测记忆：新对话、上下文压缩丢失或缺少原内容时不要携带已读假设。`deferred` 列出因预算或分页尚未读取的内容，不能据此声称检查完整。

`read_comments` 默认 `context: 'quote'`，只带选区附近片段；`paragraph/neighbors` 显式扩大范围。`knownVersions` 控制批注重读，`knownContextVersions` 控制共用片段重读。读版本取决于批注及实际对应文本，不依赖整个项目版本。原句改掉时仅在现有锚点规则能定位到唯一邻文时返回 `relocated` 片段，否则明确需重新定位。

`read_materials` 默认目录分页，指定 `materialId` 才取得带 `expectedBase` 的完整可编辑记录；历史和隐藏来源可明确按编号或 `view: 'full'` 读取。`read_manuscript_section` 默认最多6000字符，按 `nextOffset` 续读或显式 `view: 'full'`。目录或片段不能覆盖完整记录。

素材、预览、当前成稿、写作方案与书目支持 `knownVersion`。方案版本使用短指纹，不再重复携带旧方案正文。写入回执保留保存版本，不自动回传全文。默认写作来源响应不再附整套写作方案与检查任务；需检查时明确调用 `read_chapter_workflow`。
