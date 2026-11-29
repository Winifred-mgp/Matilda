"""Rasterise the two floor-plan pages (no Bluebeam annotations), crop, and register to the global mm frame."""
import sys, json, glob, subprocess, base64, io, os
sys.path.insert(0,'scripts')
from geom import S, X0
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
F=glob.glob('/root/.claude/uploads/3ce08f11-cabb-54dd-ae47-30134e27d8d6/*Contract_Plans.pdf')[0]
DPI=300; k=DPI/72
CROP={'GF':(4,(135,55,700,515),(0,-8903)),'FF':(5,(125,60,735,500),(904,-8967))}
out={}
os.makedirs('contract/clean',exist_ok=True)
for fl,(pn,(x0,y0,x1,y1),(ox,oy)) in CROP.items():
    base=f'contract/clean/p{pn}'
    subprocess.run(['pdftoppm','-r',str(DPI),'-f',str(pn),'-l',str(pn),'-gray','-hide-annotations','-png',F,base],check=True)
    png=[f for f in glob.glob(base+'*.png')][0]
    im=Image.open(png).convert('L')
    c=im.crop((int(x0*k),int(y0*k),int(x1*k),int(y1*k)))
    buf=io.BytesIO(); c.save(buf,'JPEG',quality=70,optimize=True)
    b=buf.getvalue()
    out[fl]=dict(src='data:image/jpeg;base64,'+base64.b64encode(b).decode(),
                 x=round((x0-X0)*S+ox,1), y=round(y0*S+oy,1), w=round((x1-x0)*S,1), h=round((y1-y0)*S,1), px=c.size[0], py=c.size[1])
    print(fl,c.size,'jpeg kB',len(b)//1024, 'mm box',out[fl]['x'],out[fl]['y'],out[fl]['w'],out[fl]['h'])
json.dump(out,open('pdf_images.json','w'),separators=(',',':'))
