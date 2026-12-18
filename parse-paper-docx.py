"""Read-only DOCX import for the local review prototype."""
from pathlib import Path
from zipfile import ZipFile
from lxml import etree as E
from urllib.parse import unquote
import json, hashlib, base64, re, sys, html, mimetypes, struct, io, posixpath
from datetime import datetime, timezone
from PIL import Image

sys.stdout.reconfigure(encoding='utf-8')
ROOT = Path(__file__).resolve().parent
SOURCE = Path(sys.argv[1])
OUTPUT = Path(sys.argv[2])
W='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
M='http://schemas.openxmlformats.org/officeDocument/2006/math'
A='http://schemas.openxmlformats.org/drawingml/2006/main'
R='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
NS={'w':W,'m':M,'a':A,'r':R}
def val(node, default=None): return node.get('{'+W+'}val',default) if node is not None else default
def local(node): return E.QName(node).localname
def mathml(node):
    name=local(node)
    def child(tag): return node.find('m:'+tag,NS)
    def wrap(tag,*parts): return '<'+tag+'>'+''.join(parts)+'</'+tag+'>'
    def go(n): return mathml(n) if n is not None else '<mrow></mrow>'
    if name.endswith('Pr'): return ''
    if name=='t': return '<mi>'+html.escape(node.text or '')+'</mi>'
    if name=='f': return wrap('mfrac',go(child('num')),go(child('den')))
    if name=='sSup': return wrap('msup',go(child('e')),go(child('sup')))
    if name=='sSub': return wrap('msub',go(child('e')),go(child('sub')))
    if name=='sSubSup': return wrap('msubsup',go(child('e')),go(child('sub')),go(child('sup')))
    if name=='rad':
        degree=child('deg')
        return wrap('mroot',go(child('e')),go(degree)) if degree is not None and ''.join(degree.itertext()).strip() else wrap('msqrt',go(child('e')))
    if name=='d':
        pr=child('dPr')
        def mval(tag,default):
            n=pr.find('m:'+tag,NS) if pr is not None else None
            return n.get('{'+M+'}val',default) if n is not None else default
        return wrap('mrow','<mo>'+html.escape(mval('begChr','('))+'</mo>', ''.join(go(x) for x in node if local(x)=='e'),'<mo>'+html.escape(mval('endChr',')'))+'</mo>')
    if name=='nary':
        op=child('naryPr'); ch=op.find('m:chr',NS) if op is not None else None
        symbol=ch.get('{'+M+'}val','∫') if ch is not None else '∫'
        return wrap('mrow',wrap('munderover','<mo>'+html.escape(symbol)+'</mo>',go(child('sub')),go(child('sup'))),go(child('e')))
    if name=='acc':
        pr=child('accPr'); ch=pr.find('m:chr',NS) if pr is not None else None
        return wrap('mover',go(child('e')),'<mo>'+html.escape(ch.get('{'+M+'}val','̂') if ch is not None else '̂')+'</mo>')
    if name=='bar': return wrap('mover',go(child('e')),'<mo>¯</mo>')
    if name=='m': return wrap('mtable',*(wrap('mtr',*(wrap('mtd',go(c)) for c in row if local(c)=='e')) for row in node if local(row)=='mr'))
    if name=='eqArr': return wrap('mtable',*(wrap('mtr',wrap('mtd',go(c))) for c in node if local(c)=='e'))
    if name=='limLow': return wrap('munder',go(child('e')),go(child('lim')))
    if name=='limUpp': return wrap('mover',go(child('e')),go(child('lim')))
    return wrap('mrow',*(go(c) for c in node))

