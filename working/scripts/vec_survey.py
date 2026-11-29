import pdfplumber, glob, collections, sys
f = glob.glob('/root/.claude/uploads/3ce08f11-cabb-54dd-ae47-30134e27d8d6/*Contract_Plans.pdf')[0]
pn = int(sys.argv[1])
with pdfplumber.open(f) as pdf:
    p = pdf.pages[pn-1]
    print(p.width, p.height, p.rotation)
    print('lines',len(p.lines),'rects',len(p.rects),'curves',len(p.curves))
    c = collections.Counter()
    for o in p.lines+p.rects+p.curves:
        c[(o['object_type'], round(o.get('linewidth') or 0,3), str(o.get('stroking_color')), str(o.get('non_stroking_color')), o.get('fill'), o.get('stroke'))]+=1
    for k,v in c.most_common(40): print(v,k)
