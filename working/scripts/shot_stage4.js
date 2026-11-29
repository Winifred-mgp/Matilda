const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1600, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/GL Driver/.test(m.text())) errs.push(m.text()); });
  await p.goto('file:///home/user/Matilda/powell-st-furnish.html'); await p.waitForTimeout(500);
  await p.evaluate(() => { document.querySelector('#cv3d').requestPointerLock = undefined; });
  await p.evaluate(() => {
    window.T = { def: id => APP.allDefs().find(d => d.id === id), add: (id, x, y, rot, mut) => { APP.addFromDef(T.def(id), x, y); const it = APP.S.items[APP.S.items.length - 1]; it.rot = rot || 0; if (mut) mut(it); APP.S.sel = []; return it; }, room: (fl, id) => APP.H.floors[fl].rooms.find(r => r.id === id) };
    const liv = T.room('GF', 'gf_living').bbox, din = T.room('GF', 'gf_dining').bbox;
    T.add('rugL', liv[0] + 2150, liv[3] - 2100, 0); T.add('sofaL', liv[0] + 1800, liv[3] - 855, 0); T.add('coffee', liv[0] + 2300, liv[3] - 2450, 0); T.add('tv', liv[0] + 2150, liv[1] + 250, 0); T.add('arm', liv[2] - 700, liv[3] - 1300, 90);
    T.add('dT6', (din[0] + din[2]) / 2 + 300, (din[1] + din[3]) / 2 - 300, 0); T.add('buffet', din[2] - 225, din[3] - 1800, 270);
  });
  await p.click('#viewSeg button[data-v="3d"]'); await p.waitForTimeout(800);
  await p.check('#cb3Cut'); await p.evaluate(() => APP3D.orbitPreset('doll')); await p.waitForTimeout(700); await p.screenshot({ path: '/tmp/s4_final_gf_cut.png' }); await p.uncheck('#cb3Cut');
  // walk: stand at the living east side, looking west across living and dining to the kitchen
  await p.evaluate(() => { const l = T.room('GF', 'gf_living').bbox; APP3D.startWalk(l[2] - 700, l[1] + 900, -Math.PI / 2 - 0.35); });
  await p.waitForTimeout(800); await p.screenshot({ path: '/tmp/s4_final_walk.png' });
  // sofa back under a window: Bed 1 west windows (sill 840), 3-seat sofa back to the glass
  await p.click('#floorSeg button[data-f="FF"]'); await p.waitForTimeout(500);
  await p.evaluate(() => {
    APP.S.items.length = 0; const B = T.room('FF', 'ff_bed1').bbox; const w = APP.H.floors.FF.windows.find(q => q.id === 'f_w_bed1_w2');
    const it = T.add('sofa3', B[0] + 475 + 5, (w.y0 + w.y1) / 2, 90); it.name = 'Sofa, 3-seat'; APP.S.sel = [it.id]; APP.renderItems(); APP.renderProps();
    APP3D.startWalk(B[0] + 2800, (w.y0 + w.y1) / 2 + 300, -Math.PI / 2 + 0.2); APP3D.V3.pitch = -0.12;
  });
  await p.waitForTimeout(900); await p.screenshot({ path: '/tmp/s4_final_sofa_window.png' });
  const info = await p.evaluate(() => { const w = APP.H.floors.FF.windows.find(q => q.id === 'f_w_bed1_w2'); const it = APP.S.items[0]; return { sill: w.sill, sofaH: it.h, issues: APP.S.issues.filter(i => i.type === 'window').map(i => i.msg) }; });
  console.log(JSON.stringify(info));
  console.log('errors', errs.length ? errs : 'none'); await b.close();
})();
