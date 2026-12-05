#!/usr/bin/env python3
"""
Build data/scene.json for the shadow tool from the builder's overshadow sheets (vector PDF).

Usage: python3 -I tools/extract_scene.py <ShadowDiagram.pdf> [builder_shadows_out.json]

Everything digitised from the drawings is held here, in PAGE coordinates (points, sheet D.26,
1:200 on A3), then converted to local metres (E, N) with true north up.  Heights are RLs (m AHD).
Page orientation: north points to the page RIGHT, east points page DOWN.
"""
import sys, json, math, re
import pymupdf
from shapely.geometry import Polygon
from shapely.ops import unary_union

PDF = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else 'data/scene.json'

PT_PER_M = 14.1732                 # 1:200 on A3 (2.8346 pt/mm * 5 mm/m)
O = (162.9, 310.2)                 # page coords of lot front/west corner
DELTA = math.radians(0.2763)       # rotate so west boundary bearing = 0 deg 11 min (survey)

def page_to_en(x, y):
    n0 = (x - O[0]) / PT_PER_M
    e0 = (y - O[1]) / PT_PER_M
    e = e0 * math.cos(DELTA) + n0 * math.sin(DELTA)
    n = -e0 * math.sin(DELTA) + n0 * math.cos(DELTA)
    return [round(e, 3), round(n, 3)]

def rect_en(x0, y0, x1, y1):
    return [page_to_en(x0, y0), page_to_en(x0, y1), page_to_en(x1, y1), page_to_en(x1, y0)]

# ---- lot (survey bearings: 0d11' / 89d07' / 180d11' / 269d07', 41.15 x 12.19 m) ------------------
def brg(b_deg, b_min, d):
    a = math.radians(b_deg + b_min / 60.0)
    return d * math.sin(a), d * math.cos(a)
sw = (0.0, 0.0)
nw = tuple(sw[i] + brg(0, 11, 41.15)[i] for i in range(2))
ne = tuple(nw[i] + brg(89, 7, 12.19)[i] for i in range(2))
se = tuple(ne[i] + brg(180, 11, 41.15)[i] for i in range(2))
lot = [list(map(lambda v: round(v, 3), p)) for p in (sw, nw, ne, se)]    # SW, NW, NE, SE

doc = pymupdf.open(PDF)
pg = doc[0]

# ---- ground levels: spot heights from the survey underlay ------------------------------------------
words = pg.get_text('words')
tok = [(0.5 * (w[0] + w[2]), 0.5 * (w[1] + w[3]), w[4]) for w in words]
bad = [(x, y) for x, y, t in tok if t.upper() in ('SILL', 'HEAD', 'GUTTER', 'EAVE', 'RIDGE', 'PARAPET', 'CHIMNEY', 'FFL')]
spots = []
for x, y, t in tok:
    if not re.fullmatch(r'\d{2}\.\d{1,2}', t): continue
    v = float(t)
    if not (88.8 <= v <= 92.0): continue
    if not (150 <= x <= 780 and 100 <= y <= 720): continue
    if any(abs(x - bx) < 16 and abs(y - by) < 9 for bx, by in bad): continue
    e, n = page_to_en(x, y)
    spots.append((e, n, v))
print('spot levels:', len(spots))

# ---- digitised features (page coords) --------------------------------------------------------------
# RPOS of No.10 (dashed outline on the sheet), 125.34 m2 published
rpos10 = rect_en(522.2, 137.1, 667.8, 310.2)

# builder's unshaded 40 m2 parcel (5.0 x 8.0 m) for reference
parcel10 = rect_en(535.0, 142.5, 607.0, 256.0)

