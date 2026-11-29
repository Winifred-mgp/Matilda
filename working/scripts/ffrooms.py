import sys, json; sys.path.insert(0,'scripts')
from rooms import *
def ff(x,y): return (x+904, y-8967)
def gf(x,y): return (x, y-8903)
def fbox(x0,y0,x1,y1): a=ff(x0,y0); b=ff(x1,y1); return (a[0],a[1],b[0],b[1])
pn=5
# explicit external frame (FF page mm): top, bottom, east, west(retreat), step, bed1 west
EXT=[fbox(1142,11276,18960,11365), fbox(-169,19040,18960,19129), fbox(18871,11276,18960,19129),
     fbox(1142,11276,1231,14808), fbox(-169,14719,1231,14808), fbox(-169,14719,-80,19129)]
R=wall_rects(pn,EXT)
foot=Polygon([ff(1142,11276),ff(18960,11276),ff(18960,19129),ff(-169,19129),ff(-169,14719),ff(1142,14719)])
G=door_gaps(R)
closers=[]
for k,a,b,c0,c1 in G:
    closers.append(box(c0,a,c1,b) if k=='V' else box(a,c0,b,c1))
if __name__=='__main__':
    free=foot.difference(unary_union(R).buffer(14,join_style=2))
    free=free.difference(unary_union([]))  # placeholder
    # raster
    px=10  # mm per px
    xmin,ymin,xmax,ymax=-400,2000,20300,10300
    W=(xmax-xmin)//px; H=(ymax-ymin)//px
    img=Image.new('L',(W,H),0); d=ImageDraw.Draw(img)
    def P(pt): return ((pt[0]-xmin)/px,(pt[1]-ymin)/px)
    polys=[free] if isinstance(free,Polygon) else list(free.geoms)
    for g in polys:
        d.polygon([P(p) for p in g.exterior.coords],fill=255)
        for h in g.interiors: d.polygon([P(p) for p in h.coords],fill=0)
    # closers cut
    for c in closers:
        d.polygon([P(p) for p in c.exterior.coords],fill=0)
    m=np.array(img)>0
    lab,n=ndimage.label(m)
    sizes=ndimage.sum(m,lab,range(1,n+1))
    out=Image.new('RGB',(W,H),'white'); a=np.array(out)
    cols=[(255,150,150),(150,255,150),(150,150,255),(255,255,150),(255,150,255),(150,255,255),(255,200,120),(200,160,255)]
    from PIL import ImageFont
    ft=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',26)
    k=0
    info=[]
    for i,s in enumerate(sizes,1):
        area=s*px*px/1e6
        if area<0.3: continue
        a[lab==i]=cols[k%len(cols)]; k+=1
    out=Image.fromarray(a); dd=ImageDraw.Draw(out)
    k=0
    for i,s in enumerate(sizes,1):
        area=s*px*px/1e6
        if area<0.3: continue
        ys,xs=np.where(lab==i); cx,cy=int(xs.mean()),int(ys.mean())
        dd.text((cx-15,cy-12),str(i),fill=(0,0,0),font=ft)
        bb=(xs.min()*px+xmin,ys.min()*px+ymin,xs.max()*px+xmin,ys.max()*px+ymin)
        print(i,'area %.2f'%area,'bbox',bb,'size',bb[2]-bb[0],bb[3]-bb[1])
    out.save('/tmp/ffregions.png'); print(out.size)
