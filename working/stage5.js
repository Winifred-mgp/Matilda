/* =====================================================================
   STAGE 5: AUTOSAVE, NAMED LAYOUTS, FILES, ELECTRICAL REFERENCE
   ===================================================================== */
const STORE_KEY = "powellStFurnish.v1";
const SAVE = {ok:true, last:null, err:null, timer:null, restored:null};
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
const KINDS_OK = new Set(["rect", "sofa", "sofaL", "bed", "dining", "chair", "cot", "tv", "desk", "shelf", "bbq", "rug"]);
const THLIM = {walk:[300, 2000], bedSide:[0, 1500], bedFoot:[0, 1500], bedRun:[200, 2000], chairBack:[0, 2000], access:[0, 1500], winReach:[0, 1000], gpoH:[0, 3000], swH:[0, 3000], elecDepth:[50, 1000]};
const roomObj = id => { for (const fl of ["GF", "FF"]){ const r = H.floors[fl].rooms.find(q => q.id === id); if (r) return r; } return null; };
const floorOfRoom = id => id.indexOf("gf_") === 0 ? "GF" : "FF";
const roomOfItem = it => { const r = roomAt(it.x, it.y, it.floor); return r ? r.id : null; };
const roomItemsOf = id => S.items.filter(i => i.floor === floorOfRoom(id) && roomOfItem(i) === id);
const itemSig = it => [it.lib, it.name, it.kind, it.shape, Math.round(it.x), Math.round(it.y), Math.round(it.rot*10)/10, it.w, it.d, it.h, it.color, it.seats, it.flip ? 1 : 0, it.hb || 0, it.seatD || 0].join("|");
const layoutSig = list => list.map(itemSig).sort().join("\n");
const stripItem = it => { const c = JSON.parse(JSON.stringify(it)); delete c.id; delete c.floor; return c; };

