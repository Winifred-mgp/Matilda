const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file:///home/user/Matilda/powell-st-furnish.html'); await p.waitForTimeout(400);
  await p.evaluate(() => {
    const D = APP.allDefs(), g = id => D.find(d => d.id === id); const A = (id, x, y, rot, mut) => { APP.addFromDef(g(id), x, y); const it = APP.S.items[APP.S.items.length - 1]; it.rot = rot || 0; if (mut) mut(it); return it; };
    const liv = APP.H.floors.GF.rooms.find(r => r.id === 'gf_living').bbox, din = APP.H.floors.GF.rooms.find(r => r.id === 'gf_dining').bbox;
    A('rugL', liv[0] + 2150, liv[3] - 2100, 0); A('sofaL', liv[0] + 1800, liv[3] - 855, 0); A('coffee', liv[0] + 2300, liv[3] - 2450, 0); A('tv', liv[0] + 2150, liv[1] + 250, 0); A('arm', liv[2] - 700, liv[3] - 1300, 90);
    A('dT6', (din[0] + din[2]) / 2 + 300, (din[1] + din[3]) / 2 - 300, 0);
    APP.S.sel = []; APP.fitFloor(); APP.commit();
  });
  await p.waitForTimeout(400); await p.click('#checkBtn'); await p.waitForTimeout(300);
  await p.screenshot({ path: '/tmp/s3_full.png' });
  await p.click('#settingsBtn'); await p.waitForTimeout(150); await p.screenshot({ path: '/tmp/s3_settings.png' }); await p.click('#sClose');
  await p.click('#tabs button[data-t="unc"]'); await p.waitForTimeout(150); await p.evaluate(() => document.querySelector('#uncBody').scrollTo(0, 900)); await p.screenshot({ path: '/tmp/s3_rules.png' });
  console.log('errors', errs.length ? errs : 'none'); await b.close();
})();
