'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');
const plan = require('../data/plan-503180.json');
const regs = require('../data/regulations.json');
const vpp = require('../data/vpp.json');

const near = (a, b, tol = 0.6, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' expected ' + b + ' got ' + a);
const westOnly = c => { c.windows = c.windows.filter(w => (w.side || 'W') === 'W'); return c; };   // No. 10 windows only, as the lodged R&Cs saw it
const fresh = () => westOnly(E.buildConfig(plan));             // W1 non-habitable (current), W2 habitable; No. 6B windows left out
const full = () => E.buildConfig(plan);                        // every neighbour window, No. 10 and No. 6B
const asSurveyed = () => { const c = westOnly(E.buildConfig(plan)); c.windows.forEach(w => { w.habitable = true; }); return c; };  // both habitable, as annotated
const find = (res, id) => res.items.find(i => i.id === id);

/* ---------- regulation text and thresholds ---------- */
test('every threshold quote is found in the fetched regulation or VPP text', () => {
  const norm = s => s.replace(/[⋅·]/g, '.').replace(/ /g, ' ').replace(/\s+/g, ' ');
  const corpus = norm(regs.regulations.map(r => r.verbatim).join(' ') + ' ' + vpp.clauses.map(c => c.verbatim).join(' '));
  E.THRESHOLDS.forEach(t => assert.ok(corpus.includes(norm(t.quote)), 'quote not found for ' + t.id + ': ' + t.quote));
});

test('decimal marks survived extraction: Reg 80(4) reads 3.2 m and 3.6 m, not 32 m or 36 m', () => {
  const r80 = regs.regulations.find(r => r.reg === '80').verbatim.replace(/[⋅·]/g, '.');
  assert.match(r80, /average height of 3\.2 m/);
  assert.match(r80, /maximum height of 3\.6 m/);
  assert.doesNotMatch(r80, /\b32 m\b|\b36 m\b/);
  assert.equal(E.thresholdDefaults().r80_avg, 3200);
  assert.equal(E.thresholdDefaults().r80_max, 3600);
  regs.regulations.forEach(r => r.numbers_checked.forEach(n => assert.ok(n.found_in_source_text, r.reg + ' ' + n.text)));
});

test('regulation file records version, in-force date and fetch date', () => {
  assert.equal(regs.version, 'Version 032');
  assert.equal(regs.in_force_from, '2026-10-27');
  assert.equal(regs.fetched, '2026-12-04');
  assert.ok(vpp.clauses.find(c => c.clause === '54.02-3').verbatim.includes('0.3 metres for every metre of height over 3.6 metres'));
});

/* ---------- Standard A2-3 / Reg 79(2): worked values ---------- */
test('Standard A2-3 formula', () => {
  const th = E.thresholdDefaults();
  near(E.requiredA23(2700, th), 1000);          // under 3.6 m
  near(E.requiredA23(3600, th), 1000);          // edge
  near(E.requiredA23(3601, th), 1000.3);
  near(E.requiredA23(5000, th), 1420);          // 1,000 + 0.3 x 1,400
  near(E.requiredA23(6245, th), 1793.5);        // east first floor
  near(E.requiredA23(6765, th), 1949.5);        // west first floor
  near(E.requiredA23(4389, th), 1236.7);        // garage wall max height
  near(E.requiredA23(6900, th), 1990);          // edge: 1,000 + 0.3 x 3,300
  near(E.requiredA23(7900, th), 2990);          // 1,990 + 1.0 x 1,000
});

/* ---------- baseline (plan position) ---------- */
test('plan position: setbacks reconcile to the printed plan dimensions', () => {
  const r = E.evaluate(fresh(), 0, 0);
  const sb = id => r.segs.find(s => s.id === id).setback;
  near(sb('g_front_E'), 1158, 1); near(sb('g_rear_E'), 1871, 1); near(sb('g_porch_E'), 980, 1);
  near(sb('g_house_W'), 2151, 1); near(sb('f_W'), 2160, 1); near(sb('f_E'), 1930, 1);
  near(sb('g_garage_S'), 11243, 1); // plan prints 11,250 / 11,353
  near(r.segs.find(s => s.id === 'g_garage_W').length, 6466, 1); // printed 6.47 m
  assert.equal(r.warnings.length, 0);
});

