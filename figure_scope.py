"""Select research sections by document order, before exporting any pictures."""
from bisect import bisect_right
import re
import unicodedata

# A heading must stand on its own. TOC entries, cross-references and sentences
# mentioning a section are not section transitions.
LEADER = re.compile(r"(?:[.…·_]{2,}|\t)\s*[-–—]?\s*(?:\d+|[ivxlcdm]+)\s*[-–—]?$", re.I)
DECLARATION = re.compile(
    r"^(?:.{0,30}(?:原创性|独创性|学术诚信|诚信|版权|知识产权|保密|授权|使用许可|学术道德|学术规范)"
    r"(?:的|使用)?(?:声明|说明|承诺书?|授权书?|书|协议书?)|(?:学位论文|毕业论文|论文)?声明(?:页)?|作者声明|郑重声明|承诺书|"
    r"(?:declaration|statement)(?:of(?:authorship|originality|integrity|authorization))?|"
    r"copyright(?:statement|declaration|authorization)?|authori[zs]ation(?:letter|statement)?|(?:author|originality|copyright)declaration)$")
COVER = re.compile(
    r"^(?:封面(?:页)?|扉页|题名页|cover(?:page)?|titlepage|.{0,24}(?:博士|硕士|本科|学士|研究生)"
    r"(?:研究生)?(?:毕业|专业)?(?:学位)?(?:毕业)?论文(?:封面)?|毕业(?:论文|设计)(?:\(论文\))?|"
    r"athesissubmittedto.{1,80}|adissertationsubmittedto.{1,80})$")
END = re.compile(
    r"^(?:参考文献(?:目录)?|主要参考文献|文献目录|致谢|鸣谢|后记|作者简介|作者简历|个人简历|"
    r"攻读.{0,36}(?:成果|论文|工作|情况|清单|项目)|科研成果|发表论文清单|利益冲突声明|"
    r"references|bibliography|acknowledg[e]?ments?|vita|curriculumvitae|"
    r"author(?:biograph(?:y|ies)|information|contributions?)|conflictsofinterest|declarationofcompetinginterest)$")
START = re.compile(
    r"^(?:(?:第[零一二三四五六七八九十百\d]+[章节]|chapter(?:\d+|[ivx]+)|[0-9]+(?:\.[0-9]+)*[.、:]?|[ivx]+\.)?"
    r"(?:正文|序言|绪论|绪言|前言|引言|概述|研究背景(?:及意义|与意义)?|文献综述|研究方法|材料与方法|"
    r"实验(?:装置|方法|材料|部分|设计|结果)?|试验(?:装置|方法|设计|结果)|结果(?:与讨论|与分析)?|分析与讨论|"
    r"讨论|结论(?:与展望)?|introduction|background|methodology|methods|materialsandmethods|"
    r"experimental(?:setup|methods)?|results(?:anddiscussion)?|discussion|conclusions?))$")
APPENDIX = re.compile(r"^(?:附录|附篇|补充材料|appendi(?:x|ces)|supplementary(?:material|information|data)s?)"
                      r"(?:[a-z\d一二三四五六七八九十]+(?:[.、:\-]?.{0,62})?|[:(].{1,62})?$")
FIGURE = re.compile(r"^(?:图|fig(?:ure)?\.?)[a-z]?\d+", re.I)


