/* =====================================================================
   STAGE 3: ISSUE DRAWING, FIT PANEL, MEASURE, EVALUATION SCHEDULING
   ===================================================================== */
const SEVCOL = {red:"#d64545", amber:"#e8a317"};
let evT = null;
function evalSoon(full, delay){
  clearTimeout(evT);
  evT = setTimeout(() => { evaluate({walk:full !== false}); drawWalkMap(); renderOverlay(); renderFit(); }, delay == null ? 70 : delay);
}
function centreOn(x, y){ cam.cx = x; cam.cy = y; if (cam.s > 10) cam.s = 8; applyCam(); }
function goIssue(id){
  const i = (S.issues || []).find(q => q.id === +id); if (!i) return;
  const ids = [i.item, i.other].filter(v => v != null && S.items.some(t => t.id === v && t.floor === S.floor));
  S.sel = ids.slice(0, 1); renderItems(); renderProps(); centreOn(i.x, i.y);
}
function drawZonesAll(g){
  const T = S.o.th, St = getStatic(S.floor), zs = [];
  St.doors.forEach(D => { if (D.sector) zs.push([D.sector, "#2e8b57"]); });
  St.joinPolys.forEach(J => { const j = J.j; if (j.access && ["robe", "bench", "vanity"].includes(j.kind)) zs.push([rectPoly(accessRect(j, T.access)), "#a58a62"]); });
  St.winZ.forEach(Z => zs.push([rectPoly(zoneRect(Z, Z.door ? T.access : T.winReach)), "#2f9fd8"]));
  floorItems().forEach(it => {
    if (it.kind === "bed"){ const hw = it.w/2, hd = it.d/2, W = (a, b) => toWorld(it, a, b);
      zs.push([[W(-hw, -hd), W(-hw - T.bedSide, -hd), W(-hw - T.bedSide, hd), W(-hw, hd)], "#9b7bc0"], [[W(hw, -hd), W(hw + T.bedSide, -hd), W(hw + T.bedSide, hd), W(hw, hd)], "#9b7bc0"], [[W(-hw, hd), W(hw, hd), W(hw, hd + T.bedFoot), W(-hw, hd + T.bedFoot)], "#9b7bc0"]); }
  });
  zs.forEach(([p, c]) => el("polygon", {points:p.map(q => q.join(",")).join(" "), fill:c, "fill-opacity":.07, stroke:c, "stroke-width":1, "stroke-dasharray":"4 4", "vector-effect":"non-scaling-stroke", "pointer-events":"none"}, g));
}
function drawIssueLayer(g){
  if (S.o.zones) drawZonesAll(g);
  const L = S.issues || [];
  L.forEach(i => { if (!i.zone) return; el("polygon", {points:i.zone.map(p => p.join(",")).join(" "), fill:SEVCOL[i.sev], "fill-opacity":.2, stroke:SEVCOL[i.sev], "stroke-width":1.3, "stroke-dasharray":"5 3", "vector-effect":"non-scaling-stroke", "pointer-events":"none"}, g); });
  const per = {}; L.forEach(i => [i.item, i.other].forEach(id => { if (id == null || i.type === "walk") return; if (!per[id] || (i.sev === "red" && per[id] !== "red")) per[id] = i.sev; }));
  floorItems().forEach(it => {
    const sv = per[it.id]; if (!sv || it.flat) return;
    partsOf(it).forEach(p => el("polygon", {points:p.poly.map(q => q.join(",")).join(" "), fill:"none", stroke:SEVCOL[sv], "stroke-width":p.k === "body" ? 3 : 1.6, "stroke-dasharray":p.k === "body" ? "" : "4 3", "vector-effect":"non-scaling-stroke", "pointer-events":"none"}, g));
    const bb = bboxOf([bodyWorld(it)]), r = 8*cam.s;
    el("circle", {cx:bb[2], cy:bb[1], r, fill:SEVCOL[sv], stroke:"#fff", "stroke-width":1.5, "vector-effect":"non-scaling-stroke", "pointer-events":"none"}, g);
    const t = el("text", {x:bb[2], y:bb[1] + 4*cam.s, "text-anchor":"middle", "font-size":11*cam.s, fill:"#fff", "font-weight":700}, g); t.textContent = "!";
  });
  L.filter(i => i.type === "walk").forEach(i => {
    const r = 15*cam.s;
    el("circle", {cx:i.x, cy:i.y, r, fill:"#fff", "fill-opacity":.92, stroke:SEVCOL[i.sev], "stroke-width":2.2, "vector-effect":"non-scaling-stroke", "pointer-events":"none"}, g);
    const t = el("text", {x:i.x, y:i.y + 3.5*cam.s, "text-anchor":"middle", "font-size":9.5*cam.s, fill:SEVCOL[i.sev], "font-weight":700}, g); t.textContent = i.w < 1 ? "0" : String(i.w);
  });
}
function dimLine(g, x1, y1, x2, y2, label, col, fsPx){
  const fs = (fsPx || 11)*cam.s, L = Math.hypot(x2-x1, y2-y1) || 1, nx = -(y2-y1)/L, ny = (x2-x1)/L, tk = 4*cam.s;
  el("line", {x1, y1, x2, y2, stroke:col, "stroke-width":1.4, "vector-effect":"non-scaling-stroke", "pointer-events":"none"}, g);
  [[x1, y1], [x2, y2]].forEach(p => el("line", {x1:p[0] - nx*tk, y1:p[1] - ny*tk, x2:p[0] + nx*tk, y2:p[1] + ny*tk, stroke:col, "stroke-width":1.4, "vector-effect":"non-scaling-stroke", "pointer-events":"none"}, g));
  const t = el("text", {x:(x1+x2)/2 + nx*fs*.9, y:(y1+y2)/2 + ny*fs*.9 + fs*.3, "text-anchor":"middle", "font-size":fs, fill:col, "font-weight":700, stroke:"#fff", "stroke-width":fs*.3, "paint-order":"stroke"}, g);
  t.textContent = label; return t;
}
function drawLive(g){
  if (!drag || drag.mode !== "move" || !drag.live) return;
  drag.live.forEach(d => dimLine(g, d.x1, d.y1, d.x2, d.y2, fmt(d.d), d.d < S.o.th.walk && d.d > 3 ? "#c47f00" : "#2f6fed", 11));
}
function drawMeasures(g){
  const M = S.measure, one = (a, b, live) => {
    const d = Math.hypot(b[0]-a[0], b[1]-a[1]), col = live ? "#e0457b" : "#c2185b";
    el("line", {x1:a[0], y1:a[1], x2:b[0], y2:b[1], stroke:col, "stroke-width":2, "stroke-dasharray":live ? "5 4" : "", "vector-effect":"non-scaling-stroke", "pointer-events":"none"}, g);
    [a, b].forEach(p => el("circle", {cx:p[0], cy:p[1], r:4*cam.s, fill:"#fff", stroke:col, "stroke-width":2, "vector-effect":"non-scaling-stroke", "pointer-events":"none"}, g));
    const fs = 12.5*cam.s, mx = (a[0]+b[0])/2, my = (a[1]+b[1])/2;
    const t = el("text", {x:mx, y:my - 9*cam.s, "text-anchor":"middle", "font-size":fs, fill:col, "font-weight":700, stroke:"#fff", "stroke-width":fs*.3, "paint-order":"stroke", "pointer-events":"none"}, g); t.textContent = `${fmt(d)} mm`;
    const t2 = el("text", {x:mx, y:my + 9*cam.s, "text-anchor":"middle", "font-size":fs*.78, fill:"#6b7076", stroke:"#fff", "stroke-width":fs*.25, "paint-order":"stroke", "pointer-events":"none"}, g); t2.textContent = `Δx ${fmt(Math.abs(b[0]-a[0]))}  Δy ${fmt(Math.abs(b[1]-a[1]))}`;
  };
  M.list.filter(m => m.fl === S.floor).forEach(m => one(m.a, m.b, false));
  if (M.on && M.a && M.cur) one(M.a, M.cur, true);
}
function measureClick(p, ortho){
  const M = S.measure; let q = S.o.snap ? snapPoint(p) : p;
  if (!M.a){ M.a = q; M.cur = q; }
  else {
    if (ortho){ if (Math.abs(q[0]-M.a[0]) > Math.abs(q[1]-M.a[1])) q = [q[0], M.a[1]]; else q = [M.a[0], q[1]]; }
    M.list.push({fl:S.floor, a:M.a, b:q}); M.a = null; M.cur = null;
    msg(`Measured ${fmt(Math.hypot(q[0] - M.list[M.list.length-1].a[0], q[1] - M.list[M.list.length-1].a[1]))} mm. Click again to start another; Esc to finish.`);
  }
  renderOverlay();
}
function setMeasure(on){
  S.measure.on = on; S.measure.a = null; S.measure.cur = null;
  $("#measureBtn").classList.toggle("on", on); $("#measureClear").hidden = !on && !S.measure.list.length;
  paneA.style.cursor = on ? "crosshair" : "";
  if (on) msg("Measure: click two points. Snaps to corners and faces (Snap on). Hold Shift for a straight line. Esc to finish.");
  renderOverlay();
}
function drawWalkMap(){
  LA.walk.innerHTML = ""; if (!S.o.walkmap) return;
  const G = getGrid(S.floor), T = S.o.th, r = G.rNow && G.rNowFloor === S.floor ? G.rNow : G.rBase, id = (() => { const cv = document.createElement("canvas"); cv.width = G.w; cv.height = G.h; return cv; })();
  const cx = id.getContext("2d"), im = cx.createImageData(G.w, G.h);
  for (let i = 0; i < G.w*G.h; i++){
    if (!G.free[i] || G.base[i] || r[i] <= 0) continue; const v = r[i], o = i*4;
    const c = v >= T.walk/2 ? [46, 160, 90, 50] : v >= T.walk/3 ? [232, 163, 23, 110] : [214, 69, 69, 120];
    im.data[o] = c[0]; im.data[o+1] = c[1]; im.data[o+2] = c[2]; im.data[o+3] = c[3];
  }
  cx.putImageData(im, 0, 0);
  const img = el("image", {href:id.toDataURL(), x:G.x0, y:G.y0, width:G.w*CELL, height:G.h*CELL, preserveAspectRatio:"none", "pointer-events":"none"}, LA.walk); img.style.imageRendering = "pixelated";
}
/* ---------- fit panel ---------- */
const issueRow = i => `<button class="isu ${i.sev}" data-iss="${i.id}"><i></i><span>${i.msg}</span></button>`;
function roomItemsCount(id){ const r = H.floors[S.floor].rooms.find(x => x.id === id); return r ? floorItems().filter(i => !i.flat && inPoly(i.x, i.y, r.poly)).length : 0; }
function renderFit(){
  const chip = $("#issueChip"), L = S.issues || [], red = L.filter(i => i.sev === "red").length, amb = L.length - red;
  chip.className = "chip " + (red ? "red" : amb ? "amber" : "ok"); chip.textContent = L.length ? `${red} red · ${amb} amber` : (floorItems().length ? "No problems" : "Nothing placed");
  const box = $("#fitBox"); if (!box) return; let h = "";
  if (S.sel.length){
    const mine = L.filter(i => S.sel.includes(i.item) || S.sel.includes(i.other));
    h = `<h4>Fit checks</h4>` + (mine.length ? `<div class="isl">${mine.map(issueRow).join("")}</div>` : `<p class="oknote">No problems with ${S.sel.length > 1 ? "these items" : "this item"}.</p>`);
  } else {
    const rooms = H.floors[S.floor].rooms.filter(r => r.area_m2 > 1.2), cur = S.chk.room;
    h = `<h4>Fit checks</h4><div class="btnrow" style="margin-top:0"><select id="chkRoom" style="flex:1"><option value="*" ${cur === "*" ? "selected" : ""}>Whole floor</option>${rooms.map(r => `<option value="${r.id}" ${cur === r.id ? "selected" : ""}>${r.name}</option>`).join("")}</select><button class="btn primary" id="chkGo">Check</button></div>`;
    if (S.chk.show && cur){
      const list = cur === "*" ? L : L.filter(i => i.room === cur), name = cur === "*" ? "this floor" : (rooms.find(r => r.id === cur) || {name:"the room"}).name;
      const n = cur === "*" ? floorItems().filter(i => !i.flat).length : roomItemsCount(cur);
      h += list.length ? `<p class="sumnote">${list.length} problem${list.length > 1 ? "s" : ""} in ${name} (${n} item${n === 1 ? "" : "s"} checked)</p><div class="isl">${list.slice().sort((a, b) => (a.sev === "red" ? 0 : 1) - (b.sev === "red" ? 0 : 1)).map(issueRow).join("")}</div>`
                         : `<p class="oknote">No problems found in ${name} (${n} item${n === 1 ? "" : "s"} checked).</p>`;
    } else h += `<p class="tip" style="margin-top:8px">Pick a room (or the whole floor) and press Check. The list shows every problem; click one to jump to it.</p>`;
  }
  box.innerHTML = h;
  box.querySelectorAll("[data-iss]").forEach(b => b.onclick = () => goIssue(b.dataset.iss));
  const go = $("#chkGo"); if (go) go.onclick = () => { S.chk.room = $("#chkRoom").value; S.chk.show = true; evaluate({walk:true}); drawWalkMap(); renderOverlay(); renderFit(); };
  const sel = $("#chkRoom"); if (sel) sel.onchange = () => { S.chk.room = sel.value; S.chk.show = true; renderFit(); };
}
function checkThisRoom(){
  let id = S.focus;
  if (!id && S.sel.length){ const it = S.items.find(i => i.id === S.sel[0]), rm = it && roomAt(it.x, it.y); if (rm) id = rm.id; }
  if (!id){ const rm = roomAt(cam.cx, cam.cy); if (rm) id = rm.id; }
  S.chk.room = id || "*"; S.chk.show = true; S.sel = [];
  evaluate({walk:true}); drawWalkMap(); renderItems(); renderProps(); $("#props").scrollTop = 0;
  const n = (S.issues || []).filter(i => S.chk.room === "*" || i.room === S.chk.room).length;
  msg(n ? `${n} problem${n > 1 ? "s" : ""} found. Click one in the list to jump to it.` : "No problems found.");
}
