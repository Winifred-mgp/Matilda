/*  Shadow engine for Lot 1 (#8) Powell Street, Reservoir.
 *  Pure JS, no dependencies.  Runs in the browser and in Node (for validation).
 *
 *  Coordinates: local metres, x = East, y = North (true north up), z = RL (m AHD).
 *  Origin = front/west corner of the lot.
 */
(function (root) {
  'use strict';

  var D2R = Math.PI / 180, R2D = 180 / Math.PI;

  // ------------------------------------------------------------------------------------------
  // Sun position (NOAA general solar position equations).  Time is local STANDARD time (AEST, UTC+10).
  // ------------------------------------------------------------------------------------------
  var SITE = { lat: -37.72, lon: 145.01, tz: 10 };      // Reservoir, Victoria

  function julianDay(y, m, d, hourUT) {
    if (m <= 2) { y -= 1; m += 12; }
    var A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5 + hourUT / 24;
  }

  /** @returns {{alt:number, az:number, sx:number, sy:number, sz:number}} degrees; (sx,sy,sz) unit vector TOWARDS the sun */
  function sunPosition(y, m, d, hourStd, site) {
    site = site || SITE;
    var jd = julianDay(y, m, d, hourStd - site.tz);
    var t = (jd - 2451545.0) / 36525.0;
    var L0 = (280.46646 + t * (36000.76983 + 0.0003032 * t)) % 360;
    var M = 357.52911 + t * (35999.05029 - 0.0001537 * t);
    var e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
    var Mr = M * D2R;
    var C = Math.sin(Mr) * (1.914602 - t * (0.004817 + 0.000014 * t)) + Math.sin(2 * Mr) * (0.019993 - 0.000101 * t) + Math.sin(3 * Mr) * 0.000289;
    var trueLong = L0 + C;
    var omega = 125.04 - 1934.136 * t;
    var lambda = trueLong - 0.00569 - 0.00478 * Math.sin(omega * D2R);
    var eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
    var eps = eps0 + 0.00256 * Math.cos(omega * D2R);
    var decl = Math.asin(Math.sin(eps * D2R) * Math.sin(lambda * D2R));
    var yy = Math.tan(eps * D2R / 2); yy *= yy;
    var L0r = L0 * D2R;
    var eqt = 4 * R2D * (yy * Math.sin(2 * L0r) - 2 * e * Math.sin(Mr) + 4 * e * yy * Math.sin(Mr) * Math.cos(2 * L0r)
              - 0.5 * yy * yy * Math.sin(4 * L0r) - 1.25 * e * e * Math.sin(2 * Mr));
    var tst = hourStd * 60 + eqt + 4 * site.lon - 60 * site.tz;          // true solar time (min)
    var ha = (tst / 4 - 180) * D2R;
    var lat = site.lat * D2R;
    var cosZ = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha);
    cosZ = Math.max(-1, Math.min(1, cosZ));
    var zen = Math.acos(cosZ), alt = 90 - zen * R2D;
    var sinZ = Math.sin(zen);
    var az;
    if (sinZ < 1e-6) az = 180;
    else {
      var c = (Math.sin(lat) * cosZ - Math.sin(decl)) / (Math.cos(lat) * sinZ);
      c = Math.max(-1, Math.min(1, c));
      var th = Math.acos(c) * R2D;
      az = ha > 0 ? (th + 180) % 360 : (540 - th) % 360;
    }
    var altr = alt * D2R, azr = az * D2R;
    return { alt: alt, az: az, sx: Math.sin(azr) * Math.cos(altr), sy: Math.cos(azr) * Math.cos(altr), sz: Math.sin(altr), decl: decl * R2D, eqt: eqt };
  }

  // ------------------------------------------------------------------------------------------
  // Ground model: least-squares plane + inverse-distance-weighted residuals, baked to a grid
  // ------------------------------------------------------------------------------------------
  function buildGround(spots) {
    // plane z = a + b*e + c*n  (normal equations)
    var n = spots.length, Se = 0, Sn = 0, Sz = 0, See = 0, Snn = 0, Sen = 0, Sez = 0, Snz = 0, i;
    for (i = 0; i < n; i++) { var p = spots[i]; Se += p[0]; Sn += p[1]; Sz += p[2]; See += p[0] * p[0]; Snn += p[1] * p[1]; Sen += p[0] * p[1]; Sez += p[0] * p[2]; Snz += p[1] * p[2]; }
    var M = [[n, Se, Sn, Sz], [Se, See, Sen, Sez], [Sn, Sen, Snn, Snz]];
    for (var c = 0; c < 3; c++) {
      var piv = c; for (var r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      var tmp = M[c]; M[c] = M[piv]; M[piv] = tmp;
      for (r = 0; r < 3; r++) if (r !== c) { var f = M[r][c] / M[c][c]; for (var k = c; k < 4; k++) M[r][k] -= f * M[c][k]; }
    }
    var A = M[0][3] / M[0][0], B = M[1][3] / M[1][1], C = M[2][3] / M[2][2];
    var res = spots.map(function (p) { return p[2] - (A + B * p[0] + C * p[1]); });
    var E0 = -32, N0 = -14, E1 = 46, N1 = 56, step = 0.5;
    var nx = Math.round((E1 - E0) / step) + 1, ny = Math.round((N1 - N0) / step) + 1;
    var grid = new Float32Array(nx * ny);
    for (var j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      var e = E0 + i * step, nn = N0 + j * step;
      var num = 0, den = 0;
      for (var q = 0; q < n; q++) {
        var dx = spots[q][0] - e, dy = spots[q][1] - nn, d2 = dx * dx + dy * dy + 4.0;   // 2 m softening
        var w = 1 / (d2 * d2);
        num += w * res[q]; den += w;
      }
      // blend residual toward 0 far from data
      grid[j * nx + i] = A + B * e + C * nn + (den > 0 ? num / den : 0);
    }
    function z(e, nn) {
      var fx = (e - E0) / step, fy = (nn - N0) / step;
      fx = Math.max(0, Math.min(nx - 1.001, fx)); fy = Math.max(0, Math.min(ny - 1.001, fy));
      var ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      var g00 = grid[iy * nx + ix], g10 = grid[iy * nx + ix + 1], g01 = grid[(iy + 1) * nx + ix], g11 = grid[(iy + 1) * nx + ix + 1];
      return (g00 * (1 - tx) + g10 * tx) * (1 - ty) + (g01 * (1 - tx) + g11 * tx) * ty;
    }
    return { z: z, plane: { a: A, b: B, c: C }, grid: grid, nx: nx, ny: ny, E0: E0, N0: N0, step: step };
  }

  // ------------------------------------------------------------------------------------------
  // Geometry helpers
  // ------------------------------------------------------------------------------------------
  function Mesh() { this.t = []; this.parts = []; }   // t: flat triangle list [ax,ay,az,bx,by,bz,cx,cy,cz,...]
  Mesh.prototype.tri = function (a, b, c, tag) {
    this.t.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  Mesh.prototype.quad = function (a, b, c, d, tag) { this.tri(a, b, c); this.tri(a, c, d); };

  /** rect frame from 4 polygon points [p0=(x0,y0), p1=(x0,y1), p2, p3=(x1,y0)] -> origin + A (page-x dir) + B (page-y dir) */
  function frame(poly) {
    var p0 = poly[0], p1 = poly[1], p3 = poly[3];
    return { o: p0, A: [p3[0] - p0[0], p3[1] - p0[1]], B: [p1[0] - p0[0], p1[1] - p0[1]] };
  }
  function fp(f, a, b) { return [f.o[0] + a * f.A[0] + b * f.B[0], f.o[1] + a * f.A[1] + b * f.B[1]]; }
  function len(v) { return Math.hypot(v[0], v[1]); }

  /** vertical walls around a rect (frame f, inset in metres), from zb to zt */
  function addWalls(mesh, f, inset, zb, zt) {
    var La = len(f.A), Lb = len(f.B), ia = inset / La, ib = inset / Lb;
    var c = [fp(f, ia, ib), fp(f, 1 - ia, ib), fp(f, 1 - ia, 1 - ib), fp(f, ia, 1 - ib)];
    for (var i = 0; i < 4; i++) {
      var p = c[i], q = c[(i + 1) % 4];
      mesh.quad([p[0], p[1], zb], [q[0], q[1], zb], [q[0], q[1], zt], [p[0], p[1], zt]);
    }
    return c;
  }
  function addFlatTop(mesh, c, z) {
    mesh.tri([c[0][0], c[0][1], z], [c[1][0], c[1][1], z], [c[2][0], c[2][1], z]);
    mesh.tri([c[0][0], c[0][1], z], [c[2][0], c[2][1], z], [c[3][0], c[3][1], z]);
  }

  /** Hip/gable roof over rect frame f (outline = eave edge), eaveZ at outline, ridgeZ at ridge.
   *  axis 'x' => ridge runs along A, 'y' => along B.  hip=[lowEnd,highEnd] 1 = hipped, 0 = gable end (flush) */
  function addRoof(mesh, f, eaveZ, ridgeZ, axis, hip) {
    var G = f;
    if (axis === 'y') G = { o: f.o, A: f.B, B: f.A };      // swap so ridge always runs along G.A
    var La = len(G.A), Lb = len(G.B), half = Lb / 2;
    var a0 = hip[0] ? Math.min(0.5, half / La) : 0, a1 = hip[1] ? 1 - Math.min(0.5, half / La) : 1;
    var R0 = fp(G, a0, 0.5), R1 = fp(G, a1, 0.5);
    var P00 = fp(G, 0, 0), P10 = fp(G, 1, 0), P01 = fp(G, 0, 1), P11 = fp(G, 1, 1);
    function V(p, z) { return [p[0], p[1], z]; }
    // two long slopes
    mesh.quad(V(P00, eaveZ), V(P10, eaveZ), V(R1, ridgeZ), V(R0, ridgeZ));
    mesh.quad(V(P01, eaveZ), V(R0, ridgeZ), V(R1, ridgeZ), V(P11, eaveZ));
    // ends
    if (hip[0]) mesh.tri(V(P00, eaveZ), V(R0, ridgeZ), V(P01, eaveZ));
    else { mesh.tri(V(P00, eaveZ), V(R0, ridgeZ), V(P01, eaveZ)); }   // gable triangle (vertical)
    if (hip[1]) mesh.tri(V(P10, eaveZ), V(P11, eaveZ), V(R1, ridgeZ));
    else { mesh.tri(V(P10, eaveZ), V(P11, eaveZ), V(R1, ridgeZ)); }
  }

  // ------------------------------------------------------------------------------------------
  // Ray / triangle store with a coarse XY grid index
  // ------------------------------------------------------------------------------------------
  function TriStore(flat) {
    var n = flat.length / 9;
    this.n = n; this.v = Float64Array.from(flat);
    this.bb = new Float64Array(n * 6);          // xmin,xmax,ymin,ymax,zmin,zmax
    this.e = new Float64Array(n * 6);           // edge1, edge2
    var zTop = -1e9, i, k;
    for (i = 0; i < n; i++) {
      var o = i * 9, xs = [this.v[o], this.v[o + 3], this.v[o + 6]], ys = [this.v[o + 1], this.v[o + 4], this.v[o + 7]], zs = [this.v[o + 2], this.v[o + 5], this.v[o + 8]];
      this.bb[i * 6] = Math.min(xs[0], xs[1], xs[2]); this.bb[i * 6 + 1] = Math.max(xs[0], xs[1], xs[2]);
      this.bb[i * 6 + 2] = Math.min(ys[0], ys[1], ys[2]); this.bb[i * 6 + 3] = Math.max(ys[0], ys[1], ys[2]);
      this.bb[i * 6 + 4] = Math.min(zs[0], zs[1], zs[2]); this.bb[i * 6 + 5] = Math.max(zs[0], zs[1], zs[2]);
      this.e[i * 6] = this.v[o + 3] - this.v[o]; this.e[i * 6 + 1] = this.v[o + 4] - this.v[o + 1]; this.e[i * 6 + 2] = this.v[o + 5] - this.v[o + 2];
      this.e[i * 6 + 3] = this.v[o + 6] - this.v[o]; this.e[i * 6 + 4] = this.v[o + 7] - this.v[o + 1]; this.e[i * 6 + 5] = this.v[o + 8] - this.v[o + 2];
      if (this.bb[i * 6 + 5] > zTop) zTop = this.bb[i * 6 + 5];
    }
    this.zTop = zTop;
    // grid index
    this.cell = 4; this.gx0 = -40; this.gy0 = -20; this.gnx = 24; this.gny = 22;
    this.cells = new Array(this.gnx * this.gny);
    for (i = 0; i < this.cells.length; i++) this.cells[i] = [];
    for (i = 0; i < n; i++) {
      var cx0 = Math.max(0, Math.floor((this.bb[i * 6] - this.gx0) / this.cell)), cx1 = Math.min(this.gnx - 1, Math.floor((this.bb[i * 6 + 1] - this.gx0) / this.cell));
      var cy0 = Math.max(0, Math.floor((this.bb[i * 6 + 2] - this.gy0) / this.cell)), cy1 = Math.min(this.gny - 1, Math.floor((this.bb[i * 6 + 3] - this.gy0) / this.cell));
      for (var cy = cy0; cy <= cy1; cy++) for (var cx = cx0; cx <= cx1; cx++) this.cells[cy * this.gnx + cx].push(i);
    }
    this.stamp = new Int32Array(n); this.stampId = 0;
  }
  /** Is the ray from (px,py,pz) towards unit direction (sx,sy,sz) blocked? */
  TriStore.prototype.blocked = function (px, py, pz, sx, sy, sz) {
    if (this.n === 0 || sz <= 0) return sz <= 0;
    var tMax = (this.zTop - pz) / sz;
    if (tMax <= 0) return false;
    var ex = px + sx * tMax, ey = py + sy * tMax;
    var bx0 = Math.min(px, ex), bx1 = Math.max(px, ex), by0 = Math.min(py, ey), by1 = Math.max(py, ey);
    var cx0 = Math.max(0, Math.floor((bx0 - this.gx0) / this.cell)), cx1 = Math.min(this.gnx - 1, Math.floor((bx1 - this.gx0) / this.cell));
    var cy0 = Math.max(0, Math.floor((by0 - this.gy0) / this.cell)), cy1 = Math.min(this.gny - 1, Math.floor((by1 - this.gy0) / this.cell));
    var id = ++this.stampId, v = this.v, e = this.e, bb = this.bb;
    for (var cy = cy0; cy <= cy1; cy++) for (var cx = cx0; cx <= cx1; cx++) {
      var list = this.cells[cy * this.gnx + cx];
      for (var li = 0; li < list.length; li++) {
        var i = list[li];
        if (this.stamp[i] === id) continue; this.stamp[i] = id;
        if (bb[i * 6 + 1] < bx0 || bb[i * 6] > bx1 || bb[i * 6 + 3] < by0 || bb[i * 6 + 2] > by1 || bb[i * 6 + 5] < pz) continue;
        // Moller-Trumbore (double sided)
        var o = i * 9, e1x = e[i * 6], e1y = e[i * 6 + 1], e1z = e[i * 6 + 2], e2x = e[i * 6 + 3], e2y = e[i * 6 + 4], e2z = e[i * 6 + 5];
        var hx = sy * e2z - sz * e2y, hy = sz * e2x - sx * e2z, hz = sx * e2y - sy * e2x;
        var a = e1x * hx + e1y * hy + e1z * hz;
        if (a > -1e-9 && a < 1e-9) continue;
        var f = 1 / a, qx = px - v[o], qy = py - v[o + 1], qz = pz - v[o + 2];
        var u = f * (qx * hx + qy * hy + qz * hz);
        if (u < 0 || u > 1) continue;
        var cqx = qy * e1z - qz * e1y, cqy = qz * e1x - qx * e1z, cqz = qx * e1y - qy * e1x;
        var w = f * (sx * cqx + sy * cqy + sz * cqz);
        if (w < 0 || u + w > 1) continue;
        var t = f * (e2x * cqx + e2y * cqy + e2z * cqz);
        if (t > 0.002) return true;
      }
    }
    return false;
  };

  // ------------------------------------------------------------------------------------------
  // Scene assembly
  // ------------------------------------------------------------------------------------------
  var TAN_PITCH = Math.tan(22.5 * D2R);

  function Model(scene) {
    this.scene = scene;
    this.ground = buildGround(scene.spots);
    var lot = scene.lot;
    var dx = lot[1][0] - lot[0][0], dy = lot[1][1] - lot[0][1], L = Math.hypot(dx, dy);
    this.u = [dx / L, dy / L];                                   // along west boundary (approx north)
    this.v = [this.u[1], -this.u[0]];                            // perpendicular, approx east
    this.lotWidth = 12.19;
    this.neighbourMesh = this._neighbours();
    this.existingMesh = this._existing();
  }
  Model.prototype.gz = function (e, n) { return this.ground.z(e, n); };

  Model.prototype._neighbours = function () {
    var S = this.scene, m = new Mesh(), self = this;
    function house(o) {
      var f = frame(o.poly), c0 = fp(f, 0.5, 0.5);
      var zb = self.gz(c0[0], c0[1]) - 0.3;
      var inset = o.inset != null ? o.inset : (o.flat ? 0 : 0.5);
      if (o.kind === 'shed') {
        var cc = addWalls(m, f, 0, zb, self.gz(c0[0], c0[1]) + o.h); addFlatTop(m, cc, self.gz(c0[0], c0[1]) + o.h);
        return;
      }
      if (o.flat) { var c = addWalls(m, f, 0, zb, o.eave); addFlatTop(m, c, o.eave); return; }
      addWalls(m, f, inset, zb, o.eave);
      addRoof(m, f, o.eave, o.ridge, o.axis, o.hip);
    }
    S.no10.forEach(house); S.no6b.forEach(house);
    return m;
  };

  /** the existing house on the site (hip roof, survey RLs) - the 'before' condition */
  Model.prototype._existing = function () {
    var S = this.scene, m = new Mesh(), self = this;
    (S.ex8 || []).forEach(function (o) {
      var f = frame(o.poly), c0 = fp(f, 0.5, 0.5), zb = self.gz(c0[0], c0[1]) - 0.3;
      addWalls(m, f, 0.5, zb, o.eave); addRoof(m, f, o.eave, o.ridge, o.axis, o.hip);
    });
    return m;
  };

  /** transform a point in local EN according to scenario (slide along lot axis, mirror across lot centreline) */
  Model.prototype.xf = function (p, prm) {
    var lot0 = this.scene.lot[0], u = this.u, v = this.v;
    var rx = p[0] - lot0[0], ry = p[1] - lot0[1];
    var s = rx * u[0] + ry * u[1], t = rx * v[0] + ry * v[1];
    s += prm.dS;
    if (prm.mirror) t = this.lotWidth - t;
    return [lot0[0] + s * u[0] + t * v[0], lot0[1] + s * u[1] + t * v[1]];
  };
  function xfPoly(model, poly, prm) { return poly.map(function (p) { return model.xf(p, prm); }); }

  /** Proposed dwelling for given parameters.  prm: {dS, mirror, ffl} */
  Model.prototype.proposedMesh = function (prm) {
    var P = this.scene.proposed, m = new Mesh(), self = this, ffl = prm.ffl;
    var plate = ffl + P.plate;
    var eaveZ = plate - P.eave_out * TAN_PITCH;
    var zb = ffl - 0.45;
    P.parts.forEach(function (part) {
      var poly = xfPoly(self, part.poly, prm), f = frame(poly);
      if (part.kind === 'twostorey') {
        addWalls(m, f, P.eave_out, zb, plate);
        var Lb = Math.min(len(f.A), len(f.B));
        addRoof(m, f, eaveZ, eaveZ + (Lb / 2) * TAN_PITCH, 'x', [1, 1]);
      } else {
        var top = ffl + part.h;
        var c = addWalls(m, f, 0, zb, top); addFlatTop(m, c, top);
      }
    });
    return m;
  };

  /** fence mesh.  raise: lift fences to at least 1.8 m on the site's side/rear boundaries */
  Model.prototype.fenceMesh = function (raise) {
    var m = new Mesh(), self = this;
    this.scene.fences.forEach(function (fc) {
      var h = raise ? Math.max(fc.h, 1.8) : fc.h;
      var L = Math.hypot(fc.b[0] - fc.a[0], fc.b[1] - fc.a[1]), n = Math.max(1, Math.ceil(L / 2));
      for (var i = 0; i < n; i++) {
        var p = [fc.a[0] + (fc.b[0] - fc.a[0]) * i / n, fc.a[1] + (fc.b[1] - fc.a[1]) * i / n];
        var q = [fc.a[0] + (fc.b[0] - fc.a[0]) * (i + 1) / n, fc.a[1] + (fc.b[1] - fc.a[1]) * (i + 1) / n];
        var zp = self.gz(p[0], p[1]), zq = self.gz(q[0], q[1]);
        m.quad([p[0], p[1], zp - 0.2], [q[0], q[1], zq - 0.2], [q[0], q[1], zq + h], [p[0], p[1], zp + h]);
      }
    });
    return m;
  };

  /** Build the occluder stores for a scenario */
  Model.prototype.stores = function (prm) {
    var nb = this.neighbourMesh.t;
    if (prm.hideNew) {            // the site as it is today: existing house, neighbours, existing fences
      var cur = nb.concat(this.fenceMesh(false).t).concat(this.existingMesh.t), one = new TriStore(cur);
      return { base: one, prop: one, baseTris: cur, propTris: cur, houseTris: [], nbTris: nb, fenceTris: this.fenceMesh(false).t, existingTris: this.existingMesh.t };
    }
    var base = nb.concat(this.fenceMesh(false).t);
    if (prm.baseline !== 'vacant') base = base.concat(this.existingMesh.t);
    var prop = nb.concat(this.fenceMesh(!!prm.raiseFences).t).concat(this.proposedMesh(prm).t);
    return { base: new TriStore(base), prop: new TriStore(prop), baseTris: base, propTris: prop,
             houseTris: this.proposedMesh(prm).t, nbTris: nb, fenceTris: this.fenceMesh(!!prm.raiseFences).t, existingTris: this.existingMesh.t };
  };

  // ------------------------------------------------------------------------------------------
  // Analysis
  // ------------------------------------------------------------------------------------------
  function pip(poly, x, y) {                     // point in polygon
    var c = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c;
    }
    return c;
  }
  function bounds(poly) {
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    poly.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
    return { x0: x0, x1: x1, y0: y0, y1: y1 };
  }

  /** sample points over a polygon on the ground */
  Model.prototype.groundSamples = function (poly, step) {
    var b = bounds(poly), pts = [], self = this;
    for (var y = b.y0 + step / 2; y < b.y1; y += step) for (var x = b.x0 + step / 2; x < b.x1; x += step)
      if (pip(poly, x, y)) pts.push([x, y, self.gz(x, y) + 0.02]);
    return pts;
  };

  /** largest connected region of the unshaded mask that survives a 3 m min-dimension test (morphological opening, r=1.5 m) */
  function parcelArea(pts, mask, step, radius) {
    // pts on a regular grid: build index
    var b = bounds(pts), nx = Math.round((b.x1 - b.x0) / step) + 1, ny = Math.round((b.y1 - b.y0) / step) + 1;
    var g = new Uint8Array(nx * ny), idx = function (x, y) { return Math.round((y - b.y0) / step) * nx + Math.round((x - b.x0) / step); };
    for (var i = 0; i < pts.length; i++) if (mask[i]) g[idx(pts[i][0], pts[i][1])] = 1;
    var r = Math.round(radius / step), off = [];
    for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) off.push([dx, dy]);
    function morph(src, erode) {
      var out = new Uint8Array(nx * ny);
      for (var y = 0; y < ny; y++) for (var x = 0; x < nx; x++) {
        var ok;
        if (erode) { ok = 1; for (var k = 0; k < off.length; k++) { var xx = x + off[k][0], yy = y + off[k][1]; if (xx < 0 || yy < 0 || xx >= nx || yy >= ny || !src[yy * nx + xx]) { ok = 0; break; } } }
        else { ok = 0; for (var k2 = 0; k2 < off.length; k2++) { var x2 = x + off[k2][0], y2 = y + off[k2][1]; if (x2 >= 0 && y2 >= 0 && x2 < nx && y2 < ny && src[y2 * nx + x2]) { ok = 1; break; } } }
        out[y * nx + x] = ok;
      }
      return out;
    }
    var core = morph(g, true), opened = morph(core, false);
    for (var q = 0; q < opened.length; q++) opened[q] = opened[q] && g[q] ? 1 : 0;    // restrict to RPOS cells
    // connected components (4-neighbour)
    var lab = new Int32Array(nx * ny), best = 0, cur = 0;
    for (var s0 = 0; s0 < opened.length; s0++) {
      if (!opened[s0] || lab[s0]) continue;
      cur++; var stack = [s0], cnt = 0; lab[s0] = cur;
      while (stack.length) {
        var c = stack.pop(); cnt++;
        var cx = c % nx, cy = (c / nx) | 0;
        var nb = [cx > 0 ? c - 1 : -1, cx < nx - 1 ? c + 1 : -1, cy > 0 ? c - nx : -1, cy < ny - 1 ? c + nx : -1];
        for (var k3 = 0; k3 < 4; k3++) { var nn = nb[k3]; if (nn >= 0 && opened[nn] && !lab[nn]) { lab[nn] = cur; stack.push(nn); } }
      }
      if (cnt > best) best = cnt;
    }
    return best * step * step;
  }

  /** hourly RPOS analysis for a polygon.  hours: array of decimal hours (std time) */
  Model.prototype.rposHourly = function (rposPoly, date, hours, prm, stores, step) {
    step = step || 0.25;
    var pts = this.groundSamples(rposPoly, step), cell = step * step, out = [];
    stores = stores || this.stores(prm);
    var total = pts.length * cell;
    hours.forEach(function (h) {
      var s = sunPosition(date[0], date[1], date[2], h);
      var maskUn = new Uint8Array(pts.length), maskBase = new Uint8Array(pts.length), nb = 0, np = 0, nu = 0, added = 0, relieved = 0;
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i];
        var bb = s.sz <= 0 || stores.base.blocked(p[0], p[1], p[2], s.sx, s.sy, s.sz);
        var pb = s.sz <= 0 || stores.prop.blocked(p[0], p[1], p[2], s.sx, s.sy, s.sz);   // real finished state (existing house gone)
        if (bb) nb++;
        if (pb) np++;
        if (pb && !bb) added++;
        if (bb && !pb) relieved++;
        if (bb || pb) nu++;                                                               // builder's convention: shade there now OR new shade
        maskUn[i] = pb ? 0 : 1; maskBase[i] = bb ? 0 : 1;
      }
      out.push({
        hour: h, alt: s.alt, az: s.az, total: total,
        shadedBase: nb * cell, shadedProp: np * cell, added: added * cell, relieved: relieved * cell,
        unshadedBase: total - nb * cell, unshadedProp: total - np * cell, unshadedUnion: total - nu * cell,
        unshadedPct: 100 * (total - np * cell) / total, unshadedBasePct: 100 * (total - nb * cell) / total,
        parcelProp: parcelArea(pts, maskUn, step, 1.5), parcelBase: parcelArea(pts, maskBase, step, 1.5)
      });
    });
    return out;
  };

  /** window / panel sample points: returns [{p:[x,y,z], n:[nx,ny,nz]}] */
  Model.prototype.windowSamples = function (w) {
    var a = w.a, b = w.b, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    var tx = (b[0] - a[0]) / L, ty = (b[1] - a[1]) / L;
    var nrm = w.normal === 'E' ? [this.v[0], this.v[1]] : [-this.v[0], -this.v[1]];
    var nx = Math.max(3, Math.round(L / 0.25)), nz = 5, pts = [];
    for (var i = 0; i < nx; i++) for (var j = 0; j < nz; j++) {
      var s = (i + 0.5) / nx, z = w.sill + (w.head - w.sill) * (j + 0.5) / nz;
      pts.push({ p: [a[0] + tx * L * s + nrm[0] * 0.08, a[1] + ty * L * s + nrm[1] * 0.08, z], n: [nrm[0], nrm[1], 0] });
    }
    return pts;
  };

  /** roof plane of a hip roof part (for panels): returns z at (e,n) and normal for given slope side */
  Model.prototype.panelSamples = function (pn) {
    var S = this.scene, partB = null;
    S.no10.forEach(function (o) { if (o.id === 'no10_B') partB = o; });
    var f = frame(partB.poly), La = len(f.A), Lb = len(f.B);
    var rise = partB.ridge - partB.eave, half = Lb / 2, grad = rise / half;     // m rise per m horizontal
    var poly = pn.poly, b = bounds(poly), pts = [];
    var Bhat = [f.B[0] / Lb, f.B[1] / Lb];     // direction page-y (east-ish)
    var sgn = pn.slope === 'E' ? 1 : -1;       // east slope descends toward +B
    for (var y = b.y0 + 0.2; y < b.y1; y += 0.4) for (var x = b.x0 + 0.2; x < b.x1; x += 0.4) {
      if (!pip(poly, x, y)) continue;
      var rx = x - f.o[0], ry = y - f.o[1], beta = (rx * Bhat[0] + ry * Bhat[1]) / Lb;
      var z = partB.eave + rise * (1 - Math.abs(2 * beta - 1));
      var nn = [-sgn * grad * Bhat[0], -sgn * grad * Bhat[1], 1], nl = Math.hypot(nn[0], nn[1], nn[2]);
      nn = [nn[0] / nl, nn[1] / nl, nn[2] / nl];
      pts.push({ p: [x + nn[0] * 0.05, y + nn[1] * 0.05, z + nn[2] * 0.05], n: nn });
    }
    return pts;
  };

  /** sun hours (and per-step) for a set of surface samples between h0..h1 (std hours), step in minutes */
  Model.prototype.sunHours = function (samples, date, h0, h1, stepMin, stores) {
    var dt = stepMin / 60, hb = 0, hp = 0, nS = samples.length, k, i;
    for (var h = h0 + dt / 2; h < h1; h += dt) {
      var s = sunPosition(date[0], date[1], date[2], h);
      if (s.alt <= 0) continue;
      var fb = 0, fp_ = 0;
      for (i = 0; i < nS; i++) {
        var sm = samples[i], dot = sm.n[0] * s.sx + sm.n[1] * s.sy + sm.n[2] * s.sz;
        if (dot <= 0) continue;
        var bb = stores.base.blocked(sm.p[0], sm.p[1], sm.p[2], s.sx, s.sy, s.sz);
        if (!bb) { fb++; if (!stores.prop.blocked(sm.p[0], sm.p[1], sm.p[2], s.sx, s.sy, s.sz)) fp_++; }
      }
      hb += dt * fb / nS; hp += dt * fp_ / nS;
    }
    return { base: hb, prop: hp };
  };

  /** classified raster of the ground for display.
   *  0 = sunlit, 1 = shaded before AND after, 2 = newly shaded by the proposal, 3 = sun gained (shaded before, sunlit after) */
  Model.prototype.shadowRaster = function (bbox, res, hour, date, stores) {
    var s = sunPosition(date[0], date[1], date[2], hour), nx = Math.ceil((bbox.x1 - bbox.x0) / res), ny = Math.ceil((bbox.y1 - bbox.y0) / res);
    var out = new Uint8Array(nx * ny);
    if (s.alt <= 0) { out.fill(1); return { data: out, nx: nx, ny: ny, sun: s, bbox: bbox, res: res }; }
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var x = bbox.x0 + (i + 0.5) * res, y = bbox.y0 + (j + 0.5) * res, z = this.gz(x, y) + 0.02;
      var bb = stores.base.blocked(x, y, z, s.sx, s.sy, s.sz), pb = stores.prop.blocked(x, y, z, s.sx, s.sy, s.sz);
      out[j * nx + i] = bb ? (pb ? 1 : 3) : (pb ? 2 : 0);
    }
    return { data: out, nx: nx, ny: ny, sun: s, bbox: bbox, res: res };
  };

  /** ridge line of a hip/gable roof part: returns [[x,y],[x,y]] */
  function ridgeOf(poly, axis, hip) {
    var f = frame(poly), G = axis === 'y' ? { o: f.o, A: f.B, B: f.A } : f;
    var La = len(G.A), Lb = len(G.B), half = Lb / 2;
    var a0 = hip[0] ? Math.min(0.5, half / La) : 0, a1 = hip[1] ? 1 - Math.min(0.5, half / La) : 1;
    return [fp(G, a0, 0.5), fp(G, a1, 0.5)];
  }

  /** corners (3D) of a solar-panel array lying on No.10's rear-wing roof */
  Model.prototype.panelCorners = function (pn) {
    var partB = null; this.scene.no10.forEach(function (o) { if (o.id === 'no10_B') partB = o; });
    var f = frame(partB.poly), Lb = len(f.B), rise = partB.ridge - partB.eave, Bh = [f.B[0] / Lb, f.B[1] / Lb];
    return pn.poly.map(function (p) {
      var beta = ((p[0] - f.o[0]) * Bh[0] + (p[1] - f.o[1]) * Bh[1]) / Lb;
      return [p[0], p[1], partB.eave + rise * (1 - Math.abs(2 * beta - 1)) + 0.06];
    });
  };

  var API = { SITE: SITE, sunPosition: sunPosition, Model: Model, pip: pip, bounds: bounds, ridgeOf: ridgeOf, frame: frame, TAN_PITCH: TAN_PITCH, D2R: D2R, R2D: R2D };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.ShadowEngine = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
