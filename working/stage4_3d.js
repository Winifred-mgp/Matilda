/* =====================================================================
   STAGE 4: 3D VIEW  (Three.js, inlined). Plan x = east, plan y = south, up = height. 1 unit = 1 m.
   ===================================================================== */
const V3 = {on:false, mode:"orbit", ready:false, loop:0, err:null, cache:new Map(), keys:new Set(), fade:new Map(), frame:0, hover:null,
  o:{ceiling:false, cutaway:false, labels:false, collide:true},
  az:.5, el:.9, dist:30, tx:10, ty:0, tz:6,
  wx:0, wy:0, yaw:0, pitch:0, locked:false, dragLook:null, furn:null, furnDirty:true};
const EYE = 1650, WALK_R = 170, PLASTER_T = 109;
const m3 = v => v/1000;
const lvlOf = () => H.levels[S.floor].z, plateOf = () => H.levels[S.floor].ceiling;
const FLOORCOL = {bedroom:"#d8cfc3", living:"#d9ccb6", dining:"#d9ccb6", kitchen:"#d9ccb6", circulation:"#d9ccb6", store:"#d6cdbf", robe:"#d8cfc3", wet:"#c6d2d8", garage:"#b9b9b6", outdoor:"#c4c7c1", stairs:"#d9ccb6"};
let T3 = null, R3 = null, SC3 = null, CAM3 = null;

