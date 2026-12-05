// Check the model against the builder's published sheets (D.26-D.32).  node tools/validate.js
const fs = require('fs');
const E = require('../src/engine.js');
const scene = JSON.parse(fs.readFileSync(__dirname + '/../data/scene.json', 'utf8'));
const builder = JSON.parse(fs.readFileSync(__dirname + '/../data/builder_shadows.json', 'utf8'));
const date = [2026, 9, 22];

console.log('--- sun azimuth vs the compass on the builder sheets (deg from north; W = west of north)');
const pub = { 9: 61, 10: 47, 11: 29, 12: 5, 13: -19, 14: -40, 15: -56 };
for (const h of [9, 10, 11, 12, 13, 14, 15]) {
  const s = E.sunPosition(2026, 9, 22, h);
  const az = s.az > 180 ? s.az - 360 : s.az;
  console.log(h + ':00  az ' + az.toFixed(1) + '  (sheet ' + pub[h] + ')   alt ' + s.alt.toFixed(1));
}

const m = new E.Model(scene);
const prm = { dS: 0, mirror: false, ffl: scene.proposed.ffl, raiseFences: false, baseline: process.argv[2] || 'existing' };
const t0 = Date.now();
const st = m.stores(prm);
console.log('\ntriangles base/prop:', st.base.n, st.prop.n, ' ground plane', JSON.stringify(m.ground.plane));
console.log('\n--- No.10 RPOS (published: total 125.34; 9am unshaded 66.40 / ex.shaded 58.79 / added 0.50; 10am 75.33 / 50.01 / 0.00)');
const rows = m.rposHourly(scene.rpos10, date, [9, 10, 11, 12, 13, 14, 15], prm, st, 0.25);
console.log('baseline = ' + prm.baseline);
console.log('hr   total  exShaded  shadedProp  added  relieved  unshUnion  unsh%   parcel(prop) parcel(base)');
rows.forEach(r => console.log(String(r.hour).padStart(2), r.total.toFixed(2).padStart(7), r.shadedBase.toFixed(2).padStart(8), r.shadedProp.toFixed(2).padStart(10), r.added.toFixed(2).padStart(7), r.relieved.toFixed(2).padStart(8), r.unshadedUnion.toFixed(2).padStart(9), r.unshadedPct.toFixed(1).padStart(7), r.parcelProp.toFixed(1).padStart(10), r.parcelBase.toFixed(1).padStart(10)));
console.log('elapsed ms', Date.now() - t0);

// shadow footprint of the proposed house alone vs the builder's polygon (raster IoU in the neighbours' area)
function inPolys(polys, x, y) { for (const p of polys) if (E.pip(p, x, y)) return true; return false; }
console.log('\n--- proposed-house shadow vs builder polygon (grid 0.5 m over x -28..14, y -2..32) ');
const house = new (E.Model)(scene);
for (const h of [9, 10, 11, 12, 13, 14, 15]) {
  const bb = { x0: -28, x1: 14, y0: -2, y1: 32 };
  const ras = m.shadowRaster(bb, 0.5, h, date, { base: new (st.base.constructor)([]), prop: new (st.base.constructor)(st.houseTris) });
  let inter = 0, mine = 0, theirs = 0;
  for (let j = 0; j < ras.ny; j++) for (let i = 0; i < ras.nx; i++) {
    const x = bb.x0 + (i + 0.5) * 0.5, y = bb.y0 + (j + 0.5) * 0.5;
    const under = E.pip(scene.proposed.parts[0].poly, x, y);
    if (under) continue;
    const a = ras.data[j * ras.nx + i] === 2, b = inPolys(builder[h], x, y);
    if (a) mine++; if (b) theirs++; if (a && b) inter++;
  }
  console.log(h + ':00  mine ' + (mine * 0.25).toFixed(0) + ' m2   builder ' + (theirs * 0.25).toFixed(0) + ' m2   overlap ' + (inter * 0.25).toFixed(0) + ' m2   IoU ' + (inter / (mine + theirs - inter)).toFixed(2));
}
