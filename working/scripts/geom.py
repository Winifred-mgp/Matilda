import pdfplumber, glob, math
F = glob.glob('/root/.claude/uploads/3ce08f11-cabb-54dd-ae47-30134e27d8d6/*Contract_Plans.pdf')[0]
S = 53.03          # mm per PDF point (calibrated from overall dim chain: 21,575 mm = 406.86 pt)
X0 = 221.1         # pt, left tick of overall dimension on GF plan
def load(pn):
    pdf = pdfplumber.open(F); return pdf, pdf.pages[pn-1]
def axis_lines(page, widths=(0.48,0.72), color=(0.0,0.0,0.0), tol=0.02):
    out=[]
    for o in page.lines:
        w=round(o['linewidth'] or 0,3)
        if w not in widths or o.get('stroking_color')!=color: continue
        (x0,y0),(x1,y1)=o['pts'][0],o['pts'][-1]
        if abs(x0-x1)<tol: out.append(('v',(x0+x1)/2,min(y0,y1),max(y0,y1),w))
        elif abs(y0-y1)<tol: out.append(('h',(y0+y1)/2,min(x0,x1),max(x0,x1),w))
    return out
