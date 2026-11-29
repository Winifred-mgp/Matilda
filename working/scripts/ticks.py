import pdfplumber, glob, sys, math, collections, json
f = glob.glob('/root/.claude/uploads/3ce08f11-cabb-54dd-ae47-30134e27d8d6/*Contract_Plans.pdf')[0]
pn=int(sys.argv[1])
with pdfplumber.open(f) as pdf:
    p=pdf.pages[pn-1]
    ticks=[]
    for o in p.lines:
        if abs((o['linewidth'] or 0)-0.48)>1e-3 or o.get('stroking_color')!=(0.0,0.0,0.0): continue
        (x0,y0),(x1,y1)=o['pts'][0],o['pts'][-1]
        dx,dy=x1-x0,y1-y0
        L=math.hypot(dx,dy)
        if L<1e-6: continue
        ang=math.degrees(math.atan2(dy,dx))%180
        if 30<ang<60 or 120<ang<150:
            ticks.append(((x0+x1)/2,(y0+y1)/2,L,ang))
    print(len(ticks))
    # cluster by y (horizontal dim strings) 
    rows=collections.defaultdict(list)
    for t in ticks: rows[round(t[1]/1.0)].append(t)
    for y in sorted(rows):
        if len(rows[y])>=4:
            xs=sorted(round(t[0],2) for t in rows[y])
            print('y~',y,'n',len(xs),'x:',xs[:40])
