import sys; sys.path.insert(0,'scripts')
from geom import *
pn=int(sys.argv[1]); Y0=float(sys.argv[2]) if len(sys.argv)>2 else 0
pdf,p=load(pn)
rows=[]
for o in p.lines:
    w=round(o['linewidth'] or 0,3); col=o.get('stroking_color')
    if w not in (0.48,0.72,0.375): continue
    if col not in ((0.0,0.0,0.0),(0.494118,0.494118,0.494118)): continue
    (x0,y0),(x1,y1)=o['pts'][0],o['pts'][-1]
    L=math.hypot(x1-x0,y1-y0)*S
    if L<150: continue
    if abs(x0-x1)<0.02:   rows.append(('V',w,(x0-X0)*S,(min(y0,y1)-Y0)*S,(max(y0,y1)-Y0)*S))
    elif abs(y0-y1)<0.02: rows.append(('H',w,(y0-Y0)*S,(min(x0,x1)-X0)*S,(max(x0,x1)-X0)*S))
rows.sort(key=lambda r:(r[0],round(r[2]),r[3]))
for r in rows:
    # restrict to plan region: x between -1500..23000 mm
    print(r[0], r[1], 'at %7.0f'%r[2], 'from %7.0f to %7.0f'%(r[3],r[4]), 'len %5.0f'%(r[4]-r[3]))
