"""Build the house data object for powell-st-furnish.html.

Inputs: vector geometry from 503180 - Contract Plans.pdf (pages 4 & 5), coordinates read
from dimension chains / vector lines, electrical symbol positions from the raster
Electrical Plans (registered to the plan geometry).

All output coordinates: millimetres, global frame:
    x : east on the page (left -> right), 0 = outer face of GF porch/overall dim start
    y : down the page, 0 = outer face of the garage north wall
Both storeys share this frame (FF registered to GF via stair treads + external wall lines).

Hand-entered numbers below are written in PLAN-PAGE mm (the numbers printed by
scripts/walllines.py / q.py) and converted with gf()/ff().
"""
import sys, json, math
sys.path.insert(0, 'scripts')
from shapely.geometry import box, Polygon, MultiPolygon, Point
from shapely.ops import unary_union
from shapely import affinity
from walls import lines, pair_walls

PLASTER = 10          # mm plasterboard per wall face (PDR cross-check: 2,762 stud -> 2,740 finished)

def gf(x, y): return (x, y - 8903)
def ff(x, y): return (x + 904, y - 8967)
def gbox(x0, y0, x1, y1): a = gf(x0, y0); b = gf(x1, y1); return [a[0], a[1], b[0], b[1]]
def fbox(x0, y0, x1, y1): a = ff(x0, y0); b = ff(x1, y1); return [a[0], a[1], b[0], b[1]]
CONV = {'GF': (gf, gbox), 'FF': (ff, fbox)}

def poly_ring(p):
    return [[round(x), round(y)] for x, y in p.exterior.coords[:-1]]

# --------------------------------------------------------------------------------------
# ROOMS  (clear faces to STUD, plan-page mm).  kind drives colour + furniture suggestions
# printed = dimension string(s) printed on the plan for calibration (mm)
# --------------------------------------------------------------------------------------
R = {'GF': [], 'FF': []}
def room(fl, id, name, kind, rects, printed=None, note=None, outdoor=False):
    R[fl].append(dict(id=id, name=name, kind=kind, rects=rects, printed=printed or {}, note=note, outdoor=outdoor))

# ---- Ground floor
room('GF', 'gf_garage', 'Garage', 'garage', [[2138, 9144, 8136, 14655]], {'w': 6010, 'd': 5510})
room('GF', 'gf_porch', 'Porch', 'outdoor', [[226, 14897, 2574, 16225]], outdoor=True,
     note='Extent approximate (open porch; no walls drawn)')
room('GF', 'gf_entry', 'Entry', 'circulation', [[2574, 14744, 8225, 16227]],
     note='Boundary with passage/dining is open plan; split is a drafting choice')
room('GF', 'gf_guestbed', 'Guest bed', 'bedroom', [[824, 16467, 4515, 19697]], {'w': 3690, 'd': 3230})
room('GF', 'gf_laundry', "Laundry", 'wet', [[4604, 16227, 6488, 17226]], {'w': 1880})
room('GF', 'gf_guestwir', 'Guest WIR', 'robe', [[4604, 17315, 5947, 19683]], {'w': 1340})
room('GF', 'gf_pdr', 'Powder room', 'wet', [[6036, 17646, 8798, 19695]], {'w': 2760})
room('GF', 'gf_linen', 'Linen', 'store', [[7850, 16234, 8295, 17544]])
room('GF', 'gf_stairs', 'Stairs', 'stairs', [[8887, 16016, 11195, 18976]], {'w': 2307})
room('GF', 'gf_kitchen', "Kitchen / B'pty", 'kitchen', [[8225, 11302, 15448, 14744]], {'w': 5450},
     note="Butler's pantry (west) and kitchen are one open space")
room('GF', 'gf_passage', 'Passage', 'circulation', [[8225, 14744, 11195, 16016]])
room('GF', 'gf_dining', 'Dining', 'dining', [[11195, 14744, 15500, 18976]],
     note='Dining | Living split at the structural steel beam line (x=15,500)')
room('GF', 'gf_living', 'Living', 'living', [[15500, 14172, 19779, 18976]], {'w': 8583},
     note='Dining + Living together = 8,583 printed')
room('GF', 'gf_outdoor', 'Outdoor living', 'outdoor', [[16179, 11174, 21450, 14064]], {'w': 5400}, outdoor=True,
     note='East edge approximate (open to posts at x~21,500)')
# ---- First floor
room('FF', 'ff_retreat_w', 'Retreat (W)', 'living', [[1231, 11365, 4133, 14808]], {'w': 2900})
room('FF', 'ff_bed1', 'Bed 1', 'bedroom', [[-80, 14808, 4152, 19040], [4152, 14808, 5641, 15667]], {'w': 5720, 'w2': 4230},
     note='Open to the west Retreat; door (870) to passage at x~5,700')
