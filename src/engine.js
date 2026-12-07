/* Siting checker engine: pure functions, no DOM. All lengths in mm unless stated.
   Frame: x = mm east of the west boundary, y = mm north of the front boundary line at the west corner.
   Neighbour windows carry a side: 'W' (No. 10, plane x < 0, house to the east of it) or 'E' (No. 6B, plane x > east boundary, house to the west of it).
   Rules come from data/regulations.json (Building Regulations 2018, Version 032) and data/vpp.json (VPP cl 54.02).
   Every threshold below is the default read from that text; the page lets the user override each one. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- thresholds (defaults; each cites the regulation text it comes from) ---------- */
  var THRESHOLDS = [
    { id: 'a23_base', label: 'Side/rear setback, base', value: 1000, unit: 'mm', reg: '79(2) / Std A2-3', quote: 'at least 1 metre' },
    { id: 'a23_start', label: 'Height above which the setback grows', value: 3600, unit: 'mm', reg: '79(2) / Std A2-3', quote: '0.3 metres for every metre of height over 3.6 metres' },
    { id: 'a23_rate1', label: 'Added setback per metre of height (3.6 to 6.9 m)', value: 0.3, unit: 'm per m', reg: '79(2) / Std A2-3', quote: '0.3 metres for every metre of height over 3.6 metres up to 6.9 metres' },
    { id: 'a23_mid', label: 'Height above which the steeper rate applies', value: 6900, unit: 'mm', reg: '79(2) / Std A2-3', quote: 'up to 6.9 metres, plus 1 metre for every metre of height over 6.9 metres' },
    { id: 'a23_rate2', label: 'Added setback per metre of height (over 6.9 m)', value: 1.0, unit: 'm per m', reg: '79(2) / Std A2-3', quote: '1 metre for every metre of height over 6.9 metres' },
    { id: 'eave_enc', label: 'Eaves, fascia, gutters: encroachment limit', value: 600, unit: 'mm', reg: '79(3)(e)', quote: 'eaves, fascia and gutters, if the encroachment is not more than 600 mm' },
    { id: 'porch_enc79', label: 'Porches, flues, services: encroachment limit', value: 500, unit: 'mm', reg: '79(4)', quote: 'may encroach into the setback distance required by subregulation (2) by not more than 500 mm' },
    { id: 'wall_within', label: 'Wall counts as on the boundary within', value: 200, unit: 'mm', reg: '80(1)(a)', quote: 'on or within 200 mm of a side or rear boundary' },
    { id: 'r80_len_base', label: 'Boundary wall length: fixed part', value: 10000, unit: 'mm', reg: '80(3)(b)', quote: '10 m plus 25% of the remaining length of the boundary of the adjoining allotment' },
    { id: 'r80_len_pct', label: 'Boundary wall length: share of remaining boundary', value: 25, unit: '%', reg: '80(3)(b)', quote: '10 m plus 25% of the remaining length of the boundary' },
    { id: 'r80_avg', label: 'Boundary wall: maximum average height', value: 3200, unit: 'mm', reg: '80(4)(a)', quote: 'an average height of 3⋅2 m' },
    { id: 'r80_skip', label: 'Lengths lower than this are left out of the average', value: 2000, unit: 'mm', reg: '80(4)(a)', quote: 'after excluding any length that is less than 2 m in height' },
    { id: 'r80_max', label: 'Boundary wall: maximum height', value: 3600, unit: 'mm', reg: '80(4)(b)', quote: 'a maximum height of 3⋅6 m' },
    { id: 'r81_court_area', label: 'Light court: minimum area', value: 3, unit: 'm²', reg: '81(1)', quote: 'a minimum area of 3 m²' },
    { id: 'r81_court_dim', label: 'Light court: minimum dimension', value: 1000, unit: 'mm', reg: '81(1)', quote: 'a minimum dimension of 1 m clear to the sky' },
    { id: 'r81_avg_h', label: 'Wall average height above which the half-height rule applies', value: 3000, unit: 'mm', reg: '81(3)', quote: 'A wall or carport with an average height of more than 3 m' },
    { id: 'r81_half', label: 'Setback from the window, as a share of wall height', value: 0.5, unit: 'x height', reg: '81(3)', quote: 'at least half the height of the wall or carport' },
    { id: 'r81_arc', label: 'Arc angle about the window', value: 55, unit: 'deg', reg: '81(3)', quote: 'within a 55° angle in the horizontal plane about a vertical axis through the centre of the window' },
    { id: 'r81_swing', label: 'Arc may be swung to no less than', value: 35, unit: 'deg', reg: '81(4)', quote: 'swung to not less than 35° from the plane of the wall containing the window' },
    { id: 'r74_cap', label: 'Table A2-1 cap on the front setback', value: 6000, unit: 'mm', reg: '74(2) / Table A2-1', quote: 'or 6 metres, whichever is the lesser' },
    { id: 'r74_enc', label: 'Front encroachment limit (porches, eaves and similar)', value: 2500, unit: 'mm', reg: '74(3)', quote: 'may encroach into the setback distance required by subregulation (1) or (2) by not more than 2·5 m' },
    { id: 'r74_porch_h', label: 'Porch/verandah height for the front encroachment', value: 3600, unit: 'mm', reg: '74(3)(a)', quote: 'a maximum height of less than 3·6 m above natural ground level' }
  ];

  var RANK = { new: 5, worse: 4, covered: 3, no_longer: 2, not_required: 1 };
  var STATUS_LABEL = {
    not_required: 'Not required',
    covered: 'Required, covered by lodged R&C',
    worse: 'Required, variation now worse than lodged',
    new: 'Newly triggered',
    no_longer: 'No longer required'
  };

  function thresholdDefaults() { var o = {}; THRESHOLDS.forEach(function (t) { o[t.id] = t.value; }); return o; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* Working configuration built from plan-503180.json */
  function buildConfig(plan) {
    var i = plan.inputs;
    return {
      lot: clone(plan.lot.polygon),
      pieces: clone(plan.pieces),
      segments: clone(plan.segments).map(function (s) {
        s.havg_auto = s.havg == null;
        if (s.havg_auto) s.havg = (s.hmin + s.hmax) / 2;
        return s;
      }),
      windows: clone(plan.no10.windows).concat(clone(plan.no6b.windows)),
      flipped: false,
      garage: { external_width_mm: plan.garage.external_width_mm.value, max_reduction_mm: plan.garage.max_reduction_mm.value, reduction: 0, from: 'boundary', widthBefore: plan.garage.external_width_mm.value, widthAfter: plan.garage.external_width_mm.value },
      eaves: { W: i.eaves.W.value, E: i.eaves.E.value, N: i.eaves.N.value, S: i.eaves.S.value },
      reg74: {
        schedule_mm: i.reg74.schedule_mm.value, override_mm: i.reg74.override_mm.value,
        nbr_east_front_mm: i.reg74.nbr_east_front_mm.value, nbr_west_front_mm: i.reg74.nbr_west_front_mm.value
      },
      reg80: { boundary_length_mm: i.reg80.boundary_length_mm.value, existing_wall_mm: i.reg80.existing_wall_mm.value,
        boundary_length_E_mm: i.reg80.boundary_length_E_mm.value, existing_wall_E_mm: i.reg80.existing_wall_E_mm.value },
      reg79: { treat_boundary_wall: i.reg79.treat_boundary_wall.value, height_basis: i.reg79.height_basis.value },
      th: thresholdDefaults(),
      tolerance_mm: i.baseline_tolerance_mm.value,
      lodged: clone(plan.lodged)
    };
  }

  /* The lodged baseline: the plan position with each window classified as it was when the R&Cs were lodged
     (the survey annotation), whatever the habitable tick says now. Other edits carry through. */
  function baselineConfig(cfg) {
    var c = clone(cfg);
    c.windows.forEach(function (w) { if (w.lodged_habitable !== undefined) w.habitable = w.lodged_habitable; });
    // Windows that were not part of what was lodged (No. 6B) are left out, so anything they trigger shows as newly triggered.
    c.windows = c.windows.filter(function (w) { return w.in_lodged !== false; });
    return c;
  }

  /* ---------- flip: the whole house mirrored left to right, so the garage ends up on the east boundary ---------- */
  function swapSideWords(s) {
    return String(s).replace(/\b(west|east)\b/gi, function (m) {
      var to = m.toLowerCase() === 'west' ? 'east' : 'west';
      return m.charAt(0) === m.charAt(0).toUpperCase() ? to.charAt(0).toUpperCase() + to.slice(1) : to;
    });
  }
  /* Mirror about the middle of the lot: x -> (west + east) - x. Faces W and E swap, and so do the words in the labels.
     Heights, eaves keys, ids and the order of everything stay as they are, so edits made to the plan-orientation inputs still apply.
     The lot, the neighbours and their windows do not move. The front and rear boundaries are skewed, so setbacks to them
     are re-measured by the engine on the mirrored position. */
  function flipConfig(cfg) {
    var c = clone(cfg), s0 = westX(cfg) + eastX(cfg);
    var mp = function (p) { return [s0 - p[0], p[1]]; };
    c.pieces.forEach(function (p) { p.poly = p.poly.map(mp).reverse(); if (p.label) p.label = swapSideWords(p.label); });
    c.segments.forEach(function (s) {
      s.a = mp(s.a); s.b = mp(s.b);
      s.faces = { W: 'E', E: 'W', N: 'N', S: 'S' }[s.faces];
      s.label = swapSideWords(s.label);
    });
    c.flipped = true;
    c.mirrorSum = s0;
    return c;
  }

  /* ---------- garage width: the garage made narrower, in the plan orientation (apply before flipConfig) ----------
     from 'boundary': the garage boundary wall moves off the boundary by the reduction, and the inner (house side) wall stays.
     from 'inner': the boundary wall stays on the boundary and the inner wall moves towards it, so no setback changes and the
     vacated strip becomes part of the ground floor. The porch, blade pier, first floor and everything else do not move. */
  function narrowGarage(cfg, reduction, from) {
    var c = clone(cfg), g = c.garage;
    if (!g) return c;
    var side = from === 'inner' ? 'inner' : 'boundary';
    var d = Math.max(0, Math.min(g.max_reduction_mm, Math.round(Number(reduction) || 0)));
    var w0 = g.external_width_mm, west = westX(cfg);
    c.garage = { external_width_mm: w0, max_reduction_mm: g.max_reduction_mm, reduction: d, from: side, widthBefore: w0, widthAfter: w0 - d };
    if (!d) return c;
    var inner = west + w0;
    var seg = function (id) { return c.segments.filter(function (s) { return s.id === id; })[0]; };
    var piece = function (id) { return c.pieces.filter(function (p) { return p.id === id; })[0]; };
    var move = function (p, from_x, to_x) { return p[0] === from_x ? [to_x, p[1]] : p; };
    if (side === 'boundary') {
      var wl = seg('g_garage_W'), fs = seg('g_garage_S');
      wl.a = move(wl.a, west, west + d); wl.b = move(wl.b, west, west + d);
      fs.a = move(fs.a, west, west + d);
      var gp = piece('garage'); gp.poly = gp.poly.map(function (p) { return move(p, west, west + d); });
    } else {
      var fs2 = seg('g_garage_S');
      fs2.b = move(fs2.b, inner, inner - d);
      var gp2 = piece('garage'); gp2.poly = gp2.poly.map(function (p) { return move(p, inner, inner - d); });
      var hg = piece('house_g'); hg.poly = hg.poly.map(function (p) { return move(p, inner, inner - d); });
    }
    return c;
  }

  /* Smallest garage narrowing (mm, whole mm, within the allowed range) at which no item of the regulation fails, at the given
     position and cut. cfg is in the plan orientation; flip says whether the house is then mirrored. Narrowing only ever moves a
     wall away from the boundary or further from a window, so each rule gets easier to meet and a binary search is enough.
     Returns 0 if it already passes, or null if even the full range does not clear it. */
  function narrowNeeded(cfg, dx, dy, cut, from, flip) {
    var max = cfg.garage ? cfg.garage.max_reduction_mm : 0, out = {};
    var build = function (d) { var n = narrowGarage(cfg, d, from); return flip ? flipConfig(n) : n; };
    ['74', '79', '80', '81'].forEach(function (reg) {
      var clear = function (d) { return !evaluate(build(d), dx, dy, cut).byReg[reg].some(function (i) { return i.fail; }); };
      if (clear(0)) { out[reg] = 0; return; }
      if (!clear(max)) { out[reg] = null; return; }
      var lo = 0, hi = max;
      while (hi - lo > 1) { var mid = Math.floor((lo + hi) / 2); if (clear(mid)) hi = mid; else lo = mid; }
      out[reg] = hi;
    });
    return out;
  }

  /* ---------- geometry ---------- */
  function lineY(p, q, x) { return p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]); }
  function frontY(cfg, x) { return lineY(cfg.lot[0], cfg.lot[1], x); }
  function rearY(cfg, x) { return lineY(cfg.lot[3], cfg.lot[2], x); }
  function westX(cfg) { return cfg.lot[0][0]; }
  function eastX(cfg) { return cfg.lot[1][0]; }
  function moveSeg(s, dx, dy) { return { a: [s.a[0] + dx, s.a[1] + dy], b: [s.b[0] + dx, s.b[1] + dy] }; }
  function segLen(a, b) { return Math.hypot(b[0] - a[0], b[1] - a[1]); }

  /* Setback of a segment from the boundary it faces, measured parallel to the side boundaries (as the plan prints it). */
  function setbackOf(cfg, faces, a, b) {
    switch (faces) {
      case 'W': return Math.min(a[0], b[0]) - westX(cfg);
      case 'E': return eastX(cfg) - Math.max(a[0], b[0]);
      case 'S': return Math.min(a[1] - frontY(cfg, a[0]), b[1] - frontY(cfg, b[0]));
      case 'N': return Math.min(rearY(cfg, a[0]) - a[1], rearY(cfg, b[0]) - b[1]);
    }
    return NaN;
  }

  /* Standard A2-3 (cl 54.02-3) / Reg 79(2): required setback for a wall of height h (mm). */
  function requiredA23(h, th) {
    var base = th.a23_base, start = th.a23_start, mid = th.a23_mid;
    if (h <= start) return base;
    if (h <= mid) return base + th.a23_rate1 * (h - start);
    return base + th.a23_rate1 * (mid - start) + th.a23_rate2 * (h - mid);
  }

  function heightOf(seg, basis) { return basis === 'avg' ? seg.havg : seg.hmax; }

  function fmt(n, dp) {
    if (n === null || n === undefined || !isFinite(n)) return '–';
    var d = dp === undefined ? 0 : dp;
    var s = Math.abs(n).toFixed(d);
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (n < 0 && Number(s) !== 0 ? '-' : '') + parts.join('.');
  }
  function r1(n) { return Math.round(n * 10) / 10; }

  function item(o) {
    // o: id, reg, label, rule, formula, inputs[], actual, required, unit, applicable, note, mode ('min' actual >= required, 'max' actual <= required)
    var mode = o.mode || 'min';
    var applicable = o.applicable !== false;
    var shortfall = mode === 'min' ? Math.max(0, o.required - o.actual) : Math.max(0, o.actual - o.required);
    var pass = shortfall <= 1e-9;
    return {
      id: o.id, reg: o.reg, label: o.label, rule: o.rule, formula: o.formula, inputs: o.inputs || [],
      actual: o.actual, required: o.required, unit: o.unit || 'mm', mode: mode, applicable: applicable,
      pass: pass, fail: applicable && !pass, shortfall: applicable ? shortfall : 0,
      margin: mode === 'min' ? o.actual - o.required : o.required - o.actual, note: o.note || ''
    };
  }

  /* ---------- the evaluation at a given position ---------- */
  /* cut = extra site cut in mm (house lowered by this much; negative = raised). Reg 5(1): a wall's height is measured from the
     natural ground level at its base to the top of the wall, so lowering the house takes this much off every wall height
     above NGL. The natural ground level itself does not change. */
  function evaluate(cfg, dx, dy, cut) {
    var th = cfg.th;
    cut = cut || 0;
    var lower = function (v) { return Math.max(0, v - cut); };
    var segs = cfg.segments.map(function (s) {
      var m = moveSeg(s, dx, dy);
      var sb = setbackOf(cfg, s.faces, m.a, m.b);
      var hmin = lower(s.hmin), hmax = lower(s.hmax), havg = lower(s.havg);
      var h = cfg.reg79.height_basis === 'avg' ? havg : hmax;
      return { id: s.id, label: s.label, faces: s.faces, storey: s.storey, kind: s.kind, boundary_wall: !!s.boundary_wall,
        a: m.a, b: m.b, setback: sb, hmin: hmin, hmax: hmax, havg: havg, h: h, eaves: s.eaves, length: segLen(m.a, m.b) };
    });

    var setbacks = {};
    ['W', 'E', 'N', 'S'].forEach(function (f) {
      var best = null;
      segs.forEach(function (s) { if (s.faces === f && (best === null || s.setback < best.setback)) best = s; });
      setbacks[f] = best ? { value: best.setback, id: best.id, label: best.label } : null;
    });

    var res = { offset: { dx: dx, dy: dy }, cut: cut, segs: segs, setbacks: setbacks, items: [], byReg: { '74': [], '79': [], '80': [], '81': [] } };
    function add(it) { res.items.push(it); res.byReg[it.reg].push(it); }
    res.warnings = segs.filter(function (s) { return s.setback < -1e-9; }).map(function (s) {
      return s.label + ' is over the ' + { W: 'west', E: 'east', N: 'rear', S: 'front' }[s.faces] + ' boundary by ' + fmt(-s.setback) + ' mm. The plan position is no longer buildable here.';
    });

    /* ----- Reg 80 first, because Reg 79(5) depends on it ----- */
    var r80 = {}, within = th.wall_within;
    ['W', 'E', 'N'].forEach(function (f) {
      var ws = segs.filter(function (s) { return s.faces === f && s.kind === 'wall' && s.setback <= within + 1e-9; });
      var len = 0, area = 0, hmax = 0, lenAvg = 0;
      ws.forEach(function (s) {
        len += s.length; if (s.hmax > hmax) hmax = s.hmax;
        if (s.hmax >= th.r80_skip) { area += s.length * s.havg; lenAvg += s.length; }
      });
      var avg = lenAvg > 0 ? area / lenAvg : 0;
      var bLen = f === 'E' && cfg.reg80.boundary_length_E_mm != null ? cfg.reg80.boundary_length_E_mm : cfg.reg80.boundary_length_mm;
      var exWall = f === 'E' && cfg.reg80.existing_wall_E_mm != null ? cfg.reg80.existing_wall_E_mm : cfg.reg80.existing_wall_mm;
      var rest = Math.max(0, bLen - th.r80_len_base);
      var limit = Math.max(exWall || 0, th.r80_len_base + th.r80_len_pct / 100 * rest);
      var applies = ws.length > 0;
      var side = { W: 'west', E: 'east', N: 'rear' }[f];
      var common = [
        { k: 'Wall length on or within ' + fmt(within) + ' mm of the ' + side + ' boundary', v: len, u: 'mm' },
        { k: 'Walls counted', v: ws.map(function (s) { return s.label; }).join('; ') || 'none', u: '' }
      ];
      var iLen = item({ id: '80_' + f + '_len', reg: '80', applicable: applies, mode: 'max',
        label: 'Wall on ' + side + ' boundary: length', rule: 'Reg 80(3)(b): length must not exceed the greater of the abutting existing wall length and 10 m + 25% of the remaining boundary length',
        formula: 'limit = max(existing abutting wall, 10,000 + 25% × (boundary length − 10,000))',
        inputs: common.concat([{ k: 'Boundary length of adjoining allotment', v: bLen, u: 'mm' }, { k: 'Existing abutting wall', v: exWall, u: 'mm' }, { k: 'Limit', v: limit, u: 'mm' }]),
        actual: len, required: limit });
      var iAvg = item({ id: '80_' + f + '_avg', reg: '80', applicable: applies, mode: 'max',
        label: 'Wall on ' + side + ' boundary: average height', rule: 'Reg 80(4)(a): average height must not exceed 3⋅2 m (lengths under 2 m high left out)',
        formula: 'average = sum(length × average height) / sum(length)',
        inputs: common.concat([{ k: 'Average height', v: avg, u: 'mm' }, { k: 'Limit', v: th.r80_avg, u: 'mm' }]),
        actual: avg, required: th.r80_avg });
      var iMax = item({ id: '80_' + f + '_max', reg: '80', applicable: applies, mode: 'max',
        label: 'Wall on ' + side + ' boundary: maximum height', rule: 'Reg 80(4)(b): maximum height must not exceed 3⋅6 m',
        formula: 'maximum height of any counted wall',
        inputs: common.concat([{ k: 'Maximum height', v: hmax, u: 'mm' }, { k: 'Limit', v: th.r80_max, u: 'mm' }]),
        actual: hmax, required: th.r80_max });
      r80[f] = { applies: applies, length: len, avg: avg, hmax: hmax, limit: limit, complies: applies ? (iLen.pass && iAvg.pass && iMax.pass) : true, segIds: ws.map(function (s) { return s.id; }) };
      add(iLen); add(iAvg); add(iMax);
    });
    res.r80 = r80;

    /* ----- Reg 79 ----- */
    segs.forEach(function (s) {
      if ((s.faces !== 'W' && s.faces !== 'E' && s.faces !== 'N') || (s.kind !== 'wall' && s.kind !== 'porch')) return;
      var onBoundary = s.setback <= within + 1e-9;
      var req = requiredA23(s.h, th);
      var allow = s.kind === 'porch' ? th.porch_enc79 : 0;
      var applicable = true, note = '';
      if (onBoundary) {
        if (s.kind === 'wall' && r80[s.faces].complies) { applicable = false; note = 'Reg 79(5): this wall complies with Reg 80, so Reg 79 does not apply.'; }
        else if (s.kind === 'wall' && cfg.reg79.treat_boundary_wall) { note = 'Reg 79(5) does not exempt this wall because it does not comply with Reg 80, so Reg 79 is applied to it (interpretation, confirm).'; }
        else if (s.kind === 'wall') { applicable = false; note = 'Boundary wall not tested under Reg 79 (setting turned off).'; }
      }
      add(item({ id: '79_' + s.id, reg: '79', applicable: applicable, label: s.label + ' – setback',
        rule: 'Reg 79(2): set back at least the Standard A2-3 distance (cl 54.02-3)',
        formula: 'required = 1,000 + 0.3 × (h − 3,600) for h up to 6,900; then + 1.0 per metre over 6,900' + (allow ? '; porch may encroach ' + allow + ' (Reg 79(4)(a))' : ''),
        inputs: [{ k: 'Wall height used (' + (cfg.reg79.height_basis === 'avg' ? 'average' : 'maximum') + ')', v: s.h, u: 'mm' }, { k: 'Required by A2-3', v: req, u: 'mm' }, { k: 'Encroachment allowed', v: allow, u: 'mm' }, { k: 'Setback to ' + { W: 'west', E: 'east', N: 'rear' }[s.faces] + ' boundary', v: s.setback, u: 'mm' }],
        actual: s.setback + allow, required: req, note: note }));
      var eaveP = s.eaves && s.eaves !== 'none' ? cfg.eaves[s.eaves] : 0;
      if (s.kind === 'wall' && !onBoundary && eaveP > 0) {
        var enc = Math.max(0, req - (s.setback - eaveP));
        add(item({ id: '79e_' + s.id, reg: '79', label: s.label + ' – eaves', mode: 'max',
          rule: 'Reg 79(3)(e): eaves, fascia and gutters may encroach not more than 600 mm',
          formula: 'encroachment = max(0, required − (setback − eave projection))',
          inputs: [{ k: 'Required by A2-3', v: req, u: 'mm' }, { k: 'Setback to wall', v: s.setback, u: 'mm' }, { k: 'Eave projection', v: eaveP, u: 'mm' }, { k: 'Encroachment', v: enc, u: 'mm' }],
          actual: enc, required: th.eave_enc }));
      }
    });

    /* ----- Reg 81 ----- */
    /* A window on the east neighbour is handled by mirroring it (and the east-facing walls) about the middle of the lot, so the
       same west-side arithmetic applies: the window then sits at x < 0 with the house to its east. Distances and angles are unchanged by a mirror. */
    var s0 = westX(cfg) + eastX(cfg);
    var wallsFacing = function (f) { return segs.filter(function (s) { return s.faces === f && (s.kind === 'wall' || s.kind === 'porch'); }); };
    var mirrored = function (s) { var m = {}; for (var k in s) m[k] = s[k]; m.a = [s0 - s.a[0], s.a[1]]; m.b = [s0 - s.b[0], s.b[1]]; return m; };
    var oppBySide = { W: wallsFacing('W'), E: wallsFacing('E').map(mirrored) };
    res.reg81 = [];
    cfg.windows.forEach(function (w) {
      var side = w.side === 'E' ? 'E' : 'W', opp = oppBySide[side], wx = side === 'E' ? s0 - w.x : w.x;
      var yc = (w.y0 + w.y1) / 2, ww = Math.abs(w.y1 - w.y0);
      var rec = { id: w.id, label: w.label, side: side, habitable: w.habitable, yc: yc, xw: w.x, width: ww, opposite: [], depth: Infinity, area: Infinity };
      var half = th.r81_arc / 2, swing = th.r81_swing;
      var cMin = swing + half, cMax = 180 - swing - half; // allowed arc centres, measured from the plane of the window wall
      opp.forEach(function (s) {
        if (s.a[0] - wx <= 0 && s.b[0] - wx <= 0) return;
        var ya = Math.min(s.a[1], s.b[1]), yb = Math.max(s.a[1], s.b[1]);
        var ang = function (p) { return Math.atan2(p[0] - wx, p[1] - yc) * 180 / Math.PI; };
        var t1 = ang(s.a), t2 = ang(s.b), lo = Math.min(t1, t2), hi = Math.max(t1, t2);
        // The arc can be swung between centres cMin and cMax. It cannot be avoided only when the wall spans the direction straight out from the window.
        var unavoidable = (lo <= cMin + half + 1e-9) && (hi >= cMax - half - 1e-9);
        var ep = s.eaves && s.eaves !== 'none' && s.setback > within ? cfg.eaves[s.eaves] : 0;
        rec.opposite.push({ id: s.id, label: s.label, dist: Math.min(s.a[0], s.b[0]) - wx, angLo: lo, angHi: hi, inArc: unavoidable, havg: s.havg, h: s.havg, length: s.length, eave: ep, spans: ya <= yc && yc <= yb });
      });
      rec.opposite = rec.opposite.filter(function (o) { return o.inArc; });
      res.reg81.push(rec);
      var hab = w.habitable;
      var nearest = null;
      rec.opposite.forEach(function (o) { var clear = o.dist - o.eave; if (nearest === null || clear < nearest.clear) nearest = { clear: clear, o: o }; });
      var depth = nearest ? nearest.clear : Infinity;
      var clen = w.court_length != null ? w.court_length : (nearest ? nearest.o.length : Infinity);
      rec.depth = depth; rec.courtLength = clen; rec.area = isFinite(depth) && isFinite(clen) ? depth * clen / 1e6 : Infinity;
      if (nearest) {
        add(item({ id: '81c_' + w.id, reg: '81', applicable: hab, label: w.label + ' – light court, minimum dimension',
          rule: 'Reg 81(1): light court with a minimum dimension of 1 m clear to the sky',
          formula: 'court depth = distance from window to the nearest wall opposite it (less any eave overhang)',
          inputs: [{ k: 'Nearest opposite wall', v: nearest.o.label, u: '' }, { k: 'Distance window to wall', v: nearest.o.dist, u: 'mm' }, { k: 'Eave overhang', v: nearest.o.eave, u: 'mm' }, { k: 'Court depth', v: depth, u: 'mm' }],
          actual: depth, required: th.r81_court_dim }));
        add(item({ id: '81a_' + w.id, reg: '81', applicable: hab, unit: 'm²', label: w.label + ' – light court, area',
          rule: 'Reg 81(1): light court with a minimum area of 3 m²',
          formula: 'area = court depth × court length. The regulation does not define the length: default is the length of the opposite wall, editable.',
          inputs: [{ k: 'Court depth', v: depth, u: 'mm' }, { k: 'Court length' + (w.court_length != null ? ' (your override)' : ' (length of opposite wall, assumed)'), v: clen, u: 'mm' }, { k: 'Area', v: rec.area, u: 'm²' }],
          actual: rec.area, required: th.r81_court_area, note: 'Court length is an assumption; see Inputs.' }));
      }
      rec.opposite.forEach(function (o) {
        var hEff = o.havg - (w.floor_offset || 0);
        var applies = hab && hEff > th.r81_avg_h;
        var req = th.r81_half * hEff;
        add(item({ id: '81h_' + w.id + '_' + o.id, reg: '81', applicable: applies, label: w.label + ' – ' + o.label,
          rule: 'Reg 81(3): a wall averaging more than 3 m high, within the 55° arc, must be at least half its height from the window',
          formula: 'required distance = 0.5 × (average wall height − window floor level offset)',
          inputs: [{ k: 'Average wall height', v: o.havg, u: 'mm' }, { k: 'Window floor level above ground (Reg 81(5))', v: w.floor_offset || 0, u: 'mm' }, { k: 'Required distance', v: req, u: 'mm' }, { k: 'Distance window to wall', v: o.dist, u: 'mm' }, { k: 'Wall spans angles (from plane of window wall)', v: r1(o.angLo) + '° to ' + r1(o.angHi) + '°', u: '' }],
          actual: o.dist, required: req, note: applies ? '' : (hab ? 'Average height is not more than 3 m, so the half-height rule does not apply.' : 'Window treated as non-habitable.') }));
      });
    });

    /* ----- Reg 74 ----- */
    var nbr = [cfg.reg74.nbr_west_front_mm, cfg.reg74.nbr_east_front_mm].filter(function (v) { return v != null && v > 0; });
    var tableA21 = nbr.length ? Math.min(Math.min.apply(null, nbr), th.r74_cap) : null;
    var bench = null, benchSrc = '';
    if (cfg.reg74.override_mm != null && cfg.reg74.override_mm > 0) { bench = cfg.reg74.override_mm; benchSrc = 'your override'; }
    else if (cfg.reg74.schedule_mm != null && cfg.reg74.schedule_mm > 0) { bench = cfg.reg74.schedule_mm; benchSrc = 'zone schedule distance, Reg 74(1)'; }
    else if (tableA21 != null) { bench = tableA21; benchSrc = 'Table A2-1 (cl 54.02-1), Reg 74(2)'; }
    res.reg74 = { benchmark: bench, source: benchSrc, tableA21: tableA21, neighbours: nbr };
    if (bench != null) {
      segs.filter(function (s) { return s.faces === 'S'; }).forEach(function (s) {
        var isPorch = s.kind === 'porch';
        var allow = isPorch && s.h < th.r74_porch_h ? th.r74_enc : 0;
        add(item({ id: '74_' + s.id, reg: '74', label: s.label + ' – front setback',
          rule: 'Reg 74(1)/(2): set back from the street at least the benchmark; Reg 74(3): porches under 3⋅6 m high may encroach up to 2·5 m',
          formula: 'required = benchmark' + (isPorch ? ' − porch allowance (only if under 3,600 high)' : ''),
          inputs: [{ k: 'Benchmark (' + benchSrc + ')', v: bench, u: 'mm' }, { k: 'Wall/porch height', v: s.h, u: 'mm' }, { k: 'Encroachment allowed', v: allow, u: 'mm' }, { k: 'Setback to front boundary', v: s.setback, u: 'mm' }],
          actual: s.setback + allow, required: bench }));
      });
    }
    if (cut) {
      res.items.forEach(function (it) {
        if (/^81[ca]_/.test(it.id)) return;
        it.inputs.push({ k: 'Wall heights already reduced by the extra site cut', v: cut, u: 'mm' });
      });
    }
    return res;
  }

  /* Smallest extra cut (mm, whole mm) at which no item of the regulation fails, at the given position.
     Lower walls only ever make each rule easier to meet, so a binary search is enough (a test checks this).
     Returns 0 if it already passes, or null if even maxCut does not clear it. */
  function cutNeeded(cfg, dx, dy, maxCut) {
    var max = maxCut || 3000, out = {};
    ['74', '79', '80', '81'].forEach(function (reg) {
      var clear = function (c) { return !evaluate(cfg, dx, dy, c).byReg[reg].some(function (i) { return i.fail; }); };
      if (clear(0)) { out[reg] = 0; return; }
      if (!clear(max)) { out[reg] = null; return; }
      var lo = 0, hi = max;
      while (hi - lo > 1) { var mid = Math.floor((lo + hi) / 2); if (clear(mid)) hi = mid; else lo = mid; }
      out[reg] = hi;
    });
    return out;
  }

  /* ---------- compare with the baseline (the lodged position) ---------- */
  function compare(cfg, cur, base, opts) {
    var noBase = !!(opts && opts.noBaseline);
    if (noBase) base = { items: [] };   // flipped layout: nothing lodged applies, so every failing item is newly triggered
    var tolMm = cfg.tolerance_mm;
    var baseById = {}; base.items.forEach(function (it) { baseById[it.id] = it; });
    var curById = {}; cur.items.forEach(function (it) { curById[it.id] = it; });
    var all = {}; cur.items.concat(base.items).forEach(function (it) { all[it.id] = it; });
    var out = { items: [], regs: {} };
    Object.keys(all).forEach(function (id) {
      var c = curById[id], b = baseById[id], proto = all[id];
      var nowFail = !!(c && c.fail), baseFail = !!(b && b.fail);
      var tol = proto.unit === 'mm' ? tolMm : 0.01;
      var status;
      if (nowFail) {
        if (baseFail) status = c.shortfall <= b.shortfall + tol ? 'covered' : 'worse';
        else status = 'new';
      } else status = baseFail ? 'no_longer' : 'not_required';
      out.items.push({ id: id, reg: proto.reg, status: status, cur: c || null, base: b || null, label: proto.label });
    });
    ['74', '79', '80', '81'].forEach(function (reg) {
      var its = out.items.filter(function (x) { return x.reg === reg; });
      var worst = 'not_required';
      its.forEach(function (x) { if (RANK[x.status] > RANK[worst]) worst = x.status; });
      // A regulation that was not lodged and now fails is "newly triggered" even if an item matched.
      out.regs[reg] = { status: worst, items: its, lodged: !noBase && !!cfg.lodged['reg' + reg] };
    });
    var statuses = Object.keys(out.regs).map(function (k) { return out.regs[k].status; });
    var worstAll = 'not_required';
    statuses.forEach(function (s) { if (RANK[s] > RANK[worstAll]) worstAll = s; });
    var verdict;
    if (worstAll === 'new' || worstAll === 'worse') verdict = 'no';
    else if (worstAll === 'covered') verdict = 'yes';
    else verdict = 'none';
    out.worst = worstAll; out.verdict = verdict; out.noBaseline = noBase;
    return out;
  }

  /* ---------- text for Brandon ---------- */
  function briefText(cfg, cur, base, cmp, meta) {
    var L = [];
    var off = cur.offset;
    var sb = cur.setbacks;
    function ln(s) { L.push(s); }
    ln('Hi,');
    ln('');
    ln('Indicative R&C check for ' + meta.site + ' (Job ' + meta.job + '), using ' + meta.plan_revision + (cfg.flipped ? ' with the whole house flipped left to right.' : ' as the lodged position.'));
    ln('');
    if (cfg.flipped) {
      ln('Layout: FLIPPED. The garage is on the east boundary next to No. 6B, and the house is mirrored. The lodged R&Cs were prepared for the plan layout against No. 10, so they are not relied on here. Any item below that fails needs a new R&C.');
      ln('');
    }
    var gar = cfg.garage;
    if (gar && gar.reduction) ln('Garage narrowed by ' + fmt(gar.reduction) + ' mm ' + (gar.from === 'inner' ? 'from the house side (the boundary wall stays on the boundary)' : 'from the boundary side (the boundary wall moves ' + fmt(gar.reduction) + ' mm off the boundary)') + ': external width ' + fmt(gar.widthAfter) + ' mm, down from ' + fmt(gar.widthBefore) + ' mm on the plans. The porch, blade pier, first floor and the rest of the ground floor are left where the plans put them. Internal width and door width are not on the plans.');
    else if (gar) ln('Garage width as per the plans (' + fmt(gar.widthBefore) + ' mm external).');
    var moved = off.dx !== 0 || off.dy !== 0;
    var posName = cfg.flipped ? 'the flipped plan position' : 'the plan position';
    ln(cur.cut ? 'Extra site cut: house lowered ' + fmt(cur.cut) + ' mm, so every wall height above natural ground level is ' + fmt(cur.cut) + ' mm less than the plans (Reg 5(1) height definition). Retaining, floor levels and drainage are not checked here.' : 'No extra site cut.');
    ln(moved ? 'House moved ' + fmt(Math.abs(off.dx)) + ' mm ' + (off.dx >= 0 ? 'east' : 'west') + ' and ' + fmt(Math.abs(off.dy)) + ' mm ' + (off.dy >= 0 ? 'north (towards the rear)' : 'south (towards the street)') + ' from ' + posName + '.' : 'House is at ' + posName + '.');
    ln('Nearest setbacks: west ' + fmt(sb.W.value) + ' (' + sb.W.label + '), east ' + fmt(sb.E.value) + ' (' + sb.E.label + '), front ' + fmt(sb.S.value) + ', rear ' + fmt(sb.N.value) + ' mm.');
    ln('');
    if (cfg.flipped) ln(cmp.verdict === 'no' ? 'Short answer: the flipped layout needs new R&Cs for the items below.' : 'Short answer: no R&C is needed for the flipped layout at this position, on these numbers.');
    else ln(cmp.verdict === 'no' ? 'Short answer: the lodged R&Cs do not cover this position.' : cmp.verdict === 'yes' ? 'Short answer: every variation is no worse than lodged, so the lodged R&Cs still look to cover this position.' : 'Short answer: no variation is needed at this position.');
    ln('');
    ['74', '79', '80', '81'].forEach(function (reg) {
      var r = cmp.regs[reg];
      ln('Reg ' + reg + ': ' + (cfg.flipped && r.status === 'new' ? 'New R&C needed' : STATUS_LABEL[r.status]) + (r.lodged ? ' (lodged)' : ' (not lodged)'));
      r.items.filter(function (x) { return x.status !== 'not_required'; }).forEach(function (x) {
        var c = x.cur, b = x.base;
        var u = (c || b).unit;
        var d = u === 'mm' ? 0 : 2;
        var cur_ = c && c.fail ? 'short by ' + fmt(c.shortfall, d) + ' ' + u : 'meets the rule';
        var base_ = b && b.fail ? 'lodged position short by ' + fmt(b.shortfall, d) + ' ' + u : 'lodged position meets the rule';
        ln('  - ' + x.label + ': ' + (cfg.flipped ? 'New R&C needed. Now ' + cur_ + '.' : STATUS_LABEL[x.status] + '. Now ' + cur_ + '; ' + base_ + '.'));
      });
    });
    ln('');
    var winText = function (side) { return cfg.windows.filter(function (w) { return (w.side || 'W') === side; }).map(function (w) { return w.id + ' ' + (w.habitable ? 'habitable' : 'non-habitable') + (w.lodged_habitable !== undefined && w.lodged_habitable !== w.habitable && w.in_lodged !== false ? ' (lodged as ' + (w.lodged_habitable ? 'habitable' : 'non-habitable') + ')' : ''); }).join(', '); };
    ln('Assumptions to confirm: lodged R&Cs prepared at the Rev 02 siting; Reg 79 applied to the garage wall because it does not comply with Reg 80 (Reg 79(5)); neighbour window positions read from the sheet 1 survey; No. 10 windows: ' + winText('W') + '; No. 6B windows: ' + winText('E') + '. The first floor level of No. 6B is not on the plans, so its first floor windows are tested as if at ground level (worst case). Reg 74 benchmark ' + (cur.reg74.benchmark != null ? fmt(cur.reg74.benchmark) + ' mm (' + cur.reg74.source + ')' : 'not derived') + '. Reg 79A (neighbour roof solar, Standard A5-2) is not assessed here.');
    ln('');
    ln('This is an indicative check only. Darebin decides the R&C, and the building surveyor and the builder confirm. It is not legal or surveying advice.');
    ln('');
    ln('Can you confirm the siting you want me to test next, and which version of the Regulations the lodged R&Cs were prepared against?');
    return L.join('\n');
  }

  return { THRESHOLDS: THRESHOLDS, STATUS_LABEL: STATUS_LABEL, RANK: RANK, thresholdDefaults: thresholdDefaults, buildConfig: buildConfig, baselineConfig: baselineConfig, flipConfig: flipConfig, narrowGarage: narrowGarage, narrowNeeded: narrowNeeded, evaluate: evaluate, compare: compare, cutNeeded: cutNeeded, briefText: briefText,
    requiredA23: requiredA23, setbackOf: setbackOf, frontY: frontY, rearY: rearY, fmt: fmt, clone: clone };
});
