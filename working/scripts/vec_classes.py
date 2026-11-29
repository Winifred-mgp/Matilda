import pdfplumber, glob, sys
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS=None
f = glob.glob('/root/.claude/uploads/3ce08f11-cabb-54dd-ae47-30134e27d8d6/*Contract_Plans.pdf')[0]
pn=int(sys.argv[1]); S=5.5556
cols={0.24:(190,190,190),0.36:(60,160,60),0.375:(60,60,220),0.48:(220,0,0),0.72:(255,140,0)}
with pdfplumber.open(f) as pdf:
    p=pdf.pages[pn-1]
    im=Image.new('RGB',(int(792*S),int(612*S)),'white'); d=ImageDraw.Draw(im)
    for o in sorted(p.lines, key=lambda o:-(o['linewidth'] or 0)):
        w=round(o['linewidth'] or 0,3)
        if o.get('stroking_color') not in ((0.0,0.0,0.0),): continue
        c=cols.get(w,(0,0,0))
        (x0,y0),(x1,y1)=o['pts'][0],o['pts'][-1]
        d.line([(x0*S,y0*S),(x1*S,y1*S)],fill=c,width=max(1,int(w*S*0.8)))
    im.save(f'/tmp/vec_classes_{pn}.png')
    print(im.size)
