import sys; sys.path.insert(0,'scripts')
from geom import *
from walls import OFF
pn=int(sys.argv[1]); ox,oy=OFF[pn]
pdf,p=load(pn)
def g(x,y): return round((x-X0)*S+ox), round(y*S+oy)
for o in p.curves:
    if not o.get('stroke') or o.get('fill'): continue
    w=round(o['linewidth'],2)
    if w!=0.24 or o['stroking_color']!=(0.0,0.0,0.0): continue
    W=(o['x1']-o['x0'])*S; H=(o['bottom']-o['top'])*S
    if 500<W<1000 and 500<H<1000 and abs(W-H)<120:
        pts=o['pts']
        print('arc bbox x',g(o['x0'],o['top']),'to',g(o['x1'],o['bottom']),'w',round(W),'h',round(H),'start',g(*pts[0]),'end',g(*pts[-1]),'n',len(pts))
# door leaves: long thin diagonal or straight lines near arcs - list 0.24 black straight lines of length 700..1000
