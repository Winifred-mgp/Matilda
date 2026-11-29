import sys; sys.path.insert(0,'scripts')
from geom import *
import collections
pn=int(sys.argv[1])
pdf,p=load(pn)
ticks=[]
for o in p.lines:
    if abs((o['linewidth'] or 0)-0.48)>1e-3 or o.get('stroking_color')!=(0.0,0.0,0.0): continue
    (x0,y0),(x1,y1)=o['pts'][0],o['pts'][-1]
    dx,dy=x1-x0,y1-y0; L=math.hypot(dx,dy)
    if L<1e-6: continue
    ang=math.degrees(math.atan2(dy,dx))%180
    if (30<ang<60 or 120<ang<150) and 3<L<9: ticks.append(((x0+x1)/2,(y0+y1)/2))
def cluster(vals,tol=0.35):
    vals=sorted(vals); groups=[]
    for v in vals:
        if groups and abs(v[0]-groups[-1][-1][0])<=tol: groups[-1].append(v)
        else: groups.append([v])
    return groups
res={'H':[], 'V':[]}
for kind,key,other in (('H',1,0),('V',0,1)):
    g=cluster([(t[key],t[other]) for t in ticks])
    for grp in g:
        pos=sorted(set(round(v[1],2) for v in grp))
        if len(pos)>=3:
            c=sum(v[0] for v in grp)/len(grp)
            res[kind].append((c,pos))
for kind in 'HV':
    print('=====',kind)
    for c,pos in sorted(res[kind]):
        sp=[round((b-a)*S) for a,b in zip(pos,pos[1:])]
        print(f'{kind} @{c:.2f}pt  n={len(pos)}  from {pos[0]:.2f} to {pos[-1]:.2f}  spans_mm={sp}')
