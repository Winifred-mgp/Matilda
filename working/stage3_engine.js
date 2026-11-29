/* =====================================================================
   STAGE 3: FIT RULES ENGINE
   All geometry in mm, global plan frame. Red below two thirds of a limit, amber below the limit.
   ===================================================================== */
const TOL = 6, STEP = 50, CELL = 50;
const rd = n => Math.round(n);
const sevOf = (v, lim) => v < lim*2/3 ? "red" : "amber";
function polyArea(p){ let a = 0; for (let i = 0; i < p.length; i++){ const q = p[(i+1) % p.length]; a += p[i][0]*q[1] - q[0]*p[i][1]; } return Math.abs(a)/2; }
function clipHalf(poly, axis, sign, bound){
  const out = [], inside = p => sign*(p[axis]-bound) >= 0;
  for (let i = 0; i < poly.length; i++){
    const a = poly[i], b = poly[(i+1) % poly.length], ia = inside(a), ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib){ const t = (bound-a[axis])/(b[axis]-a[axis]); out.push([a[0] + t*(b[0]-a[0]), a[1] + t*(b[1]-a[1])]); }
  }
  return out;
}
function clipRect(poly, r){
  let p = clipHalf(poly, 0, 1, r[0]); if (!p.length) return p;
  p = clipHalf(p, 0, -1, r[2]); if (!p.length) return p;
  p = clipHalf(p, 1, 1, r[1]); if (!p.length) return p;
  return clipHalf(p, 1, -1, r[3]);
}
const rectPoly = r => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
// separating-axis test for two convex polygons: >0 = penetration depth, <=0 = separated
function satPen(A, B){
  let best = Infinity;
  for (const P of [A, B]){
    for (let i = 0; i < P.length; i++){
      const a = P[i], b = P[(i+1) % P.length]; let nx = a[1]-b[1], ny = b[0]-a[0]; const L = Math.hypot(nx, ny); if (L < 1e-6) continue; nx /= L; ny /= L;
      let a0 = 1e18, a1 = -1e18, b0 = 1e18, b1 = -1e18;
      for (const p of A){ const v = p[0]*nx + p[1]*ny; if (v < a0) a0 = v; if (v > a1) a1 = v; }
      for (const p of B){ const v = p[0]*nx + p[1]*ny; if (v < b0) b0 = v; if (v > b1) b1 = v; }
      const ov = Math.min(a1, b1) - Math.max(a0, b0); if (ov <= 0) return ov; if (ov < best) best = ov;
    }
  }
  return best;
}
// convex parts of an item in world coordinates (chairs kept separate)
function partsOf(it){
  const out = [], T = pts => pts.map(p => toWorld(it, p[0], p[1]));
  if (it.kind === "sofaL"){
    const hw = it.w/2, hd = it.d/2, sd = Math.min(it.seatD || 950, it.d-100, it.w-100), f = it.flip ? -1 : 1, m = pts => pts.map(p => [p[0]*f, p[1]]);
    out.push({poly:T(m([[-hw,-hd],[hw,-hd],[hw,-hd+sd],[-hw,-hd+sd]])), k:"body"}, {poly:T(m([[-hw,-hd+sd],[-hw+sd,-hd+sd],[-hw+sd,hd],[-hw,hd]])), k:"body"});
  } else out.push({poly:bodyWorld(it), k:"body"});
  chairsLocal(it).forEach(c => out.push({poly:chairPolyWorld(it, c), k:"chair"}));
  return out;
}
/* ---------- rays ---------- */
function raySeg(ox, oy, dx, dy, x1, y1, x2, y2){
  const sx = x2-x1, sy = y2-y1, den = dx*sy - dy*sx; if (Math.abs(den) < 1e-9) return null;
  const t = ((x1-ox)*sy - (y1-oy)*sx)/den, u = ((x1-ox)*dy - (y1-oy)*dx)/den;
  return (t >= -0.5 && u >= -1e-9 && u <= 1 + 1e-9) ? Math.max(0, t) : null;
}
function rayAll(ox, oy, dx, dy, maxD, segs, ex){
  let best = maxD;
  for (let i = 0; i < segs.length; i++){
    const s = segs[i]; if (s[4] && ex && ex.has(s[4])) continue;
    const t = raySeg(ox, oy, dx, dy, s[0], s[1], s[2], s[3]); if (t !== null && t < best) best = t;
  }
  return best;
}
const ST = {};
function getStatic(fl){
  if (ST[fl]) return ST[fl];
  const f = H.floors[fl], s = {segs:[], joinPolys:[], doors:[], winZ:[]};
  (f.faces || []).forEach(e => s.segs.push(e.o === "v" ? [e.c, e.a, e.c, e.b, 0] : [e.a, e.c, e.b, e.c, 0]));
  const rectSegs = r => { s.segs.push([r[0], r[1], r[2], r[1], 0], [r[2], r[1], r[2], r[3], 0], [r[2], r[3], r[0], r[3], 0], [r[0], r[3], r[0], r[1], 0]); };
  f.joinery.forEach(j => { s.joinPolys.push({j, poly:rectPoly(j.rect), rect:j.rect}); if (!j.z0) rectSegs(j.rect); });
  f.stairs.forEach(st => { s.joinPolys.push({j:{name:"Stairs", z0:0, kind:"stairs"}, poly:rectPoly(st.rect), rect:st.rect, stairs:true}); rectSegs(st.rect); });
  f.doors.forEach(d => {
    let sector = null;
    if (d.open){
      const hx = d.hinge[0], hy = d.hinge[1], a0 = Math.atan2(d.closed[1]-hy, d.closed[0]-hx), a1 = Math.atan2(d.open[1]-hy, d.open[0]-hx);
      const da = ((a1 - a0 + 3*Math.PI) % (2*Math.PI)) - Math.PI, pts = [[hx, hy]];
      for (let k = 0; k <= 14; k++){ const a = a0 + da*k/14; pts.push([hx + d.w*Math.cos(a), hy + d.w*Math.sin(a)]); }
      sector = pts;
    }
    s.doors.push({d, sector});
  });
  // window / glazed-door zones sit on the free side of the matching wall face
  f.windows.forEach(w => {
    if (w.kind === "garage") return;
    const horiz = w.y0 === w.y1, door = w.kind === "stacker" || w.kind === "glazing";
    (f.faces || []).forEach(e => {
      if (horiz ? (e.o !== "h" || Math.abs(e.c - w.y0) > 260 || Math.min(e.b, w.x1) - Math.max(e.a, w.x0) < 100)
                : (e.o !== "v" || Math.abs(e.c - w.x0) > 260 || Math.min(e.b, w.y1) - Math.max(e.a, w.y0) < 100)) return;
      const dir = -e.s;                                       // free side direction along the normal axis
      const mx = (w.x0 + w.x1)/2, my = (w.y0 + w.y1)/2;
      const probe = horiz ? [mx, e.c + dir*150] : [e.c + dir*150, my], rm = roomAt(probe[0], probe[1], fl);
      if (!rm || (!door && rm.outdoor)) return;
      s.winZ.push({w, door, horiz, c:e.c, dir, a:horiz ? Math.max(w.x0, e.a) : Math.max(w.y0, e.a), b:horiz ? Math.min(w.x1, e.b) : Math.min(w.y1, e.b)});
    });
  });
  return ST[fl] = s;
}
function zoneRect(z, depth){
  const lo = z.dir < 0 ? z.c - depth : z.c, hi = z.dir < 0 ? z.c : z.c + depth;
  return z.horiz ? [z.a, lo, z.b, hi] : [lo, z.a, hi, z.b];
}
function accessRect(j, depth){
  const [x0, y0, x1, y1] = j.rect;
  return j.access === "N" ? [x0, y0-depth, x1, y0] : j.access === "S" ? [x0, y1, x1, y1+depth] : j.access === "W" ? [x0-depth, y0, x0, y1] : [x1, y0, x1+depth, y1];
}
function faceDepth(part, e){
  const bb = part.bb, v = e.o === "v", lo = v ? bb[0] : bb[1], hi = v ? bb[2] : bb[3];
  if (v ? (bb[3] < e.a || bb[1] > e.b) : (bb[2] < e.a || bb[0] > e.b)) return 0;
  const depth = e.s === 1 ? hi - e.c : e.c - lo;
  if (depth <= TOL) return 0;
  if (e.s === 1 ? lo >= e.c - TOL : hi <= e.c + TOL) return 0;
  let a = 1e18, b = -1e18; const poly = part.poly;
  for (let i = 0; i < poly.length; i++){
    const p = poly[i], q = poly[(i+1) % poly.length], pv = v ? p[0] : p[1], qv = v ? q[0] : q[1];
    if ((pv - e.c)*(qv - e.c) <= 0 && pv !== qv){ const t = (e.c - pv)/(qv - pv), w = v ? p[1] + t*(q[1]-p[1]) : p[0] + t*(q[0]-p[0]); if (w < a) a = w; if (w > b) b = w; }
  }
  if (a > b) return 0;
  return Math.min(b, e.b) - Math.max(a, e.a) > 20 ? depth : 0;
}
/* obstacle segments: static + furniture (rugs ignored) */
function itemSegs(items){
  const out = [];
  items.forEach(it => { if (it.flat) return; partsOf(it).forEach(p => { for (let i = 0; i < p.poly.length; i++){ const a = p.poly[i], b = p.poly[(i+1) % p.poly.length]; out.push([a[0], a[1], b[0], b[1], it.id]); } }); });
  return out;
}
const allSegs = (fl, items) => getStatic(fl).segs.concat(itemSegs(items));

