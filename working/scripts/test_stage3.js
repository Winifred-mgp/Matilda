const { chromium } = require('playwright');
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 950 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await p.goto('file:///home/user/Matilda/powell-st-furnish.html');
  await p.waitForTimeout(500);

  // helpers inside the page
  await p.evaluate(() => {
    window.T = {
      def: id => APP.allDefs().find(d => d.id === id),
      clear: () => { APP.S.items.length = 0; APP.S.sel = []; APP.commit(); },
      add: (id, x, y, rot, mut) => { APP.addFromDef(T.def(id), x, y); const it = APP.S.items[APP.S.items.length - 1]; it.rot = rot || 0; if (mut) mut(it); APP.S.sel = []; return it; },
      room: (fl, id) => APP.H.floors[fl].rooms.find(r => r.id === id),
      ev: (walk) => APP.evaluate({ walk: walk !== false }),
      types: (list) => list.map(i => i.type + ':' + i.sev).sort().join(', '),
    };
  });
  const run = async (fn, arg) => p.evaluate(fn, arg);

  // ---------- 1. empty plan has no problems
  let r = await run(() => { T.clear(); return T.ev().length; });
  ok(r === 0, 'empty plan has no problems');

  // ---------- 2. overlap vs flush (GF living)
  r = await run(() => {
    T.clear(); const L = T.room('GF', 'gf_living').bbox; const y = (L[1] + L[3]) / 2, x = L[0] + 1500;
    const a = T.add('sofa3', x, y, 0), c = T.add('coffee', x + 200, y + 400, 0);         // clearly overlapping
    const ov = T.ev().filter(i => i.type === 'overlap');
    T.clear(); const s1 = T.add('sofa3', x, y, 0), s2 = T.add('sofa3', x, y + 950, 0);    // flush, touching
    const flush = T.ev().filter(i => i.type === 'overlap').length;
    return { ov: ov.map(i => i.sev + ' ' + i.msg), flush };
  });
  ok(r.ov.length === 1 && r.ov[0].startsWith('red'), 'overlapping furniture is red: ' + JSON.stringify(r.ov));
  ok(r.flush === 0, 'furniture touching flush is not an overlap');

  // ---------- 3. rug does not count; sofa on rug is fine
  r = await run(() => { T.clear(); const L = T.room('GF', 'gf_living').bbox, y = (L[1] + L[3]) / 2, x = L[0] + 2000; T.add('rugM', x, y, 0); T.add('sofa3', x, y, 0); T.add('coffee', x, y + 1400, 0); return T.ev().filter(i => i.type === 'overlap').length; });
  ok(r === 0, 'rugs are not obstacles');

  // ---------- 4. wall: flush vs poking in (guest bed west wall)
  r = await run(() => {
    T.clear(); const B = T.room('GF', 'gf_guestbed').bbox, y = (B[1] + B[3]) / 2;
    T.add('sofa3', B[0] + 475, y, 90);                                   // rot 90: depth runs E-W, flush against the west face
    const flush = T.ev().filter(i => i.type === 'wall').length;
    APP.S.items[0].x -= 60; const poke = T.ev().filter(i => i.type === 'wall');
    return { flush, poke: poke.map(i => i.sev + ' ' + i.msg) };
  });
  ok(r.flush === 0, 'sofa flush to a wall is fine');
  ok(r.poke.length === 1 && r.poke[0].startsWith('red') && /60 mm/.test(r.poke[0]), 'sofa 60 mm into a wall is red: ' + JSON.stringify(r.poke));

  // ---------- 5. door swing (FF Bed 2 door: hinge (11935,7050), swings south)
  await p.click('#floorSeg button[data-f="FF"]'); await p.waitForTimeout(150);
  r = await run(() => {
    T.clear(); T.add('chair', 12150, 7350, 0); const inSwing = T.ev().filter(i => i.type === 'door').map(i => i.sev + ' ' + i.msg);
    APP.S.items[0].x = 13900; APP.S.items[0].y = 9000; const out = T.ev().filter(i => i.type === 'door').length;
    return { inSwing, out };
  });
  ok(r.inSwing.length === 1 && r.inSwing[0].startsWith('red') && /Bed 2 door/.test(r.inSwing[0]), 'FF: chair in the Bed 2 door swing is red: ' + JSON.stringify(r.inSwing));
  ok(r.out === 0, 'FF: chair outside the swing is fine');

  // ---------- 6. robe access (FF Bed 4 robe, access north)
  r = await run(() => {
    T.clear(); T.add('bedside', 18000, 5650, 0); const hit = T.ev().filter(i => i.type === 'access').map(i => i.sev + ' ' + i.msg);
    APP.S.items[0].y = 3600; const far = T.ev().filter(i => i.type === 'access').length;
    return { hit, far };
  });
  ok(r.hit.length === 1 && /Bed 4 robe/.test(r.hit[0]), 'item in front of a robe is flagged: ' + JSON.stringify(r.hit));
  ok(r.far === 0, 'item clear of the robe is fine');

  // ---------- 7. window: tall item against a window (FF Bed 1 west windows, sill 840)
  r = await run(() => {
    T.clear(); const B = T.room('FF', 'ff_bed1').bbox; T.add('bookcase', B[0] + 160, 8000, 90);        // 1,800 high, against the west glazing
    const tall = T.ev().filter(i => i.type === 'window').map(i => i.sev + ' ' + i.msg);
    T.clear(); T.add('bedside', B[0] + 160, 8000, 90); const low = T.ev().filter(i => i.type === 'window').length;
    return { tall, low };
  });
  ok(r.tall.length >= 1 && /1,800 high/.test(r.tall[0]) && /840/.test(r.tall[0]), 'tall item covering a window is flagged with the sill height: ' + JSON.stringify(r.tall[0]));
  ok(r.low === 0, 'low item (550) under an 840 sill is fine');

  // ---------- 8. beds (FF Bed 2)
  r = await run(() => {
    T.clear(); const B = T.room('FF', 'ff_bed2').bbox, cx = (B[0] + B[2]) / 2;
    T.add('bedQ', cx, B[1] + 1065, 0);
    const centred = T.ev().filter(i => i.type === 'bed').map(i => i.msg);
    APP.S.items[0].x = B[0] + 805; const wall = T.ev().filter(i => i.type === 'bed').map(i => i.sev + ' ' + i.msg);
    APP.S.items[0].x = cx; T.add('dresser', cx, B[1] + 2130 + 400 + 240, 0); const foot = T.ev().filter(i => i.type === 'bed').map(i => i.sev + ' ' + i.msg);
    T.clear(); T.add('bedS', B[0] + 500, B[1] + 990, 0); const single = T.ev().filter(i => i.type === 'bed').length;
    return { centred, wall, foot, single };
  });
  ok(r.centred.length === 0, 'queen bed centred in Bed 2 has the clearances it needs');
  ok(r.wall.length === 1 && /left/.test(r.wall[0]), 'queen bed against a wall: left side flagged: ' + JSON.stringify(r.wall));
  ok(r.foot.length === 1 && /foot/.test(r.foot[0]), 'dresser 400 mm from the foot is flagged: ' + JSON.stringify(r.foot));
  ok(r.single === 0, 'single bed with one free side is fine');

  // ---------- 9. dining chairs (GF dining)
  await p.click('#floorSeg button[data-f="GF"]'); await p.waitForTimeout(150);
  r = await run(() => {
    T.clear(); const D = T.room('GF', 'gf_dining').bbox, southWall = D[3], cx = (D[0] + D[2]) / 2;
    const y = southWall - 700 - 800 - 400;                               // 4-seat table: chair backs 700 mm from the south wall
    T.add('dT4', cx, y, 0); const tight = T.ev().filter(i => i.type === 'chairs').map(i => i.sev + ' ' + i.msg);
    APP.S.items[0].y -= 300; const ok1 = T.ev().filter(i => i.type === 'chairs').length;     // 1,000 behind
    return { tight, ok1 };
  });
  ok(r.tight.length === 1 && r.tight[0].startsWith('amber') && /700 mm behind/.test(r.tight[0]), 'chairs 700 mm from a wall: amber: ' + JSON.stringify(r.tight));
  ok(r.ok1 === 0, 'chairs with 1,000 mm behind are fine');

  // ---------- 10. walkway (GF entry hall, 1,463 deep)
  r = await run(() => {
    T.clear(); const E = T.room('GF', 'gf_entry').bbox;
    T.add('buffet', 5200, E[1] + 225, 0); const one = T.ev().filter(i => i.type === 'walk').map(i => i.sev + ' ' + i.msg);       // leaves ~1,010
    T.add('buffet', 5200, E[3] - 225, 0); const two = T.ev().filter(i => i.type === 'walk').map(i => i.sev + ' ' + i.msg);      // leaves ~560
    return { one, two };
  });
  ok(r.one.length === 0, 'one buffet leaves 1,000+ mm: no walkway warning');
  ok(r.two.length >= 1 && /Walkway only 5\d0 mm/.test(r.two[0]), 'two buffets leave about 560 mm: ' + JSON.stringify(r.two[0]));
  ok(r.two.length >= 1 && r.two[0].startsWith('red'), 'walkway under two thirds of the limit is red');
  // lowering the walkway limit clears it
  await p.click('#settingsBtn'); await p.fill('#sWalk', '500'); await p.click('#sClose'); await p.waitForTimeout(250);
  r = await run(() => T.ev().filter(i => i.type === 'walk').length);
  ok(r === 0, 'editing the walkway limit in Settings changes the result');
  await p.click('#settingsBtn'); await p.fill('#sWalk', '900'); await p.click('#sClose'); await p.waitForTimeout(250);

  // ---------- 11. coffee-table gap is not a walkway (living)
  r = await run(() => {
    T.clear(); const L = T.room('GF', 'gf_living').bbox, y = (L[1] + L[3]) / 2, x = L[0] + 1700;
    const sy = L[3] - 475 - 10;                                         // sofa along the south wall, facing north
    T.add('sofa3', L[0] + 2400, sy, 180); T.add('coffee', L[0] + 2400, sy - 475 - 400 - 300, 0);
    return T.types(T.ev().filter(i => i.type !== 'elec'));          // the sofa also sits in front of a power point, which Stage 5 now (rightly) flags
  });
  ok(r === '', 'a 400 mm coffee-table gap is not reported as a walkway: [' + r + ']');

  // ---------- 12. live distances
  r = await run(() => {
    T.clear(); const L = T.room('GF', 'gf_living').bbox; const it = T.add('sofa3', L[2] - 1500, (L[1] + L[3]) / 2, 0);
    const d = APP.liveDist([it]); const east = d.find(q => q.x2 > q.x1 && Math.abs(q.y2 - q.y1) < 1);
    return { east: east && east.d, expect: Math.round(L[2] - (it.x + it.w / 2)), n: d.length };
  });
  ok(r.east && Math.abs(r.east - r.expect) <= 1 && r.n >= 3, `live distance east ${r.east} vs wall ${r.expect}, ${r.n} directions`);
  // dragging shows dimension labels
  await run(() => { T.clear(); const L = T.room('GF', 'gf_living').bbox; T.add('sofa3', (L[0] + L[2]) / 2, (L[1] + L[3]) / 2, 0); APP.focusRoom('gf_living'); });
  await p.waitForTimeout(150);
  const c0 = await run(() => { const it = APP.S.items[0], svg = document.querySelector('#svgA'), rc = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal; return [rc.left + (it.x - vb.x) / vb.width * rc.width, rc.top + (it.y - vb.y) / vb.height * rc.height]; });
  await p.mouse.move(c0[0], c0[1]); await p.mouse.down(); await p.mouse.move(c0[0] + 30, c0[1] + 10); await p.mouse.move(c0[0] + 50, c0[1] + 20);
  const labels = await run(() => [...document.querySelectorAll('#svgA text')].map(t => t.textContent).filter(t => /^[\d,]+$/.test(t)).length);
  await p.screenshot({ path: '/tmp/s3_drag.png' });
  await p.mouse.up();
  ok(labels >= 3, 'dimension labels shown while dragging (' + labels + ')');
  const after = await run(() => [...document.querySelectorAll('#svgA text')].map(t => t.textContent).filter(t => /^[\d,]+$/.test(t)).length);
  ok(after < labels, 'and hidden again after the drop (' + after + ')');

  // ---------- 13. check this room list + click-through
  await p.click('#floorSeg button[data-f="FF"]'); await p.waitForTimeout(100);
  await run(() => { T.clear(); const B = T.room('FF', 'ff_bed2').bbox, cx = (B[0] + B[2]) / 2; T.add('bedQ', B[0] + 805, B[1] + 1065, 0); T.add('dresser', B[0] + 805 + 0, B[1] + 2130 + 380, 0); T.add('chair', 12150, 7350, 0); APP.S.sel = []; APP.focusRoom('ff_bed2'); });
  await p.waitForTimeout(150);
  await p.click('#checkBtn'); await p.waitForTimeout(300);
  const listTxt = await p.textContent('#fitBox');
  ok(/problems? in Bed 2/.test(listTxt) && /swing/.test(listTxt) && /beside the left side|left side/.test(listTxt), 'Check this room lists the Bed 2 problems: ' + listTxt.replace(/\s+/g, ' ').slice(0, 220));
  const nRows = await p.locator('#fitBox .isu').count();
  await p.screenshot({ path: '/tmp/s3_check.png' });
  await p.locator('#fitBox .isu:has-text("Dining chair is in the swing")').first().click(); await p.waitForTimeout(100);
  const selName = await run(() => APP.S.sel.length === 1 ? APP.S.items.find(i => i.id === APP.S.sel[0]).name : null);
  ok(nRows >= 3 && selName === 'Dining chair', `list has ${nRows} rows; clicking the swing row selects the chair (${selName})`);
  const itemPanel = await p.textContent('#fitBox'); ok(/swing/.test(itemPanel), 'selected item shows its own problems');

  // ---------- 14. measure tool
  await run(() => { T.clear(); APP.setFloor('GF'); APP.focusRoom('gf_guestbed'); });
  await p.waitForTimeout(150);
  await p.click('#measureBtn');
  const corners = await run(() => { const r = T.room('GF', 'gf_guestbed'), xs = r.poly.map(q => q[0]), ys = r.poly.map(q => q[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y: Math.min(...ys) }; });
  const toC = async (x, y) => run(([x, y]) => { const svg = document.querySelector('#svgA'), rc = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal; return [rc.left + (x - vb.x) / vb.width * rc.width, rc.top + (y - vb.y) / vb.height * rc.height]; }, [x, y]);
  const a = await toC(corners.x0 + 20, corners.y + 20), bb = await toC(corners.x1 - 20, corners.y + 20);
  await p.mouse.click(a[0], a[1]); await p.mouse.click(bb[0], bb[1]);
  const m = await run(() => { const l = APP.S.measure.list[0]; return l ? Math.round(Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1])) : null; });
  ok(m === corners.x1 - corners.x0, `measure snaps to the room corners: ${m} mm vs ${corners.x1 - corners.x0} (guest bed clear width)`);
  const mt = await run(() => [...document.querySelectorAll('#svgA text')].map(t => t.textContent).filter(t => /mm$/.test(t) && !/^1,000/.test(t)));
  ok(mt.some(t => t.startsWith(m.toLocaleString('en-AU'))), 'measure label shows the distance: ' + JSON.stringify(mt));
  await p.uncheck('#cbSnap'); await p.mouse.click(a[0], a[1] + 60); await p.mouse.click(a[0] + 100, a[1] + 60);
  const free = await run(() => { const l = APP.S.measure.list[1], d = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]); return Math.round(d); });
  const expectFree = await run(() => Math.round(100 * APP.cam.s));
  ok(Math.abs(free - expectFree) <= 2 * 1, `unsnapped measure follows the pointer (${free} mm for 100 px at ${expectFree / 100} mm/px)`);
  await p.keyboard.press('Escape'); await p.check('#cbSnap');
  const off = await run(() => APP.S.measure.on); ok(off === false, 'Esc ends measuring');
  await p.screenshot({ path: '/tmp/s3_measure.png' });

  // ---------- 15. walkway map, zones, perf
  await p.check('#cbWalk'); await p.check('#cbZones'); await p.waitForTimeout(250);
  const img = await run(() => document.querySelectorAll('#svgA image').length); ok(img >= 1, 'walkway map draws an image layer (' + img + ')');
  await p.screenshot({ path: '/tmp/s3_maps.png' }); await p.uncheck('#cbWalk'); await p.uncheck('#cbZones');
  const perf = await run(() => {
    T.clear(); const D = ['sofa3', 'coffee', 'dT6', 'bedQ', 'bedside', 'dresser', 'tv', 'arm', 'desk', 'bookcase'], L = T.room('GF', 'gf_living').bbox;
    for (let i = 0; i < 40; i++) T.add(D[i % D.length], L[0] + (i % 8) * 500, L[1] + Math.floor(i / 8) * 700, (i * 15) % 360);
    const t0 = performance.now(); APP.evaluate({ walk: true }); const full = performance.now() - t0; const t1 = performance.now(); APP.evaluate({ walk: false }); const fast = performance.now() - t1;
    return { full: Math.round(full), fast: Math.round(fast), n: APP.S.issues.length };
  });
  ok(perf.full < 400 && perf.fast < 60, `evaluation time with 40 items: full ${perf.full} ms, drag-time ${perf.fast} ms (${perf.n} issues)`);
  console.log('errors:', errs.length ? errs : 'none');
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close();
})();