room('FF', 'ff_wir', 'WIR', 'robe', [[4222, 11365, 5641, 14808], [5641, 11868, 5730, 13071], [5730, 11365, 7232, 13567]], {'w': 1420, 'w2': 1500})
room('FF', 'ff_wil', 'WIL', 'store', [[5730, 13656, 7232, 14445]], {'w': 1500})
room('FF', 'ff_ens', 'Ensuite', 'wet', [[4241, 16876, 7894, 19040]], {'w': 3650})
room('FF', 'ff_ens_sh', 'Ensuite shower', 'wet', [[4241, 15756, 5750, 16876]], {'w': 1510})
room('FF', 'ff_ens_wc', 'Ensuite WC', 'wet', [[5839, 15756, 7894, 16781]], {'w': 2050})
room('FF', 'ff_stairs', 'Stairs', 'stairs', [[7983, 15915, 10229, 19040]], {'w': 2250})
room('FF', 'ff_bed2', 'Bed 2', 'bedroom', [[10923, 16011, 14849, 19040]], {'w': 3930})
room('FF', 'ff_bed3', 'Bed 3', 'bedroom', [[14939, 16011, 18871, 19040]], {'w': 3930})
room('FF', 'ff_bed4', 'Bed 4', 'bedroom', [[14811, 11365, 18871, 14719]], {'w': 4060})
room('FF', 'ff_bath', 'Bath', 'wet', [[11973, 11365, 14722, 13370]], {'w': 2750})
room('FF', 'ff_wc', 'WC', 'wet', [[11973, 13459, 13613, 14400]], {'w': 1640})
room('FF', 'ff_lobby', 'Bath lobby', 'circulation', [[13704, 13459, 14722, 14719]], {'w': 1020})
room('FF', 'ff_retreat_e', 'Retreat (E)', 'living', [[7321, 11365, 11884, 15000]], {'w': 4560},
     note='South edge (y=15,000) is a drafting choice; space is open to the passage')
room('FF', 'ff_passage', 'Passage', 'circulation',
     [[5730, 14541, 7894, 15667], [7894, 15000, 11884, 15915], [11884, 14808, 16071, 16011]])
room('FF', 'ff_robe_b2', 'Bed 2 robe', 'robe', [[10319, 16011, 10834, 19040]], {'w': 510})
room('FF', 'ff_robe_b4', 'Bed 4 robe', 'robe', [[16523, 14821, 18871, 15317]])
room('FF', 'ff_robe_b3', 'Bed 3 robe', 'robe', [[16523, 15406, 18871, 15909]])
room('FF', 'ff_linen', 'Linen', 'store', [[16071, 14821, 16421, 15915]], {'w': 350})

# --------------------------------------------------------------------------------------
# Extra (non-paired) external wall rectangles, plan-page mm. Pair walls come from the PDF.
# --------------------------------------------------------------------------------------
EXTRA = {
    'FF': [[1142, 11276, 18960, 11365], [-169, 19040, 18960, 19129], [18871, 11276, 18960, 19129],
           [1142, 11276, 1231, 14808], [-169, 14719, 1231, 14808], [-169, 14719, -80, 19129]],
    'GF': [[1906, 8903, 8378, 9144],                          # garage N
           [1906, 8903, 2138, 9500], [1906, 14190, 2138, 14744],  # garage W (door opening 9,500-14,190)
           [8136, 8903, 8378, 9360], [8136, 10810, 8378, 11213],  # garage E (roller door 9,360-10,810)
           [2138, 14655, 2625, 14744],                         # garage S, west end
           [735, 16227, 824, 19937], [735, 19695, 4515, 19937]],  # guest bed W + S (brick+stud)
}

# --------------------------------------------------------------------------------------
# DOORS.  hinge/closed/open in plan-page mm. conf: 'vector' (arc extracted), 'read' (read off drawing)
# --------------------------------------------------------------------------------------
def door(fl, id, kind, hinge, closed, open_, w, conf, label='', note=None):
    return dict(id=id, floor=fl, kind=kind, hinge=hinge, closed=closed, open=open_, w=w, conf=conf, label=label, note=note)
D = {'GF': [], 'FF': []}
D['GF'] += [
    door('GF', 'g_entry', 'hinged', (2574, 14923), (2574, 15744), (3395, 14923), 820, 'vector', 'Front entry door 820', 'Swings into entry'),
    door('GF', 'g_garagehouse', 'hinged', (7964, 14655), (7092, 14655), (7964, 13777), 870, 'vector', 'Garage / house door 870', 'Swings into garage'),
    door('GF', 'g_laundry_l', 'hinged', (4725, 16208), (5546, 16208), (4725, 15388), 820, 'read', "Laundry double door (L) 820"),
    door('GF', 'g_laundry_r', 'hinged', (6367, 16208), (5546, 16208), (6367, 15388), 820, 'read', "Laundry double door (R) 820"),
    door('GF', 'g_pdr', 'hinged', (6690, 17600), (7570, 17600), (6690, 16730), 870, 'read', 'Powder room door 870', 'Swings north into passage'),
    door('GF', 'g_linen', 'hinged', (7850, 17544), (7850, 16824), (7130, 17544), 720, 'read', 'Linen door 720', 'Hinge/swing approximate'),
    door('GF', 'g_gbed_open', 'opening', (3330, 16420), (4515, 16420), None, 1185, 'read', 'Guest bed cased opening 1,185', 'No door drawn; dashed bulkhead over (underside 2,460)'),
    door('GF', 'g_guestwir', 'cavity', (4560, 18074), (4560, 18944), None, 870, 'read', 'Guest WIR 870 cavity slider', 'Slides into wall (no swing)'),
]
D['FF'] += [
    door('FF', 'f_bed1_hall', 'hinged', (5700, 15540), (5700, 14650), (4780, 15540), 870, 'vector', 'Master suite door 870', 'Swings west into Bed 1 / Retreat'),
    door('FF', 'f_ens_open', 'opening', (4196, 16876), (4196, 18079), None, 1203, 'read', 'Ensuite cased opening 1,203', 'No door drawn; dashed bulkhead over (underside 2,310)'),
    door('FF', 'f_wil', 'hinged', (6340, 14541), (7060, 14541), (6340, 15261), 720, 'read', 'WIL door 720', 'Swings south into passage'),
    door('FF', 'f_ens_wc', 'hinged', (5940, 16830), (6660, 16830), (5940, 16110), 720, 'read', 'Ensuite WC door 720 LOH', 'Swings north into WC'),
    door('FF', 'f_bed2', 'hinged', (11031, 16017), (11852, 16017), (11031, 16838), 820, 'vector', 'Bed 2 door 820', 'Swings south into Bed 2'),
    door('FF', 'f_bed3', 'hinged', (15009, 16017), (15823, 16017), (15009, 16838), 820, 'vector', 'Bed 3 door 820', 'Swings south into Bed 3'),
    door('FF', 'f_bath', 'hinged', (14569, 13357), (13844, 13357), (14569, 12638), 720, 'vector', 'Bath door 720', 'Swings north into Bath'),
    door('FF', 'f_wc', 'hinged', (13602, 14280), (13602, 13561), (12883, 14280), 720, 'vector', 'WC door 720 LOH', 'Swings west into WC'),
    door('FF', 'f_bed4', 'hinged', (14939, 14706), (15753, 14706), (14939, 13885), 820, 'vector', 'Bed 4 door 820', 'Swings north into Bed 4'),
]