test('Reg 80 at the plan position: 6.466 m long, 3.876 m average, 4.389 m maximum', () => {
  const r = E.evaluate(fresh(), 0, 0);
  const w = r.r80.W;
  near(w.length, 6466, 1); near(w.avg, 25.08 / 6.47 * 1000, 1); near(w.hmax, 4389, 0);
  near(w.limit, 17787.5, 0.1);                   // 10,000 + 25% x (41,150 - 10,000)
  assert.equal(find(r, '80_W_len').fail, false);
  assert.equal(find(r, '80_W_avg').fail, true);  near(find(r, '80_W_avg').shortfall, 676, 1);
  assert.equal(find(r, '80_W_max').fail, true);  near(find(r, '80_W_max').shortfall, 789, 0);
  assert.equal(w.complies, false);
});

test('Reg 79(5): a boundary wall that does not comply with Reg 80 is tested under Reg 79 (when the setting is on)', () => {
  const cfg = fresh();
  let r = E.evaluate(cfg, 0, 0);
  const it = find(r, '79_g_garage_W');
  assert.equal(it.applicable, true); assert.equal(it.fail, true); near(it.shortfall, 1236.7, 0.5);
  cfg.reg79.treat_boundary_wall = false;
  r = E.evaluate(cfg, 0, 0);
  assert.equal(find(r, '79_g_garage_W').applicable, false);
});

test('Reg 79 side walls at the plan position meet Standard A2-3', () => {
  const r = E.evaluate(fresh(), 0, 0);
  ['79_f_W', '79_f_E', '79_g_front_E', '79_g_rear_E', '79_g_house_W', '79_g_porch_E'].forEach(id => assert.equal(find(r, id).fail, false, id));
  near(find(r, '79_f_E').margin, 1930 - 1793.5, 0.5);
  near(find(r, '79_f_W').margin, 2160 - 1949.5, 0.5);
});

test('Reg 81: half-height rule against the garage wall, both windows (both habitable, as surveyed)', () => {
  const r = E.evaluate(asSurveyed(), 0, 0);
  const a = find(r, '81h_W1_g_garage_W'), b = find(r, '81h_W2_g_garage_W');
  near(a.required, 1938, 0.5); near(a.actual, 1515, 0.5); near(a.shortfall, 423, 0.5);
  near(b.required, 1938, 0.5); near(b.actual, 1502, 0.5); near(b.shortfall, 436, 0.5);
  assert.equal(find(r, '81h_W1_f_W').fail, false);   // first floor: 3,675 vs half of 6,178.5 = 3,089
  near(find(r, '81h_W1_f_W').required, 3089.25, 0.5);
});

test('Reg 81: light court passes with the court running the length of the opposite wall, and fails with a short court', () => {
  const cfg = asSurveyed();
  let r = E.evaluate(cfg, 0, 0);
  assert.equal(find(r, '81c_W1').fail, false); assert.ok(find(r, '81a_W1').actual > 9);
  cfg.windows[0].court_length = 1159;            // window width only: 1.515 x 1.159 = 1.756 m2
  r = E.evaluate(cfg, 0, 0);
  const area = find(r, '81a_W1'); assert.equal(area.fail, true); near(area.actual, 1.756, 0.01);
});

test('Reg 81: a window that is not habitable drops out', () => {
  const cfg = asSurveyed(); cfg.windows[1].habitable = false;
  const r = E.evaluate(cfg, 0, 0);
  assert.equal(find(r, '81h_W2_g_garage_W').fail, false);
  assert.equal(find(r, '81h_W1_g_garage_W').fail, true);
});

test('W1 is non-habitable by default: its Reg 81 items drop out and W2 still fails', () => {
  const cfg = fresh();
  assert.equal(cfg.windows[0].habitable, false);
  assert.equal(cfg.windows[1].habitable, true);
  const r = E.evaluate(cfg, 0, 0);
  ['81c_W1', '81a_W1', '81h_W1_g_garage_W', '81h_W1_f_W'].forEach(id => { assert.equal(find(r, id).applicable, false, id); assert.equal(find(r, id).fail, false, id); });
  assert.equal(find(r, '81h_W2_g_garage_W').fail, true);
  near(find(r, '81h_W2_g_garage_W').shortfall, 436, 0.5);
});