/* ---------- evaluate every rule ---------- */
function evaluate(opt){
  opt = opt || {walk:true};
  const t0 = performance.now(), fl = S.floor, St = getStatic(fl), T = S.o.th, f = H.floors[fl];
  const items = floorItems().filter(i => !i.flat);
  const PI = items.map(it => ({it, parts:partsOf(it).map(p => ({...p, bb:bboxOf([p.poly])}))}));
  const segs = St.segs.concat(itemSegs(items));
  const out = []; let uid = 1;
  const push = o => { o.id = uid++; const rm = roomAt(o.x, o.y, fl); o.room = rm ? rm.id : null; out.push(o); };
  const bbOv = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const nm = it => it.name;
  // A. furniture vs furniture
  for (let i = 0; i < PI.length; i++) for (let j = i+1; j < PI.length; j++){
    const A = PI[i], B = PI[j]; let body = 0, chair = 0, chairOwner = null;
    for (const pa of A.parts) for (const pb of B.parts){
      if (!bbOv(pa.bb, pb.bb)) continue; const pen = satPen(pa.poly, pb.poly); if (pen <= TOL) continue;
      if (pa.k === "body" && pb.k === "body"){ if (pen > body) body = pen; } else if (pen > chair){ chair = pen; chairOwner = pa.k === "chair" ? A.it : B.it; }
    }
    const mx = (A.it.x + B.it.x)/2, my = (A.it.y + B.it.y)/2;
    if (body > 0) push({sev:"red", type:"overlap", item:A.it.id, other:B.it.id, x:mx, y:my, msg:`${nm(A.it)} overlaps ${nm(B.it)} by ${rd(body)} mm`});
    else if (chair > 0){ const o = chairOwner === A.it ? B.it : A.it; push({sev:"amber", type:"chairs", item:chairOwner.id, other:o.id, x:mx, y:my, msg:`Pulled-out chairs at ${nm(chairOwner)} collide with ${nm(o)}`}); }
  }
  // B. furniture vs joinery, fixtures and stairs
  PI.forEach(P => {
    St.joinPolys.forEach(J => {
      if (J.j.z0 && P.it.h <= J.j.z0) return;
      let body = 0, chair = 0; const jb = bboxOf([J.poly]);
      for (const p of P.parts){ if (!bbOv(p.bb, jb)) continue; const pen = satPen(p.poly, J.poly); if (pen > TOL){ if (p.k === "body") body = Math.max(body, pen); else chair = Math.max(chair, pen); } }
      const cx = (J.rect[0] + J.rect[2])/2, cy = (J.rect[1] + J.rect[3])/2;
      if (body > 0) push({sev:"red", type:"overlap", item:P.it.id, x:cx, y:cy, msg:`${nm(P.it)} overlaps ${J.stairs ? "the stairs" : J.j.name} by ${rd(body)} mm`});
      else if (chair > 0) push({sev:"amber", type:"chairs", item:P.it.id, x:cx, y:cy, msg:`Pulled-out chairs at ${nm(P.it)} collide with ${J.stairs ? "the stairs" : J.j.name}`});
    });
  });
  // C. furniture vs walls
  PI.forEach(P => {
    let body = 0, chair = 0, at = null;
    for (const p of P.parts) for (const e of (f.faces || [])){ const d = faceDepth(p, e); if (d > 0){ if (p.k === "body"){ if (d > body){ body = d; at = e; } } else if (d > chair) chair = d; } }
    const L = at ? (at.o === "v" ? [at.c, (at.a + at.b)/2] : [(at.a + at.b)/2, at.c]) : [P.it.x, P.it.y];
    if (body > 0) push({sev:"red", type:"wall", item:P.it.id, x:L[0], y:L[1], msg:`${nm(P.it)} runs into a wall by ${rd(body)} mm`});
    else if (chair > 0) push({sev:"amber", type:"wall", item:P.it.id, x:P.it.x, y:P.it.y, msg:`Pulled-out chairs at ${nm(P.it)} hit a wall`});
  });
  // D. door swings and doorways
  St.doors.forEach(D => {
    PI.forEach(P => {
      if (D.sector){
        let pen = 0; const sb = bboxOf([D.sector]);
        for (const p of P.parts){ if (!bbOv(p.bb, sb)) continue; pen = Math.max(pen, satPen(D.sector, p.poly)); }
        if (pen > TOL) push({sev:"red", type:"door", item:P.it.id, x:D.d.hinge[0], y:D.d.hinge[1], zone:D.sector, msg:`${nm(P.it)} is in the swing of the ${D.d.label}`});
      } else {
        const h = D.d.hinge, c = D.d.closed, w = Math.hypot(c[0]-h[0], c[1]-h[1]) || 1, ux = (c[0]-h[0])/w, uy = (c[1]-h[1])/w, nx = -uy, ny = ux, dp = T.access;
        const zone = [[h[0]-nx*dp, h[1]-ny*dp], [c[0]-nx*dp, c[1]-ny*dp], [c[0]+nx*dp, c[1]+ny*dp], [h[0]+nx*dp, h[1]+ny*dp]];
        let pen = 0; for (const p of P.parts){ if (p.k !== "body") continue; pen = Math.max(pen, satPen(zone, p.poly)); }
        if (pen > TOL) push({sev:"amber", type:"door", item:P.it.id, x:(h[0]+c[0])/2, y:(h[1]+c[1])/2, zone, msg:`${nm(P.it)} blocks the ${D.d.label}`});
      }
    });
  });
  // E. windows and glazed doors
  St.winZ.forEach(Z => {
    const r = zoneRect(Z, Z.door ? T.access : T.winReach), zp = rectPoly(r);
    PI.forEach(P => {
      let hit = false; for (const p of P.parts){ if (p.k !== "body") continue; if (bbOv(p.bb, r) && satPen(zp, p.poly) > TOL) { hit = true; break; } }
      if (!hit) return;
      const sill = Z.w.sill != null ? Z.w.sill : 0;
      if (Z.door) push({sev:"amber", type:"window", item:P.it.id, x:(r[0]+r[2])/2, y:(r[1]+r[3])/2, zone:zp, msg:`${nm(P.it)} blocks the ${Z.w.kind === "stacker" ? "stacker door" : "glazed door"} (${Z.w.label})`});
      else if (P.it.h > sill) push({sev:"amber", type:"window", item:P.it.id, x:(r[0]+r[2])/2, y:(r[1]+r[3])/2, zone:zp, msg:`${nm(P.it)} (${fmt(P.it.h)} high) covers a window with its sill at ${fmt(sill)} (${Z.w.label})`});
    });
  });
  // F. robe / drawer / vanity access
  St.joinPolys.forEach(J => {
    const j = J.j; if (!j.access || !["robe", "bench", "vanity"].includes(j.kind)) return;
    const r = accessRect(j, T.access), zp = rectPoly(r), za = polyArea(zp);
    PI.forEach(P => {
      let area = 0; for (const p of P.parts){ if (p.k !== "body" || !bbOv(p.bb, r)) continue; area = Math.max(area, polyArea(clipRect(p.poly, r))); }
      const frac = area/za; if (frac < .04) return;
      push({sev:frac >= .5 ? "red" : "amber", type:"access", item:P.it.id, x:(r[0]+r[2])/2, y:(r[1]+r[3])/2, zone:zp, msg:`${nm(P.it)} ${frac >= .5 ? "blocks" : "partly blocks"} access to ${j.name} (${T.access} mm in front needed)`});
    });
  });
  // G. beds: side and foot clearance
  PI.forEach(P => {
    const it = P.it; if (it.kind !== "bed") return;
    const hw = it.w/2, hd = it.d/2, ex = new Set([it.id]);
    const ray = (lx, ly, dx, dy, m) => { const o = toWorld(it, lx, ly), dv = rotPt(dx, dy, it.rot); return rayAll(o[0] + dv[0]*.5, o[1] + dv[1]*.5, dv[0], dv[1], m, segs, ex); };
    const best = (arr, run) => { const n = Math.max(1, Math.round(run/STEP)); if (arr.length < n) return Math.min(...arr); let b = 0; for (let i = 0; i + n <= arr.length; i++){ let m = 1e9; for (let k = i; k < i + n; k++) m = Math.min(m, arr[k]); b = Math.max(b, m); } return b; };
    const L = [], R = [], F = [];
    for (let y = -hd + STEP/2; y < hd; y += STEP){ L.push(ray(-hw, y, -1, 0, 1500)); R.push(ray(hw, y, 1, 0, 1500)); }
    for (let x = -hw + STEP/2; x < hw; x += STEP) F.push(ray(x, hd, 0, 1, 1500));
    const bl = best(L, T.bedRun), br = best(R, T.bedRun), bf = best(F, Math.min(T.bedRun, it.w*.6));
    const wide = it.w >= 1300, side = (v, name, lx) => {
      const mid = toWorld(it, lx, 0), zone = [toWorld(it, lx, -hd), toWorld(it, lx + (lx < 0 ? -T.bedSide : T.bedSide), -hd), toWorld(it, lx + (lx < 0 ? -T.bedSide : T.bedSide), hd), toWorld(it, lx, hd)];
      push({sev:sevOf(v, T.bedSide), type:"bed", item:it.id, x:mid[0], y:mid[1], zone, msg:`${nm(it)}: only ${rd(v)} mm beside the ${name} side (${T.bedSide} mm needed)`});
    };
    if (wide){ if (bl < T.bedSide) side(bl, "left", -hw); if (br < T.bedSide) side(br, "right", hw); }
    else if (bl < T.bedSide && br < T.bedSide) side(Math.max(bl, br), bl >= br ? "left" : "right", bl >= br ? -hw : hw);
    if (bf < T.bedFoot){ const m = toWorld(it, 0, hd), zone = [toWorld(it, -hw, hd), toWorld(it, hw, hd), toWorld(it, hw, hd + T.bedFoot), toWorld(it, -hw, hd + T.bedFoot)];
      push({sev:sevOf(bf, T.bedFoot), type:"bed", item:it.id, x:m[0], y:m[1], zone, msg:`${nm(it)}: only ${rd(bf)} mm at the foot of the bed (${T.bedFoot} mm needed)`}); }
  });
  // H. space behind dining chairs (pulled out)
  PI.forEach(P => {
    const it = P.it; if (it.kind !== "dining") return; const ex = new Set([it.id]); let worst = null;
    chairsLocal(it).forEach(c => {
      const n = rotPt(0, -1, c.rot), bk = [c.x + n[0]*CHAIR.d/2, c.y + n[1]*CHAIR.d/2], per = [-n[1], n[0]], dv = rotPt(n[0], n[1], it.rot);
      let d = 3000; [-150, 0, 150].forEach(off => { const o = toWorld(it, bk[0] + per[0]*off + n[0], bk[1] + per[1]*off + n[1]); d = Math.min(d, rayAll(o[0], o[1], dv[0], dv[1], 3000, segs, ex)); });
      if (!worst || d < worst.d) worst = {d, o:toWorld(it, bk[0], bk[1]), dv};
    });
    if (worst && worst.d < T.chairBack){
      const e = [worst.o[0] + worst.dv[0]*T.chairBack, worst.o[1] + worst.dv[1]*T.chairBack], p = [-worst.dv[1]*200, worst.dv[0]*200];
      push({sev:sevOf(worst.d, T.chairBack), type:"chairs", item:it.id, x:worst.o[0], y:worst.o[1], zone:[[worst.o[0]-p[0], worst.o[1]-p[1]], [worst.o[0]+p[0], worst.o[1]+p[1]], [e[0]+p[0], e[1]+p[1]], [e[0]-p[0], e[1]-p[1]]],
        msg:`${nm(it)}: only ${rd(worst.d)} mm behind the dining chairs (${T.chairBack} mm needed)`});
    }
  });
  // I. walkways (route based)
  S.walkMs = 0;
  if (opt.walk){ const w0 = performance.now(); walkIssues(items, push); S.walkMs = performance.now() - w0; }
  else out.push(...(S.issues || []).filter(i => i.type === "walk").map(i => ({...i, id:uid++})));
  S.issues = out; S.evalMs = performance.now() - t0;
  return out;
}

