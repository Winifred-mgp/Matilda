import sys, json; sys.path.insert(0,'scripts')
from geom import *
from walls import OFF
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS=None
def mm2px(pn,x,y,k=400/72):
    ox,oy=OFF[pn]
    return ((x-ox)/S+X0)*k, ((y-oy)/S)*k
def draw(pn, polys_file, crop_pt, out, scale=1.0, extra=None):
    im=Image.open(f'contract/hi-0{pn}.png').convert('RGBA')
    ov=Image.new('RGBA',im.size,(0,0,0,0)); d=ImageDraw.Draw(ov)
    for poly in json.load(open(polys_file)):
        d.polygon([mm2px(pn,*pt) for pt in poly],fill=(255,0,0,90),outline=(255,0,0,255))
    if extra: extra(d,pn)
    im=Image.alpha_composite(im,ov).convert('RGB')
    k=400/72; c=im.crop(tuple(int(v*k) for v in crop_pt))
    if scale!=1.0: c=c.resize((int(c.width*scale),int(c.height*scale)))
    c.save(out); print(c.size)
if __name__=='__main__':
    pn=int(sys.argv[1]); crop=tuple(float(v) for v in sys.argv[2:6]); draw(pn,f'scripts/walls_{pn}.json',crop,sys.argv[6],float(sys.argv[7]) if len(sys.argv)>7 else 1.0)
