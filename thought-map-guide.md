# 全文框架中的章节关系
需要核对章节关系时按需读取 read_thought_map；章内读取接口也提供 thoughtContext。全文/章/节骨架保存问题、任务、做法、前提、输出、待办；详细论证与正文留在原工作区。已有目录只作起点，不凭模板补造研究结论或支撑关系。
AI读取当前 revision 和 expectedBase，用 propose_thought_map 提交完整 document（nodes/edges，保留稳定id）、reason、proposalId。网页展示前后差异和影响，用户采纳后更新现行骨架；旧建议须重读合并。骨架状态不代表论证通过或获准写作。
修改任务后关联节点待复核；跨章定义缺口与内容范围问题登记在节点issues或联系issue，核查后再置resolved。图本身不自动完成语义检查。
read_thought_map_history 分页列目录，entryId按条读差异，超预算使用read_workspace_packet。新增骨架任务不自动创建正文编辑区，可关联已有章节；任务暂不确定可以留空。新接口需要重新连接MCP。
