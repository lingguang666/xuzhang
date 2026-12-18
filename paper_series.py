"""Read only a verified project asset. All time coordinates are in seconds."""
import csv
import hashlib
import io
import json
import math
import sys
from bisect import bisect_left
from collections import defaultdict
from itertools import combinations
from pathlib import Path
from statistics import fmean, median


def rows(source):
    file = Path(source["file"])
    raw = file.read_bytes()
    if hashlib.sha256(raw).hexdigest() != source["hash"]:
        raise ValueError("输入版本已变化，请重新导入")
    kind = source["kind"]
    sheet = source["sheet"]
    if kind == ".xlsx":
        import openpyxl
        book = openpyxl.load_workbook(io.BytesIO(raw), read_only=True, data_only=True, keep_links=False)
        tab = book[sheet] if sheet else book.active
        source["tab"] = tab.title
        yield from tab.iter_rows(max_col=max(source["timeColumn"],source["valueColumn"]), values_only=True)
        book.close()
    elif kind == ".xls":
        import xlrd
        book = xlrd.open_workbook(file_contents=raw, on_demand=True)
        tab = book.sheet_by_name(sheet) if sheet else book.sheet_by_index(0)
        source["tab"] = tab.name
        for i in range(tab.nrows):
            yield tab.row_values(i)
        book.release_resources()
    else:
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = raw.decode("gb18030")
        yield from csv.reader(io.StringIO(text), delimiter="\t" if kind == ".tsv" else ",")


def number(value):
    try:
        n = float(value)
        if math.isfinite(n) and abs(n) <= 1e15 and not isinstance(value, bool):
            return n
    except (TypeError, ValueError):
        pass
    return None


def measure(src, plan):
    samples = {}
    alerts = []
    skipped = outside = bad_time = 0
    prev = None
    for i, row in enumerate(rows(src), 1):
        if i < src["startRow"]:
            continue
        if i > src["endRow"]:
            break
        def cell(key):
            col = src[key]
            return number(row[col-1]) if len(row) >= col else None
        t, v = cell("timeColumn"), cell("valueColumn")
        if t is None:
            if any(c is not None and c != "" for c in row):
                bad_time += 1
            continue
        t = round(t - src["origin"], 9)
        if prev is not None and t < prev and "已按时间重排" not in alerts:
            alerts.append("已按时间重排")
        prev = t
        if not plan["start"] <= t < plan["end"]:
            outside += 1
            continue
        if t in samples:
            raise ValueError(src["label"]+" 同一时刻存在多行，需核对场次或重复时间")
        if v is None or v < plan["lower"] or v > plan["upper"]:
            skipped += 1
            v = None
        samples[t] = (v,i)
    points = [(t,v,i) for t,(v,i) in sorted(samples.items()) if v is not None]
    if not points:
        raise ValueError(src["label"]+" 没有有效数值，请核对工作表、列号和时间窗")
    delta = plan["interval"]
    valid = not bad_time
    ticks = set()
    for t in samples:
        tick = round((t-plan["start"])/delta)
        if abs(plan["start"]+tick*delta-t) > delta*1e-6 or tick in ticks:
            valid = False
        ticks.add(tick)
    values = [v for _,v,_ in points]
    high = max(points,key=lambda x:x[1])
    low = min(points,key=lambda x:x[1])
    info = dict(label=src["label"],caseId=src["caseId"],sheet=src.get("tab",""),
                count=len(values),skipped=skipped,invalidTimes=bad_time,outside=outside,
                mean=fmean(values),peak=high[1],peakTime=high[0],peakRow=high[2],
                minimum=low[1],minTime=low[0],minRow=low[2],first=points[0][0],last=points[-1][0],
                alerts=alerts)
    steps = [(abs(v2-v1),t2,i2,v2-v1) for (t1,v1,_),(t2,v2,i2) in zip(points,points[1:])
             if abs(t2-t1-delta)<=delta*1e-6]
    if steps:
        _,t,i,d=max(steps,key=lambda step:step[0])
        info["largestStep"]=dict(time=t,row=i,change=d)
    if "event" in src:
        e, error = src["event"], src["uncertainty"]
        info["peakVsEvent"] = ("峰值早于动作，不能归因于该动作" if high[0]<e-error else
                               "峰值与动作先后待核" if high[0]<=e+error else "峰值晚于动作，仅表示时间顺序")
    if "split" in plan:
        info["phases"] = [dict(count=len(part), mean=fmean(part) if part else None)
                          for part in ([v for t,v,_ in points if t<plan["split"]],
                                       [v for t,v,_ in points if t>=plan["split"]])]
    if valid:
        gap = round((plan["end"]-plan["start"])/delta)-len(points)
        if gap:
            alerts.append(f"缺少 {gap} 个有效区间，累计时间只涵盖有效记录")
        info["missing"]=gap
    else:
        alerts.append("时刻缺失或间隔不规则，未换算持续时间")
    return info,points


