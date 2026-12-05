// debug: overlay model shadow (red) and builder outline (blue) for an hour -> PNG (node tools/debug_png.js 12 out.png)
const fs = require('fs'), zlib = require('zlib');
const E = require('../src/engine.js');
const scene = JSON.parse(fs.readFileSync(__dirname + '/../data/scene.json', 'utf8'));
const builder = JSON.parse(fs.readFileSync(__dirname + '/../data/builder_shadows.json', 'utf8'));
const hour = +process.argv[2] || 12, out = process.argv[3] || 'debug.png';
const m = new E.Model(scene);
const prm = { dS: 0, mirror: false, ffl: scene.proposed.ffl, raiseFences: false, baseline: 'existing' };
const st = m.stores(prm);
const bb = { x0: -30, x1: 16, y0: -4, y1: 46 }, res = 0.1, S = 10;     // 10 px per m
const ras = m.shadowRaster(bb, 0.25, hour, [2026, 9, 22], { base: new st.base.constructor([]), prop: new st.base.constructor(st.houseTris) });
const W = Math.round((bb.x1 - bb.x0) * S), H = Math.round((bb.y1 - bb.y0) * S);
const img = Buffer.alloc(W * H * 4, 255);
function px(x, y, c) { const i = Math.round((x - bb.x0) * S), j = H - 1 - Math.round((y - bb.y0) * S); if (i < 0 || j < 0 || i >= W || j >= H) return; const o = (j * W + i) * 4; img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; img[o + 3] = 255; }
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const x = bb.x0 + i / S, y = bb.y0 + (H - 1 - j) / S;
  const ci = Math.floor((x - bb.x0) / 0.25), cj = Math.floor((y - bb.y0) / 0.25);
  if (ras.data[cj * ras.nx + ci] === 2) { const o = (j * W + i) * 4; img[o] = 255; img[o + 1] = 190; img[o + 2] = 190; }
}
function line(a, b, c) { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * S * 2); for (let k = 0; k <= n; k++) px(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, c); }
function poly(p, c) { for (let k = 0; k < p.length; k++) line(p[k], p[(k + 1) % p.length], c); }
(builder[hour] || []).forEach(p => poly(p, [0, 0, 255]));
poly(scene.lot, [0, 0, 0]); poly(scene.rpos10, [0, 150, 0]);
scene.proposed.parts.forEach(p => poly(p.poly, [90, 90, 90]));
scene.ex8.forEach(p => poly(p.poly, [200, 120, 0]));
scene.no10.forEach(p => poly(p.poly, [150, 150, 150])); scene.no6b.forEach(p => poly(p.poly, [150, 150, 150]));
function crc32(buf) { let c, crc = ~0; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return ~crc >>> 0; }
function chunk(t, d) { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); }
const raw = Buffer.alloc((W * 4 + 1) * H); for (let j = 0; j < H; j++) { raw[j * (W * 4 + 1)] = 0; img.copy(raw, j * (W * 4 + 1) + 1, j * W * 4, (j + 1) * W * 4); }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6;
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log('wrote', out, W, H);