def marker(value, style=""):
    value = unicodedata.normalize("NFKC", value).strip().lower()
    if not value or LEADER.search(value) or re.search(r"\S\s{2,}\d{1,4}$", value) or re.match(r"^(toc|目录)", style, re.I):
        return ""
    t = re.sub(r"\s+", "", value).strip("：:—-")
    if t in ("目录", "目次", "插图目录", "图目录", "图表目录", "表目录", "图表清单", "图清单",
             "符号说明", "缩略语表", "contents", "tableofcontents", "listoffigures", "listoftables"):
        return "toc"
    if t in ("摘要", "中文摘要", "英文摘要", "abstract", "摘要abstract", "内容摘要") or re.match(
            r"^(?:中文摘要|英文摘要|摘要|abstract)[:—]", t):
        return "abstract"
    if t.startswith(("原创性声明:", "独创性声明:", "声明:", "本人郑重声明", "本人声明所呈交", "本人承诺所呈交", "学位论文作者签名", "作者签名:",
                     "研究生签名:", "导师签名:", "本人完全了解学校有关保留")):
        return "declaration"
    if FIGURE.match(t) and not re.match(r"^(?:图|fig(?:ure)?\.?)\d+(?:所示|显示|表明|中|shows)", t):
        return "figure"
    if len(t) > 85 or re.search(r"[。！？；;!?]", t):
        return ""
    if (DECLARATION.fullmatch(t) or re.fullmatch(r".{0,40}(?:声明书|授权书|授权声明|承诺书)", t)
            or re.fullmatch(r".{0,35}(?:授权|原创性|独创性).{0,12}(?:声明|说明|协议)", t)):
        return "declaration"
    if COVER.fullmatch(t) or re.match(r"^(?:学校代码|单位代码|分类号|学号|指导教师|导师姓名|研究生姓名):", t):
        return "cover"
    if END.fullmatch(re.sub(r"^(?:第[一二三四五六七八九十\d]+章|\d+[.、]?)", "", t)):
        return "end"
    if (APPENDIX.fullmatch(t) or re.match(r"^(?:附录|补充材料)\s+\S", value)) and not re.search(
            r"(?:所示|可见|给出|列出|详见|说明了|shows|lists|^附录[a-z\d一二三四五六七八九十]*中)", t):
        return "appendix"
    if t.startswith(("第一章", "第1章")) or re.match(r"^chapter\s+(?:1|i)\b", value):
        return "start"
    if START.fullmatch(t):
        return "start" if re.fullmatch(r"(?:[01][.、:]?|i\.)?(?:引言|绪论|绪言|前言|introduction)", t) else "body"
    if re.match(r"^第[一二三四五六七八九十百\d]+章", t) or re.match(r"^chapter\s+(?:\d+|[ivx]+)\b", value):
        return "body"
    if re.match(r"^(?:[01][.、]?\s+|[01][.、](?!\d))[^\d\s]", value):
        return "numbered"
    return ""


class Scope:
    """Timeline of boundaries at (page, vertical position) or Word paragraph order."""
    def __init__(self, events):
        events = sorted(e for e in events if e[2])
        # A chapter excerpt may have neither a title page nor an introduction.
        # Look ahead so a logo preceding "声明" or the first chapter is excluded.
        first = next((kind for _, _, kind in events if kind != "numbered"), "")
        self.active = [first in ("", "figure", "end")]
        self.keys = []
        state = "unknown"
        for page, pos, kind in events:
            if kind == "figure":
                # A caption is not sufficient to override a declaration or contents list.
                if state == "unknown" and self.active[-1]:
                    state = "body"
                continue
            if kind == "cover" and state not in ("unknown", "cover"):
                continue  # repeating thesis header
            if kind == "numbered":
                if state not in ("abstract", "toc", "cover"):
                    continue
                kind = "body"
            if kind in ("body", "start") and state == "end":
                continue
            if kind == "start":
                kind = "body"
            self.keys.append((page, pos))
            state = kind
            self.active.append(kind in ("body", "appendix"))

    def allows(self, page, pos):
        return self.active[bisect_right(self.keys, (page, pos))]


def _paragraph_text(p, ns):
    for n in p.iter(ns + "t", ns + "tab"):
        for ancestor in n.iterancestors():
            if ancestor is p:
                yield (n.text or "") if n.tag == ns + "t" else "\t"
                break
            if ancestor.tag in (ns + "p", ns + "del", ns + "moveFrom"):
                break


def word_scope(body):
    """Use original XML nodes as keys, so skipped pictures never renumber anchors."""
    ns = body.tag.rsplit("}", 1)[0] + "}"
    paragraphs = list(body.iter(ns + "p"))
    events, omit = [], set()
    for i, p in enumerate(paragraphs):
        style = p.find(ns + "pPr/" + ns + "pStyle")
        style = style.get(ns + "val", "") if style is not None else ""
        parents = list(p.iterancestors())
        if any(a.tag in (ns + "del", ns + "moveFrom") for a in parents):
            omit.add(p)
            continue
        if any(a.tag == ns+"sdt" and any(
                re.search(r"cover\s*pages?|封面|table of contents|目录", g.get(ns+"val", ""), re.I)
                for g in a.findall(ns+"sdtPr//"+ns+"docPartGallery")) for a in parents):
            omit.add(p)
            continue
        if re.match(r"^(toc|目录)", style, re.I):
            events.append((0, i, "toc"))
            omit.add(p)
            continue
        text = "".join(_paragraph_text(p, ns))
        kind = marker(text, style)
        if kind:
            events.append((0, i, kind))
    scope = Scope(events)
    return {p for i, p in enumerate(paragraphs) if p not in omit and scope.allows(0, i)}
