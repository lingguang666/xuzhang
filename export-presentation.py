import json,sys
from pathlib import Path
from pptx import Presentation
from pptx.util import Inches,Pt
from pptx.dml.color import RGBColor
from docx import Document
from PIL import Image

payload=json.loads(Path(sys.argv[1]).read_text(encoding='utf8'));data=payload['document'];images=payload['images'];out=Path(sys.argv[2])
if payload['format'] == 'docx':
 script=Document();script.add_heading(data['title']+' · 讲解稿',0)
 script.add_paragraph('听众：'+data['audience']+'；目标时长：'+str(data['duration'])+'分钟')
 for i,page in enumerate(data['slides'],1):
  script.add_heading(f"第{i}页　{page['title']}",1);script.add_paragraph('预计讲述：'+str(page['seconds'])+'秒')
  for line in page['notes'].split('\n'):script.add_paragraph(line)
  if page['transition']:script.add_paragraph('转场提示：'+page['transition'])
 script.save(out/'output.docx')
 sys.exit(0)
if payload['format'] != 'pptx':
 raise ValueError('导出格式无效')
deck=Presentation();deck.slide_width=Inches(13.333);deck.slide_height=Inches(7.5)
def text(slide,value,x,y,w,h,size,bold=False,color=(39,51,73)):
 box=slide.shapes.add_textbox(Inches(x),Inches(y),Inches(w),Inches(h));frame=box.text_frame;frame.word_wrap=True
 for i,line in enumerate(value.split('\n')):
  p=frame.paragraphs[0] if i==0 else frame.add_paragraph();p.text=line;p.font.name='Microsoft YaHei';p.font.size=Pt(size);p.font.bold=bold;p.font.color.rgb=RGBColor(*color)
 return box
for i,page in enumerate(data['slides'],1):
 slide=deck.slides.add_slide(deck.slide_layouts[6]);text(slide,page['title'],.55,.35,12.2,.85,28,True)
 pictures=page['assetIds'];layout=page['layout'];has_images=bool(pictures)
 text(slide,page['screen'],.65,1.5,5.4 if has_images and layout=='split' else 12,1.1 if has_images and layout!='split' else 4.5,22)
 if has_images:
  x,y,w,h=(6.5,1.5,6.15,4.65) if layout=='split' else (.65,2.7,12,3.5)
  cell=w/len(pictures)
  for k,aid in enumerate(pictures):
   source=images[aid]
   with Image.open(source) as im:iw,ih=im.size
   ratio=min((cell-.15)/iw,h/ih);pw,ph=iw*ratio,ih*ratio
   slide.shapes.add_picture(source,Inches(x+k*cell+(cell-pw)/2),Inches(y+(h-ph)/2),width=Inches(pw),height=Inches(ph))
 if page['claim']:text(slide,page['claim'],.65,6.4,12,.55,20,True,(36,110,92))
 text(slide,str(i),12.3,7,.45,.25,11)
 slide.notes_slide.notes_text_frame.text=page['notes']
deck.save(out/'output.pptx')