# Openings/windows: wall = 'H' (wall runs E-W at y=c) or 'V' (runs N-S at x=c); a..b along wall.
def win(fl, id, wall, c, a, b, hgt, head, kind='window', label='', conf='dim chain', note=None):
    return dict(id=id, floor=fl, wall=wall, c=c, a=a, b=b, h=hgt, head=head, sill=None if head is None or hgt is None else head - hgt,
                kind=kind, label=label, conf=conf, note=note)
W = {'GF': [], 'FF': []}
GH, GH_N, FH = 2411, 2260, 2300   # GF head (S/W elev), GF head (N elev), FF head (N elev)
W['GF'] += [
    win('GF', 'g_w_gbed_w', 'V', 780, 16495, 18665, 2060, GH, label='2,060x2,170 fixed DG'),
    win('GF', 'g_w_gbed_n', 'H', 16420, 855, 1705, 2060, GH, label='2,060x850 awning DG'),
    win('GF', 'g_w_entry_side', 'V', 2480, 14895, 16225, 2411, GH, kind='glazing', label='Entry door + sidelight 2,411x1,330 (translucent per VO 1 #8)'),
    win('GF', 'g_w_pantry', 'H', 11140, 8466, 9675, 740, 1650, label='740x1,210 fixed DG', conf='dim chain / sill set to benchtop height 910 (elev D tiled reveal)'),
    win('GF', 'g_w_kitchen', 'H', 11140, 11030, 14040, 740, 1650, label='740x3,010 fixed DG', conf='dim chain / sill set to benchtop height 910 (elev D tiled reveal)'),
    win('GF', 'g_w_kit_e', 'V', 15575, 12025, 13835, 1200, GH_N, label='1,200x1,810 sliding DG (plaster reveal)', conf='dim chain / head assumed'),
    win('GF', 'g_w_dining_s', 'H', 19100, 11884, 14538, 1800, GH, label='1,800x2,650 awning DG', conf='dim chain / head assumed'),
    win('GF', 'g_stk_living_n', 'H', 14118, 16392, 19081, 2430, 2430, kind='stacker', label='2,430x2,688 recessed stacker DG'),
    win('GF', 'g_stk_living_e', 'V', 19900, 15038, 18264, 2430, 2430, kind='stacker', label='2,430x3,228 recessed stacker DG'),
    win('GF', 'g_garage_door', 'V', 2022, 9500, 14190, 2322, 2322, kind='garage', label='Sectional overhead 2,322x4,690'),
    win('GF', 'g_garage_roller', 'V', 8257, 9360, 10810, 2236, 2236, kind='garage', label='Manual roller door 2,236 x 1,450'),
]
W['FF'] += [
    win('FF', 'f_w_ret_w1', 'V', 1186, 11397, 13809, 1460, FH, label='1,460x2,410 fixed DG'),
    win('FF', 'f_w_ret_w2', 'V', 1186, 13809, 14681, 1460, FH, label='1,460x850 awning DG (translucent film @1.7m)'),
    win('FF', 'f_w_ret_n1', 'H', 11320, 1260, 2113, 1460, FH, label='1,460x850 awn DG (translucent)'),
    win('FF', 'f_w_wir_n', 'H', 11320, 4852, 5463, 1030, FH, label='1,030x610 awning DG'),
    win('FF', 'f_w_ret_n2', 'H', 11320, 8874, 11044, 1372, FH, label='1,372x2,170 awn DG (translucent film @1.7m)'),
    win('FF', 'f_w_bath_n', 'H', 11320, 12187, 13634, 1200, FH, label='1,200x1,450 awning obscure DG'),
    win('FF', 'f_w_bed4_e', 'V', 18915, 12078, 13885, 1372, FH, label='1,372x1,810 awn DG (translucent film @1.7m)'),
    win('FF', 'f_w_bed3_e', 'V', 18915, 16615, 18429, 1372, FH, label='1,372x1,810 awn DG (translucent film @1.7m)'),
    win('FF', 'f_w_bed1_w1', 'V', -125, 14836, 15689, 1460, FH, label='1,460x850 fixed DG'),
    win('FF', 'f_w_bed1_w2', 'V', -125, 15819, 18024, 1460, FH, label='1,460x2,205 fixed DG'),
    win('FF', 'f_w_bed1_w3', 'V', -125, 18158, 19008, 1460, FH, label='1,460x850 fixed DG'),
    win('FF', 'f_w_bed1_s', 'H', 19085, -48, 802, 1460, FH, label='1,460x850 awning DG'),
    win('FF', 'f_w_ens_s', 'H', 19085, 7124, 7735, 1030, FH, label='1,030x610 awning obscure DG (plaster reveal)'),
    win('FF', 'f_w_stair_s', 'H', 19085, 8499, 9714, 1800, FH, label='1,800x1,210 fixed DG'),
    win('FF', 'f_w_bed2_s', 'H', 19085, 11979, 13793, 1372, FH, label='1,372x1,810 awn DG (translucent film @1.7m)'),
]

