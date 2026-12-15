"""Compare an implementation screen with a frozen V11 reference. Requires Pillow."""
from pathlib import Path
from PIL import Image,ImageChops,ImageDraw,ImageOps
import argparse,json
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('screen')
p.add_argument('actual',type=Path)
p.add_argument('--theme',choices=['light','dark'],default='light')
p.add_argument('--output',type=Path,default=Path('review'))
p.add_argument('--ignore',action='append',default=[],metavar='X,Y,W,H',help='Exclude a dynamic area, repeat as necessary')
p.add_argument('--threshold',type=int,default=16,help='Ignore differences of at most this value per RGB channel')
p.add_argument('--limit',type=float,default=.01,help='Maximum fraction of changed pixels')
a=p.parse_args()
base=Path(__file__).resolve().parent/'handoff'
idx=json.loads((base/'replication.json').read_text())['screens']
if a.screen not in idx:p.error('Unknown ID. See handoff/replication.json')
if not 0<=a.threshold<255 or not 0<=a.limit<=1:p.error('Invalid thresholds')
ref=Image.open(base/idx[a.screen]['variants'][a.theme+'-390']['reference']).convert('RGB')
raw=Image.open(a.actual).convert('RGBA')
if raw.size!=ref.size:p.error(f'Expected {ref.size} at 1x, got {raw.size}. Re-capture without scaling.')
if raw.getchannel('A').getextrema()[0]!=255:p.error('Capture against the actual opaque screen background')
img=raw.convert('RGB')
w,h=img.size
valid=Image.new('L',ref.size,255)
for s in a.ignore:
 try:x,y,b,c=map(int,s.split(','))
 except ValueError:p.error('Use --ignore X,Y,W,H')
 if x<0 or y<0 or b<1 or c<1 or x+b>w or y+c>h:p.error('Mask exceeds screen')
 ImageDraw.Draw(valid).rectangle((x,y,x+b-1,y+c-1),fill=0)
total=valid.histogram()[255]
if not total:p.error('No pixels left')
r,g,b=ImageChops.difference(ref,img).split()
delta=ImageChops.darker(valid,ImageChops.lighter(r,ImageChops.lighter(g,b)))
mask=delta.point(lambda v:255 if v>a.threshold else 0)
n=mask.histogram()[255]
pair=Image.new('RGB',(2*w,h))
pair.paste(ref);pair.paste(img,(w,0))
a.output.mkdir(exist_ok=True,parents=True)
pair.save(a.output/'side_by_side.png')
Image.composite(Image.new('RGB',img.size,'#ff2277'),ImageOps.grayscale(ref).point(lambda v:190+v*.25).convert('RGB'),mask).save(a.output/'diff.png')
report=dict(screen=a.screen,theme=a.theme,actual=str(a.actual),ignored=a.ignore,threshold=a.threshold,limit=a.limit,pixels=total,changed=n,changedFraction=n/total,bounds=mask.getbbox(),passed=n/total<=a.limit)
(a.output/'report.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report))
raise SystemExit(0 if report['passed'] else 1)
