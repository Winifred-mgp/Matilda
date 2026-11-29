import numpy as np, json, sys
from PIL import Image
from scipy import ndimage
Image.MAX_IMAGE_PIXELS=None
def near(a,c,tol): return (np.abs(a-np.array(c)).sum(axis=2)<tol)
def comps(mask, dil, minarea, maxarea=10**9):
    d=ndimage.binary_dilation(mask,iterations=dil)
    lab,n=ndimage.label(d)
    out=[]
    objs=ndimage.find_objects(lab)
    for i,sl in enumerate(objs,1):
        m=(lab[sl]==i)&mask[sl]
        ar=int(m.sum())
        if ar<minarea or ar>maxarea: continue
        ys,xs=np.where(m)
        out.append((float(xs.mean()+sl[1].start),float(ys.mean()+sl[0].start),ar,(sl[1].stop-sl[1].start),(sl[0].stop-sl[0].start)))
    return out
def detect(path):
    a=np.array(Image.open(path).convert('RGB')).astype(int)
    blue=near(a,(30,100,235),110)
    red=near(a,(235,10,10),110)
    green=near(a,(100,180,70),110)|near(a,(20,150,40),90)
    orange=near(a,(225,115,5),90)
    yellow=near(a,(240,208,0),70)
    return dict(blue=comps(blue,6,40), red=comps(red,5,40), green=comps(green,3,40,4000), orange=comps(orange,2,60,2500), yellow=comps(yellow,2,60))
if __name__=='__main__':
    for name,p in (('GF','elec/img-000.png'),('FF','elec/img-002.png')):
        d=detect(p); print(name,{k:len(v) for k,v in d.items()})
        json.dump(d,open(f'scripts/elec_raw_{name}.json','w'))
