"""Portable DOCX exporter: standard library only; no external network or file input."""
import sys,json,zipfile,base64,struct,re
from html.parser import HTMLParser
from xml.sax.saxutils import escape
W='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
class Tree(HTMLParser):
 def __init__(self,html):
  super().__init__();self.root=['root',{},[]];self.stack=[self.root];self.feed(html)
 def handle_starttag(self,t,a):
  n=[t,dict(a),[]];self.stack[-1][2].append(n)
  if t not in ('br','img','hr'):self.stack.append(n)
 def handle_endtag(self,t):
  for i in range(len(self.stack)-1,0,-1):
   if self.stack[i][0]==t:self.stack=self.stack[:i];break
 def handle_data(self,d):self.stack[-1][2].append(d)
def text(n):
 if isinstance(n,str):return n
 if n[0]=='button':return ''
 if n[0]=='br':return '\n'
 return ''.join(text(x) for x in n[2])
def run(t,bold=False,color=None,strike=False):
 t=re.sub('[\x00-\x08\x0b\x0c\x0e-\x1f]','',t)
 p=('<w:b/>' if bold else '')+('<w:color w:val="'+color.lstrip('#')+'"/>' if color else '')+('<w:strike/>' if strike else '')
 return '<w:r><w:rPr>'+p+'</w:rPr>'+''.join('<w:t xml:space="preserve">'+escape(s)+'</w:t>'+('<w:br/>' if i<len(t.split('\n'))-1 else '') for i,s in enumerate(t.split('\n')))+'</w:r>'