/* ---------- state <-> object ---------- */
function stateObject(){
  return {app:"powell-st-furnish", version:1, job:H.meta.job, site:H.meta.site, units:"mm", exportedAt:new Date().toISOString(), floor:S.floor,
    items:S.items, custom:S.custom, layouts:S.layouts, active:S.active,
    settings:{snap:S.o.snap, labels:S.o.labels, roomLbl:S.o.roomLbl, elec:S.o.elec, elecCheck:S.o.elecCheck, zones:S.o.zones, walkmap:S.o.walkmap, rot:S.o.rot, pull:S.o.pull, snapDist:S.o.snapDist, th:S.o.th,
      v3:{ceiling:V3.o.ceiling, cutaway:V3.o.cutaway, labels:V3.o.labels, collide:V3.o.collide}}};
}
const numIn = (v, lo, hi) => (typeof v === "number" && isFinite(v)) ? Math.max(lo, Math.min(hi, v)) : null;
function cleanItem(r, floor){
  if (!r || typeof r !== "object") return null;
  const w = numIn(r.w, -1e9, 1e9), d = numIn(r.d, -1e9, 1e9), h = numIn(r.h, -1e9, 1e9), x = numIn(r.x, -1e9, 1e9), y = numIn(r.y, -1e9, 1e9);
  if ([w, d, h, x, y].some(v => v === null) || w < 10 || d < 10 || h < 1 || w > 30000 || d > 30000 || h > 10000 || Math.abs(x) > 100000 || Math.abs(y) > 100000) return null;
  return {id:0, lib:String(r.lib || "").slice(0, 40), name:String(r.name || "Item").slice(0, 80), kind:KINDS_OK.has(r.kind) ? r.kind : "rect", shape:r.shape === "round" ? "round" : "rect",
    w:Math.round(w), d:Math.round(d), h:Math.round(h), rot:norm(numIn(r.rot, -1e6, 1e6) || 0), x:Math.round(x), y:Math.round(y), floor:floor || (r.floor === "FF" ? "FF" : "GF"),
    color:/^#[0-9a-f]{6}$/i.test(r.color) ? r.color : "#d6d6d2", flat:!!r.flat, seats:Math.max(0, Math.min(12, (numIn(r.seats, 0, 12) || 0) | 0)), flip:!!r.flip, seatD:Math.round(numIn(r.seatD, 0, 5000) || 0), hb:Math.round(numIn(r.hb, 0, 3000) || 0)};
}
function sanitizeState(o){
  if (!o || typeof o !== "object" || Array.isArray(o)) return {error:"That file does not contain a layout backup."};
  if (o.app !== "powell-st-furnish") return {error:"That file is not a Powell St Furnish backup (it is missing the app tag), so I have not imported it."};
  if (typeof o.version === "number" && o.version > 1) return {error:"That backup was made by a newer version of this tool (version " + o.version + "), so I have not imported it."};
  const warn = [], st = {items:[], custom:[], layouts:[], active:{}, settings:null, floor:o.floor === "FF" ? "FF" : "GF"};
  const st0 = {itemsIn:Array.isArray(o.items) ? o.items.length : 0, layoutsIn:Array.isArray(o.layouts) ? o.layouts.length : 0};
  (Array.isArray(o.items) ? o.items : []).forEach(r => { const c = cleanItem(r); if (c) st.items.push(c); });
  if (st.items.length < st0.itemsIn) warn.push((st0.itemsIn - st.items.length) + " item" + (st0.itemsIn - st.items.length > 1 ? "s" : "") + " had missing or impossible sizes or positions and were skipped.");
  (Array.isArray(o.custom) ? o.custom : []).forEach(c => { if (c && typeof c === "object" && numIn(c.w, 10, 30000) && numIn(c.d, 10, 30000) && numIn(c.h, 1, 10000)) st.custom.push({id:String(c.id || "c" + Math.random().toString(36).slice(2, 8)).slice(0, 40), name:String(c.name || "Custom item").slice(0, 80), w:Math.round(c.w), d:Math.round(c.d), h:Math.round(c.h), shape:c.shape === "round" ? "round" : "rect", kind:"rect"}); });
  const names = new Set();
  (Array.isArray(o.layouts) ? o.layouts : []).forEach(l => {
    if (!l || typeof l !== "object" || typeof l.room !== "string" || !roomObj(l.room)) return;
    const fl = floorOfRoom(l.room), its = (Array.isArray(l.items) ? l.items : []).map(r => cleanItem(r, fl)).filter(Boolean);
    let id = String(l.id || ""); if (!id || names.has(id)) id = "L" + (st.layouts.length + 1) + "x" + Math.random().toString(36).slice(2, 5); names.add(id);
    st.layouts.push({id, name:String(l.name || "Layout").slice(0, 60), room:l.room, floor:fl, items:its, created:numIn(l.created, 0, 1e15) || Date.now(), updated:numIn(l.updated, 0, 1e15) || Date.now()});
  });
  if (st.layouts.length < st0.layoutsIn) warn.push((st0.layoutsIn - st.layouts.length) + " layout" + (st0.layoutsIn - st.layouts.length > 1 ? "s" : "") + " for rooms that do not exist in this house were skipped.");
  if (o.active && typeof o.active === "object") Object.keys(o.active).forEach(r => { if (st.layouts.some(l => l.id === o.active[r] && l.room === r)) st.active[r] = o.active[r]; });
  if (o.settings && typeof o.settings === "object"){ const s = o.settings, g = {};
    ["snap", "labels", "roomLbl", "elec", "elecCheck", "zones", "walkmap"].forEach(k => { if (typeof s[k] === "boolean") g[k] = s[k]; });
    if (s.rot === "steps" || s.rot === "free") g.rot = s.rot; if (numIn(s.pull, 0, 900) !== null) g.pull = s.pull; if (numIn(s.snapDist, 0, 400) !== null) g.snapDist = s.snapDist;
    if (s.th && typeof s.th === "object"){ g.th = {}; Object.keys(THLIM).forEach(k => { const v = numIn(s.th[k], THLIM[k][0], THLIM[k][1]); if (v !== null) g.th[k] = v; }); }
    if (s.v3 && typeof s.v3 === "object"){ g.v3 = {}; ["ceiling", "cutaway", "labels", "collide"].forEach(k => { if (typeof s.v3[k] === "boolean") g.v3[k] = s.v3[k]; }); }
    st.settings = g; }
  return {state:st, stats:{itemsIn:st0.itemsIn, items:st.items.length, layoutsIn:st0.layoutsIn, layouts:st.layouts.length, warn, exportedAt:typeof o.exportedAt === "string" ? o.exportedAt : null, jobMismatch:o.job && o.job !== H.meta.job}};
}
function applyState(st, opts){
  opts = opts || {};
  S.items = st.items.map((it, i) => Object.assign({}, it, {id:i + 1})); S.nextId = S.items.length + 1; S.custom = st.custom.slice(); S.sel = [];
  S.layouts = st.layouts.map(l => Object.assign({}, l, {items:l.items.map(i => Object.assign({}, i))})); S.active = Object.assign({}, st.active);
  S.lay.next = S.layouts.reduce((m, l) => { const n = parseInt(String(l.id).replace(/\D/g, ""), 10); return isFinite(n) ? Math.max(m, n + 1) : m; }, 1);
  if (st.settings){ const s = st.settings; ["snap", "labels", "roomLbl", "elec", "elecCheck", "zones", "walkmap", "rot", "pull", "snapDist"].forEach(k => { if (k in s) S.o[k] = s[k]; });
    if (s.th) Object.assign(S.o.th, s.th); if (s.v3) Object.assign(V3.o, s.v3); }
  S.floor = st.floor; S.focus = null;
}
function syncControls(){
  $("#cbSnap").checked = S.o.snap; $("#cbLabels").checked = S.o.labels; $("#cbRoomLbl").checked = S.o.roomLbl; $("#cbElec").checked = S.o.elec; $("#cbZones").checked = S.o.zones; $("#cbWalk").checked = S.o.walkmap;
  document.querySelectorAll("#rotSeg button").forEach(x => x.classList.toggle("on", x.dataset.r === S.o.rot));
  document.querySelectorAll("#floorSeg button").forEach(x => x.classList.toggle("on", x.dataset.f === S.floor));
  $("#cb3Ceil").checked = V3.o.ceiling; $("#cb3Cut").checked = V3.o.cutaway; $("#cb3Lbl").checked = V3.o.labels; $("#cb3Col").checked = V3.o.collide;
}
function refreshAll(){
  syncControls(); renderLib(); setFloor(S.floor); hist.stack = []; hist.i = -1; commit(); renderLayoutBar(); saveSoon();
}
/* ---------- autosave (browser storage, always inside try/catch) ---------- */
function setSaveChip(busy){
  const c = $("#saveChip"); if (!c) return;
  if (!SAVE.ok){ c.className = "chip amber"; c.textContent = "Not autosaving"; c.title = "This browser is blocking or has filled its local storage (" + (SAVE.err || "error") + "). Use File ▾ Export to keep a backup."; return; }
  c.className = "chip ok"; c.title = "Saved in this browser. Use File ▾ Export to back up or move to another computer.";
  c.textContent = busy ? "Saving…" : (SAVE.last ? "Autosaved " + SAVE.last.toLocaleTimeString("en-AU", {hour:"2-digit", minute:"2-digit"}) : "Autosave on");
}
function saveSoon(){ clearTimeout(SAVE.timer); SAVE.timer = setTimeout(saveNow, 450); if (SAVE.ok) setSaveChip(true); }
function saveNow(){
  clearTimeout(SAVE.timer); SAVE.timer = null;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(stateObject())); SAVE.ok = true; SAVE.last = new Date(); SAVE.err = null; }
  catch (e){ SAVE.ok = false; SAVE.err = (e && e.name) || "error"; }
  setSaveChip(false);
}
function restoreOnLoad(){
  let raw = null;
  try { raw = localStorage.getItem(STORE_KEY); } catch (e){ SAVE.ok = false; SAVE.err = (e && e.name) || "blocked"; return false; }
  if (!raw) return false;
  let o; try { o = JSON.parse(raw); } catch (e){ try { localStorage.setItem(STORE_KEY + ".unreadable", raw.slice(0, 500000)); } catch (_) {} msg("Your last saved session could not be read, so you are starting fresh. (A copy was kept in this browser.)"); return false; }
  const r = sanitizeState(o); if (r.error){ msg("Your last saved session could not be used: " + r.error); return false; }
  applyState(r.state); SAVE.restored = o.exportedAt || true;
  msg(`Restored your last session: ${S.items.length} item${S.items.length === 1 ? "" : "s"} and ${S.layouts.length} saved layout${S.layouts.length === 1 ? "" : "s"}.`);
  return true;
}
window.addEventListener("pagehide", () => { if (SAVE.timer) saveNow(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && SAVE.timer) saveNow(); });
["#toolbar", "#bar3", "#modal"].forEach(s => { const n = $(s); if (n){ n.addEventListener("change", saveSoon); n.addEventListener("click", saveSoon); } });

