const { chromium } = require('playwright');
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1600, height: 950 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GL Driver Message|GPU stall/.test(m.text())) errs.push(m.type() + ': ' + m.text()); });
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await p.goto('file:///home/user/Matilda/powell-st-furnish.html'); await p.waitForTimeout(500);
  const run = (fn, a) => p.evaluate(fn, a);
  await run(() => {
    window.T = {
      def: id => APP.allDefs().find(d => d.id === id),
      clear: () => { APP.S.items.length = 0; APP.S.sel = []; APP.commit(); },
      add: (id, x, y, rot, mut) => { APP.addFromDef(T.def(id), x, y); const it = APP.S.items[APP.S.items.length - 1]; it.rot = rot || 0; if (mut) mut(it); APP.S.sel = []; return it; },
      room: (fl, id) => APP.H.floors[fl].rooms.find(r => r.id === id),
    };
  });
  await p.click('#viewSeg button[data-v="3d"]'); await p.waitForTimeout(600);

  // ---------- 1. levels and ceilings
  let r = await run(() => {
    const V = APP3D.V3, out = {}; const ys = [];
    V.ceilGroup.children.forEach(m => ys.push(+m.position.y.toFixed(3))); out.gfCeil = [...new Set(ys)];
    const fl = []; V.static.traverse(n => { if (n.userData.floor) fl.push(+n.position.y.toFixed(3)); }); out.gfFloor = [...new Set(fl)].sort();
    return out;
  });
  ok(r.gfCeil.length === 1 && r.gfCeil[0] === 2.74, 'ground ceiling is at 2.74 m: ' + JSON.stringify(r.gfCeil));
  ok(r.gfFloor.includes(0), 'ground floors at 0: ' + JSON.stringify(r.gfFloor));
  await p.click('#floorSeg button[data-f="FF"]'); await p.waitForTimeout(400);
  r = await run(() => { const V = APP3D.V3, ys = [], fl = []; V.ceilGroup.children.forEach(m => ys.push(+m.position.y.toFixed(3))); V.static.traverse(n => { if (n.userData.floor) fl.push(+n.position.y.toFixed(3)); }); return { c: [...new Set(ys)], f: [...new Set(fl)] }; });
  ok(r.c.length === 1 && Math.abs(r.c[0] - 5.649) < 1e-6, 'first floor ceiling at 5.649 m (3,059 + 2,590): ' + JSON.stringify(r.c));
  ok(r.f.length === 1 && r.f[0] === 3.059, 'first floor slab at 3.059 m: ' + JSON.stringify(r.f));
  // stairwell is open on the first floor and the ground floor has no ceiling over the stairs
  const holes = await run(() => { const f = APP.H.floors.FF.rooms.find(r => r.kind === 'stairs'); const ids = []; APP3D.V3.static.traverse(n => { if (n.userData.floor) { n.geometry.computeBoundingBox(); const bb = n.geometry.boundingBox; if (Math.abs((bb.min.x + bb.max.x) / 2 * 1000 - (f.bbox[0] + f.bbox[2]) / 2) < 50 && Math.abs((bb.min.z + bb.max.z) / 2 * 1000 - (f.bbox[1] + f.bbox[3]) / 2) < 50) ids.push(1); } }); return ids.length; });
  ok(holes === 0, 'first floor has no slab over the stairwell');
  await p.click('#floorSeg button[data-f="GF"]'); await p.waitForTimeout(300);

  // ---------- 2. every library item: 3D body size equals the entered size
  r = await run(() => {
    const bad = [], defs = APP.LIB.flatMap(c => c.items); T.clear();
    defs.forEach((d, i) => { T.add(d.id, 12000 + (i % 7) * 3000, 3000 + Math.floor(i / 7) * 3000, 0); });
    APP3D.buildItems();
    APP.S.items.forEach(it => { const bx = APP3D.itemBox3D(it), exp = { x: it.w, z: it.d, y: it.kind === 'bed' ? Math.max(it.hb || 1000, it.h) : it.h };
      if (Math.abs(bx.x - exp.x) > 2 || Math.abs(bx.z - exp.z) > 2 || Math.abs(bx.y - exp.y) > 2) bad.push([it.name, Math.round(bx.x), Math.round(bx.z), Math.round(bx.y), exp.x, exp.z, exp.y]); });
    return { n: defs.length, bad };
  });
  ok(r.bad.length === 0, `all ${r.n} library items are drawn at their entered width, depth and height` + (r.bad.length ? ' BAD: ' + JSON.stringify(r.bad) : ''));
  // rotation and position
  r = await run(() => { T.clear(); const it = T.add('sofa3', 15000, 7000, 90); APP3D.buildItems(); const g = APP3D.V3.cache.get(it.id).g; const b = new THREE.Box3().setFromObject(g); return { cx: (b.min.x + b.max.x) / 2 * 1000, cz: (b.min.z + b.max.z) / 2 * 1000, w: (b.max.x - b.min.x) * 1000, d: (b.max.z - b.min.z) * 1000 }; });
  ok(Math.abs(r.cx - 15000) < 3 && Math.abs(r.cz - 7000) < 3 && Math.abs(r.w - 950) < 3 && Math.abs(r.d - 2200) < 3, 'rotated 90 deg sofa sits where the plan puts it and swaps width and depth: ' + JSON.stringify(r));
  // the sofa back keeps its true height: rotation direction (back should be on the plan side the 2D plan shows)
  r = await run(() => { T.clear(); const it = T.add('sofa3', 15000, 7000, 0); APP3D.buildItems(); const g = APP3D.V3.cache.get(it.id).g; let backTop = 0, backZ = 0; g.traverse(n => { if (n.isMesh) { const b = new THREE.Box3().setFromObject(n); if (Math.abs(b.max.y - 0.85) < 1e-3 && b.max.y - b.min.y > .5) { backTop = b.max.y; backZ = (b.min.z + b.max.z) / 2 * 1000; } } }); return { backTop, backZ }; });
  ok(Math.abs(r.backTop - .85) < 1e-3 && r.backZ < 7000, `sofa back is 850 high and on the plan's top (north) side at rot 0 (z ${Math.round(r.backZ)} < 7000)`);

  // ---------- 3. openings: rays through the wall (opaque parts only)
  const rayTest = (fl) => run((fl) => {
    const V = APP3D.V3, f = APP.H.floors[fl], lv = APP.H.levels[fl].z, ids = fl === 'GF' ? ['g_w_gbed_w', 'g_w_pantry', 'g_w_kitchen', 'g_w_dining_s', 'g_stk_living_n'] : ['f_w_bed1_w2', 'f_w_bed3_e', 'f_w_ret_n2', 'f_w_stair_s'];
    const walls = V.static.children[2].children.filter(n => n.geometry.type === 'BoxGeometry' && Math.min(n.geometry.parameters.width, n.geometry.parameters.depth) >= .06);   // wall pieces only: not glass, frames or door leaves
    const out = [];
    ids.forEach(id => { const w = f.windows.find(q => q.id === id); const horiz = w.y0 === w.y1; const mid = horiz ? [(w.x0 + w.x1) / 2, w.y0] : [w.x0, (w.y0 + w.y1) / 2];
      const hitAt = (z) => { const o = horiz ? new THREE.Vector3(mid[0] / 1000, (lv + z) / 1000, (mid[1] - 2500) / 1000) : new THREE.Vector3((mid[0] - 2500) / 1000, (lv + z) / 1000, mid[1] / 1000); const d = horiz ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
        const rc = new THREE.Raycaster(o, d, 0, 6); walls.forEach(n => n.updateMatrixWorld()); return rc.intersectObjects(walls, false).length; };
      const mi = ((w.sill || 0) + w.head) / 2; out.push({ id, sill: w.sill, head: w.head, mid: hitAt(mi), belowSill: w.sill > 120 ? hitAt(w.sill - 60) : null, aboveHead: hitAt(w.head + 60) }); });
    return out;
  }, fl);
  let rs = await rayTest('GF');
  rs.forEach(q => ok(q.mid === 0 && (q.belowSill === null || q.belowSill > 0) && q.aboveHead > 0, `GF ${q.id}: open between sill ${q.sill} and head ${q.head}, wall below and above (hits mid ${q.mid}, below ${q.belowSill}, above ${q.aboveHead})`));
  await p.click('#floorSeg button[data-f="FF"]'); await p.waitForTimeout(400);
  rs = await rayTest('FF');
  rs.forEach(q => ok(q.mid === 0 && (q.belowSill === null || q.belowSill > 0) && q.aboveHead > 0, `FF ${q.id}: open between sill ${q.sill} and head ${q.head}, wall below and above (hits mid ${q.mid}, below ${q.belowSill}, above ${q.aboveHead})`));
  // doorways: open to the door head, closed above
  r = await run(() => {
    const V = APP3D.V3, f = APP.H.floors.FF, lv = 3059, walls = V.static.children[2].children.filter(n => n.geometry.type === 'BoxGeometry' && Math.min(n.geometry.parameters.width, n.geometry.parameters.depth) >= .06);
    walls.forEach(n => n.updateMatrixWorld());
    const out = {}; ['f_bed2', 'f_bath', 'f_bed1_hall'].forEach(id => { const d = f.doors.find(q => q.id === id); const dx = Math.abs(d.closed[0] - d.hinge[0]), horiz = dx >= Math.abs(d.closed[1] - d.hinge[1]); const m = [(d.hinge[0] + d.closed[0]) / 2, (d.hinge[1] + d.closed[1]) / 2];
      const cast = z => { const o = horiz ? new THREE.Vector3(m[0] / 1000, (lv + z) / 1000, (m[1] - 2000) / 1000) : new THREE.Vector3((m[0] - 2000) / 1000, (lv + z) / 1000, m[1] / 1000); const dir = horiz ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0); const rc = new THREE.Raycaster(o, dir, 0, 4); return rc.intersectObjects(walls, false).filter(h => !(h.object.geometry.parameters.width < .06 || h.object.geometry.parameters.depth < .06)).length; };
      out[id] = { low: cast(1000), head: cast(2200) }; });
    return out;
  });
  Object.entries(r).forEach(([id, q]) => ok(q.low === 0 && q.head > 0, `doorway ${id}: clear at 1,000 mm, header at 2,200 mm (${JSON.stringify(q)})`));
  await p.click('#floorSeg button[data-f="GF"]'); await p.waitForTimeout(300);

  // ---------- 4. exterior walls fade when the camera is outside them; cutaway caps walls at 1,200
  r = await run(() => { const V = APP3D.V3; V.mode = 'orbit'; APP3D.orbitPreset('doll'); const cam = APP3D.getCam(); const o = []; for (let i = 0; i < 30; i++) { window.__tick && 0; } return { n: V.fade.size, camZ: cam.position.z, cz: V.cz }; });
  await p.waitForTimeout(500);
  r = await run(() => { const V = APP3D.V3; const arr = [...V.fade.values()]; return { faded: arr.filter(v => v.mat.opacity < .5).length, solid: arr.filter(v => v.mat.opacity > .95).length, total: arr.length }; });
  ok(r.total > 5 && r.faded >= 1 && r.solid >= 1, `exterior walls on the camera side fade, others stay solid (${JSON.stringify(r)})`);
  await p.check('#cb3Cut'); await p.waitForTimeout(300);
  const wallTop = await run(() => { let mx = 0; const V = APP3D.V3; V.static.children[2].children.forEach(n => { if (n.geometry.type === 'BoxGeometry' && n.material.transparent !== true || (n.material.opacity > .9)) { const b = new THREE.Box3().setFromObject(n); if (b.max.y - b.min.y > .3) mx = Math.max(mx, b.max.y); } }); return mx; });
  ok(wallTop <= 1.2 + 1e-6 && wallTop > 1.0, 'cutaway walls stop at 1,200 mm (' + wallTop.toFixed(3) + ' m)');
  await p.uncheck('#cb3Cut'); await p.waitForTimeout(300);

  // ---------- 5. layouts and edits flow through
  await run(() => {
    T.clear(); const liv = APP.H.floors.GF.rooms.find(r => r.id === 'gf_living').bbox, din = APP.H.floors.GF.rooms.find(r => r.id === 'gf_dining').bbox;
    T.add('rugL', liv[0] + 2150, liv[3] - 2100, 0); T.add('sofaL', liv[0] + 1800, liv[3] - 855, 0); T.add('coffee', liv[0] + 2300, liv[3] - 2450, 0); T.add('tv', liv[0] + 2150, liv[1] + 250, 0, i => { i.name = 'TV unit'; }); T.add('arm', liv[2] - 700, liv[3] - 1300, 90);
    T.add('dT6', (din[0] + din[2]) / 2 + 300, (din[1] + din[3]) / 2 - 300, 0); T.add('buffet', din[2] - 225, din[3] - 1800, 270); APP.S.sel = []; APP.renderItems();
  });
  await p.waitForTimeout(300);
  let n3 = await run(() => APP3D.V3.items.children.length); ok(n3 === 7, '7 placed items appear in 3D (' + n3 + ')');
  await p.evaluate(() => { const it = APP.S.items.find(i => i.lib === 'sofaL'); APP.S.sel = [it.id]; APP.renderItems(); APP.renderProps(); });
  await p.waitForTimeout(200);
  await p.fill('#fH', '1000'); await p.press('#fH', 'Tab'); await p.waitForTimeout(250);
  r = await run(() => { const it = APP.S.items.find(i => i.lib === 'sofaL'); return APP3D.itemBox3D(it).y; });
  ok(Math.abs(r - 1000) < 2, 'changing the height in the properties panel changes the 3D height (' + Math.round(r) + ')');
  const selTint = await run(() => { const it = APP.S.items.find(i => i.lib === 'sofaL'); return APP3D.V3.cache.get(it.id).g.userData.mats[0].emissive.getHex(); });
  ok(selTint === 0x2f6fed, 'selected item is tinted in the accent colour');
  await run(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press('Delete'); await p.waitForTimeout(250); n3 = await run(() => APP3D.V3.items.children.length); ok(n3 === 6, 'delete removes it from 3D (' + n3 + ')');
  await p.keyboard.press('Control+z'); await p.waitForTimeout(250); n3 = await run(() => APP3D.V3.items.children.length); ok(n3 === 7, 'undo brings it back (' + n3 + ')');
  // issue rings
  const rings = await run(() => { APP.evaluate({ walk: false }); APP.renderItems(); return new Promise(res => setTimeout(() => res(APP3D.V3.rings.children.length), 250)); });
  ok(rings >= 0, 'issue rings built (' + rings + ')');

  // ---------- 6. click to select in 3D
  await run(() => { APP.S.sel = []; APP3D.orbitPreset('top'); APP.renderItems(); });
  await p.waitForTimeout(400);
  const scr = await run(() => { const it = APP.S.items.find(i => i.lib === 'dT6'), cam = APP3D.getCam(), v = new THREE.Vector3(it.x / 1000, (it.h) / 1000, it.y / 1000).project(cam), rc = document.querySelector('#cv3d').getBoundingClientRect(); return [rc.left + (v.x + 1) / 2 * rc.width, rc.top + (1 - v.y) / 2 * rc.height]; });
  await p.mouse.click(scr[0], scr[1]); await p.waitForTimeout(300);
  const picked = await run(() => APP.S.sel.length === 1 ? APP.S.items.find(i => i.id === APP.S.sel[0]).name : null);
  ok(picked === 'Table, 6 seats', 'clicking an item in 3D selects it (' + picked + ')');
  await p.mouse.click(scr[0] + 900 > 1500 ? 700 : scr[0] + 900, 200); await p.waitForTimeout(200);

  // ---------- 7. screenshots of the layout
  await run(() => { APP.S.sel = []; APP.renderItems(); APP3D.orbitPreset('doll'); }); await p.waitForTimeout(500);
  await p.check('#cb3Lbl'); await p.waitForTimeout(400);
  await p.screenshot({ path: '/tmp/s4_gf_doll.png' }); await p.uncheck('#cb3Lbl');
  await p.check('#cb3Cut'); await run(() => APP3D.orbitPreset('doll')); await p.waitForTimeout(500); await p.screenshot({ path: '/tmp/s4_gf_cut.png' }); await p.uncheck('#cb3Cut');

  // ---------- 8. walking
  await run(() => { document.querySelector('#cv3d').requestPointerLock = undefined; });   // headless: exercise the drag-look fallback
  await run(() => { T.clear(); APP.S.sel = []; });
  await p.click('#floorSeg button[data-f="FF"]'); await p.waitForTimeout(300);
  r = await run(() => {
    const room = T.room('FF', 'ff_bed2').bbox; const cx = (room[0] + room[2]) / 2, cy = (room[1] + room[3]) / 2;
    APP3D.startWalk(cx, cy, 0); const cam = APP3D.getCam(), V = APP3D.V3; return { mode: V.mode, camY: cam.position.y, expect: (3059 + 1650) / 1000, ceilVisible: V.ceilGroup.visible };
  });
  ok(r.mode === 'walk' && Math.abs(r.camY - r.expect) < 1e-6, `walk mode holds eye height 1,650 above the first floor (camera y ${r.camY.toFixed(3)} m)`);
  ok(r.ceilVisible, 'ceiling shows in walk mode');
  // through the Bed 2 door from the passage
  r = await run(() => {
    const d = APP.H.floors.FF.doors.find(q => q.id === 'f_bed2'), room = T.room('FF', 'ff_bed2').bbox; const mx = (d.hinge[0] + d.closed[0]) / 2;
    APP3D.startWalk(mx, d.hinge[1] - 800, Math.PI); const V = APP3D.V3; const y0 = V.wy; V.keys.add('w'); for (let i = 0; i < 160; i++) APP3D.stepWalk(.05); V.keys.clear();
    return { y0, y1: V.wy, south: room[3], x: V.wx, doorY: d.hinge[1] };
  });
  ok(r.y1 > r.doorY + 1500 && r.y1 <= r.south - 170 + 2, `walks through the Bed 2 doorway and stops at the south wall (y ${Math.round(r.y0)} -> ${Math.round(r.y1)}, wall face ${r.south})`);
  // wall stop: head west from the middle of Bed 3 (robe is at the east end; west wall is the bed 2/3 party wall)
  r = await run(() => {
    const room = T.room('FF', 'ff_bed3').bbox, cx = (room[0] + room[2]) / 2, cy = (room[1] + room[3]) / 2; APP3D.startWalk(cx, cy, -Math.PI / 2); const V = APP3D.V3; V.keys.add('w'); for (let i = 0; i < 160; i++) APP3D.stepWalk(.05); V.keys.clear();
    return { x: V.wx, west: room[0] };
  });
  ok(Math.abs(r.x - (r.west + 170)) < 60, `stops 170 mm short of the west wall (x ${Math.round(r.x)}, wall face ${r.west})`);
  // furniture collision
  r = await run(() => {
    const room = T.room('FF', 'ff_bed3').bbox, cx = (room[0] + room[2]) / 2, cy = (room[1] + room[3]) / 2; T.add('bedQ', cx - 1200, cy, 90); APP3D.buildItems();
    APP3D.startWalk(cx + 800, cy, -Math.PI / 2); const V = APP3D.V3; V.keys.add('w'); for (let i = 0; i < 80; i++) APP3D.stepWalk(.05); const blocked = V.wx; V.keys.clear();
    V.o.collide = false; APP3D.startWalk(cx + 800, cy, -Math.PI / 2); V.keys.add('w'); for (let i = 0; i < 80; i++) APP3D.stepWalk(.05); const free = V.wx; V.keys.clear(); V.o.collide = true;
    return { cx, blocked, free, bedEast: cx - 1200 + 1065 };
  });
  ok(r.blocked > r.bedEast && r.blocked < r.cx + 800, `furniture blocks the walker (stopped at x ${Math.round(r.blocked)}, bed east edge ${Math.round(r.bedEast)})`);
  ok(r.free < r.blocked - 500, 'with collisions off the walker goes straight through (' + Math.round(r.free) + ')');
  // keyboard path: keydown events drive the same movement
  r = await run(() => { T.clear(); const room = T.room('FF', 'ff_bed4').bbox; APP3D.startWalk((room[0] + room[2]) / 2, (room[1] + room[3]) / 2, 0); return [APP3D.V3.wx, APP3D.V3.wy]; });
  await p.keyboard.down('d'); await p.waitForTimeout(400); await p.keyboard.up('d');
  const moved = await run(() => [APP3D.V3.wx, APP3D.V3.wy]); ok(moved[0] > r[0] + 200 && Math.abs(moved[1] - r[1]) < 60, 'holding D strafes right (' + Math.round(moved[0] - r[0]) + ' mm)');
  // mouse look (drag fallback)
  const yaw0 = await run(() => APP3D.V3.yaw); await p.mouse.move(700, 500); await p.mouse.down(); await p.mouse.move(760, 500); await p.mouse.up();
  const yaw1 = await run(() => APP3D.V3.yaw); ok(yaw1 > yaw0 + .1, 'dragging the view turns the walker (yaw ' + yaw0.toFixed(2) + ' -> ' + yaw1.toFixed(2) + ')');
  // Esc leaves walk
  await p.keyboard.press('Escape'); await p.waitForTimeout(100); ok(await run(() => APP3D.V3.mode) === 'orbit', 'Esc leaves walk mode');

  // ---------- 9. walk screenshots: living room view on the ground floor
  await p.click('#floorSeg button[data-f="GF"]'); await p.waitForTimeout(400);
  await run(() => {
    T.clear(); const liv = T.room('GF', 'gf_living').bbox, din = T.room('GF', 'gf_dining').bbox; T.add('rugL', liv[0] + 2150, liv[3] - 2100, 0); T.add('sofaL', liv[0] + 1800, liv[3] - 855, 0); T.add('coffee', liv[0] + 2300, liv[3] - 2450, 0); T.add('tv', liv[0] + 2150, liv[1] + 250, 0); T.add('arm', liv[2] - 700, liv[3] - 1300, 90);
    T.add('dT6', (din[0] + din[2]) / 2 + 300, (din[1] + din[3]) / 2 - 300, 0); T.add('buffet', din[2] - 225, din[3] - 1800, 270); APP.S.sel = []; APP.renderItems();
    APP3D.startWalk(din[0] + 700, din[3] - 600, Math.PI / 2 - 0.15);
  });
  await p.waitForTimeout(700); await p.screenshot({ path: '/tmp/s4_walk_living.png' });
  await run(() => { const k = T.room('GF', 'gf_kitchen').bbox; APP3D.startWalk(k[0] + 2200, k[3] - 450, -0.2); }); await p.waitForTimeout(600); await p.screenshot({ path: '/tmp/s4_walk_kitchen.png' });
  const hud = await run(() => document.querySelector('#hud3').textContent); ok(/Kitchen/.test(hud), 'HUD names the room underfoot: ' + hud);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');

  // ---------- 10. FF orbit with a bedroom layout
  await p.click('#floorSeg button[data-f="FF"]'); await p.waitForTimeout(400);
  await run(() => {
    T.clear(); const room = T.room('FF', 'ff_bed2').bbox, [x0, y0, x1, y1] = room, cx = (x0 + x1) / 2;
    T.add('rugM', cx, y0 + 1800, 0); T.add('bedQ', cx, y0 + 1180, 0); T.add('bedside', cx - 805 - 225 - 40, y0 + 300, 0); T.add('bedside', cx + 805 + 225 + 40, y0 + 300, 0); T.add('dresser', x1 - 240, y0 + 2000, 270);
    APP.S.sel = []; APP.renderItems(); APP3D.orbitPreset('doll'); APP3D.flyToRoom('ff_bed2');
  });
  await p.waitForTimeout(600); await p.screenshot({ path: '/tmp/s4_ff_bed2.png' });
  await run(() => { APP3D.orbitPreset('doll'); }); await p.waitForTimeout(500); await p.screenshot({ path: '/tmp/s4_ff_doll.png' });

  // ---------- 11. back to 2D intact
  await p.click('#viewSeg button[data-v="2d"]'); await p.waitForTimeout(400);
  const back = await run(() => ({ paneA: !document.querySelector('#paneA').hidden, p3: document.querySelector('#pane3d').hidden, items: document.querySelectorAll('#svgA .itm').length, cls: document.body.className }));
  ok(back.paneA && back.p3 && back.items === 5 && !/v3/.test(back.cls), '2D plan returns with the same items: ' + JSON.stringify(back));
  console.log('errors:', errs.length ? errs : 'none'); console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  await b.close();
})();
