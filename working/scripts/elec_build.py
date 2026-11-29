import sys, json, math; sys.path.insert(0,'scripts')
import numpy as np
from shapely.geometry import Polygon, Point
from shapely.ops import nearest_points
REG={'GF':dict(s=5.245,x0=3.182,y0=-0.3225,px=1007,py=816),'FF':dict(s=5.15,x0=735.36,y0=2309.3,px=1166,py=1313)}
def to_mm(fl,px,py):
    r=REG[fl]; return ((px-r['px'])*r['s']+r['x0'], (py-r['py'])*r['s']+r['y0'])
def split(comps, unit, minarea=900):
    out=[]
    for (cx,cy,ar,w,h) in comps:
        if ar<minarea: continue
        n=max(1,int(round(ar/unit)))
        if n==1: out.append((cx,cy)); continue
        for i in range(n):
            t=(i+.5)/n-.5
            out.append((cx+(t*w if w>=h else 0), cy+(t*h if h>w else 0)))
    return out
def run():
    data=json.load(open('house_data.json'))
    for fl,name in (('GF','GF'),('FF','FF')):
        raw=json.load(open(f'scripts/elec_raw_{name}.json')); orange=json.load(open(f'scripts/elec_orange_{name}.json'))
        rooms=[Polygon(r['poly']) for r in data['floors'][fl]['rooms']]
        indoor=[Polygon(r['poly']) for r in data['floors'][fl]['rooms'] if not r['outdoor']]
        items=[]
        for typ,comps,unit in (('gpo',raw['blue'],1250),('switch',raw['red'],1450)):
            for (px,py) in split(comps,unit):
                x,y=to_mm(fl,px,py); items.append((typ,x,y))
        for (cx,cy,ar,w,h) in orange:
            x,y=to_mm(fl,cx,cy-40); items.append(('light',x,y))
        out=[]
        for typ,x,y in items:
            p=Point(x,y); sn=False
            if typ in ('gpo','switch'):
                best=None
                for pg in indoor:
                    q=nearest_points(pg.exterior,p)[0]; d=q.distance(p)
                    if best is None or d<best[0]: best=(d,q)
                if best and best[0]<650: x,y=best[1].x,best[1].y; sn=True
            out.append(dict(type=typ,x=round(x),y=round(y),snapped=sn))
        data['floors'][fl]['elec']=out
        from collections import Counter
        print(fl,Counter(o['type'] for o in out),'snapped',sum(o['snapped'] for o in out))
    json.dump(data,open('house_data.json','w'),separators=(',',':'))
run()
