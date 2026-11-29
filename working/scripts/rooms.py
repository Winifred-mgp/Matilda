import sys, json; sys.path.insert(0,'scripts')
from geom import *
from walls import *
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
from shapely.geometry import box, Polygon
from shapely.ops import unary_union
import collections

def page_frame_lines(pn):
    ox,oy=OFF[pn]; return lines(pn)
def wall_rects(pn, extra_rects=()):
    L=lines(pn)
    L=[l for l in L if -2000<(l[1] if l[0]=='V' else l[2])<23000 and -1000<(l[2] if l[0]=='V' else l[1])<12500]
    R=pair_walls(L)
    R+= [box(*b) for b in extra_rects]
    return R
def door_gaps(R, lo=560, hi=1100):
    groups=collections.defaultdict(list)
    for r in R:
        x0,y0,x1,y1=r.bounds
        if (x1-x0)<(y1-y0): groups[('V',round(x0/3),round(x1/3))].append((y0,y1,x0,x1))
        else: groups[('H',round(y0/3),round(y1/3))].append((x0,x1,y0,y1))
    out=[]
    for k,segs in groups.items():
        segs.sort()
        merged=[list(segs[0])]
        for s in segs[1:]:
            if s[0]<=merged[-1][1]+1: merged[-1][1]=max(merged[-1][1],s[1])
            else: merged.append(list(s))
        for a,b in zip(merged,merged[1:]):
            g=b[0]-a[1]
            if lo<=g<=hi:
                out.append((k[0],a[1],b[0],a[2],a[3]))  # kind, gap_from, gap_to, cross0, cross1
    return out
if __name__=='__main__':
    pn=int(sys.argv[1])
    R=wall_rects(pn)
    G=door_gaps(R)
    for g in sorted(G,key=lambda g:(g[0],g[3],g[1])):
        print(g[0],'gap %5.0f..%5.0f (w %4.0f) cross %5.0f..%5.0f'%(g[1],g[2],g[2]-g[1],g[3],g[4]))
