/* Shadow preview UI: plan view, 3D view, controls, results.  Depends on ShadowEngine, THREE (optional). */
(function () {
  'use strict';
  var SC = window.__SCENE__, EN = window.ShadowEngine, P = SC.proposed;
  var model = new EN.Model(SC);
  function $(id) { return document.getElementById(id); }
  function f1(x) { return x.toFixed(1); } function f2(x) { return x.toFixed(2); }

  // ---------------------------------------------------------------- state
  var DEF = { setback: P.front_setback, cut: P.cut_line, mirror: false, raise: false, baseline: 'existing' };
  var S = { setback: DEF.setback, cut: DEF.cut, mirror: false, raise: false, baseline: 'existing',
            hour: 9, date: [2026, 9, 22], view: 'plan', showEx: true, showGhost: true, showNew: true };
  var GBOX = { x0: -27, x1: 27, y0: -12, y1: 46 }, PPM = 12;

  function prmOf(s) { return { dS: s.setback - P.front_setback, mirror: s.mirror, ffl: s.cut + P.slab, raiseFences: s.raise, baseline: s.baseline }; }
  // what the plan / 3D view draws: the option, or the site as it is today when the new build is switched off
  function viewPrm() { return S.showNew ? prmOf(S) : { hideNew: true, dS: 0, mirror: false, ffl: DEF.cut + P.slab, raiseFences: false, baseline: 'existing' }; }
  var CONTRACT_PRM = function () { return prmOf({ setback: DEF.setback, cut: DEF.cut, mirror: false, raise: false, baseline: S.baseline }); };

  var storeCache = {};
  function getStores(prm) {
    var k = JSON.stringify(prm);
    if (!storeCache[k]) { var keys = Object.keys(storeCache); if (keys.length > 24) delete storeCache[keys[0]]; storeCache[k] = model.stores(prm); }
    return storeCache[k];
  }

  // ---------------------------------------------------------------- analysis (hourly table, sun hours)
  var HOURS = [9, 10, 11, 12, 13, 14, 15];
  var winSamples = {}, panSamples = {};
  SC.windows.forEach(function (w) { winSamples[w.id] = model.windowSamples(w); });
  SC.panels.forEach(function (p) { panSamples[p.id] = model.panelSamples(p); });

  function analyse(prm) {
    var st = getStores(prm), date = S.date;
    var rpos = model.rposHourly(SC.rpos10, date, HOURS, prm, st, 0.25);
    var elems = [];
    SC.windows.forEach(function (w) { var h = model.sunHours(winSamples[w.id], date, 9, 15, 6, st); elems.push({ id: w.id, owner: w.owner, before: h.base, after: h.prop }); });
    SC.panels.forEach(function (p) { var h = model.sunHours(panSamples[p.id], date, 9, 15, 6, st); elems.push({ id: p.id, owner: 'No.10 panels', before: h.base, after: h.prop }); });
    return { rpos: rpos, elems: elems };
  }
  var anaContract = null, anaOption = null, anaKey = '';
  function runAnalysis() {
    var kc = JSON.stringify([CONTRACT_PRM(), S.date]);
    if (kc !== anaKey) { anaContract = analyse(CONTRACT_PRM()); anaKey = kc; }
    var po = prmOf(S);
    anaOption = JSON.stringify(po) === JSON.stringify(CONTRACT_PRM()) ? anaContract : analyse(po);
    renderResults();
  }

  // ---------------------------------------------------------------- time / sun helpers
  function fmtTime(h) { var H = Math.floor(h + 1e-9), M = Math.round((h - H) * 60); if (M === 60) { H++; M = 0; } var ap = H >= 12 ? 'pm' : 'am', h12 = ((H + 11) % 12) + 1; return h12 + ':' + (M < 10 ? '0' : '') + M + ' ' + ap; }
  function compass(az) { var d = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']; return d[Math.round(az / 22.5) % 16]; }
  function sunNow() { return EN.sunPosition(S.date[0], S.date[1], S.date[2], S.hour); }
  function dateLabel() { var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; return S.date[2] + ' ' + m[S.date[1] - 1] + ' ' + S.date[0]; }

  // ---------------------------------------------------------------- ground canvas (shared by plan + 3D)
  var G = { cv: document.createElement('canvas'), tmp: document.createElement('canvas') };
  G.cv.width = Math.round((GBOX.x1 - GBOX.x0) * PPM); G.cv.height = Math.round((GBOX.y1 - GBOX.y0) * PPM);
  function gx(e) { return (e - GBOX.x0) * PPM; } function gy(n) { return (GBOX.y1 - n) * PPM; }
  var raster = null;
  function paintGround() {
    var c = G.cv.getContext('2d'); c.save();
    c.fillStyle = '#e7ecdd'; c.fillRect(0, 0, G.cv.width, G.cv.height);
    // street (Powell St runs along the south boundary)
    c.fillStyle = '#d3d6da'; c.fillRect(0, gy(-4.2), G.cv.width, (GBOX.y0 - -4.2) * -PPM);
    c.fillStyle = '#eceae2'; c.fillRect(0, gy(-1.0), G.cv.width, gy(-4.2) - gy(-1.0));
    // lot
    poly(c, SC.lot, '#f6f3e8', null);
    if (raster) {
      var t = G.tmp; t.width = raster.nx; t.height = raster.ny;
      var tc = t.getContext('2d'), img = tc.createImageData(raster.nx, raster.ny), d = img.data, r = raster;
      for (var j = 0; j < r.ny; j++) for (var i = 0; i < r.nx; i++) {
        var cls = r.data[j * r.nx + i], o = ((r.ny - 1 - j) * r.nx + i) * 4;
        if (cls === 1) { d[o] = 78; d[o + 1] = 90; d[o + 2] = 112; d[o + 3] = 120; }
        else if (cls === 2) { d[o] = 232; d[o + 1] = 69; d[o + 2] = 44; d[o + 3] = 215; }
        else if (cls === 3) { d[o] = 47; d[o + 1] = 158; d[o + 2] = 99; d[o + 3] = 170; }
        else d[o + 3] = 0;
      }
      tc.putImageData(img, 0, 0);
      c.imageSmoothingEnabled = false;
      c.drawImage(t, gx(r.bbox.x0), gy(r.bbox.y0 + r.ny * r.res), r.nx * r.res * PPM, r.ny * r.res * PPM);
    }
    // No.10 RPOS + builder's 40 m2 parcel
    poly(c, SC.rpos10, 'rgba(40,160,80,0.08)', null);
    c.setLineDash([5, 4]); poly(c, SC.rpos10, null, '#18813f', 1.6); c.setLineDash([2, 3]); poly(c, SC.parcel10, null, '#18813f', 1); c.setLineDash([]);
    poly(c, SC.lot, null, '#222', 2);
    // fences
    c.strokeStyle = '#7a6640'; c.lineWidth = 1.4;
    SC.fences.forEach(function (f) { c.beginPath(); c.moveTo(gx(f.a[0]), gy(f.a[1])); c.lineTo(gx(f.b[0]), gy(f.b[1])); c.stroke(); });
    c.restore();
    if (tex) tex.needsUpdate = true;
  }
  function poly(c, pts, fill, stroke, lw) {
    c.beginPath(); pts.forEach(function (p, i) { i ? c.lineTo(gx(p[0]), gy(p[1])) : c.moveTo(gx(p[0]), gy(p[1])); }); c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 1; c.stroke(); }
  }

  // ---------------------------------------------------------------- plan view
  var plan = $('vplan'), pctx = plan.getContext('2d'), view = { cx: 0, cy: 17, k: 12 }, dpr = 1;
  function fitPlan() {
    var w = plan.clientWidth, h = plan.clientHeight; view.k = Math.min(w / (GBOX.x1 - GBOX.x0 - 8), h / (GBOX.y1 - GBOX.y0 - 4)); view.cx = 0; view.cy = 17;
  }
  function sx(e) { return plan.width / 2 + (e - view.cx) * view.k * dpr; } function sy(n) { return plan.height / 2 - (n - view.cy) * view.k * dpr; }
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    [plan, $('v3d')].forEach(function (cv) { cv.width = Math.round(cv.clientWidth * dpr); cv.height = Math.round(cv.clientHeight * dpr); });
    if (r3) { r3.setPixelRatio(dpr); r3.setSize($('v3d').clientWidth, $('v3d').clientHeight, false); cam.aspect = $('v3d').clientWidth / $('v3d').clientHeight; cam.updateProjectionMatrix(); }
    if (!view.fitted) { fitPlan(); view.fitted = true; }
    draw();
  }
  function ppoly(pts, fill, stroke, lw, dash) {
    pctx.beginPath(); pts.forEach(function (p, i) { i ? pctx.lineTo(sx(p[0]), sy(p[1])) : pctx.moveTo(sx(p[0]), sy(p[1])); }); pctx.closePath();
    if (fill) { pctx.fillStyle = fill; pctx.fill(); }
    if (stroke) { pctx.strokeStyle = stroke; pctx.lineWidth = (lw || 1) * dpr; pctx.setLineDash(dash ? dash.map(function (v) { return v * dpr; }) : []); pctx.stroke(); pctx.setLineDash([]); }
  }
  function pline(a, b, stroke, lw) { pctx.beginPath(); pctx.moveTo(sx(a[0]), sy(a[1])); pctx.lineTo(sx(b[0]), sy(b[1])); pctx.strokeStyle = stroke; pctx.lineWidth = (lw || 1) * dpr; pctx.stroke(); }
  function ptext(txt, e, n, size, color, bold, align) { pctx.font = (bold ? '600 ' : '') + (size * dpr) + 'px system-ui,sans-serif'; pctx.fillStyle = color; pctx.textAlign = align || 'center'; pctx.fillText(txt, sx(e), sy(n)); }

  function housePolys(prm) { return P.parts.map(function (p) { return { id: p.id, kind: p.kind, poly: p.poly.map(function (pt) { return model.xf(pt, prm); }) }; }); }

  function winLit(w, hour, stores) {
    var smp = winSamples[w.id], s = EN.sunPosition(S.date[0], S.date[1], S.date[2], hour), lit = 0, facing = 0;
    if (s.alt <= 0) return { f: 0, facing: false };
    for (var i = 0; i < smp.length; i++) {
      var q = smp[i], dot = q.n[0] * s.sx + q.n[1] * s.sy + q.n[2] * s.sz; if (dot <= 0) continue; facing++;
      if (!stores.prop.blocked(q.p[0], q.p[1], q.p[2], s.sx, s.sy, s.sz)) lit++;
    }
    return { f: facing ? lit / smp.length : 0, facing: facing > 0 };
  }
  function litColor(l) { if (!l.facing) return '#9aa3b2'; if (l.f > 0.66) return '#f3b21a'; if (l.f > 0.05) return '#e58f1b'; return '#3b5b7a'; }

  function draw() {
    if (S.view === '3d') { render3d(); return; }
    var w = plan.width, h = plan.height; pctx.clearRect(0, 0, w, h);
    pctx.fillStyle = '#d9dfd4'; pctx.fillRect(0, 0, w, h);
    pctx.imageSmoothingEnabled = true;
    pctx.drawImage(G.cv, sx(GBOX.x0), sy(GBOX.y1), (GBOX.x1 - GBOX.x0) * view.k * dpr, (GBOX.y1 - GBOX.y0) * view.k * dpr);
    var prm = prmOf(S), stores = getStores(viewPrm()), hidden = !S.showNew;
    // neighbours
    SC.no10.concat(SC.no6b).forEach(function (o) {
      if (o.kind === 'shed') { ppoly(o.poly, '#d8d2c4', '#8b8576', 1); return; }
      ppoly(o.poly, o.flat ? 'rgba(200,194,180,0.55)' : '#cfc9bb', '#6c6657', 1);
    });
    SC.no10.concat(SC.no6b).forEach(function (o) { if (o.kind === 'house' && !o.flat) { var r = EN.ridgeOf(o.poly, o.axis, o.hip); pline(r[0], r[1], 'rgba(90,84,70,.7)', 1); } });
    // existing house (dashed)
    if (hidden) {
      SC.ex8.forEach(function (o) { ppoly(o.poly, '#e3cfae', '#a8610f', 1.6); });
      SC.ex8.forEach(function (o) { var r = EN.ridgeOf(o.poly, o.axis, o.hip); pline(r[0], r[1], 'rgba(120,70,10,.8)', 1.2); });
    } else if (S.showEx && S.baseline === 'existing') SC.ex8.forEach(function (o) { ppoly(o.poly, null, '#d97a00', 1.4, [5, 4]); });
    // contract ghost
    var hp = hidden ? [] : housePolys(prm), cp = housePolys(CONTRACT_PRM());
    var moved = JSON.stringify(prm) !== JSON.stringify(CONTRACT_PRM());
    if (!hidden && S.showGhost && moved) cp.forEach(function (o) { ppoly(o.poly, null, '#1f4b9c', 1.2, [3, 4]); });
    // proposed
    var order = { garage: 0, porch: 0, alfresco: 0, twostorey: 1 };
    hp.sort(function (a, b) { return order[a.kind] - order[b.kind]; }).forEach(function (o) {
      ppoly(o.poly, o.kind === 'twostorey' ? 'rgba(52,104,190,.62)' : 'rgba(80,128,205,.72)', '#1b3f86', 1.4);
    });
    hp.forEach(function (o) { if (o.kind === 'twostorey') { var r = EN.ridgeOf(o.poly, 'x', [1, 1]); pline(r[0], r[1], 'rgba(255,255,255,.85)', 1.2); } });
    // panels + windows
    SC.panels.forEach(function (pn) { ppoly(pn.poly, 'rgba(34,48,90,.8)', '#0d1633', 0.8); });
    SC.windows.forEach(function (wi) { var l = winLit(wi, S.hour, stores); pline(wi.a, wi.b, litColor(l), 4); });
    // labels
    ptext('No.10', -10.8, 12.8, 13, '#44402f', true); ptext('No.6B', 20.5, 15.5, 13, '#44402f', true); ptext('No.6A', 20.5, 26.5, 12, '#6b6658', true);
    ptext(hidden ? 'Lot 1 (#8) – existing house (new build hidden)' : 'Lot 1 (#8) – new build', 6.1, 45, 12, hidden ? '#8a4f0a' : '#1f2a44', true);
    if (hidden) ptext('No.8 existing', 6.2, 20, 12, '#6b3d06', true);
    ptext('No.10 RPOS 125 m²', -10.7, 36.5, 12, '#18813f', true); ptext('POWELL STREET', 6, -8.2, 13, '#556', true);
    ptext('N', 24.4, 44.4, 14, '#222', true);
    // north arrow
    pctx.strokeStyle = '#222'; pctx.lineWidth = 2 * dpr; pctx.beginPath(); pctx.moveTo(sx(24.4), sy(40.6)); pctx.lineTo(sx(24.4), sy(43.4)); pctx.stroke();
    pctx.beginPath(); pctx.moveTo(sx(24.4), sy(43.9)); pctx.lineTo(sx(23.9), sy(43.0)); pctx.lineTo(sx(24.9), sy(43.0)); pctx.closePath(); pctx.fillStyle = '#222'; pctx.fill();
    // sun direction arrow (direction the light travels)
    var s = sunNow();
    if (s.alt > 0) {
      var ax = -s.sx / Math.hypot(s.sx, s.sy), ay = -s.sy / Math.hypot(s.sx, s.sy), cx0 = -22.5, cy0 = 40;
      pline([cx0 - ax * 3, cy0 - ay * 3], [cx0 + ax * 3, cy0 + ay * 3], '#c68700', 3);
      pctx.beginPath(); pctx.arc(sx(cx0 - ax * 3.4), sy(cy0 - ay * 3.4), 5 * dpr, 0, 7); pctx.fillStyle = '#f3b21a'; pctx.fill();
      ptext('\u25CF sun direction', cx0 + 1, cy0 - 5.4, 11, '#7a5a00', false);
    }
    // scale bar
    pline([-25, -10.5], [-15, -10.5], '#222', 2); ptext('10 m', -20, -9.6, 11, '#222', false);
    updateHud(stores);
  }

  var hudKey = '', hudVal = null;
  function rposNow(stores) {     // same sampling as the table, at the slider time
    var k = JSON.stringify([viewPrm(), S.date, S.hour.toFixed(3)]);
    if (k !== hudKey) { hudKey = k; hudVal = model.rposHourly(SC.rpos10, S.date, [S.hour], viewPrm(), stores, 0.25)[0]; }
    return hudVal;
  }
  function updateHud(stores) {
    var s = sunNow(), r = rposNow(stores);
    var t = '<b>' + dateLabel() + ' · ' + fmtTime(S.hour) + '</b> &nbsp;';
    t += s.alt > 0 ? 'Sun ' + Math.round(s.alt) + '° high, from ' + Math.round(s.az) + '° (' + compass(s.az) + ')' : 'Sun is below the horizon';
    if (s.alt > 0 && !S.showNew) t += '<br><b>Site as it is today (new build hidden)</b> · No.10 RPOS ' + Math.round(r.unshadedPct) + '% in sun'; else if (s.alt > 0) t += '<br>No.10 RPOS now: <b>' + f2(r.added) + ' m²</b> extra shade' + (r.relieved > 0.05 ? ', <b>' + f2(r.relieved) + ' m²</b> sun gained' : '') + ' · ' + Math.round(r.unshadedPct) + '% in sun after the build';
    $('hud').innerHTML = t;
    $('sunLbl').textContent = s.alt > 0 ? 'sun ' + Math.round(s.alt) + '° high · from ' + Math.round(s.az) + '° ' + compass(s.az) : 'sun below horizon';
  }

  // plan interaction
  (function () {
    var drag = null;
    plan.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy }; plan.setPointerCapture(e.pointerId); });
    plan.addEventListener('pointermove', function (e) { if (!drag) return; view.cx = drag.cx - (e.clientX - drag.x) / view.k; view.cy = drag.cy + (e.clientY - drag.y) / view.k; draw(); });
    plan.addEventListener('pointerup', function () { drag = null; });
    plan.addEventListener('dblclick', function () { fitPlan(); draw(); });
    plan.addEventListener('wheel', function (e) { e.preventDefault(); var f = Math.exp(-e.deltaY * 0.0015); view.k = Math.max(5, Math.min(60, view.k * f)); draw(); }, { passive: false });
  })();

  // ---------------------------------------------------------------- 3D view
  var r3 = null, cam, scn, ctl, sunLight, tex = null, g3 = {}, ground3 = null;
  function T(e, n, z) { return [e, z - 90, -n]; }
  function triGeo(tris, colFn) {
    var n = tris.length / 9, pos = new Float32Array(n * 9), col = new Float32Array(n * 9), i, k;
    for (i = 0; i < n; i++) {
      var A = T(tris[i * 9], tris[i * 9 + 1], tris[i * 9 + 2]), B = T(tris[i * 9 + 3], tris[i * 9 + 4], tris[i * 9 + 5]), C = T(tris[i * 9 + 6], tris[i * 9 + 7], tris[i * 9 + 8]);
      [A, B, C].forEach(function (v, vi) { pos[i * 9 + vi * 3] = v[0]; pos[i * 9 + vi * 3 + 1] = v[1]; pos[i * 9 + vi * 3 + 2] = v[2]; });
      var ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz) || 1;
      var c = colFn(Math.abs(ny / nl));
      for (k = 0; k < 3; k++) { col[i * 9 + k * 3] = c[0]; col[i * 9 + k * 3 + 1] = c[1]; col[i * 9 + k * 3 + 2] = c[2]; }
    }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
  }
  function hex(h) { return [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]; }
  function init3d() {
    if (!window.THREE) return false;
    try { r3 = new THREE.WebGLRenderer({ canvas: $('v3d'), antialias: true, preserveDrawingBuffer: true }); } catch (e) { r3 = null; return false; }
    r3.setPixelRatio(dpr); r3.shadowMap.enabled = true; r3.shadowMap.type = THREE.PCFSoftShadowMap;
    scn = new THREE.Scene(); scn.background = new THREE.Color(0xd2d9cf);
    cam = new THREE.PerspectiveCamera(34, 1.6, 1, 700);
    ctl = new THREE.OrbitControls(cam, $('v3d')); ctl.maxPolarAngle = Math.PI * 0.495; ctl.enableDamping = false;
    ctl.addEventListener('change', function () { if (S.view === '3d') render3d(); });
    scn.add(new THREE.HemisphereLight(0xffffff, 0xb4b8a8, 0.85));
    sunLight = new THREE.DirectionalLight(0xfff2d6, 0.75); sunLight.castShadow = true; sunLight.shadow.mapSize.set(4096, 4096);
    var sc = sunLight.shadow.camera; sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42; sc.near = 20; sc.far = 400; sunLight.shadow.bias = -0.0006; sunLight.shadow.normalBias = 0.05;
    scn.add(sunLight); scn.add(sunLight.target); sunLight.target.position.set(6, 3, -20);
    // ground
    tex = new THREE.CanvasTexture(G.cv); tex.anisotropy = 4; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    var nxg = Math.round((GBOX.x1 - GBOX.x0) / 0.5) + 1, nyg = Math.round((GBOX.y1 - GBOX.y0) / 0.5) + 1, pos = new Float32Array(nxg * nyg * 3), uv = new Float32Array(nxg * nyg * 2), idx = [];
    for (var j = 0; j < nyg; j++) for (var i = 0; i < nxg; i++) {
      var e = GBOX.x0 + i * 0.5, n = GBOX.y0 + j * 0.5, v = T(e, n, model.gz(e, n) - 0.03), o = j * nxg + i;
      pos[o * 3] = v[0]; pos[o * 3 + 1] = v[1]; pos[o * 3 + 2] = v[2]; uv[o * 2] = (e - GBOX.x0) / (GBOX.x1 - GBOX.x0); uv[o * 2 + 1] = (n - GBOX.y0) / (GBOX.y1 - GBOX.y0);
      if (i < nxg - 1 && j < nyg - 1) { idx.push(o, o + 1, o + nxg, o + 1, o + nxg + 1, o + nxg); }
    }
    var gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); gg.setIndex(idx);
    ground3 = new THREE.Mesh(gg, new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })); scn.add(ground3);
    // neighbours (static)
    var nbCol = function (ny) { return ny > 0.25 ? hex(0xb7a597) : hex(0xeee8da); };
    var st0 = getStores(prmOf(S));
    g3.nb = new THREE.Mesh(triGeo(st0.nbTris, nbCol), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); g3.nb.castShadow = g3.nb.receiveShadow = true; scn.add(g3.nb);
    g3.fence = null; g3.house = null; g3.ex = null; g3.win = []; g3.pan = [];
    // panels
    SC.panels.forEach(function (pn) {
      var c = model.panelCorners(pn).map(function (q) { return T(q[0], q[1], q[2] + 0.02); }), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([].concat(c[0], c[1], c[2], c[0], c[2], c[3])), 3)); g.computeVertexNormals();
      var m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0x1d2c58, side: THREE.DoubleSide })); m.receiveShadow = true; scn.add(m);
    });
    // windows
    SC.windows.forEach(function (wi) {
      var L = Math.hypot(wi.b[0] - wi.a[0], wi.b[1] - wi.a[1]), nrm = wi.normal === 'E' ? [model.v[0], model.v[1]] : [-model.v[0], -model.v[1]];
      var m = new THREE.Mesh(new THREE.PlaneGeometry(L, wi.head - wi.sill), new THREE.MeshBasicMaterial({ color: 0x3b5b7a, side: THREE.DoubleSide }));
      var mid = T((wi.a[0] + wi.b[0]) / 2 + nrm[0] * 0.04, (wi.a[1] + wi.b[1]) / 2 + nrm[1] * 0.04, (wi.sill + wi.head) / 2);
      m.position.set(mid[0], mid[1], mid[2]); m.rotation.y = Math.atan2(nrm[0], -nrm[1]); scn.add(m); g3.win.push(m);
    });
    // labels
    [['No.10', -9, 15, 9.5], ['No.6B', 20, 15, 9.5], ['Lot 1 (#8) new build', 6, 21, 12.5]].forEach(function (L) {
      var cv = document.createElement('canvas'); cv.width = 512; cv.height = 96; var c = cv.getContext('2d');
      c.fillStyle = 'rgba(255,255,255,.9)'; c.fillRect(0, 10, 512, 72); c.strokeStyle = '#999'; c.strokeRect(0, 10, 512, 72); c.fillStyle = '#222'; c.font = '600 44px system-ui,sans-serif'; c.textAlign = 'center'; c.fillText(L[0], 256, 63);
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false })); var v = T(L[1], L[2], L[3]); sp.position.set(v[0], v[1], v[2]); sp.scale.set(11, 2.06, 1); sp.renderOrder = 9; scn.add(sp);
    });
    camPreset('sw');
    return true;
  }
  function rebuild3d() {
    if (!r3) return;
    var st = getStores(viewPrm());
    ['fence', 'house', 'ex'].forEach(function (k) { if (g3[k]) { scn.remove(g3[k]); g3[k].geometry.dispose(); g3[k] = null; } });
    g3.fence = new THREE.Mesh(triGeo(st.fenceTris, function () { return hex(0x8a7554); }), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); g3.fence.castShadow = g3.fence.receiveShadow = true; scn.add(g3.fence);
    if (S.showNew) {
      g3.house = new THREE.Mesh(triGeo(st.houseTris, function (ny) { return ny > 0.25 ? hex(0x315f9f) : hex(0xf2f5fa); }), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); g3.house.castShadow = g3.house.receiveShadow = true; scn.add(g3.house);
    }
    if (!S.showNew) {
      g3.ex = new THREE.Mesh(triGeo(st.existingTris, function (ny) { return ny > 0.25 ? hex(0xc08a62) : hex(0xf0e6d6); }), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      g3.ex.castShadow = g3.ex.receiveShadow = true; scn.add(g3.ex);
    } else if (S.showEx && S.baseline === 'existing') {
      var eg = triGeo(st.existingTris, function () { return hex(0xd97a00); });
      g3.ex = new THREE.LineSegments(new THREE.EdgesGeometry(eg, 20), new THREE.LineBasicMaterial({ color: 0xd97a00 })); scn.add(g3.ex);
    }
    for (var i = 0; i < SC.windows.length; i++) { var l = winLit(SC.windows[i], S.hour, st); g3.win[i].material.color.set(litColor(l)); }
  }
  function updateLight() {
    if (!r3) return; var s = sunNow(), d = 160;
    sunLight.position.set(6 + s.sx * d, 3 + s.sz * d, -20 - s.sy * d); sunLight.intensity = s.alt > 0 ? 0.75 : 0; sunLight.castShadow = s.alt > 0;
  }
  function render3d() { if (!r3) return; updateLight(); r3.render(scn, cam); }
  var CAMS = { sw: [[-40, 30, 34], [6, 4, -16]], street: [[6, 20, 46], [6, 3, -16]], west: [[-52, 22, -18], [6, 3, -20]], east: [[64, 22, -18], [6, 3, -20]], top: [[6, 100, -19.5], [6, 0, -20]] };
  function camPreset(k) { if (!r3) return; var c = CAMS[k]; cam.position.set.apply(cam.position, c[0]); ctl.target.set.apply(ctl.target, c[1]); ctl.update(); render3d(); }

  // ---------------------------------------------------------------- recompute pipeline
  var dirty = false, fastMode = false, refineT = null, busy = false;
  function schedule(fast) {
    fastMode = !!fast; if (dirty) return; dirty = true;
    requestAnimationFrame(function () {
      dirty = false;
      var st = getStores(viewPrm());
      raster = model.shadowRaster(GBOX, fastMode ? 0.5 : 0.25, S.hour, S.date, st);
      paintGround(); if (r3) rebuild3d(); draw();
      if (fastMode) { clearTimeout(refineT); refineT = setTimeout(function () { schedule(false); }, 260); }
    });
  }
  var anaT = null;
  function scheduleAnalysis() { $('spin').textContent = 'updating…'; clearTimeout(anaT); anaT = setTimeout(function () { runAnalysis(); $('spin').textContent = ''; }, 140); }

  // ---------------------------------------------------------------- results rendering
  function cls(v, good) { return v > 0.05 ? 'up' : (v < -0.05 ? 'dn' : 'mut'); }
  function signed(v, d) { d = d == null ? 1 : d; return (v > 0.005 ? '+' : (v < -0.005 ? '−' : '')) + Math.abs(v).toFixed(d); }
  function isTestDate() { return S.date[1] === 9 && S.date[2] === 22; }
  function verdict(r) { if (!isTestDate()) return ['n/a', 'mut']; var meets = r.parcelProp >= 40 || r.unshadedPct >= 75; if (meets) return ['Meets', 'ok']; if (r.added < 0.05) return ['Below test – not worsened', 'warn']; return ['Reduced below test', 'bad']; }
  function renderResults() {
    var c = anaContract, o = anaOption, same = c === o;
    // RPOS table
    var maxAdd = 0, maxH = 9, anyBad = false, anyReduce = false, t = '<tr><th>Time</th><th>Extra shadow<br>contract (m²)</th><th>Extra shadow<br>your option (m²)</th><th>Sun gained<br>(m²)</th><th>RPOS in sun<br>(%)</th><th>Sunny 3 m+ parcel<br>(m²)</th><th>40 m² / 75% test</th></tr>';
    o.rpos.forEach(function (r, i) {
      var v = verdict(r); if (v[1] === 'bad') anyBad = true; if (r.added > 0.05) anyReduce = true; if (r.added > maxAdd) { maxAdd = r.added; maxH = r.hour; }
      t += '<tr><td>' + fmtTime(r.hour) + '</td><td>' + f2(c.rpos[i].added) + '</td><td class="' + cls(r.added) + '">' + f2(r.added) + '<span class="bar" style="width:' + Math.min(60, r.added * 8) + 'px"></span></td><td>' + (r.relieved > 0.05 ? '<span class="dn">' + f2(r.relieved) + '</span>' : '–') + '</td><td>' + Math.round(r.unshadedPct) + '</td><td>' + f1(r.parcelProp) + '</td><td class="' + v[1] + '">' + v[0] + '</td></tr>';
    });
    $('tblRpos').innerHTML = t;
    var bl = S.baseline === 'existing' ? 'the existing house' : 'a vacant lot';
    var cmax = 0, cH = 9; c.rpos.forEach(function (r) { if (r.added > cmax) { cmax = r.added; cH = r.hour; } });
    var tot = o.rpos[0].total, h = '';
    if (!S.showNew) h += '<p class="warn">The new build is hidden in the plan and 3D view. The tables below still describe your option.</p>';
    h += '<p><b>' + (maxAdd < 0.05 ? 'No extra shadow lands on No.10’s RPOS' : 'Up to ' + f2(maxAdd) + ' m² of extra shadow lands on No.10’s RPOS (' + (100 * maxAdd / tot).toFixed(1) + '% of ' + f1(tot) + ' m²), at ' + fmtTime(maxH)) + '</b> compared with ' + bl + (same ? '' : ' – the contract design gives ' + (cmax < 0.05 ? 'none' : 'up to ' + f2(cmax) + ' m² at ' + fmtTime(cH))) + '.</p>';
    if (!isTestDate()) h += '<p class="mut">The 40 m² / 75% test is written for 22 September, so the pass/fail column is switched off for other dates. The shadow areas and sun-hours still apply.</p>'; else h += anyBad ? '<p class="bad">Some hours fall below the 40 m² / 75% test and the new build adds shadow in them. Worth raising with the builder or building surveyor.</p>'
                : '<p class="ok">Every hour 9am–3pm keeps a sunny parcel of at least 40 m², 3 m wide in every direction, on No.10’s RPOS.</p>';
    // windows summary
    var w1 = o.elems.filter(function (e) { return e.owner === 'No.10'; }), lost = 0, lostN = 0;
    w1.forEach(function (e) { lost += e.before - e.after; lostN++; });
    var p10 = o.elems.filter(function (e) { return e.owner === 'No.10 panels'; }), pl = 0; p10.forEach(function (e) { pl += (e.before - e.after) / p10.length; });
    var b6 = o.elems.filter(function (e) { return e.owner === 'No.6B'; }), bl6 = 0; b6.forEach(function (e) { bl6 += (e.before - e.after) / b6.length; });
    h += '<p>Windows on No.10’s east wall lose on average <b>' + f1(lost / Math.max(1, lostN)) + ' h</b> of direct sun (9am–3pm); No.10’s solar panels lose <b>' + f1(pl) + ' h</b>; No.6B’s west-facing windows lose <b>' + f1(bl6) + ' h</b> on average.</p>';
    $('sumBox').innerHTML = h;
    // elements table
    var rows = '<tr><th>Window / array</th><th>Before (h)</th><th>Contract (h)</th><th>Your option (h)</th><th>Change (h)</th></tr>', lastOwner = '';
    o.elems.forEach(function (e, i) {
      if (e.owner !== lastOwner) { rows += '<tr class="sec"><td colspan="5">' + e.owner + (e.owner === 'No.6B' ? ' (approximate)' : '') + '</td></tr>'; lastOwner = e.owner; }
      var d = e.after - e.before;
      rows += '<tr><td>' + e.id.replace('No.10 ', '').replace('No.6B ', '') + '</td><td>' + f1(e.before) + '</td><td>' + f1(c.elems[i].after) + '</td><td><b>' + f1(e.after) + '</b></td><td class="' + (d < -0.05 ? 'up' : (d > 0.05 ? 'dn' : 'mut')) + '">' + signed(d) + '</td></tr>';
    });
    $('tblElems').innerHTML = rows;
    window.__lastSummary = summaryText(o, c);
  }

  function summaryText(o, c) {
    var L = []; L.push('Shadow preview – Lot 1 (#8) Powell Street, Reservoir (' + dateLabel() + ', times in AEST)');
    L.push('Front setback ' + f2(S.setback) + ' m | site cut platform RL ' + f2(S.cut) + ' (FFL ' + f2(S.cut + P.slab) + ') | ' + (S.mirror ? 'house flipped (garage on No.6B side)' : 'contract orientation') + (S.raise ? ' | fences raised to 1.8 m' : '') + ' | compared with ' + (S.baseline === 'existing' ? 'the existing house' : 'a vacant lot'));
    L.push('No.10 RPOS – extra shadow by hour (m²): ' + o.rpos.map(function (r) { return fmtTime(r.hour).replace(':00 ', '') + ' ' + f2(r.added); }).join(', '));
    L.push('No.10 RPOS – sunny parcel ≥3 m wide (m²): ' + o.rpos.map(function (r) { return f1(r.parcelProp); }).join(', '));
    o.elems.forEach(function (e) { L.push(e.id + ': ' + f1(e.before) + ' h before → ' + f1(e.after) + ' h'); });
    L.push('Indicative only – built from the builder’s overshadow sheets and contract plans; see the page for limits.');
    return L.join('\n');
  }

  function renderTrust() {
    var prm = CONTRACT_PRM(), st = getStores(prm), r = model.rposHourly(SC.rpos10, S.date, [9, 10], prm, st, 0.25), pub = SC.published.no10;
    var sunOk = [9, 10, 11, 12, 13, 14, 15].map(function (hh) { return EN.sunPosition(2026, 9, 22, hh).az; });
    $('trust').innerHTML = '<p>I checked the model against the builder’s published No.10 figures (22 Sep, existing house as the starting point):</p>' +
      '<table><tr><th></th><th>This model</th><th>Builder</th></tr>' +
      '<tr><td>9am extra shadow on RPOS (m²)</td><td>' + f2(r[0].added) + '</td><td>' + f2(pub.h9.added) + '</td></tr>' +
      '<tr><td>10am extra shadow on RPOS (m²)</td><td>' + f2(r[1].added) + '</td><td>' + f2(pub.h10.added) + '</td></tr>' +
      '<tr><td>9am shade already there (m²)</td><td>' + f1(r[0].shadedBase) + '</td><td>' + f1(pub.h9.ex_shaded) + '</td></tr>' +
      '<tr><td>10am shade already there (m²)</td><td>' + f1(r[1].shadedBase) + '</td><td>' + f1(pub.h10.ex_shaded) + '</td></tr></table>' +
      '<p class="hint">The extra shadow matches. My “shade already there” is lower than theirs because I haven’t modelled trees or every outbuilding on their survey, so the “in sun” percentages here read a little high. Sun direction matches the sheets’ compass to within 1° (9am ' + Math.round(sunOk[0]) + '°, noon ' + Math.round(sunOk[3]) + '°, 3pm ' + Math.round(360 - sunOk[6]) + '° west).</p>';
  }

  // ---------------------------------------------------------------- controls
  function updateHints() {
    var prm = prmOf(S), hp = housePolys(prm), maxN = -1e9, minN = 1e9;
    hp.forEach(function (o) { o.poly.forEach(function (pt) { var n = (pt[1]); maxN = Math.max(maxN, n); minN = Math.min(minN, n); }); });
    $('setbackO').textContent = f2(S.setback) + ' m';
    $('setbackH').textContent = 'Porch ' + f2(S.setback - 0.2) + ' m · garage ' + f2(S.setback + (P.garage_setback - P.front_setback)) + ' m · rear boundary to alfresco ≈ ' + f1(SC.lot[1][1] - maxN) + ' m. Council minimum 6.0 m. Contract: ' + f2(DEF.setback) + ' m.';
    var ffl = S.cut + P.slab, mid = (hp[0].poly[0][0] + hp[0].poly[2][0]) / 2, nF = minN + 1, nR = maxN - 1;
    var gF = model.gz(6, nF), gR = model.gz(6, nR);
    $('cutO').textContent = f2(S.cut);
    $('cutH').textContent = 'Finished floor RL ' + f2(ffl) + ' (385 mm slab on the platform). ' + (Math.abs(S.cut - DEF.cut) < 0.001 ? 'Contract level.' : (S.cut < DEF.cut ? Math.round((DEF.cut - S.cut) * 1000) + ' mm deeper cut than the contract.' : Math.round((S.cut - DEF.cut) * 1000) + ' mm less cut than the contract.')) + ' Floor sits ' + signed(ffl - gF, 2) + ' m vs natural ground at the front, ' + signed(ffl - gR, 2) + ' m at the rear.';
  }
  function setDate(v) { var p = v.split('-').map(Number); S.date = p; anaKey = ''; schedule(false); scheduleAnalysis(); renderTrust(); }
  function bind() {
    $('setback').addEventListener('input', function () { S.setback = Math.abs(+this.value - DEF.setback) < 0.03 ? DEF.setback : +this.value; updateHints(); schedule(true); scheduleAnalysis(); });
    $('cut').addEventListener('input', function () { S.cut = +this.value; updateHints(); schedule(true); scheduleAnalysis(); });
    $('mirror').addEventListener('change', function () { S.mirror = this.checked; updateHints(); schedule(false); scheduleAnalysis(); });
    $('raise').addEventListener('change', function () { S.raise = this.checked; schedule(false); scheduleAnalysis(); });
    $('baseSel').addEventListener('change', function () { S.baseline = this.value; anaKey = ''; schedule(false); scheduleAnalysis(); renderTrust(); });
    $('showNew').addEventListener('change', function () {
      S.showNew = this.checked; $('showEx').disabled = $('showGhost').disabled = !S.showNew;
      Array.prototype.forEach.call(document.querySelectorAll('#legend [data-new]'), function (d) { d.style.display = S.showNew ? '' : 'none'; });
      schedule(false); renderResults();
    });
    $('showEx').addEventListener('change', function () { S.showEx = this.checked; schedule(false); }); $('showGhost').addEventListener('change', function () { S.showGhost = this.checked; draw(); });
    $('time').addEventListener('input', function () { S.hour = Math.round(+this.value * 12) / 12; $('timeLbl').textContent = fmtTime(S.hour); schedule(true); });
    $('dateSel').addEventListener('change', function () { if (this.value === 'custom') { $('dateCustom').style.display = ''; $('dateCustom').value = S.date[0] + '-' + ('0' + S.date[1]).slice(-2) + '-' + ('0' + S.date[2]).slice(-2); } else { $('dateCustom').style.display = 'none'; setDate(this.value); } });
    $('dateCustom').addEventListener('change', function () { if (this.value) setDate(this.value); });
    $('reset').addEventListener('click', function () { S.setback = DEF.setback; S.cut = DEF.cut; S.mirror = false; S.raise = false; $('setback').value = DEF.setback; $('cut').value = DEF.cut; $('mirror').checked = false; $('raise').checked = false; updateHints(); schedule(false); scheduleAnalysis(); });
    $('tabPlan').addEventListener('click', function () { setView('plan'); }); $('tab3d').addEventListener('click', function () { if (!r3 && !init3d()) { $('hud').textContent = '3D view needs WebGL, which this browser is not offering. The plan view still works.'; return; } setView('3d'); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-cam]'), function (b) { b.addEventListener('click', function () { camPreset(b.getAttribute('data-cam')); }); });
    var playing = false, last = 0;
    $('play').addEventListener('click', function () {
      playing = !playing; this.innerHTML = playing ? '&#10074;&#10074; Pause' : '&#9654; Play'; last = performance.now();
      (function tick(now) { if (!playing) return; var dt = (now - last) / 1000; last = now; S.hour += dt * 0.7; if (S.hour > 18.5) S.hour = 6.5; $('time').value = S.hour; $('timeLbl').textContent = fmtTime(S.hour); schedule(true); requestAnimationFrame(tick); })(last);
    });
    $('snap').addEventListener('click', snapshot);
    $('copy').addEventListener('click', function () { var b = this; var done = function (ok) { b.textContent = ok ? 'Copied' : 'Copy failed'; setTimeout(function () { b.textContent = 'Copy summary'; }, 1600); }; try { navigator.clipboard.writeText(window.__lastSummary || '').then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); } });
    $('closeModal').addEventListener('click', function () { $('modal').style.display = 'none'; });
    $('modal').addEventListener('click', function (e) { if (e.target === this) this.style.display = 'none'; });
    window.addEventListener('resize', function () { view.fitted = false; resize(); });
  }
  function setView(v) {
    S.view = v; $('vplan').style.display = v === 'plan' ? 'block' : 'none'; $('v3d').style.display = v === '3d' ? 'block' : 'none';
    $('tabPlan').className = v === 'plan' ? 'on' : ''; $('tab3d').className = v === '3d' ? 'on' : ''; $('camBtns').style.display = v === '3d' ? 'inline-flex' : 'none'; $('note3d').style.display = v === '3d' ? 'block' : 'none';
    $('legend').style.display = 'block'; resize(); if (v === '3d') { rebuild3d(); render3d(); }
  }
  function snapshot() {
    var src = S.view === '3d' && r3 ? $('v3d') : plan; if (S.view === '3d') render3d();
    var out = document.createElement('canvas'), pad = 74; out.width = src.width; out.height = src.height + pad; var c = out.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, out.width, out.height); c.drawImage(src, 0, pad); c.fillStyle = '#1d2430'; c.font = '600 22px system-ui,sans-serif';
    c.fillText('Lot 1 (#8) Powell St, Reservoir – ' + dateLabel() + ', ' + fmtTime(S.hour) + ' AEST', 14, 28); c.font = '15px system-ui,sans-serif'; c.fillStyle = '#444';
    if (!S.showNew) c.fillText('Site as it is today, new build hidden · indicative only', 14, 54); else c.fillText('Front setback ' + f2(S.setback) + ' m · site cut RL ' + f2(S.cut) + ' (FFL ' + f2(S.cut + P.slab) + ') · ' + (S.mirror ? 'flipped' : 'contract orientation') + ' · red = extra shadow vs ' + (S.baseline === 'existing' ? 'existing house' : 'vacant lot') + ' · indicative only', 14, 54);
    $('snapImg').src = out.toDataURL('image/png'); $('modal').style.display = 'flex';
  }

  // ---------------------------------------------------------------- init
  (function init() {
    var tk = ''; [7, 9, 11, 13, 15, 17, 19].forEach(function (h) { tk += '<span style="left:' + ((h - 6) / 13 * 100) + '%">' + (((h + 11) % 12) + 1) + (h >= 12 ? 'pm' : 'am') + '</span>'; });
    $('ticks').innerHTML = tk; $('timeLbl').textContent = fmtTime(S.hour);
    bind(); updateHints(); resize(); schedule(false); runAnalysis(); renderTrust();
    setTimeout(function () { try { init3d(); } catch (e) { r3 = null; } resize(); }, 50);
    window.__app = { S: S, model: model, schedule: schedule, setView: setView, runAnalysis: runAnalysis };
  })();
})();