test('the lodged baseline keeps W1 as habitable, so W1 reads "No longer required" while Reg 81 stays covered by W2', () => {
  const cfg = fresh();
  const bcfg = E.baselineConfig(cfg);
  assert.equal(bcfg.windows[0].habitable, true);
  assert.equal(cfg.windows[0].habitable, false);              // baselineConfig does not touch the working config
  const base = E.evaluate(bcfg, 0, 0), cur = E.evaluate(cfg, 0, 0), cmp = E.compare(cfg, cur, base);
  const st = id => cmp.items.find(i => i.id === id).status;
  assert.equal(st('81h_W1_g_garage_W'), 'no_longer');
  assert.equal(st('81h_W2_g_garage_W'), 'covered');
  assert.equal(cmp.regs['81'].status, 'covered');
  assert.equal(cmp.verdict, 'yes');
});

test('W1 stays clear of Reg 81 whatever the move, but W2 still needs 436 mm east', () => {
  const cfg = fresh();
  const base = E.evaluate(E.baselineConfig(cfg), 0, 0);
  const at = dx => E.compare(cfg, E.evaluate(cfg, dx, 0), base).regs['81'].status;
  assert.equal(at(0), 'covered');
  assert.equal(at(435), 'covered');
  assert.equal(at(436), 'no_longer');
});

test('Reg 81: window floor level offset reduces the wall height used (Reg 81(5))', () => {
  const cfg = fresh(); cfg.windows[0].floor_offset = 600;
  const it = find(E.evaluate(cfg, 0, 0), '81h_W1_g_garage_W');
  near(it.required, 0.5 * (3876 - 600), 0.5);
});

test('Reg 81 arc: a wall that stops short of the window centre can be swung clear', () => {
  const cfg = fresh();
  // move the house south so the garage wall ends before the windows' centre line (garage rear end y=17,819 moves to 12,000)
  const r2 = E.evaluate(cfg, 0, -6500); // garage rear end now at 11,319, north of nothing: wall wholly south of W1's centre (13,257)
  assert.ok(!r2.reg81[0].opposite.find(o => o.id === 'g_garage_W'));
});

/* ---------- Reg 74 benchmark ---------- */
test('Reg 74(2) / Table A2-1 benchmark', () => {
  const cfg = fresh();
  let r = E.evaluate(cfg, 0, 0);
  assert.equal(r.reg74.benchmark, 6000);                 // lesser of neighbour (8,600) and 6 m
  cfg.reg74.nbr_west_front_mm = 5200;                    // both neighbours present: lesser of the two, or 6 m
  r = E.evaluate(cfg, 0, 0); assert.equal(r.reg74.benchmark, 5200);
  cfg.reg74.schedule_mm = 9000;                          // zone schedule distance, Reg 74(1), takes over
  r = E.evaluate(cfg, 0, 0); assert.equal(r.reg74.benchmark, 9000); assert.match(r.reg74.source, /74\(1\)/);
  cfg.reg74.override_mm = 9537;                          // user override wins and is labelled
  r = E.evaluate(cfg, 0, 0); assert.equal(r.reg74.benchmark, 9537); assert.match(r.reg74.source, /override/);
  assert.equal(find(r, '74_g_pier_S').fail, true);      // 9,332 vs 9,537: short by 205
  near(find(r, '74_g_pier_S').shortfall, 9537 - 9331.5, 1);
});

test('Reg 74: front setback at the plan position and the Reg 74(3) porch allowance', () => {
  const cfg = fresh();
  let r = E.evaluate(cfg, 0, 0);
  near(r.setbacks.S.value, 9331.5, 1);
  r.byReg['74'].forEach(i => assert.equal(i.fail, false));
  cfg.reg74.override_mm = 9537;
  r = E.evaluate(cfg, 0, 0);
  assert.equal(find(r, '74_g_pier_S').fail, true);       // wall: 9,332 < 9,537
  assert.equal(find(r, '74_g_porch_S').fail, true);      // 4,139 high: no 2.5 m allowance, 9,492 < 9,537
  cfg.segments.find(s => s.id === 'g_porch_S').hmax = 3000;  // under 3.6 m: Reg 74(3)(a) lets it encroach up to 2.5 m
  cfg.segments.find(s => s.id === 'g_porch_S').havg = 3000;
  r = E.evaluate(cfg, 0, 0);
  assert.equal(find(r, '74_g_porch_S').fail, false);
  near(find(r, '74_g_porch_S').actual, 9492 + 2500, 1);
});