class Writer:
 def __init__(self,data):self.d=data;self.media={};self.rels=[];self.comments=[];self.marks=[];self.notes=[]
 def paragraph(self,n,style=None):
  value=text(n);bold=isinstance(n,list) and n[0]=='th';cuts={0,len(value)};ranges=[]
  for m in self.marks:
   quote=m['quote'];at=value.find(quote)
   if at>=0 and quote and value.find(quote,at+1)<0:cuts.update((at,at+len(quote)));ranges.append((at,at+len(quote),m))
  offset=0
  def bold_spans(x,strong=False):
   nonlocal offset
   if isinstance(x,str):
    if strong and x:cuts.update((offset,offset+len(x)));ranges.append((offset,offset+len(x),{'bold':True}))
    offset+=len(x);return
   if x[0]=='button':return
   if x[0]=='br':offset+=1;return
   for child in x[2]:bold_spans(child,strong or x[0] in ('strong','b'))
  bold_spans(n)
  pieces=[];points=sorted(cuts)
  for a,b in zip(points,points[1:]):
   active=[m for st,en,m in ranges if st<=a and b<=en];color=next((m.get('color') for m in reversed(active) if not m.get('strike')),None);strike=any(m.get('strike') for m in active);pieces.append(run(value[a:b],bold or any(m.get('bold') for m in active),color or ('DC2626' if strike else None),strike))
  anchors=[]
  for c in list(self.notes):
   if c.get('quote') and c['quote'].strip() in value:
    anchors.append(self.comment(c));self.notes.remove(c)
  start=''.join('<w:commentRangeStart w:id="%s"/>'%i for i in anchors);end=''.join('<w:commentRangeEnd w:id="%s"/><w:r><w:commentReference w:id="%s"/></w:r>'%(i,i) for i in anchors)
  return '<w:p><w:pPr>'+('<w:pStyle w:val="'+style+'"/>' if style else '')+'</w:pPr>'+start+''.join(pieces)+end+'</w:p>'
 def comment(self,c):
  i=len(self.comments);self.comments.append('<w:comment w:id="%s" w:author="%s">%s</w:comment>'%(i,escape(c.get('author') or '批注',{'"':'&quot;'}),'<w:p>'+run(c.get('text','')+ ('\n引用原文：'+c['quote'] if c.get('quote') else ''))+'</w:p>'));return i
 def image(self,n):
  src=n[1].get('data-mp-original');raw=base64.b64decode(self.d['images'][src]);ext='png' if raw.startswith(b'\x89PNG') else 'jpg' if raw.startswith(b'\xff\xd8') else None
  if not ext:raise ValueError('Word图片导出支持PNG/JPEG；请先转换此图片')
  if ext=='png':width,height=struct.unpack('>II',raw[16:24])
  else:
   pos=2;width=height=0
   while pos<len(raw):
    if raw[pos]!=255:pos+=1;continue
    marker=raw[pos+1];pos+=2
    if marker in (216,217):continue
    size=int.from_bytes(raw[pos:pos+2],'big')
    if marker in (192,193,194):height,width=struct.unpack('>HH',raw[pos+3:pos+7]);break
    pos+=size
   if not width:raise ValueError('无法读取JPEG尺寸')
  scale=min(5486400/width,7315200/height,9525);cx,cy=int(width*scale),int(height*scale);i=len(self.media)+1;name='image%d.%s'%(i,ext);self.media[name]=raw;rid='img%d'%i;self.rels.append('<Relationship Id="%s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/%s"/>'%(rid,name))
  return '<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="%d" cy="%d"/><wp:docPr id="%d" name="Image %d"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="Image"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="%s"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="%d" cy="%d"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'%(cx,cy,i,i,rid,cx,cy)
 def render(self,n):
  if isinstance(n,str):return self.paragraph(n) if n.strip() else ''
  tag,attrs,children=n
  if tag=='button' and attrs.get('data-mp-original'):return self.image(n)
  if tag in ('ol','ul'):
   return ''.join(self.paragraph(['li',{},[(str(i)+'. ' if tag=='ol' else '• '),*x[2]]]) for i,x in enumerate([c for c in children if isinstance(c,list) and c[0]=='li'],1))
  if tag=='table':
   rows=[]
   def visit(x):
    if isinstance(x,str):return
    if x[0]=='tr':rows.append(x)
    else:
     for y in x[2]:visit(y)
   visit(n)
   cols=max([sum(isinstance(c,list) and c[0] in ('td','th') for c in r[2]) for r in rows] or [1])
   cellwidth=9026//max(1,cols)
   cases=attrs.get('data-case-table')=='true'
   if cases:
    edges='<w:top w:val="single" w:sz="12" w:color="000000"/><w:bottom w:val="single" w:sz="12" w:color="000000"/>'
   else:
    edges=''.join('<w:%s w:val="single" w:sz="4" w:color="D9D9D9"/>'%x for x in ['top','left','bottom','right','insideH','insideV'])
   def cell(c):
    line='<w:tcBorders><w:bottom w:val="single" w:sz="6" w:color="000000"/></w:tcBorders>' if cases and c[0]=='th' else ''
    return ('<w:tc><w:tcPr><w:tcW w:w="%d" w:type="dxa"/>'%cellwidth)+line+'</w:tcPr>'+self.paragraph(c)+'</w:tc>'
   def row(r):
    cells=[c for c in r[2] if isinstance(c,list) and c[0] in ('td','th')]
    header='<w:trPr><w:tblHeader/></w:trPr>' if any(c[0]=='th' for c in cells) else ''
    return '<w:tr>'+header+''.join(cell(c) for c in cells)+'</w:tr>'
   return '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>'+edges+'</w:tblBorders></w:tblPr><w:tblGrid>'+('<w:gridCol w:w="%d"/>'%cellwidth)*cols+'</w:tblGrid>'+''.join(row(r) for r in rows)+'</w:tbl><w:p/>'
  if tag in ('p','li','pre','h1','h2','h3','h4','h5','h6'):
   # Images are independent Word paragraphs, never dropped with preview controls.
   images=[]
   def scan(x):
    if isinstance(x,str):return
    if x[0]=='button':images.append(self.image(x));return
    for y in x[2]:scan(y)
   scan(n);return (self.paragraph(n,'Heading'+tag[1] if re.fullmatch('h[1-6]',tag) else None) if text(n).strip() else '')+''.join(images)
  return ''.join(self.render(x) for x in children)
 def build(self,out):
  body=''
  title={'heading':self.d['title'],'style':'Title','comments':self.d.get('titleComments',[])}
  for s in [title,*self.d['sections']]:
   self.marks=s.get('marks',[]);self.notes=list(s.get('comments',[]))
   if s.get('heading'):body+=self.paragraph(s['heading'],s.get('style') or 'Heading'+str(s.get('level',1)))
   body+=self.render(Tree(s.get('html','')).root)
   for c in self.notes:
    i=self.comment(c);body+='<w:p><w:commentRangeStart w:id="%d"/>'%i+run('〔批注原文待重新定位〕')+'<w:commentRangeEnd w:id="%d"/><w:r><w:commentReference w:id="%d"/></w:r></w:p>'%(i,i)
  ns=' xmlns:w="'+W+'" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
  styles='<w:styles'+ns+'><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="宋体"/><w:sz w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
  for name,size in [('Title',36)]+[('Heading'+str(i),32-i*2) for i in range(1,7)]:styles+='<w:style w:type="paragraph" w:styleId="%s"><w:name w:val="%s"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr><w:b/><w:color w:val="000000"/><w:sz w:val="%d"/></w:rPr></w:style>'%(name,name,size)
  relbase='http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
  with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
   z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>'+''.join('<Override PartName="/word/%s.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.%s+xml"/>'%(n,t) for n,t in [('document','document.main'),('styles','styles'),('comments','comments')])+'</Types>')
   z.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+relbase+'officeDocument" Target="word/document.xml"/></Relationships>')
   z.writestr('word/document.xml','<w:document'+ns+'><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>')
   z.writestr('word/styles.xml',styles+'</w:styles>');z.writestr('word/comments.xml','<w:comments'+ns+'>'+''.join(self.comments)+'</w:comments>')
   z.writestr('word/_rels/document.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+''.join(self.rels)+''.join('<Relationship Id="%s" Type="%s%s" Target="%s.xml"/>'%(x,relbase,x,x) for x in ['styles','comments'])+'</Relationships>')
   for name,raw in self.media.items():z.writestr('word/media/'+name,raw)
if __name__=='__main__':
 with open(sys.argv[1],encoding='utf-8-sig') as f:data=json.load(f)
 Writer(data).build(sys.argv[2])