# --------------------------------------------------------------------------------------
# JOINERY / FIXTURES (finished positions, plan-page mm).  h = top height mm (null = not stated)
# access = side the user stands/opens from, with clearance applied by the app
# --------------------------------------------------------------------------------------
def jn(fl, id, name, kind, rect, h=None, access=None, z0=0, src='plan vector', note=None):
    return dict(id=id, floor=fl, name=name, kind=kind, rect=rect, h=h, z0=z0, access=access, src=src, note=note)
J = {'GF': [], 'FF': []}
J['GF'] += [
    jn('GF', 'g_k_back', 'Kitchen rear bench', 'bench', [10019, 11314, 15448, 11964], 900, 'S', note='Cooktop, rangehood above; overhead cupboards not modelled'),
    jn('GF', 'g_k_pbench', "B'pty rear bench", 'bench', [8238, 11314, 9905, 11964], 900, 'S'),
    jn('GF', 'g_k_east', 'Kitchen sink bench (east)', 'bench', [14799, 11964, 15448, 14312], 900, 'W'),
    jn('GF', 'g_k_island', 'Island (1,400 deep, VO 1)', 'island', [11171, 13217, 13647, 14617], 900, None,
       note='1,400 deep per plan and VO 1 #38-40; VO adds 40 mm dropped end panels both ends (not drawn)'),
    jn('GF', 'g_k_fridge', 'Fridge cavity', 'fixture', [9116, 13402, 9918, 14566], None, 'S', note='Refrigerator space 890 x 1,140'),
    jn('GF', 'g_k_shelf', "B'pty shelving (450 deep)", 'shelf', [8238, 13593, 9014, 14044], None, 'E', z0=500, note='Bottom shelf raised to 500 mm AFL by VO 1 #29'),
    jn('GF', 'g_k_recess', 'Recess bench (450 deep)', 'bench', [8238, 14153, 9014, 14604], 900, 'E', note='Cupboards + benchtop per VO 1 #24-28'),
    jn('GF', 'g_l_bench', 'Laundry bench / tub / WM', 'bench', [4617, 16615, 6475, 17214], 900, 'N'),
    jn('GF', 'g_pdr_vanity', 'PDR vanity', 'vanity', [6049, 19167, 7010, 19683], None, 'N'),
    jn('GF', 'g_pdr_shower', 'PDR shower', 'fixture', [7888, 18785, 8785, 19683], None, None),
    jn('GF', 'g_pdr_wc', 'PDR toilet', 'fixture', [8150, 18040, 8798, 18420], None, None, src='read off drawing'),
    jn('GF', 'g_wir_shelf', 'Guest WIR shelving (south wall)', 'robe', [4617, 19237, 5934, 19683], None, 'N', src='plan vector',
       note='VO 1 #6 swaps elevation D shelving for shelf + hanging rail'),
    jn('GF', 'g_shaft1', 'Duct / riser box', 'fixture', [8397, 16227, 8798, 16844], None, None, src='plan vector'),
    jn('GF', 'g_shaft2', 'Duct / riser box', 'fixture', [8397, 16934, 8798, 17557], None, None, src='plan vector'),
    jn('GF', 'g_linen_cup', 'Linen shelving', 'robe', [7850, 16234, 8295, 17544], None, 'W', src='plan vector'),
]
J['FF'] += [
    jn('FF', 'f_wir_w', 'WIR shelving (west wall)', 'robe', [4222, 11365, 4693, 13815], None, 'E', src='read off drawing'),
    jn('FF', 'f_wir_shaft', 'Riser box', 'fixture', [4222, 13815, 4693, 14401], None, None),
    jn('FF', 'f_ens_shower', 'Ensuite shower recess', 'fixture', [4254, 15769, 5743, 16819], None, None),
    jn('FF', 'f_ens_vanity', 'Ensuite vanity', 'vanity', [4579, 18505, 6653, 19027], None, 'N'),
    jn('FF', 'f_ens_bath', 'Ensuite bath (1,675)', 'fixture', [6984, 16876, 7881, 19027], None, None),
    jn('FF', 'f_ens_wc', 'Ensuite toilet', 'fixture', [7238, 16095, 7894, 16452], None, None, src='read off drawing'),
    jn('FF', 'f_bath_bath', 'Bath', 'fixture', [12081, 11448, 13761, 12205], None, None),
    jn('FF', 'f_bath_shower', 'Bath shower', 'fixture', [13863, 11378, 14709, 12275], None, None),
    jn('FF', 'f_bath_vanity', 'Bath vanity', 'vanity', [11979, 12390, 12501, 13357], None, 'E'),
    jn('FF', 'f_wc_toilet', 'WC toilet', 'fixture', [11979, 13733, 12613, 14108], None, None, src='read off drawing'),
    jn('FF', 'f_robe_b2', 'Bed 2 robe (510 deep, sliding)', 'robe', [10319, 16011, 10834, 19040], 2000, 'E', src='plan; door 2,340x2,000'),
    jn('FF', 'f_robe_b4', 'Bed 4 robe (sliding)', 'robe', [16523, 14821, 18871, 15317], 2160, 'N', src='plan; door 2,340x2,160'),
    jn('FF', 'f_robe_b3', 'Bed 3 robe (sliding)', 'robe', [16523, 15406, 18871, 15909], 2160, 'S', src='plan; door 2,340x2,160'),
    jn('FF', 'f_linen', 'Linen cupboard', 'robe', [16071, 14821, 16421, 15915], None, 'W'),
]