def add_durations(info,points,plan):
    delta,threshold=plan["interval"],plan["threshold"]
    if "missing" in info:
        run = longest = count = 0
        previous = None
        for t,v,i in points:
            if previous is None or abs(t-previous-delta)>delta*1e-6:
                run=0
            run = run+1 if v>=threshold else 0
            longest=max(longest,run)
            count+=int(v>=threshold)
            previous=t
        info.update(duration=count*delta,longest=longest*delta,
                    openEnd=bool(run and abs(previous+delta-plan["end"])<=delta*1e-6))
        if info["openEnd"]:
            info["alerts"].append("末次观测仍达标，完整持续时间未知")


def compare(a,b,src,other,plan):
    left,x = a
    right,y = b
    result = dict(left=left["label"],right=right["label"])
    cols = ("hash","sheet","timeColumn","valueColumn","startRow","endRow")
    if all(src[k]==other[k] for k in cols) or x==y and src["hash"]==other["hash"] and src["valueColumn"]==other["valueColumn"]:
        result.update(blocked="重复输入，不作独立场次比较")
        return result
    if left.get("missing")!=0 or right.get("missing")!=0:
        result.update(blocked="缺测或时间网格不一致，暂不做整窗排序")
        return result
    f,g=src["conditions"],other["conditions"]
    changes=sorted(k for k in set(f)|set(g) if f.get(k)!=g.get(k))
    result["changed"]=changes
    result["scope"]=("同场测点，不能当作独立重复" if left["caseId"]==right["caseId"] else
                     "未提供完整控制条件，仅描述观察" if not f or set(f)!=set(g) else
                     "多因素同时变化，不能单独归因" if len(changes)>1 else
                     "已登记条件仅一项变化" if changes else "登记条件相同，核对重复场次")
    delta=plan["interval"]
    u=sorted(v for t,v,i in x)
    v=sorted(v for t,v,i in y)
    result["difference"]={key:right[key]-left[key] for key in ("mean","peak","duration","longest")}
    if "split" in plan:
        diffs = [q["mean"]-p["mean"] for p,q in zip(left["phases"],right["phases"])]
        result["phaseChange"]=diffs
        if diffs[0]*diffs[1]<0:
            result["phaseReversal"]=True
    levels=sorted(set(u)|set(v)|{plan["threshold"]})
    ranges=[]
    signs=set()
    for level in levels:
        m,n=len(u)-bisect_left(u,level),len(v)-bisect_left(v,level)
        sign=(m>n)-(m<n)
        signs.add(sign)
        if not ranges or ranges[-1]["sign"]!=sign:
            ranges.append(dict(fromValue=level,toValue=level,sign=sign,left=m*delta,right=n*delta))
        ranges[-1]["toValue"]=level
    result["reversal"]=1 in signs and -1 in signs
    result["levels"]=len(levels)
    result["rangeCount"]=len(ranges)
    result["ranges"]=ranges[:12]
    if len(ranges)>12:
        result["more"]=True
        # Preserve at least one witness of each ordering in a compact result.
        for sign in sorted(signs):
            if not any(r["sign"]==sign for r in result["ranges"]):
                result["ranges"].append(next(r for r in ranges if r["sign"]==sign))
    return result


