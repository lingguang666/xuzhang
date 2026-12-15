# 结果与讨论整章接续（v2）
先list_projects、select_project、read_project，再读取目录及argument.resultsConfig。合并来源保留在mergedSourceIds和legacyMergedNodes，不能丢弃旧内容或批注。

以实际nodeId调用read_results_workspace。sectionId="chapter"读取整章；config.sections中的实际id读取小节。一次整章任务需遍历全部启用小节，不默认只做第一小节。讨论与分析在对话进行，按小节保存成果后回读，再保存整章逻辑和整章论证检查。一个小节缺材料时明确缺口，继续其他可独立开展部分，不能把局部完成标为整章完成。

保存使用save_results_workspace：最新baseRevision、唯一requestId、reason、nodeId、sectionId、stage、相应documents[stage].expectedBase、document(JSON字符串)。每次写入后重读，冲突重读后合并，不直接覆盖。

整章stage：
- logic：goal（整章目标）、arrangement（各小节任务、回答及顺序）、connections（前提依赖、过渡及汇合）、evidenceMap（主张到小节分析/图表的对应）、gaps。均为自由文本，可用Markdown。保存逻辑，不堆原始数据或聊天过程。
- reasoning：整章论证完成检查。检查各小节任务是否完成、发现有无依据、解释是否成立、跨节是否矛盾、整章目标是否得到回答。
- plan：goal、order、transitions、figures、allocation、sourceSnapshot=planSourceSnapshot。覆盖各小节的目标、顺序、衔接、正文/图表/辅助细节分工。承接当前任务和已有方案，真实用户决定单独记录。
- manuscript：draft、review、sourceSnapshot=planSourceSnapshot。承接本次方案；调用具体写入接口时遵循它真实的版本与参数要求。

小节stage：
- argument：这是历史接口名，v2界面含义为“分析结果”，不是整章论证草稿。字段goal、sourceVersion、observations、findings、evidence、explanation、conclusion、gaps。登记实际来源版本，发现对应具体数据/图表位置，分析和解释完成后再保存，不生成空泛待办冒充结果。
- materials：仅检查该小节材料完整性，定位具体资料/分析字段。表达排版不是阻塞项。

materials/reasoning共用格式：status=unchecked/pass/blocked，sourceSnapshot 为读取时的版本，items=[{id,question,anchor,evidence,status}]，report为Markdown。需要使用该历史检查接口时只记录实际核验的内容；已知的事实、论证和真实用户决定各有来源，检查表不作为普通写作的先决条件。

用户明确确认已展示的方案时，confirm_results_plan 可记录其原话与消息定位。系统按工作方式及接口校验来源和版本；旧版plan/manuscript仅供追溯。不要为推进写作而填造确认，已授权的内容可先交付草稿。

## 精简读取与历史
read_results_workspace可传stage，只读当前相关文档；默认不返回历史正文。sourceSnapshot、planSourceSnapshot、expectedBase为短指纹，保持原值，不拆解、不自行构造。历史通过list_results_history分页列目录（offset/limit/stage），再read_results_history按historyId查看字段目录；指定field后按offset/limit读取，nextOffset非空须继续，不能把片段当全文。旧记录不删除、不自动作为有效材料、不自动恢复。

实际小节新增explanations；confirm_results_explanations专门保存真实用户决定，格式见论证技能results-explanation-review.md。历史快照只用于追溯，不在技能中解析为当前分析。

当前论证和成稿可往返修订。材料、论证与草稿分别保存，用户选用工作站历史流程时保留已有决定，核对本次实际修改范围。