# Stairs: rectangle + step count + run direction (plan mm)
STAIRS = {
    'GF': [dict(id='g_stair', rect=[8887, 16016, 11195, 18976], risers=17, note='U-shaped, 17 risers of about 180 mm (treads 1-8 east flight north to south, 9 at the turn, 10-16 west flight returning north)')],
    'FF': [dict(id='f_stair', rect=[7983, 15915, 10229, 19040], risers=17, note='Void/stair opening; 17 treads shown, DN to ground')],
}

LEVELS = {'GF': dict(name='Ground floor', z=0, ceiling=2740, ceilingSrc='Plate height 2,740 (elevations A/C)'),
          'FF': dict(name='First floor', z=3059, ceiling=2590, ceilingSrc='Plate height 2,590 above FF 3,059 (elevations A/C)')}


# --------------------------------------------------------------------------------------
# CALIBRATION: printed dimension (read from plan text) vs distance measured from the PDF vectors
# --------------------------------------------------------------------------------------
def span(a, b): return abs(b - a)
CAL = [
  # (floor, what, printed, measured, how)
  ('GF', 'Overall width, porch to outdoor living (scale source)', 21575, 21575, 'dimension ticks 221.10 -> 627.96 pt = 406.86 pt'),
  ('GF', 'Chain: porch', 1905, 1906, 'ticks'),
  ('GF', 'Chain: garage (outer)', 6470, 6472, 'ticks'),
  ('GF', 'Chain: dining/living bay', 7800, 7799, 'ticks'),
  ('GF', 'Chain: outdoor living', 5400, 5400, 'ticks'),
  ('GF', 'Garage clear width', 6000, span(2138, 8136), 'wall-face lines'),
  ('GF', 'Garage clear depth', 5510, span(9144, 14655), 'wall-face lines'),
  ('GF', 'Guest bed width', 3690, span(824, 4515), 'wall-face lines'),
  ('GF', 'Guest bed depth', 3230, span(16467, 19697), 'wall-face lines'),
  ('GF', 'Guest WIR width', 1340, span(4604, 5947), 'wall-face lines'),
  ('GF', "Laundry width", 1880, span(4604, 6488), 'wall-face lines'),
  ('GF', 'Powder room width (stud)', 2760, span(6036, 8798), 'wall-face lines'),
  ('GF', 'Powder room width (finished plaster, p9)', 2740, span(6036, 8798) - 2 * PLASTER, 'stud less 2 x 10 mm plaster'),
  ('GF', 'Kitchen rear bench', 5430, span(10019, 15448), 'joinery lines'),
  ("GF", "B'pty rear bench", 1670, span(8238, 9905), 'joinery lines'),
  ('GF', 'Island depth (VO 1)', 1400, span(13217, 14617), 'joinery lines'),
  ('FF', 'Overall stud frame', 19130, span(-169, 18960), 'wall-face lines'),
  ('FF', 'Stud frame, retreat to bed 4', 17820, span(1142, 18960), 'wall-face lines'),
  ('FF', 'Retreat (W) width', 2900, span(1231, 4133), 'wall-face lines'),
  ('FF', 'Retreat (E) width', 4560, span(7321, 11884), 'wall-face lines'),
  ('FF', 'Bed 1 width (to ensuite wall)', 4230, span(-80, 4152), 'wall-face lines'),
  ('FF', 'Bed 2 width', 3930, span(10923, 14849), 'wall-face lines'),
  ('FF', 'Bed 3 width', 3930, span(14939, 18871), 'wall-face lines'),
  ('FF', 'Bed 4 width', 4060, span(14811, 18871), 'wall-face lines'),
  ('FF', 'Bath width', 2750, span(11973, 14722), 'wall-face lines'),
  ('FF', 'WC width', 1640, span(11973, 13613), 'wall-face lines'),
  ('FF', 'Ensuite width', 3650, span(4241, 7894), 'wall-face lines'),
  ('FF', 'WIR (west) width', 1420, span(4222, 5641), 'wall-face lines'),
  ('FF', 'Stair width', 2250, span(7983, 10229), 'wall-face lines'),
]
UNCERTAIN = [
 ('Plasterboard allowance', 'Floor plans are dimensioned to STUD; internals sheets to FINISHED PLASTER. Powder room: 2,762 stud vs 2,740 finished (about 11 mm a face). I have used 10 mm per face on every room (editable in settings). Confirm.'),
 ('Ceiling heights', 'Used plate heights: ground 2,740, first 2,590 (FF floor level 3,059). Bulkhead undersides (2,460 ground / 2,310 first) are noted on the plans but their extents are not mapped. Confirm the finished ceiling height with the builder.'),
 ('Window sills', 'Plans give window size as height x width and elevations give head heights, not sills. Sill = head height less window height (ground head 2,411 front and west, 2,260 rear; first floor head 2,300). The kitchen and pantry windows are the exception: elevation D shows them as tiled reveals in the splashback band, so I used sill 910 (benchtop) and head 1,650. The kitchen east and dining south windows use an assumed head. Confirm sills for any window behind furniture.'),
 ('Joinery heights', 'Read from the elevations (pp 8-11): benchtops 910 (vanities 865), kitchen overheads 1,614-2,434 and laundry overheads 1,610-2,450, shelving 1,750, WIR shelving 2,000, robes 2,000 / 2,160, bath hob 500, shower screens 2,000. NOT on the plans, so assumed: toilets 800, risers and ducts floor to ceiling, internal doors 2,040. Not modelled: bulkheads (underside 2,450 ground, 2,310 first), the fridge space (shown as a floor mark) and the cupboards above it, skirtings, door handles.'),
 ('Open-plan splits', 'Dining | Living is split at the steel beam line (x=15,500). Entry | Passage, Retreat (E) | Passage and Retreat (W) | Bed 1 are open on the plans; my split lines are drafting choices, not walls.'),
 ('Guest bed and ensuite openings', 'The guest bed (1,185 wide, x 3,320-4,515) and the ensuite (1,203 wide, from Bed 1) are drawn as open doorways with a dashed bulkhead over (underside 2,460 and 2,310). No door leaf is drawn, so I have modelled them as open. Confirm no doors are intended; the ensuite shower has a hinged screen whose swing I have not modelled.'),
 ('Door hinge sides read by eye', 'Entry, garage/house, Bed 1, Bed 2, Bed 3, Bed 4, Bath and WC doors come from drawn arcs. Laundry doubles, powder room, ground linen, WIL and ensuite WC doors were read off the drawing; confirm hinge side and swing.'),
 ('VO 1 marked-up plans', 'The VO refers to "marked up plans" that are not in the PDF. Applied: island 1,400 deep, B\'pty shelf bottom raised to 500 mm, recess cupboards. Not applied (no footprint change or no drawing): Guest WIR elevation D shelf and rail, drawer relocation island B -> kitchen C, pot drawers.'),
 ('Electrical positions', 'Symbols were read from the raster image and registered to the plan (94% line match). Positions are +/-200 mm. GPO type and tag numbers were not read. Mounting heights: the tags show 300 on most double power points, 1,100 in the kitchen and 1,500 on a few, and there is no height for switches, so the cover warning assumes 300 and 1,200 (editable in Settings). 54 GPO-type, 37 switch and 66 light symbols found against the BOM (about 53 GPO-type, 35 switches, 67 lights).'),
 ('3D stairs and beds', 'The stair is drawn as 17 risers of about 180 mm: east flight (treads 1-8) rising north to south, the turn at the south end (9), west flight returning north (10-16). The split between flights, tread depth (240) and landing are read off the plan to about 100 mm and are display only; fit checks use the stair rectangle. Beds are drawn with a 1,000 mm headboard (generic, editable only by changing the item).'),
 ('Stairs', 'Modelled as a rectangle with riser count (16 ground, 17 first). Under-stair store on the ground floor shown as part of the stair block; access not confirmed.'),
 ('Outdoor spaces', 'Porch and outdoor living extents are approximate (open on the plans). Outdoor living east edge taken at x=21,450 (posts at about 21,500).'),
 ('Kitchen overheads, rangehood, bulkheads', 'Not modelled. Overhead cupboards sit over the benches; the island has no overhead.'),
 ('Bluebeam markups', 'Red measurement markups on the ground floor page were ignored. The 7,247.47 mm one is set to 1:200 and spans the 5,450 kitchen (it reads 5,447 mm at the plan scale).'),
]