/* ---------- dialogs ---------- */
function dlg(o){
  return new Promise(res => {
    const m = $("#dlg"), body = $("#dlgBody"), bar = $("#dlgBtns"); $("#dlgTitle").textContent = o.title; body.innerHTML = o.html || ""; bar.innerHTML = ""; let done = false;
    const close = v => { if (done) return; done = true; m.classList.remove("on"); document.removeEventListener("keydown", kd, true); res(v); };
    const btns = (o.buttons || []).map(b => { const e = document.createElement("button"); e.className = "btn " + (b.kind || ""); e.textContent = b.label; e.onclick = () => { if (b.check && !b.check(body)) return; close(b.get ? b.get(body) : b.value); }; bar.appendChild(e); return {e, b}; });
    const kd = e => { if (e.key === "Escape"){ e.preventDefault(); e.stopPropagation(); close(null); } else if (e.key === "Enter" && e.target.tagName === "INPUT" && e.target.type === "text"){ e.preventDefault(); e.stopPropagation(); const p = btns.find(x => x.b.kind === "primary"); if (p) p.e.click(); } };
    document.addEventListener("keydown", kd, true); if (o.wire) o.wire(body, close);
    m.classList.add("on"); const f = body.querySelector("input[type=text]"); if (f){ f.focus(); f.select(); }
  });
}
const askName = (title, def, note) => dlg({title, html:`<label class="full">Name<input type="text" id="dlgName" value="${esc(def)}" maxlength="60"></label>${note ? `<p class="tip">${note}</p>` : ""}`,
  buttons:[{label:"Cancel", value:null}, {label:"Save", kind:"primary", get:b => b.querySelector("#dlgName").value.trim(), check:b => b.querySelector("#dlgName").value.trim().length > 0}]});
const tell = (title, html) => dlg({title, html, buttons:[{label:"OK", kind:"primary", value:true}]});

