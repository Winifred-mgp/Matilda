import sys, json; sys.path.insert(0,'scripts')
from geom import *
from walls import *
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS=None
K=28.2222/(6188/1039.5)
# transform params (global mm -> raster px)  (x0,y0,tx,ty)
T={4:(3.2,-0.3,841,610), 5:(735.4,2309.3,916,1201)}
def mm2px(pn,x,y):
    x0,y0,tx,ty=T[pn]; return ((x-x0)/K+tx,(y-y0)/K+ty)
if __name__=='__main__':
    pn=int(sys.argv[1]); img={4:'elec/img-000.png',5:'elec/img-002.png'}[pn]
    im=Image.open(img).convert('RGB'); d=ImageDraw.Draw(im,'RGBA')
    for poly in json.load(open(f'scripts/walls_{pn}.json')):
        d.polygon([mm2px(pn,*p) for p in poly],outline=(255,0,0,255),fill=(255,0,0,60))
    box_=tuple(int(v) for v in sys.argv[2:6]); c=im.crop(box_); c.thumbnail((1800,1200)); c.save(sys.argv[6]); print(c.size)
