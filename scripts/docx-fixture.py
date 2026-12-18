import sys,io
from pathlib import Path
from zipfile import ZipFile
from PIL import Image
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
w='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
a='http://schemas.openxmlformats.org/drawingml/2006/main'
r='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
m='http://schemas.openxmlformats.org/officeDocument/2006/math'
body='<w:p><w:r><w:t>测试论文</w:t></w:r></w:p><w:p><w:r><w:t>3 结果与讨论</w:t></w:r></w:p><w:p><w:r><w:t>😀起始</w:t></w:r><w:commentRangeStart w:id="0"/><w:r><w:t>数据结论</w:t></w:r></w:p><w:p><w:r><w:t>跨段依据</w:t></w:r><w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/><w:commentReference w:id="1"/></w:r><w:ins><w:r><w:t>新增</w:t></w:r></w:ins><w:del><w:r><w:delText>删除</w:delText></w:r></w:del></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>表格内容</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><m:oMath><m:r><m:t>x</m:t></m:r></m:oMath><w:r><w:drawing><a:blip r:embed="r1"/></w:drawing></w:r><w:r><w:drawing><a:blip r:embed="r2"/></w:drawing></w:r></w:p>'
with ZipFile(out/'fixture.docx','w') as z:
 z.writestr('word/document.xml',f'<w:document xmlns:w="{w}" xmlns:a="{a}" xmlns:r="{r}" xmlns:m="{m}"><w:body>{body}</w:body></w:document>')
 z.writestr('word/comments.xml',f'<w:comments xmlns:w="{w}">'+''.join(f'<w:comment w:id="{i}" w:author="导师"><w:p><w:r><w:t>意见{i}</w:t></w:r></w:p></w:comment>' for i in range(3))+'</w:comments>')
 z.writestr('word/_rels/document.xml.rels','<Relationships><Relationship Id="r1" Target="media/a.png"/><Relationship Id="r2" Target="media/b.jpg"/></Relationships>')
 for name,fmt in [('a.png','PNG'),('b.jpg','JPEG')]:
  b=io.BytesIO();Image.new('RGB',(32,16),'red').save(b,format=fmt);z.writestr('word/media/'+name,b.getvalue())
with ZipFile(out/'plain.docx','w') as z:z.writestr('word/document.xml',f'<w:document xmlns:w="{w}"><w:body><w:p><w:r><w:t>无批注正文</w:t></w:r></w:p></w:body></w:document>')

# Same image in a table and a floating drawing, plus one unavailable link.
pic='<w:r><w:drawing><a:blip r:embed="r1"/></w:drawing></w:r>'
drawing='<mc:AlternateContent><mc:Choice>'+pic+'</mc:Choice><mc:Fallback>'+pic+'</mc:Fallback></mc:AlternateContent>'
group='<w:tbl><w:tr><w:tc><w:p>'+pic+'</w:p><w:p><w:r><w:t>(a) 左</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p>'+drawing+'</w:p><w:p><w:r><w:t>(b) 右</w:t></w:r></w:p><w:p><w:r><w:t>图4 设备</w:t></w:r></w:p>'
with ZipFile(out/'group.docx','w') as z:
 z.writestr('word/document.xml',f'<w:document xmlns:w="{w}" xmlns:a="{a}" xmlns:r="{r}" xmlns:mc="urn:mc"><w:body>{group}<w:p><a:blip r:link="outside"/><w:del>{pic}</w:del></w:p></w:body></w:document>')
 z.writestr('word/_rels/document.xml.rels','<Relationships><Relationship Id="r1" Target="media/a.png"/><Relationship Id="outside" TargetMode="External" Target="https://example.invalid/"/></Relationships>')
 b=io.BytesIO();Image.new('RGB',(2800,16),'blue').save(b,format='PNG')
 z.writestr('word/media/a.png',b.getvalue())
 z.writestr('word/media/unused.png',b'not used')
