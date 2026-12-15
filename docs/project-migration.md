# 让 AI 迁移旧项目

旧项目可能仍在集中数据库，新项目已使用“项目文件夹/续章资料/续章.sqlite”。迁移工具把选定旧项目拆成独立库，保留编号、当前版本、历史、批注、书目、数据库中的 Word 与图片，以及登记的数据和图件文件。先预检，复制和核验完成后才切换读取位置。旧总库保留，迁移后阻止旧连接继续写入该项目，其他项目继续使用。

## 给另一条对话的提示词

将下面项目名和目录换成自己的内容后发送。未另指定目录时，可以要求使用该旧项目已登记的创作目录。

> 请通过当前已挂载的续章 MCP 迁移旧项目“项目名称”，保留项目编号、全文、批注、书目、全部历史和附件。不要在受限终端中手动另起 MCP 服务替代已挂载工具。先 list_projects，按名称核对编号并 select_project。调用 preview_project_migration 预检，默认使用该项目已登记目录，不默认读取全文。向我说明源数据库、目标数据库、当前版本和阻塞问题。我的本次请求已授权迁移：预检 ready=true 后直接调用 migrate_project，带上刚取得的 previewToken、baseRevision 和唯一 requestId；相同请求重试沿用同一编号。按返回的 jobId 调用 read_project_migration，直到 completed 或 failed。只有 completed 且 result.verified=true 才报告迁移成功，列出新库、项目快照备份和“迁移后”打开入口，再用 read_project 或 read_bibliography 核对实际读取位置和版本。遇到失败说明原错误，不删除旧库，不新建空项目顶替，不自行编写 SQL 或复制整个总库。若新接口未加载，读取当前续章程序 docs/project-migration.md 的配套命令行用法。

用户明确指定新目录时，预检和执行都传相同的 `projectDirectory`。目录必须是已有的本机创作文件夹。迁移请求本身已授权保存，不要求用户再逐项确认。项目名称不能替代稳定编号。

## AI 工具顺序

| 工具 | 输入及作用 |
| --- | --- |
| `preview_project_migration` | `projectId`，可选 `projectDirectory`。只读，返回源/目标、版本、条数、文件问题及 `previewToken`。`ready=false` 时先处理明确的问题。 |
| `migrate_project` | 上述项目/目录，以及 `baseRevision`、`previewToken`、`requestId`。后台执行，立即返回 `jobId`；返回任务编号不代表完成。 |
| `read_project_migration` | `projectId`、`jobId`。查询 queued/running/completed/failed、当前阶段和精简结果，不返回正文。 |
| `verify_project_migration` | `projectId`。复核独立库结构、迁移凭据和复制文件指纹，返回基准与当前版本。此后正常写作可使当前版本高于迁移版本。 |

迁移阶段包括 checking、snapshot、copying-files、publishing、activating。间隔几秒查询一次，等待期间不要连续重复启动。失败或中断后，相同参数及请求编号可重试；如果来源已经变化，重新预检并使用新请求编号。目标已有不同项目或无法确认归属的数据库会拒绝覆盖。

预检只返回问题摘要；无需让 AI 读取每个历史版本。复制后校验数据库结构、表记录数量、Word/图片/数据 BLOB 指纹、物理文件指纹。文件缺失或改变会阻止迁移。源项目在复制过程中有更新时停止切换，保留快照；先处理当前更新，再重新预检。长任务由后台进程运行，关闭聊天不会被误报为成功。

## 新接口还没加载时

先在当前对话的工具目录中寻找已挂载的续章工具，例如 `mcp__xuzhang__list_projects`。直接调用它，不能用终端里新建的 MCP 子进程失败来判断正式连接的状态。两者可能处在不同的权限环境中。

重新加载续章 MCP 连接会显示新增工具。无需重启电脑。如果客户端暂时无法重新加载，使用程序自带的 `project-migration-worker.cjs`；它与 MCP 使用同一套迁移实现，不应让 AI 临时编写搬库脚本。

在**续章程序目录**运行以下命令。运行包可将 `node` 换为随程序提供的 Node 可执行文件。先读取预检结果；`--directory` 可省略，届时使用旧项目登记目录。

```powershell
node .\project-migration-worker.cjs doctor
node .\project-migration-worker.cjs preview --project p-替换为实际编号 --directory "C:\创作目录"
node .\project-migration-worker.cjs start --project p-替换为实际编号 --directory "C:\创作目录" --revision 预检版本 --token 预检返回的previewToken --request 本次唯一请求编号
node .\project-migration-worker.cjs status --project p-替换为实际编号 --job 返回的jobId
node .\project-migration-worker.cjs verify --project p-替换为实际编号
```

每条命令返回精简 JSON。核对预检的 `sourceDatabase` 确实是旧项目总库；运行包与开发版可能配置不同的数据根。必要时在运行命令前设置 `XUZHANG_DATA_ROOT` 为旧库所在目录，`XUZHANG_CATALOG_ROOT` 为本机项目索引目录。不得从当前终端目录猜测用户项目保存位置，也不能把旧库文件名填成数据根目录。

### 打开数据库时报 errcode 14

先区分“已挂载 MCP 工具返回错误”和“在终端手动启动的进程退出”。正式 `list_projects` 成功时，该连接能打开数据库；无需重建总库。手动进程可能因数据根、索引根或当前终端的写入范围不同而失败。

若目录摘要返回 `storageStatus=unreadable`，表示文件仍存在但该进程无法打开，不等于目录已移动。优先通过正式 MCP 核对。已经迁移的项目返回 `alreadyMigrated=true` 时，不再启动第二次迁移。

`doctor` 在打开工作站数据库之前运行：列出实际数据根与索引根，检查目录/文件是否存在、数据库是否可读写，并使用可清除的临时文件实测本进程能否写目录。它不会创建空数据库，也不修改权限。`access(W_OK)` 或能列文件不等于 SQLite 能创建 WAL/SHM，须查看实际探测结果。受限进程写入失败时使用正式 MCP，或由用户调整该对话的允许目录；不要自动扩大系统 ACL、用管理员模式运行或新建空库替代现有数据。

预检返回 `issueCode=target-directory-missing` 则是另一类问题：旧项目登记的创作目录已经不存在。数据库仍可读，应由用户确定恢复原目录还是指定已有的新目录，然后传 `projectDirectory` 重新预检。不能把这个错误解释为总库损坏。

## 迁移后怎样继续

使用返回的“迁移后”入口打开网页。当前新版 MCP 连接按项目编号自动读取独立库；旧版连接需要重新加载。旧网页仍显示旧内容时，重新打开迁移后的入口。旧连接写旧库会被拒绝，避免两边分别更新。目录搬动后用 `relocate_project`；在另一台安装续章的电脑上用 `open_project_directory` 登记整个项目文件夹，再选择项目。不要对已是独立库的项目重复拆库迁移。

备份路径是**选定项目的原始数据库快照**，不是整个总库的副本。旧总库与原文件继续保留；迁移文件夹内另有复制附件。回退不能在两边都有新修改时直接覆盖旧版本，应先比较并合并差异。

外部视频执行服务、未登记的任意文件以及正文中的历史来源路径，不会被假定已经搬迁。已连接外部视频执行目录的项目会提示先整理执行依赖。正文、批注及用户确认事实保持原文；只调整登记文件和生成图件的结构化路径。原始 DOCX 来源路径作为溯源记录保留，原件字节在数据库中随项目迁移。