# No.10 (west neighbour): two-wing hip-roof dwelling + rear outbuildings.  ridge/eave RLs from survey labels
no10 = [
  dict(id='no10_A',  kind='house', rect=[299.0, 156.4, 425.6, 296.6], eave=93.43, ridge=95.87, axis='x', hip=[1, 0]),
  dict(id='no10_Ax', kind='house', rect=[270.6, 195.4, 299.0, 296.6], eave=93.41, ridge=94.30, axis='x', hip=[1, 0]),
  dict(id='no10_B',  kind='house', rect=[425.6, 156.4, 527.4, 296.6], eave=96.45, ridge=98.84, axis='x', hip=[0, 1]),
  dict(id='no10_shed',  kind='shed', rect=[690.0, 138.0, 747.0, 223.0], h=2.4),
  dict(id='no10_gar',   kind='shed', rect=[673.0, 224.0, 747.0, 302.0], h=2.8),
]
# No.10 windows facing the site (east wall, page y ~289.5): sill/head RL from survey labels
win10 = [
  dict(id='No.10 window W1', owner='No.10', wall=['y', 289.5, 338.0, 354.0], sill=91.24, head=92.73, normal='E'),
  dict(id='No.10 window W2', owner='No.10', wall=['y', 289.5, 387.0, 402.0], sill=91.24, head=92.73, normal='E'),
]
# No.10 roof solar panels (4 arrays on the rear two-storey wing). west slope panels face west, east slope face east
panels10 = [
  dict(id='No.10 panels (W slope, upper)', slope='W', x=[420.0, 519.0], y=[170.0, 190.0]),
  dict(id='No.10 panels (W slope, lower)', slope='W', x=[420.0, 519.0], y=[190.0, 209.0]),
  dict(id='No.10 panels (E slope, upper)', slope='E', x=[420.0, 519.0], y=[237.0, 256.0]),
  dict(id='No.10 panels (E slope, lower)', slope='E', x=[420.0, 519.0], y=[263.0, 283.0]),
]
# No.6B (east neighbour): simplified massing (indicative).  ground floor + first floor hip roof
no6b = [
  dict(id='no6b_gar', kind='house', rect=[319.0, 496.0, 333.0, 536.0], eave=93.75, ridge=94.90, axis='y', hip=[1, 1]),
  dict(id='no6b_gf',  kind='house', rect=[333.0, 497.5, 672.0, 589.0], eave=94.15, ridge=94.15, axis='x', hip=[0, 0], flat=True),
  dict(id='no6b_ff',  kind='house', rect=[336.0, 507.0, 632.0, 589.0], eave=97.70, ridge=98.97, axis='x', hip=[1, 1]),
  dict(id='no6a',     kind='house', rect=[317.0, 596.0, 676.0, 697.0], eave=97.60, ridge=98.80, axis='x', hip=[1, 1]),
]
win6b = [
  dict(id='No.6B ground window G1', owner='No.6B', wall=['y', 498.0, 427.0, 457.0], sill=92.54, head=94.08, normal='W'),
  dict(id='No.6B ground window G2', owner='No.6B', wall=['y', 498.0, 467.0, 481.0], sill=92.54, head=94.08, normal='W'),
  dict(id='No.6B first-floor F1',  owner='No.6B', wall=['y', 513.0, 389.0, 425.0], sill=95.67, head=97.52, normal='W'),
  dict(id='No.6B first-floor F2',  owner='No.6B', wall=['y', 513.0, 435.0, 474.0], sill=95.67, head=97.52, normal='W'),
  dict(id='No.6B first-floor F3',  owner='No.6B', wall=['y', 513.0, 507.0, 517.0], sill=96.15, head=97.52, normal='W'),
]
# existing single-storey brick house on Lot 1 (to be demolished) - survey roof RLs.  Used as the 'before' baseline
ex8 = [
  dict(id='ex8_main', kind='house', rect=[311.0, 330.0, 584.0, 466.0], eave=94.17, ridge=96.55, axis='x', hip=[1, 1]),
  dict(id='ex8_wing', kind='house', rect=[292.0, 381.0, 350.0, 463.0], eave=93.80, ridge=95.41, axis='y', hip=[1, 1]),
]
# boundary fences (page: line + height from survey labels)
fences = [
  dict(id='W fence front', a=[162.9, 310.2], b=[300.0, 310.0], h=1.05),
  dict(id='W fence',       a=[300.0, 310.0], b=[748.1, 309.2], h=1.75),
  dict(id='E fence front', a=[171.9, 483.4], b=[330.0, 483.4], h=1.10),
  dict(id='E fence',       a=[330.0, 483.4], b=[749.6, 483.2], h=1.96),
  dict(id='Rear fence',    a=[748.1, 309.2], b=[749.6, 483.2], h=1.85),
]