/* ---------- moving the house ---------- */
test('moving east 436 mm clears Reg 81 and Reg 80, but newly triggers Reg 79 on the east first floor', () => {
  const cfg = fresh();
  const base = E.evaluate(E.baselineConfig(cfg), 0, 0), cur = E.evaluate(cfg, 436, 0), cmp = E.compare(cfg, cur, base);
  assert.equal(find(cur, '81h_W2_g_garage_W').fail, false);
  assert.equal(find(cur, '80_W_avg').applicable, false);   // 436 mm off the boundary: no longer a boundary wall
  near(find(cur, '79_f_E').shortfall, 1793.5 - (1930 - 436), 0.5);
  const st = id => cmp.items.find(i => i.id === id).status;
  assert.equal(st('80_W_avg'), 'no_longer');
  assert.equal(st('81h_W2_g_garage_W'), 'no_longer');
  assert.equal(st('79_f_E'), 'new');
  assert.equal(st('79_g_garage_W'), 'covered');           // garage now 436 off the boundary: shortfall 801 vs 1,237
  assert.equal(cmp.regs['79'].status, 'new');
  assert.equal(cmp.regs['80'].status, 'no_longer');
  assert.equal(cmp.regs['81'].status, 'no_longer');
  assert.equal(cmp.verdict, 'no');
});

test('at the plan position every variation is "covered by lodged R&C"', () => {
  const cfg = fresh();
  const base = E.evaluate(E.baselineConfig(cfg), 0, 0), cmp = E.compare(cfg, E.evaluate(cfg, 0, 0), base);
  assert.equal(cmp.regs['74'].status, 'not_required');
  assert.equal(cmp.regs['79'].status, 'covered');
  assert.equal(cmp.regs['80'].status, 'covered');
  assert.equal(cmp.regs['81'].status, 'covered');
  assert.equal(cmp.verdict, 'yes');
});

test('moving the garage wall west across the boundary is flagged, and a worse shortfall is "worse than lodged"', () => {
  const cfg = fresh();
  const base = E.evaluate(E.baselineConfig(cfg), 0, 0);
  const cur = E.evaluate(cfg, -50, 0), cmp = E.compare(cfg, cur, base);
  assert.equal(cur.warnings.length, 1);
  assert.match(cur.warnings[0], /over the west boundary by 50 mm/);
  assert.equal(cmp.items.find(i => i.id === '81h_W2_g_garage_W').status, 'worse');  // 1,452 vs 1,502 before
  assert.equal(cmp.regs['81'].status, 'worse');
});

test('moving the house forward 3.4 m trips Reg 74, which was not lodged', () => {
  const cfg = fresh();
  const base = E.evaluate(E.baselineConfig(cfg), 0, 0), cur = E.evaluate(cfg, 0, -3400), cmp = E.compare(cfg, cur, base);
  near(cur.setbacks.S.value, 9331.5 - 3400, 1);
  assert.equal(cmp.regs['74'].status, 'new');
  assert.equal(cmp.verdict, 'no');
});

test('tolerance: a 3 mm drift on a lodged shortfall is still "covered"', () => {
  const cfg = fresh();
  const base = E.evaluate(E.baselineConfig(cfg), 0, 0), cur = E.evaluate(cfg, -3, 0), cmp = E.compare(cfg, cur, base);
  assert.equal(cmp.items.find(i => i.id === '81h_W2_g_garage_W').status, 'covered');
});

test('clipboard text carries the position, statuses and the disclaimer, and no personal details', () => {
  const cfg = fresh();
  const base = E.evaluate(E.baselineConfig(cfg), 0, 0), cur = E.evaluate(cfg, 436, 0), cmp = E.compare(cfg, cur, base);
  const t = E.briefText(cfg, cur, base, cmp, { site: plan.site, job: plan.job, plan_revision: plan.plan_revision });
  assert.match(t, /436 mm east/); assert.match(t, /Newly triggered/); assert.match(t, /W1 non-habitable \(lodged as habitable\)/); assert.match(t, /indicative check only/i);
  assert.doesNotMatch(t, /@|payne|fung|alisha|lachlan/i);
});