/* ---------- layouts: one named arrangement per room ---------- */
function layState(roomId){
  const layouts = S.layouts.filter(l => l.room === roomId), active = layouts.find(l => l.id === S.active[roomId]) || null, cur = roomItemsOf(roomId);
  return {layouts, active, cur, modified:!!active && layoutSig(cur) !== layoutSig(active.items), unsaved:!active && cur.length > 0};
}
const nextLetter = roomId => { const used = S.layouts.filter(l => l.room === roomId).length; return String.fromCharCode(65 + (used % 26)); };
function uniqueName(roomId, base){ let n = base, k = 2; const taken = () => S.layouts.some(l => l.room === roomId && l.name.toLowerCase() === n.toLowerCase()); while (taken()) n = `${base} (${k++})`; return n; }
function defaultLayRoom(rooms){
  if (S.focus && rooms.some(r => r.id === S.focus)) return S.focus;
  const it = S.items.find(i => S.sel.includes(i.id)); if (it){ const r = roomAt(it.x, it.y, S.floor); if (r && rooms.some(q => q.id === r.id)) return r.id; }
  const by = {}; floorItems().filter(i => !i.flat).forEach(i => { const r = roomAt(i.x, i.y); if (r) by[r.id] = (by[r.id] || 0) + 1; });
  const top = Object.keys(by).sort((p, q) => by[q] - by[p])[0]; if (top && rooms.some(r => r.id === top)) return top;
  const lv = rooms.find(r => r.kind === "living" && r.area_m2 > 8) || rooms.filter(r => !r.outdoor)[0]; return lv ? lv.id : rooms[0].id;
}
function saveLayout(roomId, name){
  const rm = roomObj(roomId), l = {id:"L" + (S.lay.next++), name:uniqueName(roomId, name || `${rm.name} – option ${nextLetter(roomId)}`), room:roomId, floor:floorOfRoom(roomId), items:roomItemsOf(roomId).map(stripItem), created:Date.now(), updated:Date.now()};
  S.layouts.push(l); S.active[roomId] = l.id; layoutsChanged(); return l;
}
function updateLayout(l){ l.items = roomItemsOf(l.room).map(stripItem); l.updated = Date.now(); S.active[l.room] = l.id; layoutsChanged(); }
function applyLayout(l){
  const fl = l.floor; S.items = S.items.filter(i => !(i.floor === fl && roomOfItem(i) === l.room));
  l.items.forEach(it => { const c = JSON.parse(JSON.stringify(it)); c.id = S.nextId++; c.floor = fl; S.items.push(c); });
  S.active[l.room] = l.id; S.sel = []; commit(); renderItems(); renderProps(); layoutsChanged();
}
function layoutsChanged(){ renderLayoutBar(); saveSoon(); }
async function switchLayout(id){
  const l = S.layouts.find(q => q.id === id); if (!l) return;
  const st = layState(l.room); if (st.active && st.active.id === l.id && !st.modified) return;
  if (st.modified){
    const c = await dlg({title:"Unsaved changes", html:`<p>You have changed <b>${esc(st.active.name)}</b> since you saved it.</p>`, buttons:[{label:"Cancel", value:null}, {label:"Discard changes", value:"discard"}, {label:"Save changes first", kind:"primary", value:"save"}]});
    if (c === null) return; if (c === "save") updateLayout(st.active);
  } else if (!st.active && st.cur.length){
    const c = await dlg({title:"These items are not in a saved layout", html:`<p>The ${st.cur.length} item${st.cur.length > 1 ? "s" : ""} in ${esc(roomObj(l.room).name)} are not saved as a layout, so switching would replace them. (Ctrl+Z also brings them back.)</p>`, buttons:[{label:"Cancel", value:null}, {label:"Replace them", value:"replace"}, {label:"Save as a layout first…", kind:"primary", value:"save"}]});
    if (c === null) return;
    if (c === "save"){ const rm = roomObj(l.room), n = await askName("Save current arrangement", `${rm.name} – option ${nextLetter(l.room)}`); if (n === null) return; saveLayout(l.room, n); }
  }
  applyLayout(l); msg(`Switched to “${l.name}”. Ctrl+Z goes back.`);
}
function cycleLayout(dir){
  const ls = S.layouts.filter(l => l.room === S.lay.room); if (!ls.length){ msg("No saved layouts for this room yet."); return; }
  const st = layState(S.lay.room), i = st.active ? ls.indexOf(st.active) : -1; switchLayout(ls[(i + dir + ls.length) % ls.length].id);
}
function scoreLayout(l){
  const keepItems = S.items, keepIssues = S.issues, others = S.items.filter(i => !(i.floor === l.floor && roomOfItem(i) === l.room)); let id = 1e6;
  S.items = others.concat(l.items.map(it => Object.assign(JSON.parse(JSON.stringify(it)), {id:id++, floor:l.floor})));
  let list; try { list = evaluate({walk:true}); } finally { S.items = keepItems; S.issues = keepIssues; }
  const rel = list.filter(i => i.room === l.room || i.room2 === l.room); return {items:l.items.length, red:rel.filter(i => i.sev === "red").length, amber:rel.filter(i => i.sev !== "red").length, notes:rel.slice(0, 3).map(i => i.msg)};
}
async function compareLayouts(){
  const room = S.lay.room, rm = roomObj(room), ls = S.layouts.filter(l => l.room === room);
  if (!ls.length){ msg("Save at least one layout for this room first."); return; }
  const rows = ls.map(l => ({l, s:scoreLayout(l)})); evaluate({walk:true});
  const curIssues = S.issues.filter(i => i.room === room || i.room2 === room), st = layState(room);
  const best = rows.slice().sort((a, b) => a.s.red - b.s.red || a.s.amber - b.s.amber)[0];
  const html = `<p class="note" style="margin:0 0 8px">Every layout is run through the same fit checks (current limits from Settings), against the rest of the furniture as it is now.</p>
    <table style="min-width:0;width:100%"><thead><tr><th>Layout</th><th class="num">Items</th><th class="num">Red</th><th class="num">Amber</th><th></th></tr></thead><tbody>
    <tr style="background:#f7f7f4"><td><i>Current arrangement</i>${st.modified ? " (changed)" : st.active ? " (as saved)" : ""}</td><td class="num">${st.cur.length}</td><td class="num">${curIssues.filter(i => i.sev === "red").length}</td><td class="num">${curIssues.filter(i => i.sev !== "red").length}</td><td></td></tr>
    ${rows.map(r => `<tr><td><b>${esc(r.l.name)}</b>${r === best && rows.length > 1 ? ' <span class="pill ok">fewest problems</span>' : ""}${r.s.notes.length ? `<div class="note" style="margin:2px 0 0;font-size:12px">${r.s.notes.map(esc).join("<br>")}</div>` : ""}</td><td class="num">${r.s.items}</td><td class="num">${r.s.red}</td><td class="num">${r.s.amber}</td><td><button class="btn" data-sw="${r.l.id}">Switch</button></td></tr>`).join("")}
    </tbody></table>`;
  const v = await dlg({title:`Compare layouts: ${rm.name}`, html, buttons:[{label:"Close", kind:"primary", value:null}], wire:(b, close) => b.querySelectorAll("[data-sw]").forEach(x => x.onclick = () => close(x.dataset.sw))});
  if (v) switchLayout(v);
}
function renderLayoutBar(){
  const rooms = H.floors[S.floor].rooms.filter(r => r.area_m2 > 1.2); if (!rooms.length) return;
  if (!S.lay.room || !rooms.some(r => r.id === S.lay.room)) S.lay.room = defaultLayRoom(rooms);
  const sel = $("#layRoom"); sel.innerHTML = rooms.map(r => { const n = S.layouts.filter(l => l.room === r.id).length; return `<option value="${r.id}">${esc(r.name)}${n ? " (" + n + ")" : ""}</option>`; }).join(""); sel.value = S.lay.room;
  const st = layState(S.lay.room), chips = $("#layChips");
  chips.innerHTML = st.layouts.map(l => { const on = st.active && st.active.id === l.id; return `<button class="lchip ${on ? "on" : ""} ${on && st.modified ? "mod" : ""}" data-l="${l.id}" title="${on && st.modified ? "Changed since saved" : "Switch to this layout"}">${esc(l.name)}${on && st.modified ? " •" : ""}</button>`; }).join("");
  $("#layHint").textContent = !st.layouts.length ? (st.cur.length ? "Arranged but not saved. Save it as a layout to compare options." : "Arrange furniture in this room, then save it as a layout.")
    : st.active ? (st.modified ? "Changed since saved: update it or save as new." : "Matches the saved layout.") : (st.cur.length ? "Current arrangement is not saved." : "Pick a layout.");
  $("#layUpdate").hidden = !(st.active && st.modified); $("#layRename").hidden = !st.active; $("#layDelete").hidden = !st.active; $("#layCompare").disabled = !st.layouts.length;
  $("#layUpdate").title = st.active ? `Overwrite “${st.active.name}” with the current arrangement` : "";
}
$("#layRoom").onchange = e => { S.lay.room = e.target.value; focusRoom(e.target.value); renderLayoutBar(); };
$("#layChips").addEventListener("click", e => { const b = e.target.closest("[data-l]"); if (b) switchLayout(b.dataset.l); });
$("#laySave").onclick = async () => {
  const room = S.lay.room, rm = roomObj(room), n = await askName("Save current arrangement as a layout", `${rm.name} – option ${nextLetter(room)}`, `Saves the ${roomItemsOf(room).length} item${roomItemsOf(room).length === 1 ? "" : "s"} whose centres are in ${esc(rm.name)}. Other rooms are not touched when you switch layouts.`);
  if (n === null) return; const l = saveLayout(room, n); msg(`Saved “${l.name}” (${l.items.length} item${l.items.length === 1 ? "" : "s"}).`);
};
$("#layUpdate").onclick = () => { const a = layState(S.lay.room).active; if (a){ updateLayout(a); msg(`Updated “${a.name}”.`); } };
$("#layRename").onclick = async () => { const a = layState(S.lay.room).active; if (!a) return; const n = await askName("Rename layout", a.name); if (n === null) return; const others = S.layouts.filter(l => l.room === a.room && l.id !== a.id); let nm = n, k = 2; while (others.some(l => l.name.toLowerCase() === nm.toLowerCase())) nm = `${n} (${k++})`; a.name = nm; layoutsChanged(); };
$("#layDelete").onclick = async () => { const a = layState(S.lay.room).active; if (!a) return; const c = await dlg({title:"Delete layout", html:`<p>Delete “${esc(a.name)}”? The furniture now in the room stays where it is.</p>`, buttons:[{label:"Cancel", value:null}, {label:"Delete", kind:"danger", value:true}]}); if (!c) return; S.layouts = S.layouts.filter(l => l.id !== a.id); delete S.active[a.room]; layoutsChanged(); msg(`Deleted “${a.name}”.`); };
$("#layCompare").onclick = compareLayouts;