/* ---------- walkway grid ---------- */
const GRID = {};
function floorBox(fl){
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  H.floors[fl].rooms.forEach(r => (r.stud_poly || r.poly).forEach(p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }));
  return [x0 - 300, y0 - 300, x1 + 300, y1 + 300];
}
function fillPoly(arr, G, poly, val){
  let ymin = 1e18, ymax = -1e18; poly.forEach(p => { if (p[1] < ymin) ymin = p[1]; if (p[1] > ymax) ymax = p[1]; });
  const j0 = Math.max(0, Math.ceil((ymin - G.y0)/CELL - .5)), j1 = Math.min(G.h - 1, Math.floor((ymax - G.y0)/CELL - .5));
  for (let j = j0; j <= j1; j++){
    const yc = G.y0 + (j + .5)*CELL, xs = [];
    for (let i = 0, n = poly.length; i < n; i++){ const a = poly[i], b = poly[(i+1) % n]; if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) xs.push(a[0] + (yc - a[1])*(b[0]-a[0])/(b[1]-a[1])); }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2){
      const i0 = Math.max(0, Math.ceil((xs[k] - G.x0)/CELL - .5)), i1 = Math.min(G.w - 1, Math.floor((xs[k+1] - G.x0)/CELL - .5));
      for (let i = i0; i <= i1; i++) arr[j*G.w + i] = val;
    }
  }
}
function edt(obs, w, h){
  const INF = 1e12, f = new Float64Array(w*h), n = Math.max(w, h), v = new Int32Array(n), z = new Float64Array(n + 1), TMP = new Float64Array(n);
  for (let i = 0; i < w*h; i++) f[i] = obs[i] ? 0 : INF;
  const pass = (off, stride, len) => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++){
      let s; const fq = f[off + q*stride] + q*q;
      for (;;){ const p = v[k]; s = (fq - (f[off + p*stride] + p*p))/(2*q - 2*p); if (s <= z[k]) k--; else break; if (k < 0){ k = 0; break; } }
      k++; v[k] = q; z[k] = s; z[k+1] = INF;
    }
    k = 0; const tmp = TMP;
    for (let q = 0; q < len; q++){ while (z[k+1] < q) k++; tmp[q] = (q - v[k])*(q - v[k]) + f[off + v[k]*stride]; }
    for (let q = 0; q < len; q++) f[off + q*stride] = tmp[q];
  };
  for (let x = 0; x < w; x++) pass(x, w, h);
  for (let y = 0; y < h; y++) pass(y*w, 1, w);
  const d = new Float32Array(w*h); for (let i = 0; i < w*h; i++) d[i] = Math.sqrt(f[i]);
  return d;
}
function getGrid(fl){
  if (GRID[fl]) return GRID[fl];
  const f = H.floors[fl], b = floorBox(fl), x0 = Math.floor(b[0]/CELL)*CELL, y0 = Math.floor(b[1]/CELL)*CELL;
  const G = {fl, x0, y0, w:Math.ceil((b[2] - x0)/CELL), h:Math.ceil((b[3] - y0)/CELL)};
  const N = G.w*G.h; G.free = new Uint8Array(N); G.base = new Uint8Array(N); G.ovr = new Uint8Array(N);
  f.rooms.forEach(r => fillPoly(G.free, G, r.stud_poly || r.poly, 1));
  // doorways and glazed openings are passable through the wall
  const seg = (a, c, th) => { const dx = c[0]-a[0], dy = c[1]-a[1], L = Math.hypot(dx, dy) || 1, nx = -dy/L*th, ny = dx/L*th; return [[a[0]-nx, a[1]-ny], [c[0]-nx, c[1]-ny], [c[0]+nx, c[1]+ny], [a[0]+nx, a[1]+ny]]; };
  f.doors.forEach(d => { fillPoly(G.free, G, seg(d.hinge, d.closed, 170), 1); });
  f.windows.forEach(w => { if (w.kind === "stacker" || w.kind === "glazing") fillPoly(G.free, G, seg([w.x0, w.y0], [w.x1, w.y1], 170), 1); });
  getStatic(fl).joinPolys.forEach(J => { if (!(J.j.z0)) fillPoly(G.base, G, J.poly, 1); });
  // anchors
  const A = G.anchors = [], nameOf = (x, y) => { const rm = roomAt(x, y, fl); return rm ? rm.name : "outside"; };
  const clean = s => s.replace(/\s+\d[\d,]*(\s.*)?$/, "");
  f.doors.forEach(d => {
    const h = d.hinge, c = d.closed, mx = (h[0]+c[0])/2, my = (h[1]+c[1])/2; let ux, uy;
    if (d.open){ ux = d.open[0]-h[0]; uy = d.open[1]-h[1]; } else { ux = -(c[1]-h[1]); uy = c[0]-h[0]; }
    const L = Math.hypot(ux, uy) || 1; ux /= L; uy /= L;
    [1, -1].forEach(sg => { const x = mx + sg*ux*520, y = my + sg*uy*520; A.push({x, y, name:`${clean(d.label)} (${nameOf(x, y)})`, door:true}); });
  });
  getStatic(fl).winZ.forEach(Z => { if (!Z.door) return; const mx = Z.horiz ? (Z.a + Z.b)/2 : Z.c + Z.dir*520, my = Z.horiz ? Z.c + Z.dir*520 : (Z.a + Z.b)/2; A.push({x:mx, y:my, name:`${Z.w.kind === "stacker" ? "Stacker door" : "Glazed door"} (${nameOf(mx, my)})`, door:true}); });
  getStatic(fl).joinPolys.forEach(J => {
    const j = J.j;
    if (j.access && ["robe", "bench", "vanity"].includes(j.kind)){ const r = accessRect(j, 600); A.push({x:(r[0]+r[2])/2, y:(r[1]+r[3])/2, name:j.name}); }
    if (J.stairs){ const r = J.rect; A.push({x:(r[0]+r[2])/2, y:r[1] - 450, name:"Stairs"}); }
  });
  // passage overrides: door swings and doorways never count as narrow; a small disc around every anchor too
  getStatic(fl).doors.forEach(D => { if (D.sector) fillPoly(G.ovr, G, D.sector, 1); });
  f.doors.forEach(d => fillPoly(G.ovr, G, seg(d.hinge, d.closed, 170), 1));
  f.windows.forEach(w => { if (w.kind === "stacker" || w.kind === "glazing") fillPoly(G.ovr, G, seg([w.x0, w.y0], [w.x1, w.y1], 170), 1); });
  A.forEach(a => { const pts = []; for (let k = 0; k < 16; k++){ const t = k*Math.PI/8; pts.push([a.x + 350*Math.cos(t), a.y + 350*Math.sin(t)]); } fillPoly(G.ovr, G, pts, 1); });
  // drop anchors that sit in baseline obstacles
  const rb = clearance(G, G.base, null);
  G.anchors = A.filter(a => { const c = cellOf(G, a.x, a.y); a.cell = nearestFree(G, rb.r, c); return a.cell >= 0; });
  G.rBase = rb.r; G.pairBase = bottlenecks(G, rb.r);
  return GRID[fl] = G;
}
const cellOf = (G, x, y) => { const i = Math.floor((x - G.x0)/CELL), j = Math.floor((y - G.y0)/CELL); return (i < 0 || j < 0 || i >= G.w || j >= G.h) ? -1 : j*G.w + i; };
function nearestFree(G, r, c){
  if (c < 0) return -1; const cx = c % G.w, cy = (c/G.w) | 0;
  for (let rad = 0; rad <= 3; rad++) for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++){
    const i = cx + dx, j = cy + dy; if (i < 0 || j < 0 || i >= G.w || j >= G.h) continue; const k = j*G.w + i; if (G.free[k] && r[k] > 20) return k;
  }
  return -1;
}
// clearance radius (mm) from the nearest obstacle for every walkable cell; passage cells are unbounded
function clearance(G, base, furn){
  const N = G.w*G.h, obs = new Uint8Array(N);
  for (let i = 0; i < N; i++) obs[i] = (!G.free[i] || base[i] || (furn && furn[i])) ? 1 : 0;
  const d = edt(obs, G.w, G.h), r = new Float32Array(N);
  for (let i = 0; i < N; i++) r[i] = obs[i] ? 0 : (G.ovr[i] ? 1e5 : Math.max(0, d[i] - .5)*CELL);
  return {r, obs};
}
// widest route between every pair of anchors (union-find over cells in descending clearance)
function bottlenecks(G, r){
  const N = G.w*G.h, A = G.anchors, n = A.length, MINR = 20, res = Array.from({length:n}, () => new Array(n).fill(null));
  const key = new Int16Array(N).fill(-1), buckets = new Int32Array(1002);
  for (let i = 0; i < N; i++) if (r[i] >= MINR){ const k = Math.min(1000, (r[i]/10) | 0); key[i] = k; buckets[k]++; }
  const start = new Int32Array(1002); let acc = 0; for (let k = 1000; k >= 0; k--){ start[k] = acc; acc += buckets[k]; }
  const ord = new Int32Array(acc); for (let i = 0; i < N; i++) if (key[i] >= 0) ord[start[key[i]]++] = i;
  const parent = new Int32Array(N).fill(-1), anchorAt = new Map(); A.forEach((a, i) => { if (!anchorAt.has(a.cell)) anchorAt.set(a.cell, []); anchorAt.get(a.cell).push(i); });
  const lists = new Map(), find = x => { while (parent[x] !== x){ parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const W = G.w, off = [-W-1, -W, -W+1, -1, 1, W-1, W, W+1];
  const union = (a, b, level, cell) => {
    a = find(a); b = find(b); if (a === b) return;
    const la = lists.get(a) || [], lb = lists.get(b) || [];
    for (const i of la) for (const j of lb){ const p = Math.min(i, j), q = Math.max(i, j); res[p][q] = {r:level, cell}; }
    parent[a] = b; if (la.length || lb.length) lists.set(b, la.concat(lb)); lists.delete(a);
  };
  for (let t = 0; t < acc; t++){
    const c = ord[t]; parent[c] = c; if (anchorAt.has(c)) lists.set(c, anchorAt.get(c).slice());
    const cx = c % W;
    for (let k = 0; k < 8; k++){
      const nb = c + off[k]; if (nb < 0 || nb >= N) continue; const nx = nb % W; if (Math.abs(nx - cx) > 1) continue;
      if (parent[nb] < 0) continue; union(c, nb, Math.min(r[c], r[nb]), c);
    }
  }
  return res;
}
function furnMask(G, items){
  const m = new Uint8Array(G.w*G.h);
  items.forEach(it => { if (it.flat) return; partsOf(it).forEach(p => fillPoly(m, G, p.poly, 1)); });
  return m;
}
function walkIssues(items, push){
  const T = S.o.th, G = getGrid(S.floor), fm = furnMask(G, items), cl = clearance(G, G.base, fm), pw = bottlenecks(G, cl.r);
  G.rNow = cl.r; const A = G.anchors, found = [], dead = A.map(a => cl.r[a.cell] < 20);   // anchors covered by furniture are reported by the access rules
  for (let i = 0; i < A.length; i++) for (let j = i+1; j < A.length; j++){
    if (dead[i] || dead[j]) continue;
    const b = G.pairBase[i][j]; if (!b || b.r <= 0) continue;                       // not connected on the bare plan
    const w = pw[i][j], wNow = w ? Math.min(2*w.r, 1e5) : 0, wBase = Math.min(2*b.r, 1e5);
    if (wNow < T.walk && wNow < wBase - 30) found.push({i, j, wNow, wBase, cell:w ? w.cell : b.cell});
  }
  found.sort((p, q) => p.wNow - q.wNow);
  const kept = []; let nBlocked = 0;
  found.forEach(f => {
    if (f.wNow < 1 && ++nBlocked > 3) return;
    const cx = G.x0 + ((f.cell % G.w) + .5)*CELL, cy = G.y0 + (((f.cell/G.w) | 0) + .5)*CELL;
    if (kept.some(k => Math.hypot(k.x - cx, k.y - cy) < 700)) return;
    kept.push({x:cx, y:cy});
    const blocked = f.wNow < 1;
    push({sev:blocked || f.wNow < T.walk*2/3 ? "red" : "amber", type:"walk", x:cx, y:cy, w:rd(f.wNow/10)*10,
      msg: blocked ? `Blocked: no route from ${A[f.i].name} to ${A[f.j].name}` : `Walkway only ${rd(f.wNow/10)*10} mm between ${A[f.i].name} and ${A[f.j].name} (${T.walk} mm needed)`});
  });
}

/* ---------- live distances while dragging ---------- */
function liveDist(moving){
  const ex = new Set(moving.map(i => i.id)), segs = allSegs(S.floor, floorItems().filter(i => !ex.has(i.id))), it = moving[0], res = [];
  [[0,-1],[0,1],[-1,0],[1,0]].forEach(([lx, ly]) => {
    const smp = [];
    if (it.shape === "round") smp.push([lx*it.w/2, ly*it.d/2]);
    else [.06, .25, .5, .75, .94].forEach(k => smp.push(lx === 0 ? [(k - .5)*it.w, ly*it.d/2] : [lx*it.w/2, (k - .5)*it.d]));
    const body = bodyLocal(it); let best = null;
    smp.forEach(sp => {
      if (it.kind === "sofaL" && !inPoly(sp[0] - lx*3, sp[1] - ly*3, body)) return;
      const o = toWorld(it, sp[0], sp[1]), dv = rotPt(lx, ly, it.rot), d = rayAll(o[0] + dv[0]*.5, o[1] + dv[1]*.5, dv[0], dv[1], 4000, segs, null);
      if (!best || d < best.d) best = {d, o, dv};
    });
    if (best && best.d < 4000 && best.d >= 3) res.push({x1:best.o[0], y1:best.o[1], x2:best.o[0] + best.dv[0]*best.d, y2:best.o[1] + best.dv[1]*best.d, d:rd(best.d)});
  });
  return res;
}

/* ---------- measure tool ---------- */
function snapPoint(p){
  const r = 12*cam.s; let best = null, bd = r;
  const chk = (x, y) => { const d = Math.hypot(x - p[0], y - p[1]); if (d < bd){ bd = d; best = [x, y]; } };
  const St = getStatic(S.floor);
  (H.floors[S.floor].rooms).forEach(rm => rm.poly.forEach(q => chk(q[0], q[1])));
  St.joinPolys.forEach(J => J.poly.forEach(q => chk(q[0], q[1])));
  floorItems().forEach(it => { partsOf(it).forEach(pt => pt.poly.forEach(q => chk(q[0], q[1]))); chk(it.x, it.y); });
  if (best) return best;
  St.segs.forEach(s => {                                                 // nearest point on a face or edge
    const dx = s[2]-s[0], dy = s[3]-s[1], L2 = dx*dx + dy*dy; if (!L2) return;
    const t = Math.max(0, Math.min(1, ((p[0]-s[0])*dx + (p[1]-s[1])*dy)/L2)); chk(s[0] + t*dx, s[1] + t*dy);
  });
  return best || p;
}