/* ---------- extra site cut ---------- */
test('Reg 5(1) height definition is stored verbatim: wall height runs from NGL at the base of the wall', () => {
  const r = regs.regulations.find(x => x.reg === '5(1)');
  assert.match(r.verbatim.replace(/\s+/g, ' '), /a wall at any point, means the vertical distance between the natural ground level at the base of the wall and the point at which the outer wall intersects the plane of the top of the roof covering or the top of the parapet, whichever is higher/);
});

test('a 400 mm cut takes 400 mm off every wall height and nothing off the setbacks', () => {
  const cfg = fresh();
  const a = E.evaluate(cfg, 0, 0, 0), b = E.evaluate(cfg, 0, 0, 400);
  a.segs.forEach((s, i) => { near(b.segs[i].hmax, s.hmax - 400, 0.01, s.id); near(b.segs[i].havg, s.havg - 400, 0.01, s.id); near(b.segs[i].setback, s.setback, 0.01, s.id); });
  near(b.r80.W.avg, 3876 - 400, 0.5); near(b.r80.W.hmax, 4389 - 400, 0.5);
  near(find(b, '80_W_avg').shortfall, 276, 0.5); near(find(b, '80_W_max').shortfall, 389, 0.5);
  near(find(b, '79_f_E').required, 1000 + 0.3 * (6245 - 400 - 3600), 0.5);       // 1,673.5
  near(find(b, '79_f_W').required, 1000 + 0.3 * (6765 - 400 - 3600), 0.5);       // 1,809.5
  near(find(b, '79_g_garage_W').required, 1000 + 0.3 * (4389 - 400 - 3600), 0.5); // 1,116.7
  near(find(b, '81h_W2_g_garage_W').required, (3876 - 400) / 2, 0.5);            // 1,738
  near(find(b, '81h_W2_g_garage_W').shortfall, 1738 - 1502, 0.5);                // 236
});

test('with a 400 mm cut every variation is smaller than lodged, so the lodged R&Cs still cover it', () => {
  const cfg = fresh();
  const base = E.evaluate(E.baselineConfig(cfg), 0, 0, 0), cmp = E.compare(cfg, E.evaluate(cfg, 0, 0, 400), base);
  ['79', '80', '81'].forEach(r => assert.equal(cmp.regs[r].status, 'covered', r));
  assert.equal(cmp.verdict, 'yes');
});

test('cut needed to clear each regulation at the plan position', () => {
  const cfg = fresh();
  assert.deepEqual(E.cutNeeded(cfg, 0, 0), { '74': 0, '79': 789, '80': 789, '81': 872 });
  // worked: Reg 80 needs max height 4,389 - c <= 3,600 -> c >= 789 (average needs c >= 676)
  // Reg 81 window 2: (3,876 - c) / 2 <= 1,502 -> c >= 872
  const at = c => E.compare(cfg, E.evaluate(cfg, 0, 0, c), E.evaluate(E.baselineConfig(cfg), 0, 0, 0));
  assert.equal(at(789).regs['80'].status, 'no_longer');
  assert.equal(at(789).regs['79'].status, 'no_longer');   // garage wall now complies with Reg 80, so Reg 79(5) exempts it
  assert.equal(at(788).regs['80'].status, 'covered');
  assert.equal(at(872).regs['81'].status, 'no_longer');
  assert.equal(at(871).regs['81'].status, 'covered');
  assert.equal(at(872).verdict, 'none');
});

test('lowering the house only ever makes a rule easier (so the binary search for the cut is valid)', () => {
  const cfg = fresh();
  [[0, 0], [150, 0], [-40, 0], [300, 0]].forEach(([dx, dy]) => {
    ['74', '79', '80', '81'].forEach(reg => {
      let wasClear = false;
      for (let c = 0; c <= 1500; c += 1) {
        const clear = !E.evaluate(cfg, dx, dy, c).byReg[reg].some(i => i.fail);
        if (wasClear) assert.ok(clear, 'reg ' + reg + ' went from clear to failing at cut ' + c + ' (dx ' + dx + ')');
        wasClear = wasClear || clear;
      }
    });
  });
});

