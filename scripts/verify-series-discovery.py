"""Independent numerical oracle. The analyzer gets measurement files only."""
import hashlib
import io
import json
import random
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def make_file(folder, rows, spreadsheet):
    if spreadsheet:
        from openpyxl import Workbook
        workbook = Workbook()
        tab = workbook.active
        tab.append(['s', 'a', 'b'])
        for row in rows:
            tab.append(row)
        stream = io.BytesIO()
        workbook.save(stream)
        raw = stream.getvalue()
        workbook.close()
    else:
        raw = ('s,a,b\n'+'\n'.join(','.join(map(str,r)) for r in rows)).encode()
    file = folder/('sample.xlsx' if spreadsheet else 'sample.csv')
    file.write_bytes(raw)
    return dict(file=str(file),hash=hashlib.sha256(raw).hexdigest(),kind=file.suffix,sheet='')


def verify(folder, seed, mode, spreadsheet):
    rng=random.Random(seed)
    n=rng.randint(9,41)
    dt=rng.choice([0.125,0.2,1.5,3])
    first=[rng.randint(-19,32) for _ in range(n)]
    second=[v+rng.randint(1,7) for v in first]
    if mode=='changing':
        second[0]=min(first)-rng.randint(2,40)
        second[-1]=max(first)+rng.randint(3,49)
    if rng.randrange(2):
        first,second=second,first
    levels=sorted(set(first+second))
    limit=rng.choice(levels)
    rows=[(i*dt,v,w) for i,(v,w) in enumerate(zip(first,second))]
    rng.shuffle(rows)
    asset=make_file(folder,rows,spreadsheet)
    plan=dict(interval=dt,start=0,end=dt*n,threshold=limit,lower=-500,upper=500,sources=[])
    for i in range(2):
        factors=dict(series=str(i),reference=str(i if mode=='confounded' else 0))
        plan['sources'].append(dict(**asset,caseId='case'+str(i),label=str(rng.random()),timeColumn=1,
            valueColumn=i+2,startRow=2,endRow=500,origin=0,conditions=factors))
    response=subprocess.run([sys.executable,'-I','-B',str(ROOT/'paper_series.py')],
                            input=json.dumps(plan),capture_output=True,text=True,check=True)
    data=json.loads(response.stdout)
    pair=data['comparisons'][0]
    # Brute-force integration over all observed levels, independent of the sweep implementation.
    signs=[]
    for t in levels:
        a,b=[sum(value>=t for value in values) for values in [first,second]]
        signs.append((a>b)-(a<b))
    assert pair['reversal']==(min(signs)<0<max(signs))==(mode=='changing')
    assert ('多因素' in pair['scope'])==(mode=='confounded')
    for x,values in zip(data['series'],[first,second]):
        assert x['duration']==sum(v>=limit for v in values)*dt
        assert abs(x['mean']-sum(values)/n)<1e-10
        assert abs(x['peakTime']-values.index(max(values))*dt)<1e-7
    for block in pair['ranges']:
        k=block['fromValue']
        assert [block['left'],block['right']]==[sum(v>=k for v in arr)*dt for arr in [first,second]]


if __name__=='__main__':
    seed=random.SystemRandom().randrange(1000000000) if len(sys.argv)==1 else int(sys.argv[1])
    print('seed',seed,flush=True)
    with tempfile.TemporaryDirectory() as temp:
        for i in range(15):
            verify(Path(temp),seed+i,['changing','stable','confounded'][i%3],i<3)
    print('PASS 15 randomized XLSX/CSV comparisons, shuffled rows, alternate periods, reversal, dominance and confounding')
