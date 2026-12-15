"""Read-only numeric preview; no inference about valid experiment intervals."""
import csv, json, math, sys
from pathlib import Path

def preview(filename, xcol, ycol, sheet):
    p = Path(filename)
    if p.suffix.lower() == '.xlsx':
        import openpyxl
        book = openpyxl.load_workbook(p, read_only=True, data_only=True)
        ws = book[sheet] if sheet else book.active
        rows = ws.iter_rows(values_only=True)
    elif p.suffix.lower() in ('.csv', '.tsv', '.txt'):
        raw = p.read_bytes()
        try: text = raw.decode('utf-8-sig')
        except UnicodeDecodeError: text = raw.decode('gb18030')
        try: dialect = csv.Sniffer().sniff(text[:8192], delimiters=',;\t')
        except csv.Error: dialect = csv.excel_tab if p.suffix.lower() == '.tsv' else csv.excel
        rows = csv.reader(text.splitlines(), dialect)
    else:
        raise ValueError('折线预览支持 CSV、TSV、TXT、XLSX；其他格式请保留原件并导出数值表')
    points, headers, skipped, gap = [], [], 0, False
    for i, row in enumerate(rows):
        if i >= 1000000: raise ValueError('预览最多读取100万行，请选择较小的数据文件')
        if len(row) > 200: raise ValueError('预览最多支持200列')
        try:
            x, y = float(row[xcol]), float(row[ycol])
            if not math.isfinite(x) or not math.isfinite(y): raise ValueError()
        except (ValueError, TypeError, IndexError):
            if not headers and not points: headers = [str(v or '') for v in row]
            else: skipped += 1
            gap = True
            continue
        points.append([x, y, gap]); gap = False
    if not points: raise ValueError('所选列没有可绘制的数值对，请在完整信息中设置列号')
    # Keep each bucket's extrema as well as its endpoints, in original order.
    count = len(points)
    if count > 2000:
        step = math.ceil(count / 500)
        selected = set()
        for start in range(0, count, step):
            ids = range(start, min(count, start + step))
            selected.update([start, min(count-1,start+step-1), min(ids,key=lambda k:points[k][1]), max(ids,key=lambda k:points[k][1])])
        indices=sorted(selected)
        sampled=[]; previous=-1
        for index in indices:
            v=points[index][:]; v[2]=any(p[2] for p in points[previous+1:index+1]);sampled.append(v);previous=index
        points=sampled
    return dict(points=points,totalPoints=count,skippedRows=skipped,sampled=count>2000,xLabel=headers[xcol] if len(headers)>xcol else f'第{xcol+1}列',yLabel=headers[ycol] if len(headers)>ycol else f'第{ycol+1}列')

try:
    print(json.dumps(preview(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]),ensure_ascii=True))
except Exception as exc:
    print(json.dumps({'error':str(exc)},ensure_ascii=True))
    sys.exit(1)