test('cut and east move together: with a 400 mm cut the east ground floor wall limits the move to 158 mm', () => {
  const cfg = fresh();
  const base = E.evaluate(E.baselineConfig(cfg), 0, 0, 0);
  const at = dx => E.compare(cfg, E.evaluate(cfg, dx, 0, 400), base);
  assert.equal(at(158).regs['79'].status, 'covered');
  assert.equal(at(159).regs['79'].status, 'new');   // garage 159 mm off the boundary is still within 200 mm; east wall 1,158 - 159 = 999 < 1,000
});

test('clipboard text states the extra site cut', () => {
  const cfg = fresh();
  const base = E.evaluate(E.baselineConfig(cfg), 0, 0, 0), cur = E.evaluate(cfg, 0, 0, 400), cmp = E.compare(cfg, cur, base);
  const t = E.briefText(cfg, cur, base, cmp, { site: plan.site, job: plan.job, plan_revision: plan.plan_revision });
  assert.match(t, /house lowered 400 mm/);
});

/* ---------- the shipped page ---------- */
test('index.html is up to date with src/ and data/ (run: node tools/build.js)', () => {
  const fs = require('fs'), path = require('path');
  const built = require('../tools/build.js').build();
  const shipped = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.equal(shipped, built);
});

test('index.html makes no network calls and loads nothing external', () => {
  const fs = require('fs'), path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=|<img[^>]+src=|@import|fetch\(|XMLHttpRequest|WebSocket|sendBeacon/);
});

test('index.html holds no personal details beyond the site address', () => {
  const fs = require('fs'), path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /payne|fung|alisha|lachlan|gmail|@[a-z0-9-]+\.(com|au)/i);
});

/* ---------- No. 6B (east neighbour) and the flipped layout ---------- */
const clone = o => JSON.parse(JSON.stringify(o));

test('No. 6B data: 13 windows on the east side, all east of the boundary, with source text', () => {
  const ws = plan.no6b.windows;
  assert.equal(ws.length, 13);
  assert.equal(new Set(ws.map(w => w.id)).size, 13);
  ws.forEach(w => {
    assert.equal(w.side, 'E');
    assert.ok(w.x > 12181 && w.x < 16500, w.id + ' x');
    assert.ok(w.y1 > w.y0 && w.y0 > 12000 && w.y1 < 36000, w.id + ' y');
    assert.ok(w.source && w.habitable_source, w.id + ' needs source text');
    assert.equal(w.in_lodged, false);
  });
  assert.equal(ws.filter(w => w.storey === 'F').length, 7);
  assert.equal(ws.find(w => w.id === 'E3').habitable, false);     // DOOR/WINDOWS, not annotated HABITABLE
  ws.filter(w => w.storey === 'F').forEach(w => assert.ok(/Not on the plans/.test(w.floor_source)));
  assert.equal(plan.no6b.other_openings[0].id, 'D1');
  // wall offsets from the east boundary as read off the survey
  assert.equal(plan.no6b.ground_wall.pts[2][0] - 12181, 1018);
  assert.equal(plan.no6b.ground_wall.pts[4][0] - 12181, 1234);
});

test('plan layout against No. 6B: all pass at the plan position, tightest margin 211.5 mm (E1 to the east first floor wall)', () => {
  const cfg = full(), cur = E.evaluate(cfg, 0, 0);
  const e81 = cur.items.filter(i => i.reg === '81' && /^81[ch]_E/.test(i.id) && i.applicable);
  assert.ok(e81.length > 10);
  e81.forEach(i => assert.equal(i.fail, false, i.id));
  const tight = cur.items.filter(i => /^81h_E\d+_/.test(i.id) && i.applicable).sort((a, b) => a.margin - b.margin)[0];
  assert.equal(tight.id, '81h_E1_f_E');
  near(tight.margin, 3164 - 0.5 * 5905);                          // 211.5
  assert.equal(cur.reg81.find(r => r.id === 'E5').opposite.length, 0);   // rear wing windows are beyond the house
});

