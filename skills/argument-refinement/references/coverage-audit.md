# 完整清单、覆盖与问题交互

仅对论证打磨材料运行，先读facts-only-preflight.md。先列完整清单，再逐项核查；不设问题数量配额。

## 来源与覆盖

streams使用argument和materials：前者枚举每张论证卡及相关字段，后者枚举卡片关联的资料及具体段落/表格/通道/数据范围。先读全部卡片和资料索引，材料内部的实验、设备、参数、过程、数据逐项展开。结果/图表如已在论证中作为数据依据，按关联资料核对其数据来路，不把成稿作为检查入口。没有关联资料须明确说明原因，不能伪造已读。

每个stream记录kind/status(scanned或na)/evidence或reason。部分未读不能标scanned。inventory每项id/stream/location/label/anchor；anchor为{kind:card,cardId,field}或{kind:material,path,locator}，位置必须可回到真实对象。缺失信息也指向预期记载它的卡片或已查资料。合并重复项保留来源，不用“整章已查”代替逐项清点。

preflight.json使用schemaVersion=4、scope、sourceVersion、goalConfirmed、inventoryComplete、streams、inventory、checks、tasks、confirmations。checks每项id/category(materials|process|equipment|data)/domain=facts/itemIds/location/quote/status/evidence/reason。非适用类别记录na及具体理由。每个inventory必须有检查，itemIds必须有效。status=pass/na/missing/conflict/unclear/unchecked，unclear仅指研究信息含义未明，不指行文不清。

## 问题与已有确认

tasks每项id/domain=facts/checkIds/location/quote/problem/searched/needsUser/question/action/acceptance/status/result/evidence。问题必须说清缺哪个数据/步骤/参数、查过哪些位置及发现什么、怎样补齐；通过checkIds→itemIds→anchor可追到原卡/资料。不要要求用户重复回答有效确认。confirmations记录id/itemIds/value/source/version/valid；新证据冲突先说明旧确认失效原因再提问。不得自行关闭用户批注。

报告先列来源范围、版本、总数、已查、通过、不适用、缺失、冲突、含义未明、未查及未覆盖项，再列全部问题。推荐列：编号｜论证卡/资料位置｜原文｜具体缺口｜已查依据｜需要补充什么｜状态；工作站自动追加用户意见。不限定问题数量或表格列数。完整逐项检查记录可折叠，不能仅展示两三条就声称彻查。

工作站保存报告scope=argument-materials，issues由未解决tasks产生，每项id/category/quote/problem/searched/needsUser/anchors；anchors从相关inventory读取。report保留自由Markdown格式，同时写明可读的来源位置；用当前expectedBase和baseRevision保存并回读，保留历史和用户意见。

100%已查不等于全部通过。核查完成仍按当次授权决定是否写作。任何来源改变只重核受影响项，不清空既有回答。
