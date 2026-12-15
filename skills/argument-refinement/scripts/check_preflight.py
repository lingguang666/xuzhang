import json,sys

def base_check(d):
    errors=[]
    for k in ('scope','sourceVersion'):
        if not d.get(k): errors.append('missing '+k)
    if d.get('goalConfirmed') is not True: errors.append('goal not confirmed')
    checks=d.get('checks',[])
    for cat in ('materials','process','equipment','data'):
        if not any(x.get('category')==cat for x in checks): errors.append('missing category '+cat)
    for x in checks:
        if x.get('status')=='na' and x.get('reason'): continue
        if x.get('status')!='pass' or not x.get('evidence'): errors.append('check '+str(x.get('id')))
    if 'tasks' not in d: errors.append('missing task register')
    for x in d.get('tasks',[]):
        if x.get('status')!='closed' or not all(x.get(k) for k in ('id','question','action','acceptance','result','evidence')): errors.append('task '+str(x.get('id')))
    return errors


def audit(d):
    import copy
    d=copy.deepcopy(d)
    unknown=[x.get('id') for x in d.get('checks',[]) if x.get('domain')!='facts']
    errors=base_check(d)
    if unknown: errors.append('classify check domains: '+str(unknown))
    if d.get('schemaVersion')!=4: errors.append('argument-materials schema v4 required')
    if d.get('inventoryComplete') is not True: errors.append('inventory incomplete')
    streams=d.get('streams',[])
    for kind in ('argument','materials'):
        entries=[x for x in streams if x.get('kind')==kind]
        if len(entries)!=1: errors.append('stream missing/duplicate '+kind); continue
        x=entries[0]
        if not ((x.get('status')=='scanned' and x.get('evidence')) or (x.get('status')=='na' and x.get('reason'))): errors.append('stream not scanned '+kind)
    if any(x.get('kind') not in ('argument','materials') for x in streams): errors.append('out-of-scope stream')
    if any(x.get('domain')!='facts' for x in d.get('tasks',[])): errors.append('out-of-scope task')
    inv=d.get('inventory',[]); ids=[x.get('id') for x in inv]
    if not ids or None in ids or len(set(ids))!=len(ids): errors.append('inventory empty/invalid/duplicate')
    for x in inv:
        a=x.get('anchor',{})
        if not ((a.get('kind')=='card' and a.get('cardId') and a.get('field')) or (a.get('kind')=='material' and a.get('path') and a.get('locator'))): errors.append('missing concrete source anchor '+str(x.get('id')))
        if x.get('stream') not in ('argument','materials'): errors.append('out-of-scope inventory')
        if not all(x.get(k) for k in ('id','stream','location','label')): errors.append('invalid inventory item')
    for x in streams:
        if x.get('status')=='scanned' and not any(i.get('stream')==x.get('kind') for i in inv): errors.append('scanned stream has no items '+str(x.get('kind')))
    checks=d.get('checks',[]); cids=[x.get('id') for x in checks]; covered=set(); counts={k:0 for k in ('pass','na','missing','conflict','unclear','unchecked')}
    if None in cids or len(set(cids))!=len(cids): errors.append('invalid/duplicate check ids')
    tasks=d.get('tasks',[])
    for c in checks:
        refs=c.get('itemIds',[])
        if not refs or any(i not in ids for i in refs): errors.append('invalid item mapping '+str(c.get('id')))
        covered.update(refs)
        if not c.get('location') or not c.get('quote'): errors.append('missing check location/quote '+str(c.get('id')))
        st=c.get('status'); counts[st]=counts.get(st,0)+1
        if st not in ('pass','na') and not any(c.get('id') in t.get('checkIds',[]) for t in tasks): errors.append('missing issue task '+str(c.get('id')))
    uncovered=[i for i in ids if i not in covered]
    if uncovered: errors.append('uncovered inventory: '+','.join(uncovered))
    confirmations=d.get('confirmations')
    if not isinstance(confirmations,list): errors.append('missing confirmation register'); confirmations=[]
    for t in tasks:
        if not all(t.get(k) for k in ('checkIds','location','quote','problem','searched','needsUser')): errors.append('incomplete issue detail '+str(t.get('id')))
        if any(i not in cids for i in t.get('checkIds',[])): errors.append('unknown task check')
        if t.get('confirmationId') and t.get('status')!='closed' and any(x.get('id')==t['confirmationId'] and x.get('valid') is True for x in confirmations): errors.append('already confirmed question reopened '+str(t.get('id')))
    total=len(checks); reviewed=sum(counts[k] for k in ('pass','na','missing','conflict','unclear'))
    return {'decision':'STOP_DRAFT' if errors else 'ALLOW_DRAFT','coverage':{'inventory':len(inv),'checks':total,'reviewed':reviewed,'percent':round(100*reviewed/total,1) if total else 0,'statuses':counts,'uncovered':uncovered},'blockers':errors}

def check(d):
    return audit(d)['blockers']

if __name__=='__main__':
    try:
        d=json.load(open(sys.argv[1],encoding='utf-8-sig')); result=audit(d)
    except Exception as e: result={'decision':'STOP_DRAFT','blockers':['Invalid preflight: '+str(e)]}
    print(json.dumps(result,ensure_ascii=False,indent=2))
    sys.exit(1 if result['blockers'] else 0)
