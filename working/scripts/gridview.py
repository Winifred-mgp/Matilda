import sys; sys.path.insert(0,'scripts')
from geom import *
from PIL import Image, ImageDraw, ImageFont
Image.MAX_IMAGE_PIXELS=None
# usage: gridview.py pn x0 y0 x1 y1 out [scale_px_per_mm]  -- coordinates in PAGE mm (X0-based x, y from page top)
pn=int(sys.argv[1]); x0,y0,x1,y1=[float(v) for v in sys.argv[2:6]]; out=sys.argv[6]
ppm=float(sys.argv[7]) if len(sys.argv)>7 else 0.2   # px per mm on output
im=Image.open(f'contract/hi-0{pn}.png').convert('RGB'); k=400/72
def px(x,y): return ((x/S+X0)*k, (y/S)*k)
a=px(x0,y0); b=px(x1,y1)
c=im.crop((int(a[0]),int(a[1]),int(b[0]),int(b[1])))
W=int((x1-x0)*ppm); H=int((y1-y0)*ppm); c=c.resize((W,H),Image.LANCZOS)
d=ImageDraw.Draw(c,'RGBA'); ft=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',11)
import math
gx=int(math.ceil(x0/500)*500)
while gx<x1:
    X=(gx-x0)*ppm; big=gx%1000==0
    d.line([(X,0),(X,H)],fill=(0,120,255,110 if big else 45),width=1)
    if big: d.text((X+2,2),str(gx),fill=(0,60,200,255),font=ft)
    gx+=500
gy=int(math.ceil(y0/500)*500)
while gy<y1:
    Y=(gy-y0)*ppm; big=gy%1000==0
    d.line([(0,Y),(W,Y)],fill=(0,120,255,110 if big else 45),width=1)
    if big: d.text((2,Y+2),str(gy),fill=(0,60,200,255),font=ft)
    gy+=500
c.save(out); print(c.size)
