import sys, json, math; sys.path.insert(0,'scripts')
from geom import *
from PIL import Image, ImageDraw, ImageFont
Image.MAX_IMAGE_PIXELS=None
data=json.load(open('house_data.json'))
fl=sys.argv[1]; pn={'GF':4,'FF':5}[fl]; k=400/72
ox,oy={'GF':(0,-8903),'FF':(904,-8967)}[fl]
def P(x,y): return (((x-ox)/S+X0)*k, ((y-oy)/S)*k)
im=Image.open(f'contract/hi-0{pn}.png').convert('RGBA'); ov=Image.new('RGBA',im.size,(0,0,0,0)); d=ImageDraw.Draw(ov)
ft=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',22)
f=data['floors'][fl]
for w in f['walls']:
    d.polygon([P(*p) for p in w['ext']],fill=(255,0,0,70),outline=(255,0,0,200))
for r in f['rooms']:
    d.polygon([P(*p) for p in r['poly']],fill=(0,160,255,45) if not r['outdoor'] else (0,200,100,45),outline=(0,90,200,255))
    cx=sum(p[0] for p in r['poly'])/len(r['poly']); cy=sum(p[1] for p in r['poly'])/len(r['poly'])
    d.text(P(cx,cy),r['name'],fill=(0,0,160,255),font=ft)
for j in f['joinery']:
    x0,y0,x1,y1=j['rect']; d.rectangle([P(x0,y0),P(x1,y1)],outline=(255,120,0,255),fill=(255,150,0,60),width=3)
for s in f['stairs']:
    x0,y0,x1,y1=s['rect']; d.rectangle([P(x0,y0),P(x1,y1)],outline=(150,0,200,255),width=4)
for w in f['windows']:
    d.line([P(w['x0'],w['y0']),P(w['x1'],w['y1'])],fill=(0,0,255,255),width=8)
for dr in f['doors']:
    h=dr['hinge']; c=dr['closed']; o=dr['open']
    d.line([P(*h),P(*c)],fill=(0,170,0,255),width=6)
    if o:
        d.line([P(*h),P(*o)],fill=(0,170,0,255),width=3)
        a0=math.degrees(math.atan2(c[1]-h[1],c[0]-h[0])); a1=math.degrees(math.atan2(o[1]-h[1],o[0]-h[0]))
        # arc
        da=(a1-a0+540)%360-180
        pts=[P(h[0]+dr['w']*math.cos(math.radians(a0+da*t/20)),h[1]+dr['w']*math.sin(math.radians(a0+da*t/20))) for t in range(21)]
        d.line(pts,fill=(0,170,0,255),width=3)
for e in f.get('elec',[]):
    c={'gpo':(0,0,255,255),'switch':(255,0,0,255),'light':(255,140,0,255)}[e['type']]
    x,y=P(e['x'],e['y']); r=14 if e['type']!='light' else 10
    d.ellipse([x-r,y-r,x+r,y+r],fill=c)
im=Image.alpha_composite(im,ov).convert('RGB')
x0,y0,x1,y1=[float(v) for v in sys.argv[2:6]]
c=im.crop((int(x0*k),int(y0*k),int(x1*k),int(y1*k))); sc=float(sys.argv[7]); c=c.resize((int(c.width*sc),int(c.height*sc))); c.save(sys.argv[6]); print(c.size)
