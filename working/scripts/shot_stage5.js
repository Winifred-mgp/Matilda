const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/GL Driver/.test(m.text())) errs.push(m.text()); });
  await p.goto('file:///home/user/Matilda/powell-st-furnish.html'); await p.waitForTimeout(500);
  await p.evaluate(() => {
    window.T = { def: id => APP.allDefs().find(d => d.id === id), add: (id, x, y, rot, mut) => { APP.addFromDef(T.def(id), x, y); const it = APP.S.items[APP.S.items.length - 1]; it.rot = rot || 0; if (mut) mut(it); APP.S.sel = []; return it; }, room: (fl, id) => APP.H.floors[fl].rooms.find(r => r.id === id) };
    const liv = T.room('GF', 'gf_living').bbox, din = T.room('GF', 'gf_dining').bbox;
    // layout A
    T.add('rugL', liv[0] + 2150, liv[3] - 2100, 0); T.add('sofaL', liv[0] + 1800, liv[1] + 1300, 180, i => { i.flip = true; }); T.add('coffee', liv[0] + 2300, liv[1] + 2700, 0); T.add('tv', liv[0] + 2150, liv[3] - 300, 180); T.add('arm', liv[2] - 700, liv[1] + 1400, 270);
    T.add('dT6', (din[0] + din[2]) / 2 + 300, (din[1] + din[3]) / 2 - 300, 0); T.add('buffet', din[2] - 225, din[3] - 1800, 270);
    APP.focusRoom('gf_living'); APP5.saveLayout('gf_living', 'Living – TV on south wall');
    // layout B: sofa against the south wall facing north; TV on the north wall
    const L = APP.S.items; const sofa = L.find(i => i.lib === 'sofaL'); sofa.rot = 0; sofa.flip = false; sofa.x = liv[0] + 1800; sofa.y = liv[3] - 855; const tv = L.find(i => i.lib === 'tv'); tv.rot = 0; tv.y = liv[1] + 250; const cf = L.find(i => i.lib === 'coffee'); cf.y = liv[3] - 2450;
    APP.commit(); APP5.saveLayout('gf_living', 'Living – sofa on south wall');
    APP.S.sel = []; APP.renderItems(); APP.renderProps(); APP5.renderLayoutBar();
  });
  await p.check('#cbElec'); await p.waitForTimeout(700);
  await p.screenshot({ path: '/tmp/s5_ui.png' });
  await p.click('#fileBtn'); await p.waitForTimeout(150); await p.screenshot({ path: '/tmp/s5_filemenu.png' }); await p.keyboard.press('Escape'); await p.click('#toolbar');
  await p.evaluate(() => { APP.S.items.find(i => i.lib === 'coffee').x += 400; APP.commit(); }); await p.waitForTimeout(500);
  await p.click('#layCompare'); await p.waitForTimeout(800); await p.screenshot({ path: '/tmp/s5_compare2.png' }); await p.click('#dlgBtns button:has-text("Close")');
  await p.click('#fileBtn'); await p.click('#fileMenu [data-fm="png"]'); await p.waitForTimeout(250); await p.screenshot({ path: '/tmp/s5_pngdlg.png' });
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#dlgBtns button:has-text("Export PNG")')]); await dl.saveAs('/tmp/s5_plan_final.png');
  console.log('errors', errs.length ? errs : 'none'); await b.close();
})();
