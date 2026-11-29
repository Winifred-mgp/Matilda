const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file:///home/user/Matilda/powell-st-furnish.html'); await p.waitForTimeout(400);
  // Bed 2 layout
  await p.click('#floorSeg button[data-f="FF"]');
  await p.evaluate(() => {
    const D = APP.allDefs(), g = id => D.find(d => d.id === id); const room = APP.H.floors.FF.rooms.find(r => r.id === 'ff_bed2'); const [x0, y0, x1, y1] = room.bbox;
    const A = (id, x, y, rot, mut) => { APP.addFromDef(g(id), x, y); const it = APP.S.items[APP.S.items.length - 1]; it.rot = rot || 0; if (mut) mut(it); return it; };
    const cx = (x0 + x1) / 2;
    A('rugM', cx, y0 + 1700, 0);
    A('bedQ', cx, y0 + 1065, 0);
    A('bedside', cx - 805 - 225 - 40, y0 + 200, 0); A('bedside', cx + 805 + 225 + 40, y0 + 200, 0);
    A('dresser', x1 - 240, y0 + 1700, 270);
    A('bookcase', x0 + 150, y1 - 150 - 0, 0, it => { it.y = y1 - 150; });
    APP.S.sel = []; APP.focusRoom('ff_bed2'); APP.renderItems(); APP.renderProps();
  });
  await p.waitForTimeout(250); await p.screenshot({ path: '/tmp/s2_07_bed2.png' });
  // Living/dining layout
  await p.click('#floorSeg button[data-f="GF"]');
  await p.evaluate(() => {
    const D = APP.allDefs(), g = id => D.find(d => d.id === id); const A = (id, x, y, rot, mut) => { APP.addFromDef(g(id), x, y); const it = APP.S.items[APP.S.items.length - 1]; it.rot = rot || 0; if (mut) mut(it); return it; };
    const liv = APP.H.floors.GF.rooms.find(r => r.id === 'gf_living').bbox, din = APP.H.floors.GF.rooms.find(r => r.id === 'gf_dining').bbox;
    const my = (liv[1] + liv[3]) / 2;
    A('rugL', liv[0] + 2300, my, 90); A('sofaL', liv[2] - 475 - 5, my + 350, 270, it => { it.flip = true; }); A('coffee', liv[0] + 2100, my + 300, 90); A('tv', liv[0] + 225, my + 300, 90); A('arm', liv[0] + 1300, liv[1] + 600, 180);
    A('dT6', (din[0] + din[2]) / 2, din[3] - 1500, 0); A('buffet', din[2] - 225, din[3] - 1500, 270);
    APP.S.sel = []; APP.focusRoom('gf_living'); APP.renderItems(); APP.renderProps();
    APP.S.focus = null; APP.fitBox && 0;
  });
  await p.evaluate(() => APP.fitFloor()); await p.waitForTimeout(200);
  const bb = await p.evaluate(() => { const r = APP.H.floors.GF.rooms.filter(r => ['gf_living', 'gf_dining'].includes(r.id)); return [Math.min(...r.map(x => x.bbox[0])), Math.min(...r.map(x => x.bbox[1])), Math.max(...r.map(x => x.bbox[2])), Math.max(...r.map(x => x.bbox[3]))]; });
  await p.evaluate(([x0, y0, x1, y1]) => { const pane = document.querySelector('#paneA'); const w = pane.clientWidth, h = pane.clientHeight; APP.cam.s = Math.max((x1 - x0 + 1600) / w, (y1 - y0 + 1600) / h); APP.cam.cx = (x0 + x1) / 2; APP.cam.cy = (y0 + y1) / 2; window.dispatchEvent(new Event('resize')); }, bb);
  await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/s2_08_living.png' });
  console.log('errors', errs.length ? errs : 'none'); await b.close();
})();
