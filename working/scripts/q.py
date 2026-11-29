import sys; sys.path.insert(0,'scripts')
from geom import *
# usage: q.py pn xmin ymin xmax ymax minlen maxlen [kinds HV]
pn=int(sys.argv[1]); xmin,ymin,xmax,ymax,lmin,lmax=[float(v) for v in sys.argv[2:8]]
pdf,p=load(pn)
rows=[]
for o in p.lines+p.rects:
    if o['object_type']=='rect':
        continue
    (x0,y0),(x1,y1)=o['pts'][0],o['pts'][-1]
    X0m,X1m=(min(x0,x1)-X0)*S,(max(x0,x1)-X0)*S; Y0m,Y1m=min(y0,y1)*S,max(y0,y1)*S
    L=math.hypot(X1m-X0m,Y1m-Y0m)
    if not(lmin<=L<=lmax): continue
    if X0m<xmin or X1m>xmax or Y0m<ymin or Y1m>ymax: continue
    if abs(x0-x1)<0.02: k='V'
    elif abs(y0-y1)<0.02: k='H'
    else: continue
    rows.append((k,round(o['linewidth'],3),str(o['stroking_color'])[:12],round(X0m if k=='H' else X0m),round(Y0m),round(X1m),round(Y1m),round(L)))
for r in sorted(rows,key=lambda r:(r[0],r[3] if r[0]=='V' else r[4],r[4] if r[0]=='V' else r[3])): print(r)
