const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await p.goto('file:///home/user/Matilda/powell-st-furnish.html');
  await p.waitForTimeout(400);
  await p.screenshot({ path: '/tmp/s1_gf.png' });
  const chk = await p.evaluate(() => {
    const svg = document.querySelector('#stage svg');
    const r = svg.getBoundingClientRect(); const vb = svg.viewBox.baseVal;
    const pxPerMm = Math.min(r.width / vb.width, r.height / vb.height);
    const out = [];
    document.querySelectorAll('#stage svg g.rm').forEach(g => {
      const pg = g.querySelector('polygon.fl'); const bb = pg.getBoundingClientRect();
      out.push([Math.round(bb.width / pxPerMm), Math.round(bb.height / pxPerMm)]);
    });
    return { pxPerMm, out };
  });
  console.log('GF px/mm', chk.pxPerMm.toFixed(4), 'room bbox (mm, derived from on-screen px):', JSON.stringify(chk.out));
  await p.click('#floorSeg button[data-f="FF"]'); await p.waitForTimeout(200);
  await p.check('#cbElec'); await p.waitForTimeout(100);
  await p.screenshot({ path: '/tmp/s1_ff.png' });
  const rms = await p.$$('#stage g.rm'); await rms[1].click(); await p.waitForTimeout(100);
  console.log('info:', (await p.textContent('#info')).replace(/\s+/g, ' ').slice(0, 300));
  for (const t of ['rooms', 'open', 'joinery', 'calib', 'unc']) {
    await p.click(`#tabs button[data-t="${t}"]`); await p.waitForTimeout(100);
    await p.screenshot({ path: `/tmp/s1_${t}.png` });
  }
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