test('moving east 212 mm newly triggers Reg 81 against No. 6B (not lodged), 211 mm does not', () => {
  const cfg = full();
  const base = E.evaluate(E.baselineConfig(cfg), 0, 0);
  const cmpAt = dx => E.compare(cfg, E.evaluate(cfg, dx, 0), base);
  const st = (cmp, id) => cmp.items.find(i => i.id === id).status;
  assert.equal(st(cmpAt(211), '81h_E1_f_E'), 'not_required');
  assert.equal(st(cmpAt(212), '81h_E1_f_E'), 'new');
  assert.equal(cmpAt(212).regs['81'].status, 'new');
});

test('baseline leaves out No. 6B windows (they were not lodged)', () => {
  const b = E.baselineConfig(full());
  assert.deepEqual(b.windows.map(w => w.id), ['W1', 'W2']);
  assert.equal(full().windows.length, 15);
});

test('flipConfig mirrors the house about the middle of the lot and swaps faces and labels', () => {
  const cfg = full(), before = clone(cfg), f = E.flipConfig(cfg);
  assert.deepEqual(cfg, before, 'flipConfig must not change its input');
  const g = id => f.segments.find(s => s.id === id);
  assert.deepEqual(g('g_garage_W').a, [12181, 11353]);
  assert.equal(g('g_garage_W').faces, 'E');
  assert.equal(g('g_garage_W').label, 'Garage east wall');
  assert.equal(g('g_porch_E').faces, 'W');
  assert.deepEqual(g('g_porch_E').a, [980, 9571]);
  assert.equal(g('g_porch_E').label, 'Porch west face');
  assert.equal(g('f_E').label, 'First floor west wall');
  assert.equal(g('g_garage_W').hmax, 4389);               // heights travel with the wall
  assert.equal(f.flipped, true);
  assert.equal(f.windows.length, 15);                      // neighbours do not move
  // flipping twice gives back the plan geometry
  const ff = E.flipConfig(f);
  ff.segments.forEach((s, i) => { assert.deepEqual([s.a, s.b, s.faces], [cfg.segments[i].a, cfg.segments[i].b, cfg.segments[i].faces], s.id); });
  // every piece stays inside the lot
  f.pieces.forEach(p => p.poly.forEach(pt => assert.ok(pt[0] >= 0 && pt[0] <= 12181, p.id)));
});

test('flipped plan position: garage wall on the east boundary, same three variations, none on the west', () => {
  const f = E.flipConfig(full()), cur = E.evaluate(f, 0, 0);
  near(cur.setbacks.E.value, 0); assert.equal(cur.setbacks.E.id, 'g_garage_W');
  near(cur.setbacks.W.value, 980); assert.equal(cur.setbacks.W.id, 'g_porch_E');
  near(cur.r80.E.length, 6466); near(cur.r80.E.limit, 10000 + 0.25 * 31150);
  assert.equal(cur.r80.W.applies, false);
  near(find(cur, '80_E_avg').shortfall, 3876 - 3200);
  near(find(cur, '80_E_max').shortfall, 4389 - 3600);
  near(find(cur, '79_g_garage_W').shortfall, 1000 + 0.3 * (4389 - 3600) );   // 1,236.7
  const failing = cur.items.filter(i => i.fail).map(i => i.id).sort();
  assert.deepEqual(failing, ['79_g_garage_W', '80_E_avg', '80_E_max']);
  // no Reg 81 item fails, on either side
  assert.equal(cur.byReg['81'].filter(i => i.fail).length, 0);
  // west side now meets Reg 79 with room to spare (porch 980 + 500 allowance against 1,162)
  assert.equal(find(cur, '79_g_porch_E').fail, false);
  assert.equal(find(cur, '79_g_porch_E').margin > 300, true);
});

test('flipped layout: nothing lodged applies, so every failing item is newly triggered', () => {
  const f = E.flipConfig(full()), cur = E.evaluate(f, 0, 0), cmp = E.compare(f, cur, E.evaluate(E.baselineConfig(f), 0, 0), { noBaseline: true });
  cmp.items.filter(i => i.cur && i.cur.fail).forEach(i => assert.equal(i.status, 'new', i.id));
  assert.equal(cmp.regs['79'].status, 'new'); assert.equal(cmp.regs['80'].status, 'new');
  assert.equal(cmp.regs['81'].status, 'not_required'); assert.equal(cmp.regs['74'].status, 'not_required');
  Object.keys(cmp.regs).forEach(r => assert.equal(cmp.regs[r].lodged, false));
  assert.equal(cmp.verdict, 'no'); assert.equal(cmp.noBaseline, true);
});

