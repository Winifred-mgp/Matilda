"""Build wall rectangles from paired 0.48pt lines (stud frame ~90mm). Output in global mm frame.
GF: x=(pt-221.1)*S ; y=(pt-168.0?)  -> we use y_g = y_pagemm - 8903
FF: x_g = x_pagemm + 904 ; y_g = y_pagemm - 8967
"""
import sys, json; sys.path.insert(0,'scripts')
from geom import *
from shapely.geometry import box, Polygon, MultiPolygon
from shapely.ops import unary_union
OFF={4:(0,-8903),5:(904,-8967)}
def lines(pn):
    pdf,p=load(pn); ox,oy=OFF[pn]; out=[]
    for o in p.lines:
        w=round(o['linewidth'] or 0,3); col=o.get('stroking_color')
        if w!=0.48 or col!=(0.0,0.0,0.0): continue
        (x0,y0),(x1,y1)=o['pts'][0],o['pts'][-1]
        if abs(x0-x1)<0.02 and math.hypot(x1-x0,y1-y0)*S>=120:
            out.append(('V',(x0-X0)*S+ox,(min(y0,y1))*S+oy,(max(y0,y1))*S+oy))
        elif abs(y0-y1)<0.02 and math.hypot(x1-x0,y1-y0)*S>=120:
            out.append(('H',y0*S+oy,(min(x0,x1)-X0)*S+ox,(max(x0,x1)-X0)*S+ox))
    return out
def pair_walls(L, tmin=80, tmax=100):
    rects=[]
    for kind in 'VH':
        arr=[l for l in L if l[0]==kind]
        for i,a in enumerate(arr):
            for b in arr[i+1:]:
                d=abs(b[1]-a[1])
                if not (tmin<=d<=tmax): continue
                lo=max(a[2],b[2]); hi=min(a[3],b[3])
                if hi-lo<60: continue
                c0=min(a[1],b[1]); c1=max(a[1],b[1])
                rects.append(box(c0,lo,c1,hi) if kind=='V' else box(lo,c0,hi,c1))
    return rects
if __name__=='__main__':
    for pn in (4,5):
        L=lines(pn)
        # restrict to house region (exclude legend/title block): y_g between -400 and 12000 ; x between -1500 and 22500
        L=[l for l in L if -2000<(l[1] if l[0]=='V' else l[2])<23000 and -1000<(l[2] if l[0]=='V' else l[1])<12500]
        R=pair_walls(L)
        U=unary_union(R)
        geoms=list(U.geoms) if hasattr(U,'geoms') else [U]
        print(pn,'lines',len(L),'rects',len(R),'polys',len(geoms),'area m2 %.2f'%(U.area/1e6))
        json.dump([list(g.exterior.coords) for g in geoms],open(f'scripts/walls_{pn}.json','w'))