/* ---------- files: export, import, PNG, clear ---------- */
function download(name, data, type){
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], {type})), a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const dateStamp = () => new Date().toISOString().slice(0, 10);
function exportJSON(){ const s = JSON.stringify(stateObject(), null, 1); download(`powell-st-furnish-${dateStamp()}.json`, s, "application/json"); msg(`Exported ${S.items.length} item${S.items.length === 1 ? "" : "s"} and ${S.layouts.length} layout${S.layouts.length === 1 ? "" : "s"}.`); return s; }
async function importText(txt){
  let o; try { o = JSON.parse(txt); } catch (e){ await tell("Could not import", "<p>That file is not valid JSON, so I have not changed anything. Backups from this tool end in <b>.json</b>.</p>"); return false; }
  const r = sanitizeState(o); if (r.error){ await tell("Could not import", `<p>${esc(r.error)}</p><p>Nothing was changed.</p>`); return false; }
  const s = r.stats; if (!s.items && !s.layouts){ await tell("Nothing to import", "<p>The file has no usable furniture or layouts. Nothing was changed.</p>"); return false; }
  const when = s.exportedAt ? new Date(s.exportedAt).toLocaleString("en-AU") : "unknown date";
  const html = `<p>This backup (${esc(when)}) has <b>${s.items}</b> placed item${s.items === 1 ? "" : "s"} and <b>${s.layouts}</b> saved layout${s.layouts === 1 ? "" : "s"}.</p>${s.jobMismatch ? "<p class='tip'>It was made for a different job number than this plan.</p>" : ""}${s.warn.length ? "<p class='tip'>" + s.warn.map(esc).join("<br>") + "</p>" : ""}
    <p class="tip">Replace everything swaps your furniture, layouts and settings for the file's. Add layouts only keeps what you have and adds the file's layouts (renamed if a name is already used).</p>`;
  const mode = await dlg({title:"Import backup", html, buttons:[{label:"Cancel", value:null}, {label:"Add layouts only", value:"add"}, {label:"Replace everything", kind:"primary", value:"replace"}]});
  if (!mode) return false;
  if (mode === "replace"){ applyState(r.state); refreshAll(); msg(`Imported ${s.items} item${s.items === 1 ? "" : "s"} and ${s.layouts} layout${s.layouts === 1 ? "" : "s"}.`); }
  else { const ids = new Set(S.layouts.map(l => l.id)); r.state.layouts.forEach(l => { const c = Object.assign({}, l, {id:"L" + (S.lay.next++), name:uniqueName(l.room, l.name)}); while (ids.has(c.id)) c.id = "L" + (S.lay.next++); ids.add(c.id); S.layouts.push(c); }); layoutsChanged(); msg(`Added ${r.state.layouts.length} layout${r.state.layouts.length === 1 ? "" : "s"}.`); }
  return true;
}
$("#impFile").onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; let t; try { t = await f.text(); } catch (_) { await tell("Could not import", "<p>I could not read that file.</p>"); return; } importText(t); };
async function clearAll(){
  const c = await dlg({title:"Clear everything", html:`<p>This removes all ${S.items.length} placed item${S.items.length === 1 ? "" : "s"}, ${S.layouts.length} saved layout${S.layouts.length === 1 ? "" : "s"} and your custom pieces from this browser. Export a backup first if you want to keep them.</p>`, buttons:[{label:"Cancel", value:null}, {label:"Clear everything", kind:"danger", value:true}]});
  if (!c) return; S.items = []; S.layouts = []; S.active = {}; S.custom = []; S.sel = []; S.nextId = 1; S.lay.next = 1; try { localStorage.removeItem(STORE_KEY); } catch (_) {}
  refreshAll(); msg("Cleared. Ctrl+Z does not bring layouts back; import a backup to restore them.");
}
async function exportPNG(){
  const o = await dlg({title:"Export plan as PNG", html:`<p class="note" style="margin:0 0 8px">Exports the ${esc(H.levels[S.floor].name.toLowerCase())} plan as it looks now, with a scale bar, at 3,000 px wide.</p>
    <div class="fg"><label class="full"><span><input type="checkbox" id="xW" checked> Show warnings (red / amber)</span></label><label class="full"><span><input type="checkbox" id="xE" ${S.o.elec ? "checked" : ""}> Electrical symbols</span></label><label class="full"><span><input type="checkbox" id="xL" ${S.o.labels ? "checked" : ""}> Item labels</span></label><label class="full"><span><input type="checkbox" id="xR" ${S.o.roomLbl ? "checked" : ""}> Room names</span></label></div>`,
    buttons:[{label:"Cancel", value:null}, {label:"Export PNG", kind:"primary", get:b => ({warn:b.querySelector("#xW").checked, elec:b.querySelector("#xE").checked, labels:b.querySelector("#xL").checked, room:b.querySelector("#xR").checked})}]});
  if (!o) return null; return renderPNG(o);
}
function renderPNG(o){
  const fl = S.floor, b = floorBounds(), m = 900, foot = 900, x0 = b[0] - m, y0 = b[1] - m, w = (b[2] - b[0]) + 2*m, h = (b[3] - b[1]) + 2*m + foot, CSSW = 1500, W = 3000, H2 = Math.round(W*h/w);
  const keep = {cx:cam.cx, cy:cam.cy, s:cam.s, sel:S.sel.slice(), xh:S.xh, elec:S.o.elec, labels:S.o.labels, room:S.o.roomLbl, focus:S.focus};
  cam.s = w/CSSW; S.sel = []; S.xh = null; S.focus = null; S.o.elec = o.elec; S.o.labels = o.labels; S.o.roomLbl = o.room; drawBase(); renderItems();
  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("xmlns", NS); svg.setAttribute("viewBox", `${x0} ${y0} ${w} ${h}`); svg.setAttribute("width", W); svg.setAttribute("height", H2);
  el("rect", {x:x0, y:y0, width:w, height:h, fill:"#ffffff"}, svg);
  [LA.base, LA.walk, LA.elec, LA.items, LA.lbl].forEach(g => svg.appendChild(g.cloneNode(true)));
  if (o.warn){ const og = el("g", {}, svg); drawIssueLayer(og); }
  const fs = 15*cam.s, fy = b[3] + m + 150, sx = b[0] - 300;
  const tx = (t, x, y, size, fill, wt, anchor) => { const e = el("text", {x, y, "font-size":size, fill:fill || "#26282b", "font-weight":wt || 400, "text-anchor":anchor || "start", "font-family":"Helvetica, Arial, sans-serif"}, svg); e.textContent = t; return e; };
  tx(`${H.meta.site} – ${H.levels[fl].name}`, sx, fy + fs*.4, fs*1.25, "#26282b", 700); tx(`Furniture layout · ${new Date().toLocaleDateString("en-AU", {day:"numeric", month:"long", year:"numeric"})} · ${floorItems().filter(i => !i.flat).length} items · all dimensions in mm`, sx, fy + fs*2.1, fs*.95, "#6b7076");
  const bx = b[2] - 2300, by = fy; el("line", {x1:bx, y1:by, x2:bx + 2000, y2:by, stroke:"#333", "stroke-width":18}, svg); [bx, bx + 2000].forEach(xx => el("line", {x1:xx, y1:by - 60, x2:xx, y2:by + 60, stroke:"#333", "stroke-width":18}, svg)); tx("2,000 mm", bx + 1000, by - 110, fs*.95, "#333", 400, "middle");
  tx("N", b[2] + 250, b[1] + 100, fs*1.3, "#26282b", 700, "middle"); el("path", {d:`M${b[2] + 250} ${b[1] + 230} l-90 260 l90 -70 l90 70 z`, fill:"#26282b"}, svg);
  const str = new XMLSerializer().serializeToString(svg);
  Object.assign(cam, {cx:keep.cx, cy:keep.cy, s:keep.s}); S.sel = keep.sel; S.xh = keep.xh; S.focus = keep.focus; S.o.elec = keep.elec; S.o.labels = keep.labels; S.o.roomLbl = keep.room; drawBase(); placePdfOverlay(); renderItems();
  return new Promise((res, rej) => {
    const img = new Image(); img.onload = () => { const cv = document.createElement("canvas"); cv.width = W; cv.height = H2; const cx = cv.getContext("2d"); cx.drawImage(img, 0, 0, W, H2);
      cv.toBlob(bl => { if (!bl){ rej(new Error("PNG failed")); return; } download(`powell-st-${fl === "GF" ? "ground" : "first"}-floor-${dateStamp()}.png`, bl); msg("Exported the plan as a PNG."); res({w:W, h:H2, bytes:bl.size}); }, "image/png"); };
    img.onerror = () => { msg("The browser could not draw the PNG."); rej(new Error("image")); }; img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(str);
  });
}
/* file menu */
$("#fileBtn").onclick = e => { e.stopPropagation(); $("#fileMenu").classList.toggle("on"); };
document.addEventListener("click", e => { if (!e.target.closest("#fileMenu") && e.target.id !== "fileBtn") $("#fileMenu").classList.remove("on"); });
$("#fileMenu").addEventListener("click", e => { const b = e.target.closest("[data-fm]"); if (!b) return; $("#fileMenu").classList.remove("on"); const k = b.dataset.fm;
  if (k === "export") exportJSON(); else if (k === "import") $("#impFile").click(); else if (k === "png") exportPNG(); else if (k === "clear") clearAll(); });

