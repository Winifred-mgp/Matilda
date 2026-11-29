const { chromium } = require('playwright');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 950 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await p.goto('file:///home/user/Matilda/powell-st-furnish.html');
  await p.waitForTimeout(500);
  await p.screenshot({ path: '/tmp/s2_01_load.png' });

  const mm2c = async (x, y) => p.evaluate(([x, y]) => {
    const svg = document.querySelector('#svgA'), r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
    return [r.left + (x - vb.x) / vb.width * r.width, r.top + (y - vb.y) / vb.height * r.height];
  }, [x, y]);

  // ---- 1. library: click add
  await p.click('.li:has-text("Sofa, 3-seat")');
  let n = await p.evaluate(() => APP.S.items.length);
  ok(n === 1, 'click library adds item (' + n + ')');

  // ---- 2. drag to the living east wall and check snap
  await p.evaluate(() => APP.focusRoom('gf_living'));
  await p.waitForTimeout(150);
  await p.evaluate(() => { const it = APP.S.items[0]; it.rot = 90; it.x = 16500; it.y = 7700; APP.commit(); APP.renderItems(); });
  const livingMax = await p.evaluate(() => Math.max(...APP.H.floors.GF.rooms.find(r => r.id === 'gf_living').poly.map(q => q[0])));
  // sofa rot 90: width runs N-S (2200), depth E-W (950). East wall face = livingMax. Drag so R edge is ~60mm short.
  const start = await mm2c(16500, 7700);
  const tgtX = livingMax - 475 - 60, tgtY = 7700;
  const end = await mm2c(tgtX, tgtY);
  await p.mouse.move(start[0], start[1]); await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(start[0] + (end[0] - start[0]) * i / 12, start[1] + (end[1] - start[1]) * i / 12);
  await p.mouse.up();
  let it = await p.evaluate(() => JSON.parse(JSON.stringify(APP.S.items[0])));
  const right = it.x + 475;
  ok(Math.abs(right - livingMax) <= 1, `sofa snapped flush to east wall: right edge ${right} vs wall ${livingMax}`);
  ok(it.rot === 90, 'rotation kept at 90');

  // ---- 3. Alt bypasses snapping
  const s2 = await mm2c(it.x, it.y), e2 = await mm2c(it.x - 62 * 1, it.y);   // move 62mm west (unsnapped target)
  await p.keyboard.down('Alt'); await p.mouse.move(s2[0], s2[1]); await p.mouse.down();
  await p.mouse.move((s2[0] + e2[0]) / 2, s2[1]); await p.mouse.move(e2[0], e2[1]); await p.mouse.up(); await p.keyboard.up('Alt');
  const it2 = await p.evaluate(() => APP.S.items[0].x);
  ok(it2 !== it.x, 'Alt-drag bypasses snap (x moved ' + (it2 - it.x) + ')');

  // ---- 4. rotate with R, undo/redo
  const r0 = await p.evaluate(() => APP.S.items[0].rot);
  await p.mouse.move(600, 500); await p.keyboard.press('r');
  const r1 = await p.evaluate(() => APP.S.items[0].rot);
  ok(Math.abs(((r1 - r0 + 360) % 360) - 15) < .01, `R rotates 15 deg (${r0} -> ${r1})`);
  await p.keyboard.press('Control+z');
  const r2 = await p.evaluate(() => APP.S.items[0].rot);
  ok(r2 === r0, 'undo restores rotation');
  await p.keyboard.press('Control+y');
  const r3 = await p.evaluate(() => APP.S.items[0].rot);
  ok(r3 === r1, 'redo reapplies rotation');

  // ---- 5. duplicate / delete
  await p.keyboard.press('Control+d');
  n = await p.evaluate(() => APP.S.items.length); ok(n === 2, 'duplicate -> ' + n + ' items');
  await p.keyboard.press('Delete');
  n = await p.evaluate(() => APP.S.items.length); ok(n === 1, 'delete -> ' + n + ' item');
  await p.keyboard.press('Control+z');
  n = await p.evaluate(() => APP.S.items.length); ok(n === 2, 'undo delete -> ' + n + ' items');

  // ---- 6. dining table + chairs
  await p.evaluate(() => { APP.S.items.length = 0; });
  const info = await p.evaluate(() => {
    const defs = APP.allDefs(); const out = {};
    ['dT4', 'dT6', 'dT8', 'dR4', 'dR6', 'dR8'].forEach(id => { const d = defs.find(x => x.id === id); APP.addFromDef(d, 14000, 16000); const it = APP.S.items[APP.S.items.length - 1]; out[id] = APP.chairsLocal(it).length; });
    return out;
  });
  ok(info.dT4 === 4 && info.dT6 === 6 && info.dT8 === 8 && info.dR4 === 4 && info.dR6 === 6 && info.dR8 === 8, 'chair counts ' + JSON.stringify(info));
  // chair-back distance behind pulled-out chairs (default pull 450 => back 800 from table edge)
  const back = await p.evaluate(() => { const it = APP.S.items.find(i => i.lib === 'dT6'); const c = APP.chairsLocal(it).find(c => c.rot === 0); return -(c.y) - it.d / 2 + 250; });
  ok(Math.abs(back - 800) < 1, 'chair back sits 800 mm from table edge (' + back + ')');

  // ---- 7. arrange a real layout for screenshots
  await p.evaluate(() => {
    APP.S.items.length = 0; const D = APP.allDefs(), g = id => D.find(d => d.id === id), A = (id, x, y, rot, mut) => { APP.addFromDef(g(id), x, y); const it = APP.S.items[APP.S.items.length - 1]; it.rot = rot || 0; if (mut) mut(it); };
    // Living (GF): zone x 15500-19779, y 14172-18976 (page-mm); global y = page - 8903 => 5269..10073
    A('rugL', 17600, 7700, 90); A('sofaL', 18200, 7700, 90, i => { i.flip = false; }); A('coffee', 17000, 7700, 90); A('tv', 15760, 7700, 90, i => {});
    A('armchair' in {} ? 'arm' : 'arm', 16900, 9300, 180);
    A('dT6', 13000, 9000, 0); A('buffet', 14700, 9700, 270);
    APP.S.sel = []; APP.renderItems(); APP.renderProps();
  });
  await p.evaluate(() => APP.fitFloor()); await p.waitForTimeout(250);
  await p.screenshot({ path: '/tmp/s2_02_gf_layout.png' });

  // FF bedroom
  await p.click('#floorSeg button[data-f="FF"]'); await p.waitForTimeout(150);
  await p.evaluate(() => {
    const D = APP.allDefs(), g = id => D.find(d => d.id === id), A = (id, x, y, rot) => { APP.addFromDef(g(id), x, y); const it = APP.S.items[APP.S.items.length - 1]; it.rot = rot || 0; return it; };
    // Bed 2 (FF) clear approx x 10933..14839 (page) => +904 global ; y 16021..19030 page => -8967 global
    A('bedQ', 12900 + 904 - 904, 17100 - 8967 + 0, 0);
  });
  await p.evaluate(() => { const room = APP.H.floors.FF.rooms.find(r => r.id === 'ff_bed2'); const it = APP.S.items[APP.S.items.length - 1]; it.x = Math.round((room.bbox[0] + room.bbox[2]) / 2); it.y = room.bbox[1] + 1070; APP.S.sel = [it.id]; APP.renderItems(); APP.renderProps(); APP.focusRoom('ff_bed2'); });
  await p.waitForTimeout(250);
  await p.screenshot({ path: '/tmp/s2_03_ff_focus.png' });

  // ---- 8. compare modes
  await p.click('#floorSeg button[data-f="GF"]'); await p.waitForTimeout(100);
  await p.click('#cmpSeg button[data-c="split"]'); await p.waitForTimeout(300);
  const split = await p.evaluate(() => ({ b: !document.querySelector('#paneB').hidden, wA: document.querySelector('#paneA').clientWidth, wB: document.querySelector('#paneB').clientWidth, imgs: document.querySelectorAll('#svgB image').length }));
  ok(split.b && split.imgs === 1 && Math.abs(split.wA - split.wB) < 4, 'split view shows PDF pane ' + JSON.stringify(split));
  await p.evaluate(() => APP.fitFloor()); await p.waitForTimeout(250);
  await p.screenshot({ path: '/tmp/s2_04_split.png' });
  await p.click('#cmpSeg button[data-c="overlay"]'); await p.waitForTimeout(300);
  await p.screenshot({ path: '/tmp/s2_05_overlay.png' });
  await p.click('#cmpSeg button[data-c="off"]');

  // ---- 9. scale check: read the embedded PDF image and compare wall positions with extracted data
  const scale = await p.evaluate(async () => {
    const out = [];
    for (const fl of ['GF', 'FF']) {
      const P = PDFIMG[fl]; const im = new Image(); im.src = P.src; await im.decode();
      const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const cx = cv.getContext('2d'); cx.drawImage(im, 0, 0);
      const mmpx = P.w / im.width;
      const scan = (ymm) => { const py = Math.round((ymm - P.y) / mmpx); const row = cx.getImageData(0, py - 1, im.width, 3).data; const dark = []; for (let x = 0; x < im.width; x++) { let d = 0; for (let k = 0; k < 3; k++) d = Math.max(d, 255 - row[(k * im.width + x) * 4]); dark.push(d > 140); } return dark; };
      const runs = (dark) => { const r = []; let s = -1; dark.forEach((v, i) => { if (v && s < 0) s = i; if (!v && s >= 0) { r.push([s, i - 1]); s = -1; } }); return r.map(([a, b]) => [P.x + a * mmpx, P.x + (b + 1) * mmpx]); };
      // expected wall faces (extracted): scan a line through specific rooms
      const rooms = APP.H.floors[fl].rooms; const target = fl === 'GF' ? rooms.find(r => r.id === 'gf_guestbed') : rooms.find(r => r.id === 'ff_bed3');
      const yy = (target.bbox[1] + target.bbox[3]) / 2;
      const rr = runs(scan(yy));
      // walls: pair of face coordinates around the room: room bbox left/right (clear) -> studs are 10mm further out
      const L = target.bbox[0] - 10, R = target.bbox[2] + 10;
      const nearest = (v) => { let best = null; rr.forEach(([a, b]) => { [a, b].forEach(e => { if (best === null || Math.abs(e - v) < Math.abs(best - v)) best = e; }); }); return best; };
      out.push({ fl, room: target.name, mmpx: +mmpx.toFixed(2), stud: [L, R], found: [nearest(L), nearest(R)], dL: +(nearest(L) - L).toFixed(1), dR: +(nearest(R) - R).toFixed(1) });
    }
    return out;
  });
  scale.forEach(s => ok(Math.abs(s.dL) <= 25 && Math.abs(s.dR) <= 25, `PDF image vs extracted wall faces (${s.fl} ${s.room}, ${s.mmpx} mm/px): dL ${s.dL}, dR ${s.dR}`));


  // ---- 11. drag from library onto plan, rotate handle, multi-select, floors
  await p.evaluate(() => { APP.S.items.length = 0; APP.S.sel = []; APP.commit(); APP.renderItems(); APP.fitFloor(); });
  await p.click('details.cat:has(summary:text("Living")) summary'); await p.click('details.cat:has(summary:text("Living")) summary');
  const livC = await mm2c(17500, 7600);
  await p.locator('.li:has-text("Armchair")').dragTo(p.locator('#svgA'), { targetPosition: { x: Math.round(livC[0] - (await p.locator('#svgA').boundingBox()).x), y: Math.round(livC[1] - (await p.locator('#svgA').boundingBox()).y) } });
  const dd = await p.evaluate(() => APP.S.items.map(i => [i.name, i.x, i.y]));
  ok(dd.length === 1 && Math.abs(dd[0][1] - 17500) < 150 && Math.abs(dd[0][2] - 7600) < 150, 'drag from library drops at the pointer ' + JSON.stringify(dd));
  // rotate handle drag: grab handle and move to the right of the item (=> ~90 deg), steps of 15
  await p.evaluate(() => APP.focusRoom('gf_living')); await p.waitForTimeout(150);
  await p.evaluate(() => { const it = APP.S.items[0]; APP.S.sel = [it.id]; APP.renderItems(); });
  const hnd = await p.evaluate(() => { const c = document.querySelector('[data-rot]'); const r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  const ctr = await mm2c(17500, 7600);
  await p.mouse.move(hnd[0], hnd[1]); await p.mouse.down();
  await p.mouse.move(ctr[0] + 60, ctr[1] - 20); await p.mouse.move(ctr[0] + 100, ctr[1] - 14);  // ~ 82 deg
  await p.mouse.up();
  const ang = await p.evaluate(() => APP.S.items[0].rot);
  ok(ang % 15 === 0 && ang >= 75 && ang <= 105, 'rotate handle snaps to 15 deg steps -> ' + ang);
  await p.click('#rotSeg button[data-r="free"]');
  const hnd2 = await p.evaluate(() => { const c = document.querySelector('[data-rot]'); const r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await p.mouse.move(hnd2[0], hnd2[1]); await p.mouse.down(); await p.mouse.move(ctr[0] + 90, ctr[1] + 30); await p.mouse.move(ctr[0] + 80, ctr[1] + 36); await p.mouse.up();
  const ang2 = await p.evaluate(() => APP.S.items[0].rot);
  ok(ang2 % 15 !== 0, 'free rotation allows non-15 degree angles -> ' + ang2);
  await p.click('#rotSeg button[data-r="steps"]');
  // multi-select with shift, group move
  await p.evaluate(() => { const D = APP.allDefs(), g = id => D.find(d => d.id === id); APP.addFromDef(g('side'), 16500, 8800); APP.addFromDef(g('side'), 16500, 6400); APP.S.sel = []; APP.renderItems(); });
  const a1 = await mm2c(16500, 8800), a2 = await mm2c(16500, 6400);
  await p.keyboard.down('Shift'); await p.mouse.click(a1[0], a1[1]); await p.mouse.click(a2[0], a2[1]); await p.keyboard.up('Shift');
  const msel = await p.evaluate(() => APP.S.sel.length); ok(msel === 2, 'shift-click multi-select -> ' + msel);
  const before = await p.evaluate(() => APP.S.items.slice(-2).map(i => [i.x, i.y]));
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
  const after = await p.evaluate(() => APP.S.items.slice(-2).map(i => [i.x, i.y]));
  ok(after.every((q, i) => q[0] === before[i][0] + 20), 'arrow keys nudge the group 10 mm per press');
  // items stay on their floor
  await p.click('#floorSeg button[data-f="FF"]'); await p.waitForTimeout(100);
  const onFF = await p.evaluate(() => document.querySelectorAll('#svgA .itm').length);
  ok(onFF === 0, 'ground floor items are hidden on the first floor (' + onFF + ')');
  await p.click('#floorSeg button[data-f="GF"]'); await p.waitForTimeout(100);
  const onGF = await p.evaluate(() => document.querySelectorAll('#svgA .itm').length);
  ok(onGF === 3, 'and return on the ground floor (' + onGF + ')');
  // labels toggle
  await p.uncheck('#cbLabels'); const lbl0 = await p.evaluate(() => document.querySelectorAll('#svgA text').length);
  await p.check('#cbLabels');
  // split view hides side panels and gives wider panes
  await p.click('#cmpSeg button[data-c="split"]'); await p.waitForTimeout(250);
  const sp = await p.evaluate(() => [document.querySelector('#paneA').clientWidth, document.querySelector('#paneB').clientWidth]);
  ok(sp[0] > 600 && sp[1] > 600, 'split view panes are wide once side panels hide ' + JSON.stringify(sp));
  await p.mouse.move(700, 500); await p.waitForTimeout(80);
  const xh = await p.evaluate(() => document.querySelectorAll('[data-xh]').length); ok(xh === 4, 'crosshair drawn in both panes (' + xh + ' lines)');
  await p.screenshot({ path: '/tmp/s2_06_split2.png' });
  await p.click('#cmpSeg button[data-c="off"]'); await p.waitForTimeout(150);

  // ---- 10. custom item
  await p.click('#custom > summary'); await p.fill('#cName', 'Piano'); await p.fill('#cW', '1500'); await p.fill('#cD', '600'); await p.fill('#cH', '1100'); await p.click('#cAdd');
  const c = await p.evaluate(() => { const it = APP.S.items[APP.S.items.length - 1]; return [it.name, it.w, it.d, it.h, APP.S.custom.length]; });
  ok(c[0] === 'Piano' && c[1] === 1500 && c[2] === 600 && c[3] === 1100 && c[4] === 1, 'custom item added ' + JSON.stringify(c));
  // property edit
  await p.fill('#fW', '1600'); await p.press('#fW', 'Tab');
  const w2 = await p.evaluate(() => APP.S.items[APP.S.items.length - 1].w); ok(w2 === 1600, 'edit width via properties -> ' + w2);
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