function init3D(){
  if (V3.ready) return true;
  if (typeof THREE === "undefined"){ V3.err = "3D engine missing"; msg("The 3D engine did not load."); return false; }
  T3 = THREE;
  try { R3 = new T3.WebGLRenderer({canvas:$("#cv3d"), antialias:true, preserveDrawingBuffer:true}); }
  catch (e){ V3.err = e.message; msg("This browser could not start WebGL, so the 3D view is unavailable."); return false; }
  T3.ColorManagement.legacyMode = false; R3.outputEncoding = T3.sRGBEncoding;
  R3.shadowMap.enabled = true; R3.shadowMap.type = T3.PCFSoftShadowMap; R3.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  SC3 = new T3.Scene(); SC3.background = new T3.Color("#e8ebee");
  CAM3 = new T3.PerspectiveCamera(42, 1.6, .05, 300); CAM3.rotation.order = "YXZ";
  V3.hemi = new T3.HemisphereLight(0xffffff, 0xcdc6bb, .62); SC3.add(V3.hemi);
  V3.amb = new T3.AmbientLight(0xffffff, .16); SC3.add(V3.amb);
  V3.sun = new T3.DirectionalLight(0xfff1de, .62); V3.sun.castShadow = true; V3.sun.shadow.mapSize.set(2048, 2048);
  const sc = V3.sun.shadow.camera; sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 90; V3.sun.shadow.bias = -.0006; V3.sun.shadow.normalBias = .02;
  SC3.add(V3.sun); SC3.add(V3.sun.target);
  V3.lamp = new T3.PointLight(0xfff4e6, .32, 7, 1.6); V3.lamp.visible = false; SC3.add(V3.lamp);
  V3.static = new T3.Group(); V3.items = new T3.Group(); V3.rings = new T3.Group(); SC3.add(V3.static, V3.items, V3.rings);
  V3.mat = {}; V3.ready = true; bind3D(); return true;
}
function mat3(col, o){
  const k = col + JSON.stringify(o || {}); if (V3.mat[k]) return V3.mat[k];
  return V3.mat[k] = new T3.MeshStandardMaterial(Object.assign({color:col, roughness:.88, metalness:0}, o || {}));
}
function disposeObj(o){ o.traverse(n => { if (n.geometry) n.geometry.dispose(); if (n.userData && n.userData.ownMat){ [].concat(n.material).forEach(m => m.dispose()); } }); }
function clearGroup(g){ while (g.children.length){ const c = g.children[0]; g.remove(c); disposeObj(c); } }
// box in world (plan mm, z above level mm)
function wbox(parent, x0, y0, x1, y1, z0, z1, m, o){
  o = o || {}; if (x1 - x0 < .5 || y1 - y0 < .5 || z1 - z0 < .5) return null;
  const g = new T3.BoxGeometry(m3(x1 - x0), m3(z1 - z0), m3(y1 - y0)), me = new T3.Mesh(g, m);
  me.position.set(m3((x0 + x1)/2), m3(lvlOf() + (z0 + z1)/2), m3((y0 + y1)/2)); me.castShadow = o.cast !== false; me.receiveShadow = o.recv !== false; parent.add(me); return me;
}
/* ---------- static scene: floors, ceilings, walls with openings, doors, joinery, stairs ---------- */
function buildStatic(){
  V3.fade.forEach(v => v.mat.dispose()); clearGroup(V3.static); V3.fade.clear();
  const f = H.floors[S.floor], lv = lvlOf(), top = plateOf(), g = V3.static, doorH = H.meta.doorH;
  const grpFloor = new T3.Group(), grpCeil = new T3.Group(), grpWall = new T3.Group(), grpJ = new T3.Group();
  g.add(grpFloor, grpCeil, grpWall, grpJ); V3.ceilGroup = grpCeil;
  // floors and ceilings
  f.rooms.forEach(r => {
    const pts = r.poly.map(p => new T3.Vector2(m3(p[0]), -m3(p[1]))), sh = new T3.Shape(pts);
    if (!(S.floor === "FF" && r.kind === "stairs")){
      const gm = new T3.ShapeGeometry(sh); gm.rotateX(-Math.PI/2); const me = new T3.Mesh(gm, mat3(FLOORCOL[r.kind] || "#d9d9d5"));
      me.position.y = m3(lv) + (r.outdoor ? -.01 : 0); me.receiveShadow = true; me.userData.floor = true; grpFloor.add(me);
    }
    if (!r.outdoor && !(S.floor === "GF" && r.kind === "stairs")){
      const gm = new T3.ShapeGeometry(sh); gm.rotateX(-Math.PI/2); const me = new T3.Mesh(gm, mat3("#fbfbf9", {side:T3.DoubleSide}));
      me.position.y = m3(lv + top); grpCeil.add(me);
    }
  });
  if (S.floor === "GF"){ const gm = new T3.PlaneGeometry(90, 90); gm.rotateX(-Math.PI/2); const me = new T3.Mesh(gm, mat3("#dfe3dc")); me.position.set(11, -.03, 7); me.receiveShadow = true; g.add(me); }
  else { const st = f.stairs[0].rect, gm = new T3.PlaneGeometry(m3(st[2] - st[0]) + .4, m3(st[3] - st[1]) + .4); gm.rotateX(-Math.PI/2); const me = new T3.Mesh(gm, mat3("#d0d0cc")); me.position.set(m3((st[0] + st[2])/2), 0, m3((st[1] + st[3])/2)); me.receiveShadow = true; g.add(me); }
  // ---- walls
  const WH = V3.o.cutaway ? Math.min(1200, top) : top;
  const indoor = f.rooms.filter(r => !r.outdoor).map(r => r.poly);
  const inAny = (x, y) => indoor.some(p => inPoly(x, y, p));
  const rects = f.wallRects.map(r => { const horiz = (r[2] - r[0]) >= (r[3] - r[1]), cx = (r[0] + r[2])/2, cy = (r[1] + r[3])/2; let ext = null;
    if (horiz){ const a = inAny(cx, r[1] - 70), b = inAny(cx, r[3] + 70); if (a !== b) ext = {nx:0, nz:a ? 1 : -1, c:(r[1] + r[3])/2}; }
    else { const a = inAny(r[0] - 70, cy), b = inAny(r[2] + 70, cy); if (a !== b) ext = {nx:a ? 1 : -1, nz:0, c:(r[0] + r[2])/2}; }
    return {r, horiz, ext, cuts:[]}; });
  const bandNear = (horiz, c, a, b) => {
    let best = null;
    rects.forEach(R => { if (R.horiz !== horiz) return; const lo = horiz ? R.r[1] : R.r[0], hi = horiz ? R.r[3] : R.r[2], ra = horiz ? R.r[0] : R.r[1], rb = horiz ? R.r[2] : R.r[3];
      if (c < lo - 150 || c > hi + 150) return; const gap = Math.max(a - rb, ra - b, 0); if (gap > 260) return; if (!best || gap < best.gap) best = {gap, lo, hi}; });
    if (best) return [best.lo, best.hi];
    let fb = null; (f.faces || []).forEach(e => { if ((e.o === "h") !== horiz || Math.abs(e.c - c) > 260 || Math.min(e.b, b) - Math.max(e.a, a) < 100) return; if (!fb || Math.abs(e.c - c) < Math.abs(fb.c - c)) fb = e; });
    if (fb) return fb.s === 1 ? [fb.c, fb.c + PLASTER_T] : [fb.c - PLASTER_T, fb.c];
    return [c - 55, c + 55];
  };
  const cutout = (horiz, c, a, b, z0, z1, kind, label) => {
    let hit = 0;
    rects.forEach(R => { if (R.horiz !== horiz) return; const lo = horiz ? R.r[1] : R.r[0], hi = horiz ? R.r[3] : R.r[2], ra = horiz ? R.r[0] : R.r[1], rb = horiz ? R.r[2] : R.r[3];
      if (c < lo - 130 || c > hi + 130 || Math.min(b, rb) - Math.max(a, ra) < 50) return; R.cuts.push({a:Math.max(a, ra), b:Math.min(b, rb), z0, z1}); hit++; });
    const band = bandNear(horiz, c, a, b);
    const fill = (a1, b1) => { // the wall data has a gap here: add the head and sill with the neighbouring wall thickness
      const m = mat3("#f1efea"), sb = (horiz ? [a1, band[0], b1, band[1]] : [band[0], a1, band[1], b1]);
      if (z0 > 0) wbox(grpWall, ...sb, 0, Math.min(z0, WH), m); if (z1 < WH) wbox(grpWall, ...sb, z1, WH, m); };
    if (!hit) fill(a, b);
    else { // parts of the opening not covered by a wall rect (data gaps) still need head and sill
      const cov = []; rects.forEach(R => { if (R.horiz !== horiz) return; const lo = horiz ? R.r[1] : R.r[0], hi = horiz ? R.r[3] : R.r[2]; if (c < lo - 130 || c > hi + 130) return; const ra = horiz ? R.r[0] : R.r[1], rb = horiz ? R.r[2] : R.r[3]; if (Math.min(b, rb) - Math.max(a, ra) > 0) cov.push([Math.max(a, ra), Math.min(b, rb)]); });
      cov.sort((p, q) => p[0] - q[0]); let cur = a; cov.forEach(p => { if (p[0] - cur > 40) fill(cur, p[0]); cur = Math.max(cur, p[1]); }); if (b - cur > 40) fill(cur, b);
    }
    return band;
  };
  // windows and glazed doors
  f.windows.forEach(w => {
    const horiz = w.y0 === w.y1, a = horiz ? Math.min(w.x0, w.x1) : Math.min(w.y0, w.y1), b = horiz ? Math.max(w.x0, w.x1) : Math.max(w.y0, w.y1), c = horiz ? w.y0 : w.x0;
    const sill = w.sill != null ? Math.max(0, w.sill) : 0, head = w.head != null ? w.head : Math.min(top, 2100);
    const band = cutout(horiz, c, a, b, sill, head, w.kind);
    const mid = (band[0] + band[1])/2, glass = w.kind === "garage" ? mat3("#c9ccd0", {roughness:.6}) : mat3("#9ed0ee", {transparent:true, opacity:.28, roughness:.1, depthWrite:false});
    const zz0 = Math.min(sill, WH), zz1 = Math.min(head, WH);
    wbox(grpWall, ...(horiz ? [a, mid - 18, b, mid + 18] : [mid - 18, a, mid + 18, b]), zz0, zz1, glass, {cast:w.kind === "garage", recv:false});
    if (w.kind !== "garage") { const fm = mat3("#e6e4de"); const th = 40, fr = 45;                       // frame
      const A = horiz ? [[a, mid - th/2, a + fr, mid + th/2], [b - fr, mid - th/2, b, mid + th/2]] : [[mid - th/2, a, mid + th/2, a + fr], [mid - th/2, b - fr, mid + th/2, b]];
      A.forEach(q => wbox(grpWall, q[0], q[1], q[2], q[3], zz0, zz1, fm, {cast:false})); }
  });
  // doors: cut the doorway, add head, open leaf
  f.doors.forEach(d => {
    const dx = Math.abs(d.closed[0] - d.hinge[0]), dy = Math.abs(d.closed[1] - d.hinge[1]), horiz = dx >= dy;
    const mx = (d.hinge[0] + d.closed[0])/2, my = (d.hinge[1] + d.closed[1])/2, c = horiz ? my : mx, w2 = d.w/2;
    let a = (horiz ? mx : my) - w2, b = (horiz ? mx : my) + w2;
    // snap to the wall gap if there is one
    let L = -1e9, Rr = 1e9; rects.forEach(R => { if (R.horiz !== horiz) return; const lo = horiz ? R.r[1] : R.r[0], hi = horiz ? R.r[3] : R.r[2]; if (c < lo - 80 || c > hi + 80) return; const ra = horiz ? R.r[0] : R.r[1], rb = horiz ? R.r[2] : R.r[3], m = (a + b)/2; if (rb <= m + 5 && rb > L) L = rb; if (ra >= m - 5 && ra < Rr) Rr = ra; });
    if (Rr - L >= d.w - 120 && Rr - L <= d.w + 520){ a = L; b = Rr; }
    const headZ = d.kind === "opening" ? (S.floor === "GF" ? 2460 : 2310) : doorH;
    cutout(horiz, c, a, b, 0, headZ, "door");
    if (d.open){ const leaf = mat3("#ece7dc"), hx = d.hinge[0], hy = d.hinge[1], ox = d.open[0], oy = d.open[1], t = 20;
      wbox(grpWall, Math.min(hx, ox) - (hx === ox ? t : 0), Math.min(hy, oy) - (hy === oy ? t : 0), Math.max(hx, ox) + (hx === ox ? t : 0), Math.max(hy, oy) + (hy === oy ? t : 0), 0, Math.min(doorH, WH), leaf, {recv:true}); }
  });
  // wall pieces
  const wm = {}; const wallMat = R => { if (!R.ext) return mat3("#f3f1ec"); const k = R.ext.nx + "," + R.ext.nz + "," + Math.round(R.ext.c/120);
    if (!wm[k]){ const m = new T3.MeshStandardMaterial({color:"#f3f1ec", roughness:.9, transparent:true, opacity:1}); m.userData.ownRef = true; wm[k] = m; V3.fade.set(k, {mat:m, nx:R.ext.nx, nz:R.ext.nz, c:R.ext.c, o:1}); } return wm[k]; };
  rects.forEach(R => {
    const m = wallMat(R), [x0, y0, x1, y1] = R.r, cuts = R.cuts.slice().sort((p, q) => p.a - q.a), ax = R.horiz ? 0 : 1;
    const seg = (a, b, z0, z1) => { if (b - a < .5 || z1 - z0 < .5) return; const me = R.horiz ? wbox(grpWall, a, y0, b, y1, z0, z1, m) : wbox(grpWall, x0, a, x1, b, z0, z1, m); };
    let cur = R.horiz ? x0 : y0; const end = R.horiz ? x1 : y1;
    cuts.forEach(ct => { seg(cur, ct.a, 0, WH); const s = Math.min(ct.z0, WH); if (s > 0) seg(ct.a, ct.b, 0, s); if (ct.z1 < WH) seg(ct.a, ct.b, ct.z1, WH); cur = Math.max(cur, ct.b); });
    seg(cur, end, 0, WH);
  });
  // ---- joinery, fixtures, overheads
  const JC = {bench:["#d8c4a6", "#f1ede6"], island:["#d8c4a6", "#f1ede6"], vanity:["#d8c4a6", "#f1ede6"], robe:["#cdbfa8", null], shelf:["#d2c4ad", null], fixture:["#e3ecf1", null]};
  f.joinery.forEach(j => {
    const [x0, y0, x1, y1] = j.rect, zt = j.h, z0 = j.z0 || 0;
    if (zt == null){ wbox(grpJ, x0, y0, x1, y1, 0, 12, mat3("#cfd8dd", {transparent:true, opacity:.8}), {cast:false}); return; }
    const c = JC[j.kind] || JC.fixture;
    if (/shower/i.test(j.name)){ wbox(grpJ, x0, y0, x1, y1, 0, 60, mat3("#e3ecf1")); wbox(grpJ, x0, y0, x1, y1, 60, zt, mat3("#bfe0f2", {transparent:true, opacity:.22, depthWrite:false}), {cast:false}); return; }
    if (/bath/i.test(j.name) && j.kind === "fixture"){ wbox(grpJ, x0, y0, x1, y1, 0, zt, mat3("#f4f6f7")); wbox(grpJ, x0 + 70, y0 + 70, x1 - 70, y1 - 70, zt - 8, zt + 1, mat3("#dbe7ee"), {cast:false}); return; }
    if (c[1] && zt > 100 && !z0){ wbox(grpJ, x0, y0, x1, y1, 0, zt - 40, mat3(c[0])); wbox(grpJ, x0, y0, x1, y1, zt - 40, zt, mat3(c[1])); }
    else wbox(grpJ, x0, y0, x1, y1, z0, zt, mat3(c[0]));
  });
  (f.overheads || []).forEach(o => wbox(grpJ, o.rect[0], o.rect[1], o.rect[2], o.rect[3], o.z0, o.h, mat3("#e9e4da")));
  // ---- stairs
  const gs = H.floors.GF.stairs[0], sr = gs.rect, nR = H.meta.risers, rise = 3059/nR, base = S.floor === "GF" ? 0 : -3059, xm = sr[0] + (sr[2] - sr[0])*.487, yE = sr[1] + 214, dpt = 240, ys = yE + 8*dpt;
  const tm = mat3("#cdb99a"), sg = new T3.Group(); g.add(sg);
  const stair = (x0, y0, x1, y1, n) => { // solid tread block from the base to its top (FF view: world position is absolute)
    const zt = n*rise + (S.floor === "GF" ? 0 : -3059), zb = S.floor === "GF" ? 0 : -3059; const gm = new T3.BoxGeometry(m3(x1 - x0), m3(zt - zb), m3(y1 - y0)), me = new T3.Mesh(gm, tm);
    me.position.set(m3((x0 + x1)/2), m3(lv + (zt + zb)/2), m3((y0 + y1)/2)); me.castShadow = true; me.receiveShadow = true; sg.add(me); };
  for (let n = 1; n <= 8; n++) stair(xm, yE + (n - 1)*dpt, sr[2], yE + n*dpt, n);
  stair(sr[0], ys, sr[2], ys + 450, 9);
  for (let n = 10; n <= nR - 1; n++){ const y1 = ys - (n - 10)*dpt; stair(sr[0], y1 - dpt, xm, y1, n); }
  sg.children.forEach(c => { c.userData.ownMat = false; });
  grpCeil.visible = V3.o.ceiling || V3.mode === "walk";
  sceneBounds();
}
function sceneBounds(){
  const b = floorBounds(); V3.box = b; V3.cx = m3((b[0] + b[2])/2); V3.cz = m3((b[1] + b[3])/2); V3.size = Math.max(m3(b[2] - b[0]), m3(b[3] - b[1]));
  V3.sun.position.set(V3.cx - 12, m3(lvlOf()) + 22, V3.cz - 14); V3.sun.target.position.set(V3.cx, m3(lvlOf()), V3.cz); V3.sun.target.updateMatrixWorld();
}
/* ---------- furniture meshes ---------- */
function sigOf(it){ return JSON.stringify([it.x, it.y, it.rot, it.w, it.d, it.h, it.color, it.kind, it.shape, it.seats, it.flip, it.lib, S.o.pull, it.hb]); }
function mkItem3D(it){
  const g = new T3.Group(), col = it.color, own = (c, o) => { const m = new T3.MeshStandardMaterial(Object.assign({color:c, roughness:.85, metalness:0}, o || {})); (g.userData.mats = g.userData.mats || []).push(m); return m; };
  const mB = own(col), mD = own(shade(col, -20)), mL = own(shade(col, 28)), mLeg = own("#7a6a58"), mW = own("#f6f5f2"), mDk = own("#4a4d52");
  const w = it.w, d = it.d, h = it.h, hw = w/2, hd = d/2; g.userData.itemId = it.id;
  const B = (x0, y0, x1, y1, z0, z1, m, parent, part) => { if (x1 - x0 < .5 || y1 - y0 < .5 || z1 - z0 < .5) return null; const me = new T3.Mesh(new T3.BoxGeometry(m3(x1 - x0), m3(z1 - z0), m3(y1 - y0)), m); me.position.set(m3((x0 + x1)/2), m3((z0 + z1)/2), m3((y0 + y1)/2)); me.castShadow = true; me.receiveShadow = true; me.userData.part = part || "body"; (parent || g).add(me); return me; };
  const Cy = (cx, cy, rx, ry, z0, z1, m, parent, part) => { const me = new T3.Mesh(new T3.CylinderGeometry(1, 1, m3(z1 - z0), 36), m); me.scale.set(m3(rx), 1, m3(ry)); me.position.set(m3(cx), m3((z0 + z1)/2), m3(cy)); me.castShadow = true; me.receiveShadow = true; me.userData.part = part || "body"; (parent || g).add(me); return me; };
  const id = it.lib, round = it.shape === "round";
  const tableLegs = (x0, y0, x1, y1, ht, parent, part) => [[x0 + 70, y0 + 70], [x1 - 70, y0 + 70], [x0 + 70, y1 - 70], [x1 - 70, y1 - 70]].forEach(p => B(p[0] - 30, p[1] - 30, p[0] + 30, p[1] + 30, 0, ht, mLeg, parent, part));
  const seat = (x0, y0, x1, y1, ht, bd, arm, partsBack) => {                       // generic soft seat: base, cushions, back, arms
    B(x0, y0, x1, y1, 0, 300, mD); B(x0 + arm, y0 + bd, x1 - arm, y1, 300, 470, mB);
    partsBack.forEach(b => B(b[0], b[1], b[2], b[3], 0, ht, mD)); };
  if (it.kind === "rug"){ B(-hw, -hd, hw, hd, 0, h, mB); }
  else if (it.kind === "sofa"){
    const bd = Math.max(120, d*.24), arm = w > 1000 ? Math.min(130, w*.12) : Math.min(110, w*.13);
    B(-hw, -hd, hw, hd, 0, 280, mD); B(-hw + arm, -hd + bd, hw - arm, hd, 280, 460, mB); B(-hw, -hd, hw, -hd + bd, 280, h, mD);
    B(-hw, -hd + bd, -hw + arm, hd, 280, Math.min(h, 640), mD); B(hw - arm, -hd + bd, hw, hd, 280, Math.min(h, 640), mD);
    B(-hw + arm, -hd + bd - 10, hw - arm, -hd + bd + 130, 460, Math.min(h - 40, 720), mL);
  } else if (it.kind === "sofaL"){
    const sd = Math.min(it.seatD || 950, d - 100, w - 100), bd = Math.max(120, sd*.24), f = it.flip ? -1 : 1, X = (a, b) => f === 1 ? [a, b] : [-b, -a];
    const p1 = X(-hw, hw), p2 = X(-hw, -hw + sd), bk2 = X(-hw, -hw + bd), arm = X(hw - 110, hw);
    B(p1[0], -hd, p1[1], -hd + sd, 0, 280, mD); B(p2[0], -hd + sd, p2[1], hd, 0, 280, mD);
    const c1 = X(-hw + bd, hw - 110); B(c1[0], -hd + bd, c1[1], -hd + sd, 280, 460, mB); const c2 = X(-hw + bd, -hw + sd); B(c2[0], -hd + sd, c2[1], hd, 280, 460, mB);
    B(p1[0], -hd, p1[1], -hd + bd, 280, h, mD); B(bk2[0], -hd + bd, bk2[1], hd, 280, h, mD); B(arm[0], -hd + bd, arm[1], -hd + sd, 280, 620, mD);
  } else if (it.kind === "bed"){
    const hb = Math.max(it.hb || 1000, h);
    B(-hw, -hd, hw, hd, 0, 300, mD); B(-hw + 25, -hd + 100, hw - 25, hd - 15, 300, h, mW); B(-hw, -hd, hw, -hd + 100, 0, hb, mD);
    const np = w > 1250 ? 2 : 1, pw = np === 2 ? (w - 160)/2 - 20 : Math.min(w - 160, 560);
    for (let i = 0; i < np; i++){ const px = np === 2 ? -hw + 80 + i*((w - 160)/2 + 20) : -pw/2; B(px, -hd + 130, px + pw, -hd + 130 + 330, h, h + 90, mL); }
    B(-hw + 25, -hd + d*.45, hw - 25, hd - 15, h, h + 15, mB);                      // folded throw (visual only, inside the 15 mm)
  } else if (it.kind === "dining"){
    if (round){ Cy(0, 0, hw, hd, h - 40, h, mB); Cy(0, 0, Math.min(150, hw*.14), Math.min(150, hd*.14), 0, h - 40, mLeg); Cy(0, 0, Math.min(330, hw*.4), Math.min(330, hd*.4), 0, 20, mLeg); }
    else { B(-hw, -hd, hw, hd, h - 40, h, mB); tableLegs(-hw, -hd, hw, hd, h - 40, g); }
    chairsLocal(it).forEach(c => { const cg = new T3.Group(); cg.position.set(m3(c.x), 0, m3(c.y)); cg.rotation.y = -rad(c.rot); g.add(cg);
      const cw = CHAIR.w, cd = CHAIR.d; B(-cw/2, -cd/2, cw/2, cd/2, 410, 450, mL, cg, "chair"); B(-cw/2, -cd/2, cw/2, -cd/2 + 40, 450, 850, mD, cg, "chair");
      [[-cw/2 + 20, -cd/2 + 20], [cw/2 - 20, -cd/2 + 20], [-cw/2 + 20, cd/2 - 20], [cw/2 - 20, cd/2 - 20]].forEach(p => B(p[0] - 20, p[1] - 20, p[0] + 20, p[1] + 20, 0, 410, mLeg, cg, "chair")); });
  } else if (it.kind === "chair"){
    if (round){ Cy(0, 0, hw, hd, 430, 470, mDk); Cy(0, 0, 35, 35, 80, 430, mLeg); Cy(0, 0, 280, 280, 0, 80, mLeg); B(-hw*.6, -hd*.7, hw*.6, -hd*.7 + 60, 470, h, mDk); }
    else { B(-hw, -hd, hw, hd, 410, 450, mL); B(-hw, -hd, hw, -hd + 40, 450, h, mD); [[-hw + 25, -hd + 25], [hw - 25, -hd + 25], [-hw + 25, hd - 25], [hw - 25, hd - 25]].forEach(p => B(p[0] - 20, p[1] - 20, p[0] + 20, p[1] + 20, 0, 410, mLeg)); }
  } else if (it.kind === "cot"){
    B(-hw, -hd, hw, hd, 280, 330, mL); B(-hw, -hd, hw, -hd + 25, 0, h, mB); B(-hw, hd - 25, hw, hd, 0, h, mB); B(-hw, -hd, -hw + 25, hd, 0, h, mB); B(hw - 25, -hd, hw, hd, 0, h, mB);
  } else if (it.kind === "desk"){
    B(-hw, -hd, hw, hd, h - 30, h, mB); B(-hw, -hd, -hw + 40, hd, 0, h - 30, mD); B(hw - 40, -hd, hw, hd, 0, h - 30, mD); B(-hw + 40, -hd, hw - 40, -hd + 20, 200, h - 30, mD);
  } else if (it.kind === "shelf" && id === "bookcase"){
    B(-hw, -hd, -hw + 20, hd, 0, h, mB); B(hw - 20, -hd, hw, hd, 0, h, mB); B(-hw + 20, -hd, hw - 20, -hd + 10, 0, h, mD); B(-hw + 20, -hd, hw - 20, hd, 0, 20, mB); B(-hw + 20, -hd, hw - 20, hd, h - 20, h, mB);
    for (let i = 1; i < 5; i++) B(-hw + 20, -hd, hw - 20, hd, i*h/5 - 10, i*h/5 + 10, mB);
  } else if (it.kind === "bbq"){
    B(-hw, -hd, hw, hd, 0, Math.min(820, h - 150), mDk); B(-hw, -hd, hw, hd - 40, Math.min(820, h - 150), h, mD); B(-hw - 0, hd - 40, hw, hd, Math.min(820, h - 150), Math.min(820, h - 150) + 40, mDk);
  } else if (it.kind === "tv"){
    B(-hw, -hd, hw, hd, 60, h, mB); B(-hw, -hd, hw, hd, 0, 60, mDk); B(-2, -hd, 2, -hd + 2, 60, h, mDk);
  } else if (id === "coffee" || id === "side" || id === "coffeeR"){
    if (round){ Cy(0, 0, hw, hd, h - 35, h, mB); Cy(0, 0, hw*.55, hd*.55, 0, h - 35, mLeg); }
    else { B(-hw, -hd, hw, hd, h - 35, h, mB); tableLegs(-hw, -hd, hw, hd, h - 35, g); B(-hw + 80, -hd + 80, hw - 80, hd - 80, 120, 150, mL); }
  } else if (round){ Cy(0, 0, hw, hd, 0, h, mB); Cy(0, 0, hw*.8, hd*.8, h - 2, h, mL); }
  else { // cabinet / ottoman / custom
    B(-hw, -hd, hw, hd, 0, h, mB); B(-hw, -hd, hw, hd, 0, Math.min(60, h*.1), mDk);
    if (id === "otto") B(-hw + 40, -hd + 40, hw - 40, hd - 40, h - 20, h, mL);
    if (["buffet", "dresser", "change", "tallboy"].includes(id)) { const n = id === "tallboy" ? 5 : id === "dresser" ? 3 : 2; for (let i = 1; i < n; i++) B(-hw + 8, hd - 1, hw - 8, hd + 1, i*(h*.9)/n + 60, i*(h*.9)/n + 64, mDk); }
  }
  g.position.set(m3(it.x), m3(lvlOf()), m3(it.y)); g.rotation.y = -rad(it.rot);
  return g;
}
function ringFor(it, sev, sel){
  const col = sev === "red" ? 0xd64545 : sev === "amber" ? 0xe8a317 : 0x2f6fed, hw = it.w/2, hd = it.d/2, pad = sel ? 60 : 35;
  const g = new T3.Group(); const m = new T3.MeshBasicMaterial({color:col, transparent:true, opacity:sel ? .55 : .4, depthWrite:false});
  const bb = bboxOf([bodyWorld(it)].concat(chairsLocal(it).map(c => chairPolyWorld(it, c))));
  const gm = new T3.PlaneGeometry(m3(bb[2] - bb[0] + 2*pad), m3(bb[3] - bb[1] + 2*pad)); gm.rotateX(-Math.PI/2); const me = new T3.Mesh(gm, m); me.position.set(m3((bb[0] + bb[2])/2), m3(lvlOf()) + .006, m3((bb[1] + bb[3])/2)); me.userData.ownMat = true; g.add(me); return g;
}
function buildItems(){
  const g = V3.items, want = new Set(), sevBy = {}; (S.issues || []).forEach(i => [i.item, i.other].forEach(id => { if (id == null || i.type === "walk") return; if (!sevBy[id] || (i.sev === "red" && sevBy[id] !== "red")) sevBy[id] = i.sev; }));
  floorItems().forEach(it => {
    want.add(it.id); const sig = sigOf(it) + S.floor; let e = V3.cache.get(it.id);
    if (!e || e.sig !== sig){ if (e){ g.remove(e.g); disposeObj(e.g); } e = {sig, g:mkItem3D(it)}; V3.cache.set(it.id, e); g.add(e.g); }
    const sel = S.sel.includes(it.id); e.g.userData.mats.forEach(m => { m.emissive.setHex(sel ? 0x2f6fed : 0x000000); m.emissiveIntensity = sel ? .3 : 0; });
  });
  [...V3.cache.keys()].forEach(id => { if (!want.has(id)){ const e = V3.cache.get(id); g.remove(e.g); disposeObj(e.g); V3.cache.delete(id); } });
  clearGroup(V3.rings);
  floorItems().forEach(it => { if (it.flat) return; const sv = sevBy[it.id], sel = S.sel.includes(it.id); if (sv || sel) V3.rings.add(ringFor(it, sv, sel)); });
  V3.furnDirty = true;
}
let b3t = null;
function items3DSoon(){ if (!V3.on) return; if (b3t) return; b3t = requestAnimationFrame(() => { b3t = null; buildItems(); }); }
function v3ItemsChanged(){ items3DSoon(); }
function itemBox3D(it){                      // test helper: world bounding box (mm, relative to the floor) of the body parts of an item
  const e = V3.cache.get(it.id); if (!e) return null; const b = new T3.Box3(); e.g.updateMatrixWorld(true);
  e.g.traverse(n => { if (n.isMesh && n.userData.part === "body") b.expandByObject(n); });
  return {x:(b.max.x - b.min.x)*1000, y:(b.max.y - b.min.y)*1000, z:(b.max.z - b.min.z)*1000, ymin:(b.min.y - m3(lvlOf()))*1000};
}
/* ---------- camera: orbit ---------- */
function applyOrbit(){
  const cp = Math.cos(V3.el), sp = Math.sin(V3.el);
  CAM3.position.set(V3.tx + V3.dist*cp*Math.sin(V3.az), V3.ty + V3.dist*sp, V3.tz + V3.dist*cp*Math.cos(V3.az)); CAM3.rotation.order = "YXZ"; CAM3.lookAt(V3.tx, V3.ty, V3.tz);
}
function orbitPreset(kind){
  const ty = m3(lvlOf());
  if (kind === "top"){ V3.az = 0; V3.el = 1.5; } else { V3.az = .45; V3.el = .92; }
  V3.tx = V3.cx; V3.tz = V3.cz; V3.ty = ty; V3.dist = V3.size*(kind === "top" ? 1.15 : 1.0) + 3; setMode("orbit"); applyOrbit();
}
function flyToRoom(id){
  const r = H.floors[S.floor].rooms.find(x => x.id === id); if (!r) return;
  V3.tx = m3((r.bbox[0] + r.bbox[2])/2); V3.tz = m3((r.bbox[1] + r.bbox[3])/2); V3.ty = m3(lvlOf());
  V3.dist = Math.max(m3(r.bbox[2] - r.bbox[0]), m3(r.bbox[3] - r.bbox[1]))*1.25 + 1.8; V3.el = Math.max(V3.el, .8); applyOrbit();
}
function flyToPoint(x, y){ V3.tx = m3(x); V3.tz = m3(y); V3.ty = m3(lvlOf()); V3.dist = Math.min(V3.dist, 7); applyOrbit(); }
/* ---------- walk ---------- */
function walkGrid(){ const G = getGrid(S.floor); if (V3.furnDirty || V3.furnFor !== S.floor){ V3.furn = furnMask(G, floorItems()); V3.furnDirty = false; V3.furnFor = S.floor; } return G; }
function walkable(x, y){
  if (!V3.o.collide) return true; const G = walkGrid(), pts = [[0, 0]]; for (let k = 0; k < 8; k++) pts.push([WALK_R*Math.cos(k*Math.PI/4), WALK_R*Math.sin(k*Math.PI/4)]);
  return pts.every(p => { const c = cellOf(G, x + p[0], y + p[1]); return c >= 0 && G.free[c] && !G.base[c] && !V3.furn[c]; });
}
function nearestWalkable(x, y){
  if (walkable(x, y)) return [x, y]; for (let rr = 100; rr <= 3000; rr += 100) for (let k = 0; k < 24; k++){ const a = k*Math.PI/12, px = x + rr*Math.cos(a), py = y + rr*Math.sin(a); if (walkable(px, py)) return [px, py]; } return [x, y];
}
function startWalk(x, y, yaw){
  if (x == null){ // default: the focused room, else the room of the selected item, else the biggest living space
    let r = S.focus && H.floors[S.floor].rooms.find(q => q.id === S.focus);
    if (!r && S.sel.length){ const it = S.items.find(i => i.id === S.sel[0]); r = it && roomAt(it.x, it.y); }
    if (!r) r = H.floors[S.floor].rooms.filter(q => !q.outdoor && q.kind !== "garage").sort((p, q) => q.area_m2 - p.area_m2)[0];
    x = (r.bbox[0] + r.bbox[2])/2; y = (r.bbox[1] + r.bbox[3])/2;
    if (yaw == null) yaw = (r.bbox[2] - r.bbox[0] >= r.bbox[3] - r.bbox[1]) ? Math.PI/2 : 0;
  }
  walkGrid(); const p = nearestWalkable(x, y); V3.wx = p[0]; V3.wy = p[1]; V3.yaw = yaw || 0; V3.pitch = -.03; setMode("walk"); updateWalkCam();
}
function updateWalkCam(){
  CAM3.position.set(m3(V3.wx), m3(lvlOf() + EYE), m3(V3.wy)); CAM3.rotation.order = "YXZ"; CAM3.rotation.set(V3.pitch, -V3.yaw, 0);
  V3.lamp.position.set(m3(V3.wx), m3(lvlOf() + 2300), m3(V3.wy));
}
function stepWalk(dt){
  if (V3.mode !== "walk") return; const k = V3.keys; let f = 0, s = 0; if (k.has("w") || k.has("arrowup")) f++; if (k.has("s") || k.has("arrowdown")) f--; if (k.has("d")) s++; if (k.has("a")) s--;
  if (k.has("arrowleft")) V3.yaw -= 1.6*dt; if (k.has("arrowright")) V3.yaw += 1.6*dt;
  if (f || s){ const sp = (k.has("shift") ? 3200 : 1400)*dt, fx = Math.sin(V3.yaw), fy = -Math.cos(V3.yaw), rx = Math.cos(V3.yaw), ry = Math.sin(V3.yaw), L = Math.hypot(f, s) || 1;
    const dx = (fx*f + rx*s)/L*sp, dy = (fy*f + ry*s)/L*sp; const nx = V3.wx + dx, ny = V3.wy + dy;
    if (walkable(nx, ny)){ V3.wx = nx; V3.wy = ny; } else if (walkable(nx, V3.wy)) V3.wx = nx; else if (walkable(V3.wx, ny)) V3.wy = ny; }
  updateWalkCam();
}
function setMode(m){
  if (m === V3.mode && V3.ready) { syncUI3(); return; }
  if (m === "orbit" && V3.mode === "walk"){ V3.tx = m3(V3.wx); V3.tz = m3(V3.wy); V3.ty = m3(lvlOf()); V3.dist = Math.max(8, V3.size*.45); V3.el = .9; if (document.pointerLockElement) document.exitPointerLock(); }
  V3.mode = m; if (V3.static){ V3.ceilGroup.visible = V3.o.ceiling || m === "walk"; }
  V3.lamp.visible = m === "walk"; V3.hemi.intensity = m === "walk" ? .5 : .62;
  if (m === "orbit") applyOrbit(); syncUI3();
}
/* ---------- fade near exterior walls ---------- */
function fadeWalls(){
  const cx = CAM3.position.x*1000, cz = CAM3.position.z*1000;
  V3.fade.forEach(v => {
    let target = 1;
    if (V3.mode === "orbit" && !V3.o.cutaway){ const beyond = v.nx !== 0 ? (cx - v.c)*v.nx > 0 : (cz - v.c)*v.nz > 0; if (beyond && CAM3.position.y > m3(lvlOf()) + .5) target = .1; }
    v.o += (target - v.o)*.25; if (Math.abs(target - v.o) < .01) v.o = target; v.mat.opacity = v.o; v.mat.depthWrite = v.o > .98;
  });
}
/* ---------- labels and crosshair ---------- */
function updateLabels(){
  const box = $("#lab3d"); const items = floorItems(), show = V3.o.labels ? items : items.filter(i => S.sel.includes(i.id)), q = new T3.Vector3();
  while (box.children.length < show.length){ const d = document.createElement("div"); d.className = "l3"; box.appendChild(d); }
  const w = $("#pane3d").clientWidth, h = $("#pane3d").clientHeight;
  for (let i = 0; i < box.children.length; i++){
    const d = box.children[i]; const it = show[i]; if (!it){ d.style.display = "none"; continue; }
    q.set(m3(it.x), m3(lvlOf() + (it.flat ? 20 : it.h) + 60), m3(it.y)); q.project(CAM3);
    if (q.z > 1 || q.z < -1 || Math.abs(q.x) > 1.05 || Math.abs(q.y) > 1.05){ d.style.display = "none"; continue; }
    const dist = Math.hypot(CAM3.position.x - m3(it.x), CAM3.position.z - m3(it.y)); if (V3.mode === "walk" && dist > 9){ d.style.display = "none"; continue; }
    d.style.display = ""; d.style.left = ((q.x + 1)/2*w) + "px"; d.style.top = ((1 - q.y)/2*h) + "px"; d.classList.toggle("sel", S.sel.includes(it.id));
    d.textContent = `${it.name} · ${fmt(it.w)} × ${fmt(it.d)} × ${fmt(it.h)}${it.kind === "bed" ? " (headboard " + fmt(Math.max(it.hb || 1000, it.h)) + ")" : ""}`;
  }
}
function crosshairInfo(){
  const rc = new T3.Raycaster(); rc.setFromCamera(new T3.Vector2(0, 0), CAM3); const hit = rc.intersectObjects(V3.items.children, true)[0];
  let txt = ""; if (hit){ let o = hit.object; while (o && !o.userData.itemId) o = o.parent; const it = o && S.items.find(i => i.id === o.userData.itemId); if (it) txt = `${it.name} · ${fmt(it.h)} high · ${hit.distance.toFixed(1)} m away`; }
  const rm = roomAt(V3.wx, V3.wy); $("#hud3").textContent = (rm ? rm.name : "Outside") + (txt ? "  —  " + txt : "");
}
/* ---------- loop ---------- */
let last3 = 0;
function frame3(t){
  if (!V3.on){ V3.loop = 0; return; } V3.loop = requestAnimationFrame(frame3);
  const dt = Math.min(.1, (t - last3)/1000 || 0); last3 = t; V3.frame++;
  if (V3.mode === "walk") stepWalk(dt);
  fadeWalls(); if (V3.frame % 4 === 0) updateLabels(); if (V3.mode === "walk" && V3.frame % 10 === 0) crosshairInfo();
  R3.render(SC3, CAM3);
}
function resize3(){
  if (!V3.ready) return; const p = $("#pane3d"), w = p.clientWidth, h = p.clientHeight; if (!w || !h) return;
  R3.setSize(w, h, false); CAM3.aspect = w/h; CAM3.updateProjectionMatrix();
}
function set3D(on){
  if (on === V3.on) return; if (on && !init3D()) return;
  if (on && S.o.cmp !== "off") setCmp("off");
  V3.on = on; document.body.classList.toggle("v3", on);
  $("#viewSeg").querySelectorAll("button").forEach(b => b.classList.toggle("on", (b.dataset.v === "3d") === on));
  paneA.hidden = on; $("#pane3d").hidden = !on;
  if (on){
    S.measure.on && setMeasure(false); buildStatic(); buildItems(); resize3(); orbitPreset("doll"); syncUI3(); if (!V3.loop) V3.loop = requestAnimationFrame(frame3);
    msg("3D: drag to orbit, right-drag to pan, wheel to zoom. Double-click the floor to walk there.");
  } else {
    if (document.pointerLockElement) document.exitPointerLock(); V3.mode = "orbit"; applyCam(); renderItems();
  }
  setTimeout(() => { resize3(); if (!on) applyCam(); }, 30);
}
function v3FloorChanged(){ if (!V3.on) return; V3.cache.forEach(e => { V3.items.remove(e.g); disposeObj(e.g); }); V3.cache.clear(); buildStatic(); buildItems(); if (V3.mode === "walk") startWalk(); else orbitPreset("doll"); renderFocusSel(); }
function syncUI3(){
  document.querySelectorAll("#modeSeg button").forEach(b => b.classList.toggle("on", b.dataset.m === V3.mode));
  $("#walkHelp").hidden = V3.mode !== "walk"; $("#orbitHelp").hidden = V3.mode === "walk"; $("#hud3").hidden = V3.mode !== "walk"; $("#cross3").hidden = V3.mode !== "walk";
  $("#cb3Ceil").checked = V3.o.ceiling || V3.mode === "walk"; $("#cb3Ceil").disabled = V3.mode === "walk";
}
/* ---------- input ---------- */
function bind3D(){
  const cv = $("#cv3d"), pane = $("#pane3d"); let dr = null;
  new ResizeObserver(resize3).observe(pane); window.addEventListener("resize", resize3);
  cv.addEventListener("contextmenu", e => e.preventDefault());
  cv.addEventListener("wheel", e => { if (V3.mode !== "orbit") return; e.preventDefault(); V3.dist = Math.max(1.2, Math.min(90, V3.dist*(e.deltaY > 0 ? 1.12 : 1/1.12))); applyOrbit(); }, {passive:false});
  cv.addEventListener("pointerdown", e => {
    if (V3.mode === "walk"){
      if (!V3.locked && cv.requestPointerLock){ try { const p = cv.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (_) {} }
      dr = {x:e.clientX, y:e.clientY, moved:false, look:true}; cv.setPointerCapture(e.pointerId); return; }
    dr = {x:e.clientX, y:e.clientY, moved:false, pan:e.button === 2 || e.button === 1 || e.shiftKey, az:V3.az, el:V3.el, tx:V3.tx, tz:V3.tz}; cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", e => {
    if (!dr) return; const dx = e.clientX - dr.x, dy = e.clientY - dr.y; if (Math.abs(dx) + Math.abs(dy) > 3) dr.moved = true;
    if (V3.mode === "walk"){ if (!V3.locked){ V3.yaw += dx*.004; V3.pitch = Math.max(-1.3, Math.min(1.3, V3.pitch - dy*.004)); dr.x = e.clientX; dr.y = e.clientY; } return; }
    if (!dr.moved) return;
    if (dr.pan){ const s = V3.dist*.0016, sa = Math.sin(V3.az), ca = Math.cos(V3.az); V3.tx = dr.tx - (dx*ca - dy*sa*Math.sin(V3.el))*s*1; V3.tz = dr.tz + (dx*sa + dy*ca*Math.sin(V3.el))*s*1; }
    else { V3.az = dr.az - dx*.006; V3.el = Math.max(.12, Math.min(1.55, dr.el + dy*.005)); }
    applyOrbit();
  });
  document.addEventListener("mousemove", e => { if (V3.locked && V3.mode === "walk"){ V3.yaw += e.movementX*.0022; V3.pitch = Math.max(-1.3, Math.min(1.3, V3.pitch - e.movementY*.0022)); } });
  document.addEventListener("pointerlockchange", () => { V3.locked = document.pointerLockElement === cv; });
  cv.addEventListener("pointerup", e => {
    const d = dr; dr = null; if (!d || d.moved) return;
    const rc = new T3.Raycaster(), r = cv.getBoundingClientRect(); rc.setFromCamera(V3.mode === "walk" ? new T3.Vector2(0, 0) : new T3.Vector2(((e.clientX - r.left)/r.width)*2 - 1, -((e.clientY - r.top)/r.height)*2 + 1), CAM3);
    const hit = rc.intersectObjects(V3.items.children, true)[0];
    if (hit){ let o = hit.object; while (o && !o.userData.itemId) o = o.parent; if (o){ S.sel = e.shiftKey ? [...new Set([...S.sel, o.userData.itemId])] : [o.userData.itemId]; renderItems(); renderProps(); return; } }
    if (S.sel.length && V3.mode === "orbit"){ S.sel = []; renderItems(); renderProps(); }
  });
  cv.addEventListener("dblclick", e => {
    if (V3.mode !== "orbit") return; const rc = new T3.Raycaster(), r = cv.getBoundingClientRect(); rc.setFromCamera(new T3.Vector2(((e.clientX - r.left)/r.width)*2 - 1, -((e.clientY - r.top)/r.height)*2 + 1), CAM3);
    const fl = []; V3.static.traverse(n => { if (n.userData.floor) fl.push(n); }); const hit = rc.intersectObjects(fl, false)[0];
    if (hit){ const yaw = Math.atan2(V3.tx - hit.point.x, -(V3.tz - hit.point.z)); startWalk(hit.point.x*1000, hit.point.z*1000, isFinite(yaw) ? yaw : 0); }
  });
  window.addEventListener("keydown", e => { if (!V3.on) return; const k = e.key.toLowerCase(); if (["w", "a", "s", "d", "shift", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k) && V3.mode === "walk"){ V3.keys.add(k); if (k.startsWith("arrow")) e.preventDefault(); } });
  window.addEventListener("keyup", e => { V3.keys.delete(e.key.toLowerCase()); });
  window.addEventListener("blur", () => V3.keys.clear());
  $("#modeSeg").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.m === "walk") startWalk(); else setMode("orbit"); });
  $("#cb3Ceil").onchange = e => { V3.o.ceiling = e.target.checked; if (V3.ceilGroup) V3.ceilGroup.visible = V3.o.ceiling || V3.mode === "walk"; };
  $("#cb3Cut").onchange = e => { V3.o.cutaway = e.target.checked; buildStatic(); };
  $("#cb3Lbl").onchange = e => { V3.o.labels = e.target.checked; updateLabels(); };
  $("#cb3Col").onchange = e => { V3.o.collide = e.target.checked; };
  $("#v3Doll").onclick = () => orbitPreset("doll"); $("#v3Top").onclick = () => orbitPreset("top");
  $("#v3Room").onclick = () => { const id = S.focus || (() => { const it = S.items.find(i => S.sel.includes(i.id)); const r = it && roomAt(it.x, it.y); return r && r.id; })(); if (id){ setMode("orbit"); flyToRoom(id); } else msg("Pick a room in the “Focus on room” list, or select an item, first."); };
}