/* ---------- electrical reference layer: icons, symbols, and the cover warning ---------- */
const ELEC = {};
function distToPoly(px, py, poly){ let best = 1e18; for (let i = 0; i < poly.length; i++){ const a = poly[i], c = poly[(i + 1) % poly.length], dx = c[0] - a[0], dy = c[1] - a[1], L2 = dx*dx + dy*dy; const t = L2 ? Math.max(0, Math.min(1, ((px - a[0])*dx + (py - a[1])*dy)/L2)) : 0; best = Math.min(best, Math.hypot(px - (a[0] + t*dx), py - (a[1] + t*dy))); } return best; }
function elecInfo(fl){
  if (ELEC[fl]) return ELEC[fl];
  const f = H.floors[fl], out = [];
  (f.elec || []).forEach((e, i) => {
    if (e.type === "light") return; let best = null;
    (f.faces || []).forEach(fc => { const along = fc.o === "v" ? e.y : e.x, nrm = fc.o === "v" ? e.x : e.y; if (along < fc.a - 60 || along > fc.b + 60) return; const d = Math.abs(nrm - fc.c); if (d <= 140 && (!best || d < best.d)) best = {d, fc}; });
    let rm = null, rdist = 1e9; f.rooms.forEach(r => { const d = distToPoly(e.x, e.y, r.poly); if (d < rdist){ rdist = d; rm = r; } });
    out.push({key:fl + i, type:e.type, x:e.x, y:e.y, face:best ? best.fc : null, room:rdist <= 200 ? rm : null});
  });
  const cnt = {}; out.forEach(s => { if (s.type === "gpo" && s.room) cnt[s.room.id] = (cnt[s.room.id] || 0) + 1; }); out.forEach(s => { s.roomGpos = s.room ? (cnt[s.room.id] || 0) : 0; });
  return ELEC[fl] = out;
}
function elecZone(s, depth){
  const R = 120, fc = s.face; let r;
  if (!fc) r = [s.x - 150, s.y - 150, s.x + 150, s.y + 150];
  else { const dir = -fc.s, c = fc.c, n0 = Math.min(c, c + dir*depth) - (dir > 0 ? 30 : 0), n1 = Math.max(c, c + dir*depth) + (dir < 0 ? 30 : 0); r = fc.o === "v" ? [n0, s.y - R, n1, s.y + R] : [s.x - R, n0, s.x + R, n1]; }
  return {poly:rectPoly(r), bb:r};
}
function elecIssues(PI, T, push){
  if (!S.o.elecCheck) return;
  elecInfo(S.floor).forEach(sy => {
    const hgt = sy.type === "gpo" ? T.gpoH : T.swH, z = elecZone(sy, T.elecDepth);
    PI.forEach(P => {
      const it = P.it, eff = it.kind === "bed" ? Math.max(it.h, it.hb || 1000) : it.h; if (it.flat || eff <= hgt) return;
      let hit = false; for (const p of P.parts){ if (p.k !== "body") continue; if (p.bb[0] < z.bb[2] && p.bb[2] > z.bb[0] && p.bb[1] < z.bb[3] && p.bb[3] > z.bb[1] && satPen(z.poly, p.poly) > TOL){ hit = true; break; } }
      if (!hit) return;
      const only = sy.type === "gpo" && sy.roomGpos === 1, where = sy.room ? " in " + sy.room.name : "", what = sy.type === "gpo" ? (only ? "the only power point" : "a power point") : "a switch";
      push({sev:only ? "red" : "amber", type:"elec", item:it.id, x:sy.x, y:sy.y, zone:z.poly, sym:sy.key, msg:`${it.name} (${fmt(eff)} high) covers ${what}${where} (assumed ${fmt(hgt)} mm high)`});
    });
  });
}
function drawElecIcons(ge, f){
  (f.elec || []).forEach(e => {
    const g = el("g", {transform:`translate(${e.x} ${e.y})`, opacity:.7, "pointer-events":"none"}, ge);
    if (e.type === "gpo"){ el("rect", {x:-52, y:-52, width:104, height:104, rx:20, fill:"#fff", "fill-opacity":.65, stroke:"#4f6f9a", "stroke-width":1.3, "vector-effect":"non-scaling-stroke"}, g); [-20, 20].forEach(dx => el("circle", {cx:dx, cy:0, r:9, fill:"#4f6f9a"}, g)); el("line", {x1:-14, x2:14, y1:30, y2:30, stroke:"#4f6f9a", "stroke-width":1.2, "vector-effect":"non-scaling-stroke"}, g); }
    else if (e.type === "switch"){ el("circle", {r:46, fill:"#fff", "fill-opacity":.65, stroke:"#a8514f", "stroke-width":1.3, "vector-effect":"non-scaling-stroke"}, g); el("line", {x1:-18, x2:18, y1:18, y2:-18, stroke:"#a8514f", "stroke-width":1.6, "vector-effect":"non-scaling-stroke"}, g); }
    else { el("circle", {r:62, fill:"none", stroke:"#b89a2c", "stroke-width":1.2, "stroke-dasharray":"3 2", "vector-effect":"non-scaling-stroke"}, g); [[-34, 0, 34, 0], [0, -34, 0, 34]].forEach(q => el("line", {x1:q[0], y1:q[1], x2:q[2], y2:q[3], stroke:"#b89a2c", "stroke-width":1.1, "vector-effect":"non-scaling-stroke"}, g)); }
  });
}

let lbT = null; function layBarSoon(){ clearTimeout(lbT); lbT = setTimeout(renderLayoutBar, 150); }