def plot(measures, pair, plan):
    # Only return graph points to the interactive viewer, never the discussion packet.
    if "ranges" not in pair:
        return None
    values = {info["label"]:sorted(v for t,v,i in points) for info,points in measures}
    a,b=values[pair["left"]],values[pair["right"]]
    ts=sorted(set(a)|set(b)|{plan["threshold"]})
    stride=max(1,math.ceil(len(ts)/240))
    levels=sorted(set(ts[::stride])|{ts[-1],plan["threshold"]}|{r["fromValue"] for r in pair["ranges"]})
    return dict(labels=[pair["left"], pair["right"]], sampled=stride>1,
                points=[[t,(len(a)-bisect_left(a,t))*plan["interval"],
                          (len(b)-bisect_left(b,t))*plan["interval"]] for t in levels])


def spatial(series, measures):
    cases=defaultdict(list)
    for src,(info,_) in zip(series,measures):
        cases[src["caseId"]].append((src,info))
    groups=[]
    for case,items in cases.items():
        if len(items)<2 or not any("weight" in s for s,x in items):
            continue
        keys={(s["hash"],s["sheet"],s["valueColumn"]) for s,x in items}
        if len(keys)<len(items) or any("weight" not in s or x.get("missing")!=0 for s,x in items):
            groups.append(dict(caseId=case,blocked="请核对测点重复、权重或缺失时间段"))
            continue
        total=sum(s["weight"] for s,x in items)
        parts=[dict(label=x["label"],share=s["weight"]/total,
                    contribution=x["mean"]*s["weight"]/total) for s,x in items]
        groups.append(dict(caseId=case,mean=sum(x["contribution"] for x in parts),parts=parts))
    return groups


def analyze(plan):
    series = plan["sources"]
    measures=[measure(s,plan) for s in series]
    exploratory="threshold" not in plan
    if exploratory:
        plan["threshold"]=median(v for _,points in measures for _,v,_ in points)
    for info,points in measures:
        add_durations(info,points,plan)
    comparisons=[compare(measures[i],measures[j],series[i],series[j],plan)
                 for i,j in combinations(range(len(series)),2)]
    comparisons.sort(key=lambda c:not(c.get("reversal") or c.get("phaseReversal")))
    top = comparisons[0] if comparisons else {}
    if top.get("reversal"):
        question="两组累计时间的长短随判据反转。研究更关心哪一段强度，还是同时报告两种表现？"
    elif top.get("phaseReversal"):
        question="前后阶段均值排序相反。哪个阶段对应研究目标？"
    elif any(c.get("blocked") for c in comparisons):
        question="存在不可比记录。先核对重复输入、采样间隔和共同窗口。"
    elif comparisons:
        question="已扫描的判据中未发现累计时间排序反转。原判据和峰值分别回答什么问题？"
    else:
        question="当前只有一条序列。哪个场次或测点适合作为对照？"
    if exploratory:
        question="以合并样本中位数作探索参照，未设正式判据。"+question.replace("原判据","探索参照")
    if top and not top.get("blocked"):
        question=top["left"]+" 与 "+top["right"]+" · "+question
    return dict(plot=plot(measures,top,plan) if plan.get('plot') else None,threshold=plan["threshold"],exploratory=exploratory,series=[item[0] for item in measures],comparisons=comparisons,spatial=spatial(series,measures),
                question=question,figure="以判据为横轴、累计达标时间为纵轴绘制阶梯图，标出参照值。连续性回看时间曲线。" if any("ranges" in c for c in comparisons) else "按相对时间绘制原值曲线，缺测处断开并标注峰值时刻。")


if __name__=="__main__":
    try:
        data=json.loads(sys.stdin.buffer.read())
        print(json.dumps(analyze(data),allow_nan=False))
    except ImportError:
        print(json.dumps(dict(error="当前 Python 缺少 Excel 读取依赖，请安装 openpyxl 或 xlrd")))
    except KeyError:
        print(json.dumps(dict(error="工作表或字段不存在")))
    except ValueError as error:
        print(json.dumps(dict(error=str(error)[:180])))
    except Exception:
        print(json.dumps(dict(error="无法解析文件，请核对格式与工作表")))
