# 论文图片导入与数据库存储
先list_projects、select_project、read_project。import_paper_image({projectId,path,note})读取指定本地图片，返回assetId/url/markdown/sha256/reused。
PNG/JPEG/GIF/WebP，最大50MB。独立paper_images表存原图和解码生成的缩略图；assets只存元数据，state/revisions不含BLOB。内容指纹按项目去重，事务写入，不改正文或确认状态。旧文件图片保持兼容。
正文使用返回markdown引用，显示沿用lazy缩略图，点击原图。预览接口ETag命中304且不读BLOB；数据库预览只按资产索引及所需尺寸查询，避免读取全项目状态。
新增后端需重启工作站；MCP新增工具需重连。导入成功后重新read_section_manuscript，携带最新revision/expectedBase及真实确认，替换目标节缺图标记；回读核验，其他节不动。
2026-10-24本机10图实测：缩略总184KB（原图1.765MB）；后端缩略读取4.4ms、缓存元数据2ms、分节保存278ms。不是浏览器首屏耗时，实际页面需另测。