# --------------------------------------------------------------------------------------
# HEIGHTS (mm) read from the elevations, pp 8-11. top = height of the top above the floor; z0 = underside.
# 'src' says where it came from; 'assumed' items are NOT on the plans and are listed under "To confirm".
# --------------------------------------------------------------------------------------
HEIGHTS = {
 'g_k_back': (910, 0, 'Elev D kitchen: benchtop 910'), 'g_k_pbench': (910, 0, "Elev D b'pty: benchtop 910"),
 'g_k_east': (910, 0, 'Elev C kitchen: benchtop 910'), 'g_k_island': (910, 0, 'Elev B kitchen: benchtop 910'),
 'g_k_fridge': (None, 0, 'Elev A: ref space, height not dimensioned'),
 'g_k_shelf': (2250, 500, "Elev B b'pty: 1,750 of shelving; VO 1 #29 raises the bottom shelf to 500 clear"),
 'g_k_recess': (910, 0, 'VO 1 #24-28: base cupboards with benchtop in place of shelving'),
 'g_l_bench': (910, 0, 'Elev B laundry: benchtop 910'),
 'g_pdr_vanity': (865, 0, 'Internals 2: benchtop 865'), 'g_pdr_shower': (2000, 0, 'Internals 2: screen and door 2,000'),
 'g_pdr_wc': (800, 0, 'ASSUMED: toilet cistern height is not dimensioned'),
 'g_wir_shelf': (1750, 0, 'Internals 2: shelves 1,750 (VO 1 #6 swaps elev D for shelf + rail)'),
 'g_shaft1': ('CEIL', 0, 'Duct / riser: floor to ceiling assumed'), 'g_shaft2': ('CEIL', 0, 'Duct / riser: floor to ceiling assumed'),
 'g_linen_cup': (1750, 0, 'Internals 2: linen shelves 1,750'),
 'f_wir_w': (2000, 0, 'Internals 4: WIR shelf 2,000, rail 1,900'), 'f_wir_shaft': ('CEIL', 0, 'Riser: floor to ceiling assumed'),
 'f_ens_shower': (2000, 0, 'Internals 4: screen 2,000 (read as typical)'),
 'f_ens_vanity': (865, 0, 'Internals: wall-hung vanity, benchtop 865 (same as bath)'),
 'f_ens_bath': (500, 0, 'Internals 3: bath hob 500'), 'f_ens_wc': (800, 0, 'ASSUMED: toilet cistern height is not dimensioned'),
 'f_bath_bath': (500, 0, 'Internals 3: bath hob 500'), 'f_bath_shower': (2000, 0, 'Internals 3: screen and door 2,000'),
 'f_bath_vanity': (865, 0, 'Internals 3: benchtop 865'), 'f_wc_toilet': (800, 0, 'ASSUMED: toilet cistern height is not dimensioned'),
 'f_robe_b2': (2000, 0, 'Plan: sliding door 2,340 x 2,000'), 'f_robe_b4': (2160, 0, 'Plan: sliding door 2,340 x 2,160'),
 'f_robe_b3': (2160, 0, 'Plan: sliding door 2,340 x 2,160'), 'f_linen': (1750, 0, 'Internals 4: linen shelves 1,750'),
}
# Overhead cupboards: rect (plan-page mm), underside z0 and top. Depths from the elevations (kitchen 400, laundry 320).
OVERHEADS = {'GF': [
 ('g_oh_k', 'Kitchen overheads', [10019, 11314, 15448, 11714], 1614, 2434, 'Elev D kitchen: OHC 820 high over 704 tiles on a 910 bench; 400 deep'),
 ('g_oh_p', "B'pty overheads", [8238, 11314, 9905, 11714], 1614, 2434, 'Elev D b\'pty: same as kitchen'),
 ('g_oh_l', 'Laundry overheads', [4617, 16894, 6475, 17214], 1610, 2450, 'Elev B laundry: OHC 840 high over 700 tiles on a 910 bench; 320 deep')], 'FF': []}
