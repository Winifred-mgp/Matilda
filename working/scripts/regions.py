import sys; sys.path.insert(0,'scripts')
from geom import *
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from collections import deque
pn=int(sys.argv[1]); 
if pn==4: R=(215,135,645,420)
else: R=(215,100,645,420)
K=6  # px per pt
pdf,p=load(pn)
L=axis_lines(p, widths=(0.36,0.375,0.48,0.72))
W=int((R[2]-R[0])*K); H=int((R[3]-R[1])*K)
mask=Image.new('L',(W,H),0); d=ImageDraw.Draw(mask)
for o,c,a,b,w in L:
    if o=='v': d.line([((c-R[0])*K,(a-R[1])*K),((c-R[0])*K,(b-R[1])*K)],fill=255,width=2)
    else: d.line([((a-R[0])*K,(c-R[1])*K),((b-R[0])*K,(c-R[1])*K)],fill=255,width=2)
extra=[]
try:
    import json; extra=json.load(open(f'scripts/closers_{pn}.json'))
except Exception: pass
for (x0,y0,x1,y1) in extra:
    d.line([((x0-R[0])*K,(y0-R[1])*K),((x1-R[0])*K,(y1-R[1])*K)],fill=255,width=2)
m=np.array(mask)>0
lab=np.zeros(m.shape,dtype=np.int32); n=0; info={}
from scipy import ndimage
lab,n=ndimage.label(~m)
sizes=ndimage.sum(np.ones_like(lab),lab,range(1,n+1))
print('regions',n)
out=Image.open(f'contract/hi-0{pn}.png').convert('RGB') if False else None
big=[(i+1,int(s)) for i,s in enumerate(sizes) if s*(1/K/K)*S*S/1e6>0.15]
cols=[(255,120,120),(120,255,120),(120,120,255),(255,255,120),(255,120,255),(120,255,255),(255,180,80),(180,120,255)]
img=Image.new('RGB',(W,H),'white'); a=np.array(img)
for k,(i,s) in enumerate(big):
    a[lab==i]=cols[k%len(cols)]
a[m]=(0,0,0)
img=Image.fromarray(a); dd=ImageDraw.Draw(img)
try: ft=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',28)
except: ft=None
for k,(i,s) in enumerate(big):
    ys,xs=np.where(lab==i); cx,cy=int(xs.mean()),int(ys.mean())
    area=s/K/K*S*S/1e6
    bb=(xs.min()/K+R[0],ys.min()/K+R[1],xs.max()/K+R[0],ys.max()/K+R[1])
    dd.text((cx-20,cy-14),str(i),fill=(0,0,0),font=ft)
    print(i,'area m2 %.2f'%area,'bbox_pt',[round(v,1) for v in bb], 'size_mm', round((bb[2]-bb[0])*S), round((bb[3]-bb[1])*S))
img.save(f'/tmp/regions_{pn}.png'); print(img.size)
