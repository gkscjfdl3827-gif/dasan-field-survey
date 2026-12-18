from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED
from lxml import etree as E
from copy import deepcopy
from io import BytesIO
import json,sys,re
from PIL import Image,ImageOps
ROOT=Path(__file__).resolve().parents[1]
HP='http://www.hancom.co.kr/hwpml/2011/paragraph'
OPF='http://www.idpf.org/2007/opf'
ORDER=['동·식물상','대기질','지표수질','지하수질','소음·진동','토양','조망점','기타']
def nodes(e,name):return e.xpath('.//*[local-name()="'+name+'"]')
def category(point):
 if point.get('category'):return point['category']
 name=point.get('name','').upper()
 for pattern,label in [(r'^A[-0-9 ]','대기질'),(r'^(GW|G)[-0-9 ]','지하수질'),(r'^(SW|W)[-0-9 ]','지표수질'),(r'^(NV|N|V)[-0-9 ]','소음·진동'),(r'^S[-0-9 ]','토양')]:
  if re.search(pattern,name):return label
 return '기타'
def main(src,out):
 d=json.loads(Path(src).read_text(encoding='utf-8'))
 with ZipFile(ROOT/'mobile/assets/client-report-template.hwpx') as z: parts={n:z.read(n) for n in z.namelist()}
 section=E.fromstring(parts['Contents/section0.xml']);manifest=E.fromstring(parts['Contents/content.hpf']);header=E.fromstring(parts['Contents/header.xml'])
 original=[deepcopy(p) for p in section]
 photos=sorted(d['photos'],key=lambda p:(p.get('uploaded_at') or p.get('captured_at') or '',p['id']))
 for p in photos:p['report_category']='동·식물상' if p.get('kind')=='ecology' else p.get('category') or category(p.get('point') or {})
 allcats=set([category(p) for p in d['points']]+[p['report_category'] for p in photos]);cats=[c for c in ORDER if c in allcats]+sorted(allcats-set(ORDER))
 def text(e,value):
  for i,t in enumerate(nodes(e,'t')):t.text=value if i==0 else ''
 content=[deepcopy(p) for p in original[:7]]
 title=d.get('report_title') or d['project']['name']; titleps=nodes(nodes(content[0],'tc')[0],'p')
 split=title.find('사후환경');text(titleps[0],title[:split].strip() if split>0 else title)
 if len(titleps)>1:text(titleps[1],title[split:] if split>0 else '')
 text(content[2],f"({d['year']}년 {d['quarter']}분기)")
 text(content[4],'▶ 점검항목 : '+', '.join(cats))
 text(content[5],'▶ 점검일시 : '+d.get('inspection_period',f"{d['year']}년 {d['quarter']}분기(00.00~00.00)"))
 text(content[6],'▶ 점검결과 : '+d.get('special_note',''))
 entries=nodes(manifest,'manifest')[0]
 for e in list(entries):
  if e.get('href','').startswith('BinData/'):entries.remove(e)
 media={};uid=100000
 def unique(e):
  nonlocal uid
  for x in e.iter():
   if x.get('id') is not None and E.QName(x).localname in ['p','pic','tbl','subList']:x.set('id',str(uid));uid+=1
   if x.get('instid') is not None:x.set('instid',str(uid));uid+=1
  for x in nodes(e,'linesegarray'):x.getparent().remove(x)
 def picture(data,label='photo'):
  ident=f'IMAGE{len(media)+1}';ext='png' if label=='map' else 'jpg'
  p=E.fromstring((ROOT/f'mobile/assets/{label}-picture.xml').read_bytes());unique(p)
  nodes(p,'img')[0].set('binaryItemIDRef',ident)
  if label!='map':
   im=ImageOps.exif_transpose(Image.open(BytesIO(data))).convert('RGB');im.thumbnail((1200,785));canvas=Image.new('RGB',(1200,785),'white');canvas.paste(im,((1200-im.width)//2,(785-im.height)//2));buf=BytesIO();canvas.save(buf,format='JPEG',quality=90);data=buf.getvalue()
  name=f'BinData/{ident}.{ext}';media[name]=data
  E.SubElement(entries,'{'+OPF+'}item',id=ident,href=name,**{'media-type':'image/png' if ext=='png' else 'image/jpeg','isEmbeded':'1'})
  return p
 for cat in cats:
  heading=deepcopy(original[7]);text(heading,'- '+cat);content.append(heading)
  group=[p for p in photos if p['report_category']==cat]
  for start in range(0,max(1,len(group)),4):
   table=deepcopy(original[8]);fixed=nodes(table,'tbl')[0];fixed.set('noAdjust','1');fixed.set('pageBreak','NONE');nodes(fixed,'sz')[0].set('protect','1')
   for slot,c in enumerate(nodes(table,'tc')):
    sub=nodes(c,'subList')[0]
    for child in list(sub):sub.remove(child)
    if start+slot<len(group):sub.append(picture(Path(group[start+slot]['image']).read_bytes()))
    else:sub.append(deepcopy(original[1]))
   content.append(table)
 for e in list(section):section.remove(e)
 for e in content:unique(e);section.append(e)
 mapdata=d.get('location_image')
 if mapdata:
  sec1=E.Element(section.tag,section.attrib,nsmap=section.nsmap);first=deepcopy(original[0])
  for t in nodes(first,'tbl'):t.getparent().remove(t)
  for t in nodes(first,'t'):t.text=''
  page=nodes(first,'pagePr')[0];page.set('width','84190');page.set('height','59530');page.set('landscape','NARROWLY')
  for n in ['left','right','top','bottom']:nodes(page,'margin')[0].set(n,'2835')
  heading=deepcopy(original[7]);text(heading,'점검위치도')
  source=deepcopy(original[7]);text(source,'출처 : 브이월드 (https://www.vworld.kr)')
  for e in [first,heading,picture(Path(mapdata).read_bytes(),'map'),source]:unique(e);sec1.append(e)
  parts['Contents/section1.xml']=E.tostring(sec1,encoding='utf-8',xml_declaration=True)
  E.SubElement(entries,'{'+OPF+'}item',id='section1',href='Contents/section1.xml',**{'media-type':'application/xml'})
  E.SubElement(nodes(manifest,'spine')[0],'{'+OPF+'}itemref',idref='section1',linear='yes');header.set('secCnt','2')
 for name,e in [('Contents/section0.xml',section),('Contents/header.xml',header),('Contents/content.hpf',manifest)]:parts[name]=E.tostring(e,encoding='utf-8',xml_declaration=True)
 parts['Preview/PrvText.txt']=(title+'\n'+', '.join(cats)).encode('utf-8')
 with ZipFile(out,'w',ZIP_DEFLATED) as z:
  z.writestr('mimetype','application/hwp+zip',compress_type=ZIP_STORED)
  for n,b in parts.items():
   if n=='mimetype' or n.startswith('BinData/') or n=='Preview/PrvImage.png':continue
   z.writestr(n,b)
  for n,b in media.items():z.writestr(n,b)
if __name__=='__main__':main(sys.argv[1],sys.argv[2])