with ZipFile(SOURCE) as z:
    infos=z.infolist()
    if len(infos)>10000 or sum(i.file_size for i in infos)>400*1024*1024: raise ValueError('DOCX expanded content exceeds limit')
    if len({i.filename for i in infos})!=len(infos): raise ValueError('Duplicate ZIP entries')
    # Do not resolve entities or fetch external resources.
    E.set_default_parser(E.XMLParser(resolve_entities=False,no_network=True,load_dtd=False))
    doc=E.fromstring(z.read('word/document.xml'))
    rels={r.get('Id'):r.get('Target') for r in E.fromstring(z.read('word/_rels/document.xml.rels')) if r.get('TargetMode')!='External'} if 'word/_rels/document.xml.rels' in z.namelist() else {}
    styles={}
    for s in (E.fromstring(z.read('word/styles.xml')).findall('w:style',NS) if 'word/styles.xml' in z.namelist() else []):
        styles[s.get('{'+W+'}styleId')]={'name':val(s.find('w:name',NS),''),'outline':val(s.find('w:pPr/w:outlineLvl',NS))}
    blocks=[]; paragraphs=[]; active=set(); anchors={}; images={}; errors=[]; missing=[]
    pnumber=0
    references={}
    deleted_context={}
    revisions={'insertions':len(doc.findall('.//w:ins',NS)),'deletions':len(doc.findall('.//w:del',NS)),'moves':len(doc.findall('.//w:moveFrom',NS))+len(doc.findall('.//w:moveTo',NS))}
    if any(revisions.values()): errors.append('存在修订记录：预览显示插入内容、隐藏删除内容；未接受或拒绝原Word修订，原文件完整保留')
    from figure_scope import word_scope
    allowed = word_scope(doc.find('w:body',NS))
    def paragraph(p):
        global pnumber
        pnumber+=1; pid=f'p{pnumber:04d}'; text=''; runs=[]; maths=[]; pics=[]; starts={c:0 for c in active}
        def append(t,style):
            nonlocal text
            if t:
                begin=len(text);text+=t;runs.append(dict(start=begin,end=len(text),text=t,**style))
        def walk(node,style=None):
            nonlocal text
            style=style or {}; name=local(node)
            if name in ('del','moveFrom'):
                for ref in node.findall('.//w:commentReference',NS):
                    cid=ref.get('{'+W+'}id')
                    references.setdefault(cid,[]).append({'block':pid,'start':len(text),'end':len(text)})
                    deleted_context[cid]=''.join(node.xpath('.//w:delText/text()|.//w:t/text()',namespaces=NS))
                return
            if name in ('pPr','rPr','instrText'): return
            if name=='commentReference':
                references.setdefault(node.get('{'+W+'}id'),[]).append({'block':pid,'start':len(text),'end':len(text)})
                return
            if name=='commentRangeStart':
                cid=node.get('{'+W+'}id');active.add(cid);starts[cid]=len(text);return
            if name=='commentRangeEnd':
                cid=node.get('{'+W+'}id');start=starts.pop(cid,len(text));anchors.setdefault(cid,[]).append({'block':pid,'start':start,'end':len(text)});active.discard(cid);return
            if node.tag=='{'+M+'}oMath':
                raw=''.join(node.xpath('.//m:t/text()',namespaces=NS));begin=len(text);append(raw,style)
                maths.append({'start':begin,'end':len(text),'mathml':'<math xmlns="http://www.w3.org/1998/Math/MathML">'+mathml(node)+'</math>','omml':E.tostring(node,encoding='unicode')});return
            if name=='r' and node.tag.startswith('{'+W+'}'):
                rp=node.find('w:rPr',NS);st=dict(style)
                if rp is not None:
                    c=val(rp.find('w:color',NS));
                    if c and re.fullmatch('[0-9a-fA-F]{6}',c):st['color']='#'+c
                    for k in ('b','i'):
                        e=rp.find('w:'+k,NS)
                        if e is not None and val(e,'1') not in ('0','false'):st[{'b':'bold','i':'italic'}[k]]=True
                    v=val(rp.find('w:vertAlign',NS))
                    if v in ('superscript','subscript'):st['vertical']=v
                for c in node:walk(c,st)
                return
            if node.tag=='{'+W+'}t':append(node.text or '',style);return
            if name=='tab':append('\t',style);return
            if name in ('br','cr'):append('\n',style);return
            if name=='AlternateContent':
                branches=list(node)
                chosen=next((b for b in branches if b.xpath('.//a:blip | .//*[local-name()="imagedata"]',namespaces=NS)),None)
                if chosen is not None: walk(chosen,style)
                elif branches: walk(branches[0],style)
                return
            if node.tag=='{'+A+'}blip' or name=='imagedata':
                if p not in allowed: return
                rid=node.get('{'+R+'}embed') or node.get('{'+R+'}id') or node.get('{'+R+'}link')
                target=unquote(rels.get(rid,''))
                file=posixpath.normpath(posixpath.join('word',target)).lstrip('/')
                if file not in z.NameToInfo or not file.startswith('word/media/'):
                    errors.append(f'{pid} 图片引用缺失或外链未加载：{rid}')
                    missing.append({'paragraph':pid,'relationship':rid})
                    return
                pics.append(file)
                if file in images: return
                raw=z.read(file)
                digest=hashlib.sha256(raw).hexdigest()
                prefix=OUTPUT.parent/digest
                prefix.with_suffix('.raw').write_bytes(raw)
                info=images[file]={'sha256':digest,'previewable':False,'width':0,'height':0}
                try:
                    with Image.open(io.BytesIO(raw)) as im:
                        width,height=im.size
                        info.update(width=width,height=height)
                        if width*height>40000000: raise ValueError('image too large')
                        im.thumbnail((2400,2400))
                        preview=im.convert('RGBA')
                        info['previewable']=True
                except Exception:
                    errors.append(f'{pid} 图片仅保存原图，无法预览：{file}')
                    preview=Image.new('RGBA',(320,80),'#eeeeee')
                    from PIL import ImageDraw
                    ImageDraw.Draw(preview).text((15,30),'Preview unavailable',fill='black')
                preview.save(prefix.with_suffix('.png'))
                preview.thumbnail((480,480))
                thumb=Image.new('RGB',preview.size,'white')
                thumb.paste(preview,mask=preview.getchannel('A'))
                thumb.save(prefix.with_suffix('.jpg'))
                return
            for c in node:walk(c,style)
        walk(p)
        for cid,start in starts.items():anchors.setdefault(cid,[]).append({'block':pid,'start':start,'end':len(text)})
        style_id=val(p.find('w:pPr/w:pStyle',NS),''); st=styles.get(style_id,{})
        outline=st.get('outline');name=st.get('name','')
        level=int(outline)+1 if outline is not None and outline.isdigit() and int(outline)<6 else 0
        if len(text)<65 and re.match(r'^\d(?:\.\d){0,3}\s+(?!MPa|℃)\S',text):level=min(text.split()[0].count('.')+1,4)
        if text.strip() in ('摘要','参考文献','数据说明','数据可用性声明'):level=1
        if pnumber==1:level=0;kind='title'
        else:kind='heading' if level else 'caption' if re.match(r'^[图表]\s*\d',text) else 'paragraph'
        item={'id':pid,'type':kind,'text':text,'runs':runs,'maths':maths,'images':pics,'level':level,'style':name}
        paragraphs.append(item);return item
    def table(tbl):
        rows=[]
        for row in tbl.findall('w:tr',NS):
            cells=[]
            for cell in row.findall('w:tc',NS):
                colspan=int(val(cell.find('w:tcPr/w:gridSpan',NS),'1'))
                merge=cell.find('w:tcPr/w:vMerge',NS)
                cells.append({'colspan':colspan,'merge':val(merge,'continue') if merge is not None else None,'blocks':[paragraph(p) for p in cell.xpath('.//w:p[not(ancestor::w:p or ancestor::w:del or ancestor::w:moveFrom)]',namespaces=NS)]})
            rows.append(cells)
        return {'id':f'table-{len([b for b in blocks if b["type"]=="table"])+1}','type':'table','rows':rows}
    def body_nodes(container):
        for node in container:
            name=local(node)
            if name=='p': blocks.append(paragraph(node))
            elif name=='tbl': blocks.append(table(node))
            elif name=='AlternateContent' and len(node): body_nodes(node[0])
            elif name not in ('del','moveFrom','sectPr','sdtPr'): body_nodes(node)
    body_nodes(doc.find('w:body',NS))
    comments=[]
    for c in (E.fromstring(z.read('word/comments.xml')).findall('w:comment',NS) if 'word/comments.xml' in z.namelist() else []):
        cid=c.get('{'+W+'}id')
        if not re.fullmatch(r'[0-9]+',cid or ''): raise ValueError('Invalid Word comment id')
        lines=[''.join(p.xpath('.//w:t/text()',namespaces=NS)) for p in c.findall('w:p',NS)]
        segments=anchors.get(cid,[]) or references.get(cid,[])
        if not segments: errors.append('批注未定位：W-'+cid)
        elif not anchors.get(cid): errors.append('批注仅按引用标记定位，选区需核对：W-'+cid)
        quote='\n'.join(next(p['text'] for p in paragraphs if p['id']==a['block'])[a['start']:a['end']] for a in segments)
        comments.append({'id':'W-'+cid,'wordId':cid,'author':c.get('{'+W+'}author',''),'date':c.get('{'+W+'}date',''),'text':'\n'.join(lines).strip(),'segments':segments,'quote':quote,'status':'imported','anchorNeedsReview':not bool(anchors.get(cid)), 'deletedContext':deleted_context.get(cid,''), 'anchorMethod':'range' if anchors.get(cid) else 'reference' if references.get(cid) else 'unanchored'})
    current='';outline=[]
    for b in blocks:
        if b['type']=='heading': current=b['text'];outline.append({'id':b['id'],'title':current,'level':b['level']})
        ps=[b] if b['type']!='table' else [p for row in b['rows'] for cell in row for p in cell['blocks']]
        for p in ps:p['section']=current
    manuscript={'title':paragraphs[0]['text'] if paragraphs else SOURCE.stem,'source':str(SOURCE),'sha256':hashlib.sha256(SOURCE.read_bytes()).hexdigest(),'importedAt':datetime.now(timezone.utc).isoformat(),'trackedChanges':revisions,'blocks':blocks,'paragraphs':paragraphs,'outline':outline,'comments':comments,'images':images,'counts':{'paragraphs':len(paragraphs),'nonemptyParagraphs':sum(bool(p['text']) for p in paragraphs),'tables':len([b for b in blocks if b['type']=='table']),'images':sum(len(p['images']) for p in paragraphs),'equations':sum(len(p['maths']) for p in paragraphs),'comments':len(comments)},'importWarnings':errors}
    if not paragraphs: raise ValueError('No readable paragraphs')
    manuscript['unanchoredComments']=[c['id'] for c in comments if not c['segments']]
    uses=[]
    pending=[]
    caption=re.compile(r'^(图\s*\d+(?:[-.－]\d+)*|Fig(?:ure)?\.?\s*\d+(?:[-.]\d+)*)(?=\s|[.：:、(（]|$)',re.I)
    sub=re.compile(r'^[（(][a-zA-Z0-9]{1,3}[)）]')
    for p in paragraphs:
        t=p['text'].strip()
        if p['type']=='heading': pending=[]
        for key in p['images']:
            ref={'key':key,'paragraph':p['id'],'section':p['section'],'figure':'','caption':'','subcaption':''}
            uses.append(ref)
            pending.append(ref)
        if not t or not pending: continue
        match=caption.match(t)
        if match:
            for ref in pending:
                ref.update(figure=match[1],caption=t,captionId=p['id'])
            pending=[]
        elif sub.match(t):
            for ref in pending:
                if not ref['subcaption']: ref.update(subcaption=t,subcaptionId=p['id'])
        elif not p['images']: pending=[]
    manuscript.update(imageUses=uses,missingImages=missing,imageImportVersion=2)
    manuscript['counts'].update(sourceImages=len(uses)+len(missing),uniqueImages=len({v['sha256'] for v in images.values()}),
        missingImages=len(missing),uncaptionedImages=sum(not x['figure'] for x in uses),
        figures=len({x['captionId'] for x in uses if x['figure']}))
    if manuscript['counts']['uncaptionedImages']: errors.append('部分图片未匹配到图注，请核对图片清单')
    manuscript['counts']['sourceParagraphs']=len(doc.findall('.//w:p',NS))
    if manuscript['counts']['sourceParagraphs']!=len(paragraphs): errors.append('部分特殊容器内段落未展开，请对照原Word')
    # Browser offsets are UTF-16 code units, not Python Unicode code points.
    def utf16(text,offset): return len(text[:offset].encode('utf-16-le'))//2
    byid={p['id']:p for p in paragraphs}
    for c in comments:
        for seg in c['segments']:
            text=byid[seg['block']]['text']
            seg['start']=utf16(text,seg['start']);seg['end']=utf16(text,seg['end'])
    for p in paragraphs:
        for run in p['runs']+p['maths']:
            run['start']=utf16(p['text'],run['start']);run['end']=utf16(p['text'],run['end'])
    OUTPUT.write_text(json.dumps(manuscript,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    print(json.dumps({'counts':manuscript['counts'],'warnings':errors},ensure_ascii=False))