DOOR_H = 2040       # standard internal door height: NOT dimensioned on the plans (assumed)
RISERS = 17         # 16 treads numbered on the ground floor plan + the first floor edge

# ---------------------------------------------------------------------------------------
def build():
    out = dict(meta=dict(doorH=DOOR_H, risers=RISERS, job='503180', site='Lot 1 (#8) Powell Street, Reservoir VIC 3073', plan='Boutique Homes Airlie 30',
                         clients='L. Payne & A. Fung', units='mm', plaster=PLASTER,
                         source=['503180 - Contract Plans.pdf (pp 4,5,8-11)', '503180 - ELECTRICAL PLANS.pdf (pp 1,2)',
                                 '503180 - Post Contract VO 1.pdf (29/10/2026)'],
                         scale_mm_per_pt=53.03),
               levels=LEVELS, floors={})
    out['calibration'] = [dict(floor=f, what=w, printed=p, measured=round(m), delta=round(m - p), flag=abs(m - p) > 20, how=h) for f, w, p, m, h in CAL]
    out['uncertain'] = [dict(topic=t, detail=d) for t, d in UNCERTAIN]
    for fl in ('GF', 'FF'):
        cv, cb = CONV[fl]
        rooms = []
        for r in R[fl]:
            geoms = [box(*cb(*rc)) for rc in r['rects']]
            u = unary_union(geoms)
            clear = u.buffer(-PLASTER, join_style=2)
            ring = poly_ring(clear if isinstance(clear, Polygon) else max(clear.geoms, key=lambda g: g.area))
            minx, miny, maxx, maxy = clear.bounds
            su = u if isinstance(u, Polygon) else max(u.geoms, key=lambda g: g.area)
            rooms.append(dict(id=r['id'], name=r['name'], kind=r['kind'], outdoor=r['outdoor'], poly=ring, stud_poly=poly_ring(su),
                              bbox=[round(minx), round(miny), round(maxx), round(maxy)],
                              stud_bbox=[round(v) for v in u.bounds], area_m2=round(clear.area / 1e6, 2),
                              clear_w=round(maxx - minx), clear_d=round(maxy - miny), note=r['note']))
        # walls
        L = lines(4 if fl == 'GF' else 5)
        L = [l for l in L if -2000 < (l[1] if l[0] == 'V' else l[2]) < 23000 and -1000 < (l[2] if l[0] == 'V' else l[1]) < 12500]
        pw = pair_walls(L)
        ex = [box(*cb(*e)) for e in EXTRA[fl]]
        # drop pair-wall pieces that fall inside a room clear polygon (e.g. jamb details in open plan)
        wall_u = unary_union(pw + ex)
        wall_u = wall_u.buffer(PLASTER, join_style=2)
        room_u = unary_union([Polygon(r['poly']) for r in rooms if not r['outdoor']])
        wall_u = wall_u.difference(room_u.buffer(-1))
        walls = []
        for g in (wall_u.geoms if hasattr(wall_u, 'geoms') else [wall_u]):
            if g.area < 3000: continue
            walls.append(dict(ext=poly_ring(g), holes=[[[round(x), round(y)] for x, y in h.coords[:-1]] for h in g.interiors]))
        # openings
        def conv_pt(p): return None if p is None else [round(cv(*p)[0]), round(cv(*p)[1])]
        doors = [dict(id=d['id'], kind=d['kind'], hinge=conv_pt(d['hinge']), closed=conv_pt(d['closed']), open=conv_pt(d['open']),
                      w=d['w'], conf=d['conf'], label=d['label'], note=d['note']) for d in D[fl]]
        wins = []
        for w in W[fl]:
            if w['wall'] == 'H':
                a = cv(w['a'], w['c']); b = cv(w['b'], w['c'])
                wins.append({**w, 'x0': round(a[0]), 'x1': round(b[0]), 'y0': round(a[1]), 'y1': round(a[1])})
            else:
                a = cv(w['c'], w['a']); b = cv(w['c'], w['b'])
                wins.append({**w, 'x0': round(a[0]), 'x1': round(a[0]), 'y0': round(a[1]), 'y1': round(b[1])})
        for w in wins:
            for k in ('a', 'b', 'c'): w.pop(k, None)
        jn_out = []
        for j in J[fl]:
            r = cb(*j['rect']); hh = HEIGHTS.get(j['id'])
            top, z0, hs = (hh if hh else (j['h'], j.get('z0') or 0, j.get('src')))
            if top == 'CEIL': top = LEVELS[fl]['ceiling']
            jn_out.append({**{k: v for k, v in j.items() if k not in ('rect', 'h', 'z0')}, 'rect': [round(v) for v in r], 'h': top, 'z0': z0, 'hsrc': hs, 'assumed': bool(hs and hs.startswith('ASSUMED'))})
        st = [dict(id=s['id'], rect=[round(v) for v in cb(*s['rect'])], risers=s['risers'], note=s['note']) for s in STAIRS[fl]]
        # snap faces: every room boundary edge, except open-plan seams (another room just beyond) and
        # outdoor-room edges that have no wall/window behind them
        from shapely.geometry import LineString
        rpolys = [(r, Polygon(r['poly'])) for r in rooms]
        walls_b = unary_union([Polygon(w['ext'], w['holes']) for w in walls]).buffer(14)
        wsegs = [LineString([(w['x0'], w['y0']), (w['x1'], w['y1'])]) for w in wins]
        faces = []
        for r, pg in rpolys:
            pts = list(pg.exterior.coords)
            for a, b in zip(pts, pts[1:]):
                dx, dy = b[0] - a[0], b[1] - a[1]
                if math.hypot(dx, dy) < 20: continue
                mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
                vert = abs(dx) < 1
                if not vert and abs(dy) >= 1: continue
                n = (1, 0) if vert else (0, 1)
                free_pos = pg.contains(Point(mx + n[0] * 4, my + n[1] * 4))      # is the +normal side the room interior?
                out_n = (-n[0], -n[1]) if free_pos else n                          # direction pointing out of the room
                probe = Point(mx + out_n[0] * 25, my + out_n[1] * 25)
                if any(o is not r and p2.contains(probe) for o, p2 in rpolys): continue
                solid_pt = Point(mx + out_n[0] * 4, my + out_n[1] * 4)
                if r['outdoor'] and not (walls_b.contains(solid_pt) or any(s_.distance(solid_pt) < 200 for s_ in wsegs)): continue
                sgn = 1 if (out_n[0] > 0 or out_n[1] > 0) else -1                 # solid on east/south => +1
                faces.append(dict(o='v' if vert else 'h', c=round(a[0] if vert else a[1]),
                                  a=round(min(a[1], b[1]) if vert else min(a[0], b[0])), b=round(max(a[1], b[1]) if vert else max(a[0], b[0])), s=sgn))
        # axis-aligned decomposition of the wall polygons, so openings can be cut out in 3D
        xs = sorted({round(p[0], 1) for w in walls for r_ in [w['ext']] + w['holes'] for p in r_})
        ys = sorted({round(p[1], 1) for w in walls for r_ in [w['ext']] + w['holes'] for p in r_})
        wpoly = unary_union([Polygon(w['ext'], w['holes']) for w in walls])
        cells = {}
        for i in range(len(xs) - 1):
            for j_ in range(len(ys) - 1):
                if xs[i + 1] - xs[i] < 1 or ys[j_ + 1] - ys[j_] < 1: continue
                if wpoly.contains(Point((xs[i] + xs[i + 1]) / 2, (ys[j_] + ys[j_ + 1]) / 2)): cells[(i, j_)] = 1
        rects, used = [], set()
        for (i, j_) in sorted(cells, key=lambda t: (t[1], t[0])):       # merge along x, then stack identical spans along y
            if (i, j_) in used: continue
            i2 = i
            while (i2 + 1, j_) in cells and (i2 + 1, j_) not in used: i2 += 1
            j2 = j_
            while all((k, j2 + 1) in cells and (k, j2 + 1) not in used for k in range(i, i2 + 1)): j2 += 1
            for k in range(i, i2 + 1):
                for l_ in range(j_, j2 + 1): used.add((k, l_))
            rects.append([round(xs[i]), round(ys[j_]), round(xs[i2 + 1]), round(ys[j2 + 1])])
        rects = [r_ for r_ in rects if (r_[2] - r_[0]) * (r_[3] - r_[1]) > 2500 and min(r_[2] - r_[0], r_[3] - r_[1]) >= 30]   # drop slivers left by 5-10 mm line misalignments
        oh = []
        for (oid, onm, orc, z0_, zt_, osrc) in OVERHEADS[fl]:
            b_ = cb(*orc); oh.append(dict(id=oid, name=onm, rect=[round(v) for v in b_], z0=z0_, h=zt_, hsrc=osrc))
        out['floors'][fl] = dict(rooms=rooms, walls=walls, wallRects=rects, doors=doors, windows=wins, joinery=jn_out, overheads=oh, stairs=st, faces=faces, elec=[])
    return out

if __name__ == '__main__':
    data = build()
    json.dump(data, open('house_data.json', 'w'), separators=(',', ':'))
    for fl in ('GF', 'FF'):
        f = data['floors'][fl]
        print(fl, 'rooms', len(f['rooms']), 'walls', len(f['walls']), 'doors', len(f['doors']), 'windows', len(f['windows']), 'joinery', len(f['joinery']))