test('mirror check: the flipped house against the east neighbour equals the plan house against a mirrored world', () => {
  // Mirror the whole scene instead of the house: lot, neighbours and windows mirrored, house left alone. Reg 81 numbers must agree exactly.
  const cfg = full(), f = E.flipConfig(cfg), a = E.evaluate(f, 0, 0);
  const m = clone(cfg), S = 12181;
  m.lot = [[0, 229], [12181, 0], [12181, 41150], [0, 41379]];
  m.windows.forEach(w => { w.x = S - w.x; w.side = w.side === 'E' ? 'W' : 'E'; });
  const b = E.evaluate(m, 0, 0);
  const pick = r => r.items.filter(i => i.reg === '81').map(i => [i.id, Math.round(i.actual * 100) / 100, Math.round(i.required * 100) / 100, i.fail, i.applicable].join('|')).sort();
  assert.deepEqual(pick(a), pick(b));
  assert.ok(pick(a).length > 40);
});

test('flipped: moving west eases No. 6B, moving east puts the garage over the boundary', () => {
  const f = E.flipConfig(full());
  const east = E.evaluate(f, 1, 0);
  assert.equal(east.warnings.length > 0, true);
  assert.ok(/east boundary/.test(east.warnings[0]));
  const m0 = find(E.evaluate(f, 0, 0), '81h_E1_f_W').margin, m1 = find(E.evaluate(f, -100, 0), '81h_E1_f_W').margin;
  near(m1 - m0, 100, 0.01);
  near(m0, 3394 - 0.5 * 6178.5, 0.01);                     // 305.25
});

test('flipped: the first floor windows of No. 6B use the floor level offset (Reg 81(5))', () => {
  const f = E.flipConfig(full());
  const worst = find(E.evaluate(f, 0, 0), '81h_E8_g_garage_W');
  near(worst.margin, 2087 - 0.5 * 3876);                   // 149 at the worst case, floor at ground level
  f.windows.find(w => w.id === 'E8').floor_offset = 3000;  // garage 3,876 high, room floor 3,000 above ground: 876 left
  const eased = find(E.evaluate(f, 0, 0), '81h_E8_g_garage_W');
  assert.equal(eased.applicable, false);
});

test('Reg 80 limit on the east boundary uses its own boundary length input', () => {
  const f = E.flipConfig(full());
  f.reg80.boundary_length_E_mm = 20000; f.reg80.boundary_length_mm = 99999;
  near(E.evaluate(f, 0, 0).r80.E.limit, 10000 + 0.25 * 10000);
  f.reg80.existing_wall_E_mm = 30000;
  near(E.evaluate(f, 0, 0).r80.E.limit, 30000);
});

test('site cut for the flipped layout: Reg 80 and Reg 79 clear at 789 mm, nothing needed for 81 and 74', () => {
  const f = E.flipConfig(full());
  assert.deepEqual(E.cutNeeded(f, 0, 0), { '74': 0, '79': 789, '80': 789, '81': 0 });
});

test('clipboard text for the flipped layout says so and says no lodged R&C applies', () => {
  const f = E.flipConfig(full()), cur = E.evaluate(f, 0, 0), base = E.evaluate(E.baselineConfig(f), 0, 0), cmp = E.compare(f, cur, base, { noBaseline: true });
  const txt = E.briefText(f, cur, base, cmp, plan);
  assert.ok(/FLIPPED/.test(txt));
  assert.ok(/New R&C needed/.test(txt));
  assert.ok(/No\. 6B windows: E1 habitable/.test(txt));
  assert.ok(/flipped plan position/.test(txt));
  assert.ok(!/lodged R&Cs still look to cover/.test(txt));
});

test('page has the flip button and the No. 6B survey data', () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('id="flip"'));
  assert.ok(html.includes('No. 6B Powell Street'));
  assert.ok(html.includes('Flipped layout'));
});