# ---- proposed dwelling (contract plans: FFL 90.985, plate 5.649, hip 22.5 deg, eaves 0.6 m) -------
# Rect in page coords of the shadow sheet; heights relative to FFL (m).
proposed = dict(
  ffl=90.985, cut_line=90.60, slab=0.385,
  front_setback=9.537, porch_setback=9.337, garage_setback=11.353,
  plate=5.649, pitch_deg=22.5, eave_out=0.6, parapet=3.354, overall_from_ngl=7.882,
  parts=[
    dict(id='main',   kind='twostorey', rect=[311.0, 333.0, 584.0, 465.0]),   # eave outline of the hip roof
    dict(id='garage', kind='garage',    rect=[319.0, 310.4, 412.0, 341.5], h=3.354),   # wall on boundary 6.47 m
    dict(id='porch',  kind='porch',     rect=[292.0, 381.0, 320.0, 463.0], h=3.40),
    dict(id='alfresco', kind='alfresco', rect=[575.0, 338.0, 600.0, 392.0], h=3.20),
  ],
)

# ---- convert -------------------------------------------------------------------------------------------
def conv_house(o):
    d = dict(o)
    x0, y0, x1, y1 = o['rect']
    d['poly'] = rect_en(x0, y0, x1, y1)
    del d['rect']
    return d

scene = dict(
    meta=dict(pt_per_m=PT_PER_M, origin_page=O, delta_deg=0.2763,
              note='Local metres: E,N with true north up. Origin = front/west corner of Lot 1. RL in m AHD.'),
    lot=lot,
    spots=[[round(a, 3), round(b, 3), c] for a, b, c in spots],
    rpos10=rpos10, parcel10=parcel10,
    no10=[conv_house(o) for o in no10],
    no6b=[conv_house(o) for o in no6b],
    ex8=[conv_house(o) for o in ex8],
    windows=[],
    panels=[],
    fences=[dict(id=f['id'], a=page_to_en(*f['a']), b=page_to_en(*f['b']), h=f['h']) for f in fences],
    proposed=dict(proposed, parts=[conv_house(p) for p in proposed['parts']]),
)
for w in win10 + win6b:
    ax, y, x0, x1 = w['wall'][1], w['wall'][1], w['wall'][2], w['wall'][3]
    scene['windows'].append(dict(id=w['id'], owner=w['owner'], a=page_to_en(x0, y), b=page_to_en(x1, y),
                                 sill=w['sill'], head=w['head'], normal=w['normal']))
for p in panels10:
    scene['panels'].append(dict(id=p['id'], slope=p['slope'], poly=rect_en(p['x'][0], p['y'][0], p['x'][1], p['y'][1])))

# the published RPOS figures (sheet D.26-D.27) for the model check
scene['published'] = dict(no10=dict(rpos_total=125.34,
    h9=dict(unshaded=66.40, ex_shaded=58.79, added=0.50),
    h10=dict(unshaded=75.33, ex_shaded=50.01, added=0.00)))

json.dump(scene, open(OUT, 'w'), separators=(',', ':'))
print('wrote', OUT, len(json.dumps(scene)) // 1024, 'KB')

# ---- builder's shadow outlines per hour, in local metres (used only to check the model) --------------
sh = {}
for pn in range(len(doc)):
    p = doc[pn]
    polys = []
    for d in p.get_drawings():
        if d['type'] != 'f' or not d.get('fill'): continue
        f = d['fill']; op = d.get('fill_opacity'); r = d['rect']
        if abs(f[0] - 0.8) < 0.01 and op and abs(op - 0.7529) < 0.01 and r.width * r.height > 500:
            pts = []
            for it in d['items']:
                if it[0] == 'l':
                    if not pts: pts.append((it[1].x, it[1].y))
                    pts.append((it[2].x, it[2].y))
            if len(pts) >= 3:
                q = Polygon(pts)
                if not q.is_valid: q = q.buffer(0)
                polys.append(q)
    u = unary_union(polys) if polys else None
    out = []
    if u is not None:
        for g in (u.geoms if u.geom_type == 'MultiPolygon' else [u]):
            out.append([page_to_en(x, y) for x, y in g.exterior.coords])
    sh[str(9 + pn)] = out
json.dump(sh, open('data/builder_shadows.json', 'w'), separators=(',', ':'))
print('builder shadow polygons for hours', list(sh))
