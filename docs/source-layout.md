# 单一源码与本机运行配置

本仓库是唯一维护、构建和运行来源。旧原型目录三个Node入口及build.py只转接，不再同步代码。

runtime.cjs统一解析数据目录：XUZHANG_DATA_ROOT环境变量 > runtime.local.json的dataRoot > 系统默认数据目录。server、MCP和launcher共用同一解析规则。
本机runtime.local.json保留原数据库位置。本机配置不进入Git或发行包。

项目数据库和图片不移动。已有指向旧目录的启动文件及MCP配置经兼容入口加载本仓库。launcher config生成的新配置直接指向本仓库；用户全局MCP配置不在本仓库内，不自动改写。

构建：node scripts/build.cjs。论文回归：scripts/verify-paper-flow-{model,mcp,ui}.cjs。
健康接口sourceRoot显示实际加载的代码目录。旧常驻进程须退出后重新启动；磁盘合并不能热替换内存代码。

合并验收记录位于项目.planning/workstation-development。旧verify_mcp的入口完整字段断言待适配按需读取协议；真实浏览器验收尚未完成。

open_workstation返回runtime.status：current表示源码位置与流程版本匹配，outdated表示不匹配，unknown表示旧服务未提供完整信息。available只说明可访问，不能代替新版运行或页面验收。
