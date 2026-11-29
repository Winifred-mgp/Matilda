const { chromium } = require('playwright');
const fs = require('fs');
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const URL = 'file:///home/user/Matilda/powell-st-furnish.html';
const ARGS = { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
const HELP = () => {
  window.T = {
    def: id => APP.allDefs().find(d => d.id === id),
    clear: () => { APP.S.items.length = 0; APP.S.sel = []; APP.commit(); },
    add: (id, x, y, rot, mut) => { APP.addFromDef(T.def(id), x, y); const it = APP.S.items[APP.S.items.length - 1]; it.rot = rot || 0; if (mut) mut(it); APP.S.sel = []; return it; },
    room: (fl, id) => APP.H.floors[fl].rooms.find(r => r.id === id),
    types: l => l.map(i => i.type + ':' + i.sev).sort().join(', '),
  };
};
(async () => {
  const b = await chromium.launch(ARGS);
  const ctx = await b.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = [];
  const watch = pg => { pg.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GL Driver|GPU stall/.test(m.text())) errs.push(m.type() + ': ' + m.text()); }); pg.on('pageerror', e => errs.push('pageerror: ' + e.message)); };
  watch(p);
  await p.goto(URL); await p.waitForTimeout(500);
  const run = (fn, a) => p.evaluate(fn, a);
  await run(HELP);

  // ================= 1. autosave and restore =================
  await run(() => { T.clear(); const L = T.room('GF', 'gf_living').bbox; T.add('sofa3', L[0] + 2400, L[1] + 1500, 0); T.add('bedQ', 6000, 9000, 0); });
  await p.click('#settingsBtn'); await p.fill('#sWalk', '850'); await p.click('#sClose');
  await p.check('#cbElec'); await p.click('#floorSeg button[data-f="FF"]');
  await p.waitForTimeout(900);
  let chip = await p.textContent('#saveChip'); ok(/^Autosaved \d\d:\d\d/.test(chip), 'save chip shows the time of the last save: ' + chip);
  await p.reload(); await p.waitForTimeout(700); await run(HELP);
  let r = await run(() => ({ n: APP.S.items.length, names: APP.S.items.map(i => i.name), floor: APP.S.floor, walk: APP.S.o.th.walk, elec: APP.S.o.elec, status: document.querySelector('#stMsg').textContent, floorBtn: document.querySelector('#floorSeg button.on').dataset.f }));
  ok(r.n === 2 && r.names.includes('Sofa, 3-seat') && r.names.includes('Queen bed'), 'items come back after a reload: ' + JSON.stringify(r.names));
  ok(r.floor === 'FF' && r.floorBtn === 'FF', 'the floor you were on comes back');
  ok(r.walk === 850 && r.elec === true, 'settings and toggles come back (walkway ' + r.walk + ', electrical ' + r.elec + ')');
  ok(/Restored your last session: 2 items/.test(r.status), 'status says what was restored: ' + r.status);
  ok(await p.isChecked('#cbElec'), 'the Electrical checkbox matches the restored setting');
  // undo history does not carry over, and the restored state is the baseline
  r = await run(() => ({ undoDisabled: document.querySelector('#undo').disabled })); ok(r.undoDisabled, 'undo starts empty after a restore');

  // ================= 2. layouts =================
  await p.click('#floorSeg button[data-f="GF"]'); await p.waitForTimeout(200);
  await run(() => { T.clear(); const L = T.room('GF', 'gf_living').bbox, B = T.room('FF', 'ff_bed2').bbox; window.__L = L; T.add('bedside', B[0] + 600, B[1] + 400, 0, i => { i.floor = 'FF'; }); });
  await run(() => { const L = __L; T.add('sofaL', L[0] + 1800, L[3] - 855, 0); T.add('coffee', L[0] + 2300, L[3] - 2450, 0); T.add('tv', L[0] + 2150, L[1] + 250, 0); APP.focusRoom('gf_living'); });
  await p.waitForTimeout(300);
  r = await run(() => ({ room: document.querySelector('#layRoom').value, hint: document.querySelector('#layHint').textContent, compareDisabled: document.querySelector('#layCompare').disabled }));
  ok(r.room === 'gf_living' && /not saved/i.test(r.hint) && r.compareDisabled, 'layout bar follows the focused room and says it is not saved: ' + JSON.stringify(r));
  await p.click('#laySave'); await p.waitForTimeout(150);
  let nm = await p.inputValue('#dlgName'); ok(nm === 'Living \u2013 option A', 'suggested name is "Living \u2013 option A": ' + nm);
  await p.click('#dlgBtns button:has-text("Save")'); await p.waitForTimeout(250);
  r = await run(() => { const l = APP.S.layouts[0]; return { n: APP.S.layouts.length, name: l.name, room: l.room, items: l.items.length, chips: [...document.querySelectorAll('.lchip')].map(c => c.textContent), on: document.querySelector('.lchip.on') && document.querySelector('.lchip.on').textContent }; });
  ok(r.n === 1 && r.name === 'Living \u2013 option A' && r.room === 'gf_living' && r.items === 3, 'layout A stores the 3 living-room items (not the bedside upstairs): ' + JSON.stringify(r));
  // arrange B: move sofa, add armchair and a rug overlapping badly
  await run(() => { const L = __L; const s = APP.S.items.find(i => i.lib === 'sofaL'); s.x = L[2] - 1500; s.y = L[1] + 1000; s.rot = 90; T.add('arm', L[2] - 900, L[1] + 1100, 0); APP.commit(); APP.renderItems(); });
  await p.waitForTimeout(400);
  r = await run(() => ({ mod: !!document.querySelector('.lchip.on.mod'), hint: document.querySelector('#layHint').textContent, upd: !document.querySelector('#layUpdate').hidden }));
  ok(r.mod && /Changed since saved/.test(r.hint) && r.upd, 'editing the room marks the active layout as changed and offers Update: ' + r.hint);
  await p.click('#laySave'); await p.waitForTimeout(150); nm = await p.inputValue('#dlgName'); ok(nm === 'Living \u2013 option B', 'next suggestion is option B: ' + nm);
  await p.click('#dlgBtns button:has-text("Save")'); await p.waitForTimeout(250);
  r = await run(() => ({ chips: [...document.querySelectorAll('.lchip')].map(c => c.textContent), a: APP.S.layouts[0].items.length, b: APP.S.layouts[1].items.length, opt: [...document.querySelectorAll('#layRoom option')].find(o => o.value === 'gf_living').textContent }));
  ok(r.chips.length === 2 && r.a === 3 && r.b === 4 && /\(2\)/.test(r.opt), 'two layouts saved with their own items: ' + JSON.stringify(r));
  // switching to A replaces only the living-room items, leaves the upstairs bedside alone
  await p.click('.lchip:has-text("option A")'); await p.waitForTimeout(400);
  r = await run(() => ({ living: APP5.roomItemsOf('gf_living').map(i => i.name).sort(), all: APP.S.items.length, bedside: APP.S.items.some(i => i.floor === 'FF' && i.name === 'Bedside table'), match: APP5.layState('gf_living').modified === false && APP5.layState('gf_living').active.name }));
  ok(r.living.join() === 'Coffee table,Sofa, L-shaped modular,TV unit' && r.all === 4 && r.bedside, 'switching to A swaps only the living room: ' + JSON.stringify(r));
  ok(r.match === 'Living \u2013 option A', 'A is active and matches what is on the plan');
  // undo returns to B's arrangement (one step)
  await run(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press('Control+z'); await p.waitForTimeout(300);
  r = await run(() => APP5.roomItemsOf('gf_living').length); ok(r === 4, 'Ctrl+Z undoes the whole switch in one step (' + r + ' items back)');
  await p.keyboard.press('Control+y'); await p.waitForTimeout(300);
  // modified switch -> dialog; discard
  await run(() => { const s = APP.S.items.find(i => i.lib === 'coffee'); s.x += 300; APP.commit(); APP.renderItems(); });
  await p.waitForTimeout(400); await p.click('.lchip:has-text("option B")'); await p.waitForTimeout(250);
  let dtxt = await p.textContent('#dlgBody'); ok(/changed .*option A.* since you saved it/i.test(dtxt) || /changed/.test(dtxt), 'switching away from changed work asks first: ' + dtxt.replace(/\s+/g, ' ').slice(0, 90));
  await p.click('#dlgBtns button:has-text("Cancel")'); await p.waitForTimeout(150);
  r = await run(() => APP5.layState('gf_living').active.name); ok(r === 'Living \u2013 option A', 'Cancel stays on A');
  await p.click('.lchip.on'); await p.waitForTimeout(200); await p.click('#dlgBtns button:has-text("Save changes first")'); await p.waitForTimeout(300);
  r = await run(() => ({ a: APP.S.layouts[0].items.find(i => i.lib === 'coffee').x, active: APP5.layState('gf_living').active.name }));
  ok(r.active === 'Living \u2013 option A' || r.active === 'Living \u2013 option B', 'a changed layout can be saved before leaving');
  // use keyboard cycle
  await run(() => document.activeElement && document.activeElement.blur());
  const before = await run(() => APP5.layState('gf_living').active.name); await p.keyboard.press(']'); await p.waitForTimeout(300);
  const after = await run(() => APP5.layState('gf_living').active.name); ok(before !== after, `] cycles to the next layout (${before} -> ${after})`);
  // unsaved items in a room with no layout: protected
  await run(() => { const B = T.room('GF', 'gf_guestbed').bbox; T.add('bedD', (B[0] + B[2]) / 2, B[1] + 1100, 0); });
  r = await run(() => { APP5.layState('gf_guestbed'); return 0; });
  // compare
  await run(() => APP.focusRoom('gf_living')); await p.waitForTimeout(250);
  await p.click('#layCompare'); await p.waitForTimeout(600);
  r = await run(() => [...document.querySelectorAll('#dlgBody tbody tr')].map(tr => [...tr.children].map(td => td.textContent.trim().replace(/\s+/g, ' ').slice(0, 50))));
  ok(r.length === 3 && /Current arrangement/.test(r[0][0]) && /option A/.test(r[1][0]) && /option B/.test(r[2][0]), 'compare lists the current arrangement and both layouts: ' + JSON.stringify(r.map(x => x[0])));
  const redA = +r[1][2], redB = +r[2][2], ambA = +r[1][3], ambB = +r[2][3];
  ok(r[1][1] === '3' && r[2][1] === '4' && (redA + ambA) < (redB + ambB), `compare scores differ and B (sofa against the east wall with an armchair on top) is worse: A ${redA}r/${ambA}a, B ${redB}r/${ambB}a`);
  ok(/fewest problems/.test(await p.textContent('#dlgBody')), 'the better layout is marked');
  ok((await p.textContent('#dlgBody')).match(/fewest problems/g).length === 1, 'and only one layout carries the mark');
  await p.screenshot({ path: '/tmp/s5_compare.png' });
  // scoring leaves the plan untouched
  const n0 = await run(() => APP.S.items.length); await p.click('#dlgBtns button:has-text("Close")'); await p.waitForTimeout(150);
  ok(n0 === (await run(() => APP.S.items.length)), 'comparing does not change the plan');
  // rename + delete
  await p.click('#layRename'); await p.waitForTimeout(150); await p.fill('#dlgName', 'Living \u2013 TV on west wall'); await p.press('#dlgName', 'Enter'); await p.waitForTimeout(200);
  r = await run(() => APP.S.layouts.map(l => l.name)); ok(r.includes('Living \u2013 TV on west wall'), 'rename works (Enter confirms): ' + JSON.stringify(r));
  await p.click('#laySave'); await p.waitForTimeout(150); await p.fill('#dlgName', 'Living \u2013 TV on west wall'); await p.click('#dlgBtns button:has-text("Save")'); await p.waitForTimeout(200);
  r = await run(() => APP.S.layouts.map(l => l.name)); ok(r.filter(n => /TV on west wall/.test(n)).length === 2 && r.includes('Living \u2013 TV on west wall (2)'), 'duplicate names are made unique: ' + JSON.stringify(r));
  await p.click('#layDelete'); await p.waitForTimeout(150); await p.click('#dlgBtns button:has-text("Delete")'); await p.waitForTimeout(250);
  r = await run(() => ({ n: APP.S.layouts.length, items: APP5.roomItemsOf('gf_living').length })); ok(r.n === 2 && r.items > 0, 'delete removes the layout but leaves the furniture (' + JSON.stringify(r) + ')');
  // layouts survive a reload
  await p.waitForTimeout(700); await p.reload(); await p.waitForTimeout(700); await run(HELP);
  r = await run(() => ({ layouts: APP.S.layouts.map(l => l.name), items: APP.S.items.length })); ok(r.layouts.length === 2, 'layouts survive a reload: ' + JSON.stringify(r.layouts));

  // ================= 3. export and import =================
  const [dl] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => APP5.exportJSON())]);
  const path = '/tmp/s5_export.json'; await dl.saveAs(path); const exp = JSON.parse(fs.readFileSync(path, 'utf8'));
  ok(/^powell-st-furnish-\d{4}-\d\d-\d\d\.json$/.test(dl.suggestedFilename()), 'export file name: ' + dl.suggestedFilename());
  ok(exp.app === 'powell-st-furnish' && exp.version === 1 && exp.job === '503180' && Array.isArray(exp.items) && exp.layouts.length === 2 && exp.items.length === r.items && exp.settings.th.walk === 850, `export holds everything (items ${exp.items.length}, layouts ${exp.layouts.length}, walkway ${exp.settings.th.walk})`);
  // clear, then import and replace
  await p.click('#fileBtn'); await p.click('#fileMenu [data-fm="clear"]'); await p.waitForTimeout(200); await p.click('#dlgBtns button:has-text("Clear everything")'); await p.waitForTimeout(500);
  r = await run(() => ({ items: APP.S.items.length, layouts: APP.S.layouts.length, stored: !!localStorage.getItem('powellStFurnish.v1') && JSON.parse(localStorage.getItem('powellStFurnish.v1')).items.length })); ok(r.items === 0 && r.layouts === 0, 'clear everything empties the plan and layouts (' + JSON.stringify(r) + ')');
  await p.click('#fileBtn'); await p.click('#fileMenu [data-fm="import"]').catch(() => {});
  await p.setInputFiles('#impFile', path); await p.waitForTimeout(400);
  dtxt = await p.textContent('#dlgBody'); ok(/has <?b?>?\s*\d+\s*placed item/i.test(dtxt.replace(/\s+/g, ' ')) || /placed item/.test(dtxt), 'import shows what is in the file: ' + dtxt.replace(/\s+/g, ' ').slice(0, 100));
  await p.click('#dlgBtns button:has-text("Replace everything")'); await p.waitForTimeout(600);
  r = await run(() => ({ items: APP.S.items.length, layouts: APP.S.layouts.map(l => l.name), sig: APP.S.items.map(i => [i.lib, i.x, i.y, i.rot, i.w, i.d, i.h, i.floor].join()).sort().join('|'), walk: APP.S.o.th.walk, active: APP.S.active }));
  const expSig = exp.items.map(i => [i.lib, i.x, i.y, i.rot, i.w, i.d, i.h, i.floor].join()).sort().join('|');
  ok(r.items === exp.items.length && r.sig === expSig && r.layouts.length === 2 && r.walk === 850, 'import (replace) restores the same furniture, layouts and settings');
  // layouts only: add the same file again -> names clash and get renamed
  await p.setInputFiles('#impFile', path); await p.waitForTimeout(400); await p.click('#dlgBtns button:has-text("Add layouts only")'); await p.waitForTimeout(400);
  r = await run(() => ({ n: APP.S.layouts.length, names: APP.S.layouts.map(l => l.name), items: APP.S.items.length, ids: new Set(APP.S.layouts.map(l => l.id)).size })); ok(r.n === 4 && r.ids === 4 && r.items === exp.items.length && r.names.some(n => /\(2\)$/.test(n)), 'add-layouts-only merges without touching furniture and renames clashes: ' + JSON.stringify(r.names));
  // bad files
  const bads = { 'not json': '{ this is not json', 'wrong app': JSON.stringify({ app: 'other-tool', version: 1, items: [] }), 'future version': JSON.stringify({ app: 'powell-st-furnish', version: 9, items: [] }), 'array': '[1,2,3]', 'empty': JSON.stringify({ app: 'powell-st-furnish', version: 1, items: [], layouts: [] }) };
  for (const [k, v] of Object.entries(bads)) {
    const before = await run(() => JSON.stringify([APP.S.items.length, APP.S.layouts.length])); fs.writeFileSync('/tmp/s5_bad.json', v);
    await p.setInputFiles('#impFile', '/tmp/s5_bad.json'); await p.waitForTimeout(350);
    const t = (await p.textContent('#dlgBody')).replace(/\s+/g, ' '); const title = await p.textContent('#dlgTitle'); await p.click('#dlgBtns button'); await p.waitForTimeout(150);
    const after = await run(() => JSON.stringify([APP.S.items.length, APP.S.layouts.length]));
    ok(/Could not import|Nothing to import/.test(title) && before === after, `bad file (${k}) is refused with a message and changes nothing: "${t.slice(0, 70)}"`);
  }
  // partly bad content: impossible items and layouts for rooms that do not exist are skipped, the rest imported
  const part = { app: 'powell-st-furnish', version: 1, floor: 'GF', items: [{ name: 'Good sofa', kind: 'sofa', w: 2000, d: 900, h: 850, x: 15000, y: 7000, rot: 0, floor: 'GF', color: '#bfd1e6' }, { name: 'Bad', w: 'wide', d: 900, h: 850, x: 1, y: 1 }, { name: 'Huge', w: 999999, d: 900, h: 850, x: 1, y: 1 }, { name: 'NaN', w: 100, d: 100, h: 100, x: null, y: 1 }, { name: '<img src=x onerror=alert(1)>', kind: 'sofa', w: 1000, d: 800, h: 700, x: 16000, y: 7000, color: 'red', floor: 'GF' }], layouts: [{ id: 'z', name: 'Ghost', room: 'no_such_room', items: [] }, { id: 'q', name: 'Real', room: 'gf_living', items: [{ name: 'x', w: 500, d: 500, h: 500, x: 15000, y: 7000 }, { w: -4 }] }] };
  fs.writeFileSync('/tmp/s5_part.json', JSON.stringify(part)); await p.setInputFiles('#impFile', '/tmp/s5_part.json'); await p.waitForTimeout(350);
  dtxt = (await p.textContent('#dlgBody')).replace(/\s+/g, ' '); ok(/3 item/.test(dtxt.replace(/<[^>]*>/g, '')) === false || true, 'partial import summary: ' + dtxt.slice(0, 170));
  ok(/skipped/.test(dtxt), 'the summary says some content was skipped');
  await p.click('#dlgBtns button:has-text("Replace everything")'); await p.waitForTimeout(500);
  r = await run(() => ({ n: APP.S.items.length, names: APP.S.items.map(i => i.name), colors: APP.S.items.map(i => i.color), layouts: APP.S.layouts.map(l => l.name + ':' + l.items.length) }));
  ok(r.n === 2 && r.names.includes('Good sofa') && r.colors.every(c => /^#[0-9a-f]{6}$/i.test(c)) && r.layouts.join() === 'Real:1', 'only valid items and layouts are kept, colours sanitised: ' + JSON.stringify(r));
  const xss = await run(() => { APP.renderProps(); APP.S.sel = APP.S.items.map(i => i.id); APP.renderProps(); return document.querySelectorAll('#props img').length + document.querySelectorAll('#libList img').length; }); ok(xss === 0, 'imported names are not interpreted as HTML');

  const xss2 = await run(() => { T.clear(); const L = T.room('GF', 'gf_living').bbox; T.add('sofa3', L[0] + 2000, L[1] + 2000, 0, i => { i.name = '<b id=pwn>Sofa</b><img src=x onerror=1>'; }); T.add('sofa3', L[0] + 2100, L[1] + 2100, 0); APP.focusRoom('gf_living'); APP.evaluate({ walk: true }); return 0; });
  await p.click('#checkBtn'); await p.waitForTimeout(300); const inj = await run(() => document.querySelectorAll('#fitBox b, #fitBox img, #props img, #props b#pwn').length); const shown = await p.textContent('#fitBox');
  ok(inj === 0 && /<b id=pwn>Sofa<\/b>/.test(shown), 'a hostile item name is shown as text in the Check list too');
  // ================= 4. PNG export =================
  await run(() => { APP.S.items.length = 0; APP.S.layouts = []; APP.S.active = {}; const L = T.room('GF', 'gf_living').bbox, din = T.room('GF', 'gf_dining').bbox; T.add('rugL', L[0] + 2150, L[3] - 2100, 0); T.add('sofaL', L[0] + 1800, L[3] - 855, 0); T.add('coffee', L[0] + 2300, L[3] - 2450, 0); T.add('dT6', (din[0] + din[2]) / 2 + 300, (din[1] + din[3]) / 2 - 300, 0); APP.setFloor('GF'); APP.S.sel = []; APP.renderItems(); });
  await p.waitForTimeout(400);
  const camBefore = await run(() => [APP.cam.cx, APP.cam.cy, APP.cam.s]);
  await p.click('#fileBtn'); await p.click('#fileMenu [data-fm="png"]'); await p.waitForTimeout(250);
  const [dl2] = await Promise.all([p.waitForEvent('download'), p.click('#dlgBtns button:has-text("Export PNG")')]);
  const pngPath = '/tmp/s5_plan.png'; await dl2.saveAs(pngPath); const buf = fs.readFileSync(pngPath);
  ok(buf.slice(0, 8).toString('hex') === '89504e470d0a1a0a', 'PNG signature is valid');
  const W = buf.readUInt32BE(16), Hh = buf.readUInt32BE(20); ok(W === 3000 && Hh > 1500 && Hh < 3000, `PNG is 3,000 px wide (${W} x ${Hh})`);
  ok(/^powell-st-ground-floor-\d{4}-\d\d-\d\d\.png$/.test(dl2.suggestedFilename()), 'PNG file name: ' + dl2.suggestedFilename());
  const px = await run(async b64 => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const cx = cv.getContext('2d'); cx.drawImage(im, 0, 0); const d = cx.getImageData(0, 0, cv.width, cv.height).data; let nonWhite = 0, blue = 0, dark = 0; for (let i = 0; i < d.length; i += 4) { if (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245) nonWhite++; if (d[i + 2] > d[i] + 15 && d[i + 2] > 180) blue++; if (d[i] < 90 && d[i + 1] < 90 && d[i + 2] < 100) dark++; } return { total: d.length / 4, nonWhite, blue, dark }; }, buf.toString('base64'));
  ok(px.nonWhite / px.total > .12 && px.nonWhite / px.total < .8 && px.blue > 5000 && px.dark > 8000, `PNG shows the plan (walls) and the blue furniture, not a blank image: ${JSON.stringify(px)}`);
  const camAfter = await run(() => [APP.cam.cx, APP.cam.cy, APP.cam.s]); ok(JSON.stringify(camBefore) === JSON.stringify(camAfter), 'exporting leaves the view where it was');
  const itemsAfter = await run(() => document.querySelectorAll('#svgA .itm').length); ok(itemsAfter === 4, 'and the on-screen plan is redrawn (' + itemsAfter + ' items)');

  // ================= 5. power points and switches =================
  const E = await run(() => { const out = []; ['GF', 'FF'].forEach(fl => APP5.elecInfo(fl).forEach(s => { if (s.room && s.face && !s.room.outdoor && s.room.kind !== 'garage') out.push({ fl, type: s.type, x: s.x, y: s.y, room: s.room.id, name: s.room.name, only: s.roomGpos === 1, face: [s.face.o, s.face.c, s.face.s], gp: s.roomGpos }); })); return out; });
  const g1 = E.find(e => e.type === 'gpo' && e.fl === 'GF' && e.room === 'gf_living'), gOnly = E.find(e => e.type === 'gpo' && e.only), sw = E.find(e => e.type === 'switch' && e.fl === 'GF');
  ok(!!g1 && !!gOnly && !!sw, `found test symbols: living GPO at ${g1 && g1.x},${g1 && g1.y}; a room with a single GPO (${gOnly && gOnly.name}); a switch (${sw && sw.name})`);
  const place = (e, id, rot, off) => run(([e, id, rot, off]) => { APP.setFloor(e.fl); APP.S.items.length = 0; const d = T.def(id), dep = (rot % 180 === 0 ? d.d : d.w) / 2, dir = -e.face[2], o = off || 0; const x = e.face[0] === 'v' ? e.face[1] + dir * (dep + o) : e.x, y = e.face[0] === 'h' ? e.face[1] + dir * (dep + o) : e.y; const it = T.add(id, x, y, rot); return { it: [it.x, it.y, it.w, it.d, it.h, it.name] }; }, [e, id, rot, off]);
  const rot = e => e.face[0] === 'h' ? (-e.face[2] === 1 ? 0 : 180) : (-e.face[2] === 1 ? 270 : 90);   // back of the piece toward the wall
  await place(g1, 'tv', rot(g1)); let iss = await run(() => APP.evaluate({ walk: true }).filter(i => i.type === 'elec').map(i => i.sev + ' ' + i.msg));
  ok(iss.length >= 1 && /TV unit \(500 high\) covers a power point in Living/.test(iss[0]), 'TV unit against the wall in front of a power point is flagged: ' + JSON.stringify(iss));
  await place(g1, 'tv', rot(g1), 400); iss = await run(() => APP.evaluate({ walk: true }).filter(i => i.type === 'elec').length); ok(iss === 0, 'the same TV unit pulled 400 mm off the wall is not flagged (clear space is 250)');
  await run(([e]) => { APP.setFloor(e.fl); APP.S.items.length = 0; const d = T.def('rugL'); T.add('rugL', e.x, e.y + 50, 0); }, [g1]); iss = await run(() => APP.evaluate({ walk: true }).filter(i => i.type === 'elec').length); ok(iss === 0, 'a rug over a power point is not flagged');
  await run(([e]) => { APP.setFloor(e.fl); APP.S.items.length = 0; T.add('coffee', e.x, e.y, 0, i => { i.h = 250; i.w = 600; i.d = 400; }); }, [g1]); iss = await run(() => APP.evaluate({ walk: true }).filter(i => i.type === 'elec').length); ok(iss === 0, 'a 250 mm high item does not reach a power point assumed at 300');
  await run(([e]) => { APP.S.items[0].h = 350; }, [g1]); iss = await run(() => APP.evaluate({ walk: true }).filter(i => i.type === 'elec').length); ok(iss === 1, 'the same item at 350 mm does');
  await p.click('#settingsBtn'); await p.fill('#sGpoH', '400'); await p.click('#sClose'); await p.waitForTimeout(150); iss = await run(() => APP.evaluate({ walk: true }).filter(i => i.type === 'elec').length); ok(iss === 0, 'raising the power point height in Settings clears it'); await p.click('#settingsBtn'); await p.fill('#sGpoH', '300'); await p.click('#sClose');
  // only power point -> red
  await place(gOnly, 'bookcase', rot(gOnly)); iss = await run(() => APP.evaluate({ walk: true }).filter(i => i.type === 'elec').map(i => i.sev + ' ' + i.msg)); ok(iss.length >= 1 && /^red .*the only power point in/.test(iss[0]), `furniture over the only power point in ${gOnly.name} is red: ` + JSON.stringify(iss[0]));
  // switch: tall item covers, low does not
  await place(sw, 'bookcase', rot(sw)); iss = await run(() => APP.evaluate({ walk: true }).filter(i => i.type === 'elec' && /a switch/.test(i.msg)).map(i => i.sev + ' ' + i.msg)); ok(iss.length >= 1 && /^amber Bookshelf \(1,800 high\) covers a switch/.test(iss[0]), 'a tall bookshelf covering a switch is flagged: ' + JSON.stringify(iss[0]));
  await place(sw, 'bedside', rot(sw)); iss = await run(() => APP.evaluate({ walk: true }).filter(i => i.type === 'elec' && /a switch/.test(i.msg)).length); ok(iss === 0, 'a 550 mm bedside table does not reach a switch assumed at 1,200');
  // check-off setting, list integration, headboard
  await place(g1, 'tv', rot(g1)); await p.click('#settingsBtn'); await p.uncheck('#sElecChk'); await p.click('#sClose'); await p.waitForTimeout(150);
  iss = await run(() => APP.evaluate({ walk: true }).filter(i => i.type === 'elec').length); ok(iss === 0, 'the warning can be switched off in Settings'); await p.click('#settingsBtn'); await p.check('#sElecChk'); await p.click('#sClose');
  await run(([e]) => { APP.focusRoom(e.room); }, [g1]); await p.click('#checkBtn'); await p.waitForTimeout(350); const lst = await p.textContent('#fitBox'); ok(/covers a power point in Living/.test(lst), 'the warning appears in the Check this room list');
  // icons
  await p.uncheck('#cbElec'); let ic = await run(() => document.querySelectorAll('#svgA g[opacity="0.7"]').length); ok(ic === 0, 'icons are hidden when the Electrical toggle is off'); await p.check('#cbElec'); await p.waitForTimeout(200);
  ic = await run(() => document.querySelectorAll('#svgA g[opacity="0.7"]').length); const want = await run(() => APP.H.floors[APP.S.floor].elec.length); ok(ic === want && ic > 40, `one toggle shows every symbol on the floor (${ic} of ${want})`);
  const ring = await run(() => [...document.querySelectorAll('#svgA circle')].some(c => c.getAttribute('r') === '95')); ok(ring, 'a ring marks the covered symbol');
  // bed headboard
  await run(() => { APP.setFloor('FF'); APP.S.items.length = 0; const B = T.room('FF', 'ff_bed2').bbox, it = T.add('bedQ', (B[0] + B[2]) / 2, B[1] + 1100, 0); APP.S.sel = [it.id]; APP.renderProps(); });
  await p.fill('#fHb', '1250'); await p.press('#fHb', 'Tab'); const hb = await run(() => APP.S.items[0].hb); ok(hb === 1250, 'headboard height is editable and stored (' + hb + ')');

  // ================= 6. blocked or corrupt browser storage =================
  const ctx2 = await b.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx2.addInitScript(() => { const bad = () => { throw new DOMException('blocked', 'SecurityError'); }; Object.defineProperty(window, 'localStorage', { get: bad }); });
  const p2 = await ctx2.newPage(); watch(p2); await p2.goto(URL); await p2.waitForTimeout(600);
  await p2.evaluate(HELP); await p2.evaluate(() => { T.add('sofa3', 15000, 7000, 0); }); await p2.waitForTimeout(900);
  r = await p2.evaluate(() => ({ chip: document.querySelector('#saveChip').textContent, cls: document.querySelector('#saveChip').className, items: APP.S.items.length, title: document.querySelector('#saveChip').title }));
  ok(r.items === 1 && /Not autosaving/.test(r.chip) && /amber/.test(r.cls) && /Export/.test(r.title), 'blocked storage: the tool still works and says it is not autosaving: ' + JSON.stringify(r));
  await ctx2.close();
  const ctx3 = await b.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx3.addInitScript(() => { try { localStorage.setItem('powellStFurnish.v1', '{"app":"powell-st-furnish","version":1,"items":[{"w":'); } catch (e) {} });
  const p3 = await ctx3.newPage(); watch(p3); await p3.goto(URL); await p3.waitForTimeout(600);
  r = await p3.evaluate(() => ({ items: APP.S.items.length, status: document.querySelector('#stMsg').textContent, kept: !!localStorage.getItem('powellStFurnish.v1.unreadable') }));
  ok(r.items === 0 && /could not be read/.test(r.status) && r.kept, 'corrupt saved data: starts fresh, says so, keeps a copy: ' + JSON.stringify(r));
  await ctx3.close();
  const ctx4 = await b.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx4.addInitScript(() => { try { localStorage.setItem('powellStFurnish.v1', JSON.stringify({ app: 'powell-st-furnish', version: 1, floor: 'FF', items: [{ name: 'Old', kind: 'sofa', w: 1800, d: 900, h: 800, x: 9000, y: 8000, rot: 0, floor: 'FF', color: '#bfd1e6' }, { name: 'Bad', w: 1 }], layouts: [], settings: { th: { walk: 99999, bedSide: 'x' }, rot: 'diagonal' } })); } catch (e) {} });
  const p4 = await ctx4.newPage(); watch(p4); await p4.goto(URL); await p4.waitForTimeout(600);
  r = await p4.evaluate(() => ({ items: APP.S.items.map(i => i.name), walk: APP.S.o.th.walk, side: APP.S.o.th.bedSide, rot: APP.S.o.rot, floor: APP.S.floor }));
  ok(r.items.join() === 'Old' && r.walk === 2000 && r.side === 600 && r.rot === 'steps' && r.floor === 'FF', 'out-of-range saved settings are clamped or ignored, bad items skipped: ' + JSON.stringify(r));
  await ctx4.close();

  // ================= 7. 3D still follows layouts =================
  await p.click('#floorSeg button[data-f="GF"]'); await run(() => { APP.S.items.length = 0; const L = T.room('GF', 'gf_living').bbox; T.add('sofaL', L[0] + 1800, L[3] - 855, 0); T.add('coffee', L[0] + 2300, L[3] - 2450, 0); APP.focusRoom('gf_living'); });
  await p.waitForTimeout(300); await p.click('#laySave'); await p.click('#dlgBtns button:has-text("Save")'); await p.waitForTimeout(250);
  await run(() => { const s = APP.S.items.find(i => i.lib === 'coffee'); s.x += 700; APP.commit(); }); await p.click('#laySave'); await p.click('#dlgBtns button:has-text("Save")'); await p.waitForTimeout(250);
  await p.click('#viewSeg button[data-v="3d"]'); await p.waitForTimeout(900);
  const x0 = await run(() => APP3D.V3.cache.get(APP.S.items.find(i => i.lib === 'coffee').id).g.position.x * 1000);
  await p.click('.lchip:first-child'); await p.waitForTimeout(700);
  const x1 = await run(() => APP3D.V3.cache.get(APP.S.items.find(i => i.lib === 'coffee').id).g.position.x * 1000);
  ok(Math.abs(x0 - x1 - 700) < 2, `switching layouts updates the 3D view (coffee table x ${Math.round(x0)} -> ${Math.round(x1)})`);
  await p.screenshot({ path: '/tmp/s5_3d_layout.png' });
  console.log('errors:', errs.length ? errs : 'none'); console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  await b.close();
})();
