/* Garden AI — visual garden (v1).
 * Draws one existing soil bed to scale on a 12-inch grid and lets you tap a
 * cell to plant a seed-kit variety. A placement is written as a normal plant
 * record (plotBed / plotCell / plotKey), so Garden, Water and Soil all see it
 * without a second data store.
 * Spacing and neighbour checks reuse the kit's own numbers and are planning
 * hints, not guarantees: the plan cannot see shade, slope or a fence. */
(function () {
'use strict';
if (window.__gv7) return;
window.__gv7 = true;

var SOIL_KEY = 'garden-ai-soil-v1', CELL = 12, pick = 0, currentBed = null, fixPicks = {}, moving = null;

function S() { return (window.S && typeof window.S === 'object') ? window.S : null; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
  return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function toast(x) { try { if (typeof window.toast === 'function') window.toast(x); } catch (e) {} }
function saveH() { try { if (typeof window.save === 'function') window.save(); } catch (e) {} }
function rer() { try { if (typeof window.render === 'function') window.render(); } catch (e) {} }
function modal(h) { try { if (typeof window.openSheet === 'function') window.openSheet(h); } catch (e) {} }
function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function kit() { return window.GV6 || null; }

function beds() {
  try {
    var x = JSON.parse(localStorage.getItem(SOIL_KEY) || 'null');
    var list = (x && Array.isArray(x.beds)) ? x.beds : [];
    return list.filter(function (b) { return b && b.name && +b.l > 0 && +b.w > 0; });
  } catch (e) { return []; }
}
/* One cell is 12 in. Width runs across the screen, length runs down it. */
function dims(b) {
  return { cols: Math.max(1, Math.round((+b.w * 12) / CELL)), rows: Math.max(1, Math.round((+b.l * 12) / CELL)) };
}
/* Beds are matched by their stable id. Older placements only carry the bed
 * name, so they still resolve until claim() stamps them with the id. */
function placed(bed) {
  var s = S();
  if (!s || !Array.isArray(s.plants)) return [];
  return s.plants.filter(function (p) {
    if (!p || !Array.isArray(p.plotCell) || p.plotCell.length !== 2 ||
      !isFinite(p.plotCell[0]) || !isFinite(p.plotCell[1])) return false;
    if (bed.id && p.plotBedId === bed.id) return true;
    return p.plotBed === bed.name;
  });
}
/* One-time upgrade for placements made before beds had ids. */
function claim(bed) {
  var s = S();
  if (!s || !bed.id) return;
  var changed = 0;
  (s.plants || []).forEach(function (p) {
    if (p && p.plotBed === bed.name && p.plotBedId !== bed.id) { p.plotBedId = bed.id; changed++; }
  });
  if (changed) saveH();
}
function varietyOf(p) {
  var k = kit();
  if (!k) return null;
  if (p.plotKey) {
    var byKey = k.flat.filter(function (x) { return x.k === p.plotKey; })[0];
    if (byKey) return byKey;
  }
  var n = String(p.name || '').toLowerCase();
  return k.flat.filter(function (x) { return String(x.n).toLowerCase() === n; })[0] || null;
}
function spOf(p) {
  var v = varietyOf(p);
  if (v && +v.sp > 0) return +v.sp;
  return +p.plotSpacing > 0 ? +p.plotSpacing : CELL;
}

/* One pair: too close for the wider in-row spacing, or on the kit's
 * keep-apart list and within three feet. Null when the pair is fine. */
function pairIssue(a, b) {
  var dx = (a.plotCell[0] - b.plotCell[0]) * CELL;
  var dy = (a.plotCell[1] - b.plotCell[1]) * CELL;
  var dist = Math.round(Math.sqrt(dx * dx + dy * dy));
  var need = Math.max(spOf(a), spOf(b));
  if (dist < need) return { kind: 'space', dist: dist, need: need,
    text: 'Too tight: ' + a.name + ' and ' + b.name + ' are ' + dist + '" apart; the wider one needs ' + need + '".' };
  var k = kit(), va = varietyOf(a), vb = varietyOf(b);
  if (k && va && vb) {
    var A = k.comp(va), B = k.comp(vb);
    var apart = (A && A.avoid.indexOf(vb.c) >= 0) || (B && B.avoid.indexOf(va.c) >= 0);
    if (apart && dist < 36) return { kind: 'keep', dist: dist, need: 36,
      text: 'Keep apart: ' + a.name + ' and ' + b.name + ' (' + dist + '" apart).' };
  }
  return null;
}

/* Every pair in the bed that breaks spacing or a keep-apart note. */
function conflicts(bed) {
  var items = placed(bed), out = [];
  for (var i = 0; i < items.length; i++) {
    for (var j = i + 1; j < items.length; j++) {
      var issue = pairIssue(items[i], items[j]);
      if (issue) out.push({ kind: issue.kind, a: items[i], b: items[j], text: issue.text });
    }
  }
  return out;
}

/* Between-row spacing from the kit, falling back to the in-row number. */
function rowGap(v) {
  var k = kit();
  if (k && v && typeof k.rowOf === 'function') {
    var r = k.rowOf(v);
    if (+r > 0) return +r;
  }
  return v && +v.sp > 0 ? +v.sp : CELL;
}
function stepCells(inches) { return Math.max(1, Math.ceil(inches / CELL)); }

function svg(bed) {
  var d = dims(bed), W = d.cols * CELL, H = d.rows * CELL, items = placed(bed), conf = conflicts(bed);
  var flag = {};
  conf.forEach(function (c) { [c.a.id, c.b.id].forEach(function (id) { if (flag[id] !== 'space') flag[id] = c.kind; }); });
  var out = '<svg id="gvp-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Plot of ' + esc(bed.name) + '">';
  out += '<rect class="gvp-soil" x="0" y="0" width="' + W + '" height="' + H + '"/>';
  for (var c = 1; c < d.cols; c++) out += '<line class="gvp-grid" x1="' + (c * CELL) + '" y1="0" x2="' + (c * CELL) + '" y2="' + H + '"/>';
  for (var r = 1; r < d.rows; r++) out += '<line class="gvp-grid" x1="0" y1="' + (r * CELL) + '" x2="' + W + '" y2="' + (r * CELL) + '"/>';
  items.forEach(function (p) {
    var cx = (p.plotCell[0] + 0.5) * CELL, cy = (p.plotCell[1] + 0.5) * CELL;
    var rad = Math.max(5.5, spOf(p) / 2);
    var cls = flag[p.id] === 'keep' ? 'gvp-keep' : flag[p.id] === 'space' ? 'gvp-space' : 'gvp-ok';
    out += '<rect class="gvp-cell" x="' + (p.plotCell[0] * CELL + 0.6) + '" y="' + (p.plotCell[1] * CELL + 0.6) +
      '" width="' + (CELL - 1.2) + '" height="' + (CELL - 1.2) + '" rx="1.4"/>';
    out += '<circle class="gvp-plant ' + cls + '" cx="' + cx + '" cy="' + cy + '" r="' + rad +
      '"><title>' + esc(p.name) + ' · needs ' + spOf(p) + ' in</title></circle>';
    out += '<text class="gvp-emoji" x="' + cx + '" y="' + cy + '">' + esc(p.emoji || '🌱') + '</text>';
  });
  return out + '</svg>';
}

function summary(bed) {
  var conf = conflicts(bed);
  if (!conf.length) return '<span class="gvp-chip ok">No conflicts</span>';
  var tight = conf.filter(function (c) { return c.kind === 'space'; }).length;
  var keep = conf.length - tight;
  var parts = [];
  if (tight) parts.push(tight + ' spacing');
  if (keep) parts.push(keep + ' keep-apart');
  return '<span class="gvp-chip bad">' + conf.length + ' conflict' + (conf.length === 1 ? '' : 's') + '</span><span class="small">' + parts.join(' · ') + '</span>';
}

function report(bed) {
  var d = dims(bed), items = placed(bed), conf = conflicts(bed), free = d.cols * d.rows - items.length;
  var h = '<p class="small"><b>' + items.length + '</b> planted · <b>' + free + '</b> of ' + (d.cols * d.rows) + ' cells free</p>';
  if (!conf.length) return h + '<p class="small gvp-okline">No spacing or neighbour conflicts in this bed.</p>';
  h += '<p class="small"><b>' + conf.length + '</b> conflict' + (conf.length === 1 ? '' : 's') + ' to look at:</p><ul class="gvp-conflicts">';
  conf.forEach(function (c) { h += '<li class="' + c.kind + '">' + esc(c.text) + '</li>'; });
  return h + '</ul>';
}

function refresh(bed) {
  var c = document.getElementById('gvp-canvas');
  if (c) c.innerHTML = svg(bed);
  var rep = document.getElementById('gvp-report');
  if (rep) rep.innerHTML = report(bed);
  var sum = document.getElementById('gvp-summary');
  if (sum) sum.innerHTML = summary(bed);
  updateFill(bed);
}

function options() {
  var k = kit();
  if (!k) return '';
  return k.groups.map(function (g) {
    return '<optgroup label="' + esc(g.name) + '">' + g.crops.map(function (x) {
      return '<option value="' + k.flat.indexOf(x) + '">' + esc(x.n) + ' · ' + x.sp + '" in-row</option>';
    }).join('') + '</optgroup>';
  }).join('');
}

/* One normal plant record, so Garden, Water and Soil all read the placement. */
function recordFor(bed, v, c, r, n) {
  var pl = kit().plan(v);
  return {
    id: 'plot-' + Date.now().toString(36) + '-' + c + '-' + r + (n != null ? '-' + n : ''),
    name: v.n, emoji: v.e, depth: v.d, interval: +v.w >= 1.5 ? 3 : 2,
    sun: v.sun, stage: 'Planned', moisture: 55,
    plantedDate: iso(pl.out), harvestDate: iso(pl.h0),
    plotBedId: bed.id, plotBed: bed.name, plotCell: [c, r], plotKey: v.k, plotSpacing: +v.sp,
    notes: 'Plotted in ' + bed.name + ' at ' + v.sp + '" in-row spacing' + (n != null ? ' by row fill' : '') +
      '. Germination ~' + v.g + ' days, harvest ~' + v.dtm[0] + '–' + v.dtm[1] + ' days. ' + v.harv
  };
}

function place(bed, v, c, r) {
  var s = S();
  if (!s) return;
  s.plants.push(recordFor(bed, v, c, r));
  saveH(); rer(); refresh(bed);
  toast(v.n + ' placed in ' + bed.name);
}

/* Row fill: the variety every in-row gap across, every between-row gap down,
 * starting at the top-left cell. Occupied cells, and cells that would break a
 * spacing or keep-apart rule, are left empty instead of planting a conflict. */
function fillPlan(bed, v) {
  var d = dims(bed), cs = stepCells(+v.sp || CELL), rs = stepCells(rowGap(v));
  var existing = placed(bed), take = [], skip = 0, rows = 0;
  for (var r = 0; r < d.rows; r += rs) {
    var any = false;
    for (var c = 0; c < d.cols; c += cs) {
      if (existing.some(function (p) { return p.plotCell[0] === c && p.plotCell[1] === r; })) { skip++; continue; }
      var cand = { name: v.n, plotKey: v.k, plotCell: [c, r], plotSpacing: +v.sp };
      if (existing.concat(take).some(function (p) { return !!pairIssue(cand, p); })) { skip++; continue; }
      take.push(cand); any = true;
    }
    if (any) rows++;
  }
  return { cells: take, cs: cs, rs: rs, skip: skip, rows: rows };
}

function updateFill(bed) {
  var line = document.getElementById('gvp-fill-line'), btn = document.getElementById('gvp-fill-btn'), k = kit();
  if (!line || !btn || !k || !bed) return;
  var v = k.flat[pick];
  if (!v) return;
  var fp = fillPlan(bed, v), n = fp.cells.length;
  line.innerHTML = '<b>' + esc(v.n) + '</b>: ' + v.sp + '" in-row, ' + rowGap(v) + '" between rows. On the 12" grid that is every ' +
    (fp.cs * CELL) + '" across and every ' + (fp.rs * CELL) + '" down \u2192 <b>' + n + '</b> plant' + (n === 1 ? '' : 's') +
    ' in ' + fp.rows + ' row' + (fp.rows === 1 ? '' : 's') +
    (fp.skip ? ', ' + fp.skip + ' cell' + (fp.skip === 1 ? '' : 's') + ' left clear' : '') + '.';
  btn.textContent = n ? 'Auto-fill ' + n + ' cell' + (n === 1 ? '' : 's') : 'No room left at this spacing';
  btn.disabled = !n;
}

function fill(bed) {
  var k = kit(), s = S();
  if (!k || !s) return;
  var v = k.flat[pick];
  if (!v) return;
  var fp = fillPlan(bed, v);
  if (!fp.cells.length) { toast('No free cells for ' + v.n + ' at this spacing'); return; }
  fp.cells.forEach(function (x, i) { s.plants.push(recordFor(bed, v, x.plotCell[0], x.plotCell[1], i)); });
  saveH(); rer(); refresh(bed);
  toast('Placed ' + fp.cells.length + ' ' + v.n + (fp.cells.length === 1 ? '' : 's') + ' in ' +
    fp.rows + ' row' + (fp.rows === 1 ? '' : 's'));
}

/* Tapping a planted cell opens its actions inline, so a plan can become a crop
 * without leaving the bed. */
function selectCell(p, bed) {
  var box = document.getElementById('gvp-sel');
  if (!box) return;
  var here = Array.isArray(p.plotCell) ? 'cell ' + (p.plotCell[0] + 1) + ',' + (p.plotCell[1] + 1) + ' · ' : '';
  var growing = /^growing$/i.test(String(p.stage || '').trim());
  box.innerHTML = '<div class="gvp-selcard"><div><b>' + esc(p.name) + '</b> <span class="small">' + here +
    esc(p.stage || 'Stage not set') + ' · needs ' + spOf(p) + '"</span></div><div class="gvp-actions">' +
    (growing ? '' : '<button class="gxbtn primary" onclick="gv7Planted(\'' + esc(p.id) + '\')">Mark planted</button>') +
    '<button class="gxbtn" onclick="gv7Move(\'' + esc(p.id) + '\')">Move</button>' +
    '<button class="gxbtn danger" onclick="gv7Remove(\'' + esc(p.id) + '\')">Remove</button>' +
    '<button class="gxbtn" onclick="gv7ClearSel()">Close</button></div></div>';
}
function clearSel() { var box = document.getElementById('gvp-sel'); if (box) box.innerHTML = ''; }
function plantById(id) {
  var s = S();
  if (!s) return null;
  return (s.plants || []).filter(function (x) { return x && x.id === id; })[0] || null;
}
/* Move mode: pick the plant, then tap a free cell. Only plotCell changes, so
 * the record, its spacing and every conflict check stay the same. */
function startMove(id) {
  var p = plantById(id), bed = currentBed;
  if (!p || !bed) return;
  moving = id;
  var canvas = document.getElementById('gvp-canvas');
  if (canvas) canvas.classList.add('gvp-moving');
  var box = document.getElementById('gvp-sel');
  if (!box) return;
  box.innerHTML = '<div class="gvp-selcard moving"><div><b>Moving ' + esc(p.name) + '</b> <span class="small">tap a free cell in ' +
    esc(bed.name) + ', or cancel to leave it where it is.</span></div>' +
    '<div class="gvp-actions"><button class="gxbtn" onclick="gv7CancelMove()">Cancel move</button></div></div>';
}
function cancelMove() {
  moving = null;
  var canvas = document.getElementById('gvp-canvas');
  if (canvas) canvas.classList.remove('gvp-moving');
  clearSel();
}
function dropHere(c, r, bed) {
  var p = plantById(moving);
  if (!p) { cancelMove(); return; }
  if (p.plotCell[0] === c && p.plotCell[1] === r) { cancelMove(); return; }
  var taken = placed(bed).some(function (x) { return x.id !== p.id && x.plotCell[0] === c && x.plotCell[1] === r; });
  if (taken) { toast('That cell is already planted'); return; }
  p.plotCell = [c, r];
  moving = null;
  var canvas = document.getElementById('gvp-canvas');
  if (canvas) canvas.classList.remove('gvp-moving');
  clearSel();
  saveH(); rer(); refresh(bed);
  toast(p.name + ' moved to cell ' + (c + 1) + ',' + (r + 1));
}
function markPlanted(id) {
  var s = S();
  if (!s || !currentBed) return;
  if (moving) cancelMove();
  var p = (s.plants || []).filter(function (x) { return x && x.id === id; })[0];
  if (!p) return;
  p.stage = 'Growing';
  saveH(); rer(); refresh(currentBed); clearSel();
  toast(p.name + ' marked as planted');
}
function removeCell(id) {
  if (!currentBed) return;
  if (moving) cancelMove();
  var s = S(), p = s && (s.plants || []).filter(function (x) { return x && x.id === id; })[0];
  if (!p) return;
  if (confirm('Remove ' + p.name + ' from ' + currentBed.name + '?')) { removeP(id, currentBed); clearSel(); }
}

function removeP(id, bed) {
  var s = S();
  if (!s) return;
  s.plants = s.plants.filter(function (p) { return p.id !== id; });
  saveH(); rer(); refresh(bed);
  toast('Removed from ' + bed.name);
}

function tap(e, bed) {
  var el = document.getElementById('gvp-svg');
  if (!el) return;
  var rect = el.getBoundingClientRect(), d = dims(bed);
  if (!rect.width || !rect.height) return;
  var c = Math.floor(((e.clientX - rect.left) / rect.width) * d.cols);
  var r = Math.floor(((e.clientY - rect.top) / rect.height) * d.rows);
  if (c < 0 || r < 0 || c >= d.cols || r >= d.rows) return;
  if (moving) { dropHere(c, r, bed); return; }
  var hit = placed(bed).filter(function (p) { return p.plotCell[0] === c && p.plotCell[1] === r; })[0];
  if (hit) { selectCell(hit, bed); return; }
  var k = kit();
  if (!k) return;
  var v = k.flat[pick];
  if (v) place(bed, v, c, r);
}

function openPlot(bed) {
  claim(bed);
  moving = null;
  var d = dims(bed);
  var h = '<h3>Plot · ' + esc(bed.name) + '</h3>';
  h += '<p class="small">' + d.cols + ' × ' + d.rows + ' cells at 12 in · ' + (+bed.w).toFixed(1) + ' × ' + (+bed.l).toFixed(1) +
    ' ft. Pick a variety, then tap a free cell, or auto-fill the bed in rows. Tap a planted cell to mark it planted, move it to another cell or remove it.</p>';
  h += '<div class="field"><label for="gvp-variety">Variety to plant</label><select id="gvp-variety">' + options() + '</select></div>';
  h += '<div class="gvp-fill"><b>Fill the bed in rows</b><p class="small" id="gvp-fill-line"></p>' +
    '<button class="gxbtn" id="gvp-fill-btn" onclick="gv7Fill()">Auto-fill</button></div>';
  h += '<div class="gvp-summary" id="gvp-summary">' + summary(bed) + '</div>';
  h += '<div class="gvp-canvas" id="gvp-canvas">' + svg(bed) + '</div>';
  h += '<div id="gvp-sel"></div>';
  h += '<p class="small gvp-legend"><span class="gvp-dot ok"></span> placed <span class="gvp-dot space"></span> too close <span class="gvp-dot keep"></span> keep apart. Rings show each plant\'s in-row footprint; spacing and neighbour notes are planning hints, not guarantees.</p>';
  h += '<div id="gvp-report">' + report(bed) + '</div>';
  h += '<div class="gvp-actions"><button class="gxbtn" onclick="gv7Beds()">Change bed</button><button class="gxbtn" onclick="closeSheet()">Close</button></div>';
  modal(h);
  currentBed = bed;
  updateFill(bed);
  var sel = document.getElementById('gvp-variety');
  if (sel) {
    if (pick >= 0 && pick < sel.options.length) sel.value = String(pick);
    sel.onchange = function () { pick = +this.value; updateFill(bed); };
  }
  var canvas = document.getElementById('gvp-canvas');
  if (canvas) canvas.addEventListener('click', function (e) { tap(e, bed); });
}

function bedList() {
  var bs = beds(), h = '<h3>Plan a bed</h3>';
  if (!bs.length) {
    h += '<p class="small">No garden bed has a length and width yet. Add one in the soil workspace, then come back to plan it.</p>' +
      '<div class="actions"><button class="gxbtn primary" onclick="gsBedForm()">Add a garden bed</button>' +
      '<button class="gxbtn" onclick="closeSheet()">Close</button></div>';
    return modal(h);
  }
  h += '<p class="small">Beds come from your soil workspace, so the plan and the soil record share one size. Choose one to plant.</p>';
  bs.forEach(function (b, i) {
    var d = dims(b);
    h += '<div class="tableline"><span><b>' + esc(b.name) + '</b><br><small>' + esc(b.kind || 'Bed') + ' · ' +
      (+b.w).toFixed(1) + ' × ' + (+b.l).toFixed(1) + ' ft · ' + (d.cols * d.rows) + ' cells</small></span>' +
      '<button class="gxbtn" onclick="gv7Bed(' + i + ')">Open</button></div>';
  });
  h += '<div class="actions"><button class="gxbtn" onclick="gsBedForm()">+ Add bed</button>' +
    '<button class="gxbtn" onclick="closeSheet()">Close</button></div>';
  modal(h);
}

/* One-time prompt for crops saved as Planned before Planned meant "not planted". */
function legacyPlans() {
  var s = S();
  if (!s || !Array.isArray(s.plants)) return [];
  return s.plants.filter(function (p) {
    return p && /^planned$/i.test(String(p.stage || '').trim()) &&
      !Array.isArray(p.plotCell) && !p.plotKey && !p.plotBedId;
  });
}
function fixDone() {
  var s = S();
  return !!(s && s.settings && s.settings.plannedFix);
}
function dateLabel(d) {
  try {
    if (typeof window.gardenDateLabel === 'function') return window.gardenDateLabel(d);
  } catch (e) {}
  return String(d || '');
}
function fixCard() {
  if (fixDone()) return '';
  var list = legacyPlans();
  if (!list.length) return '';
  var live = {};
  list.forEach(function (p) { live[p.id] = 1; });
  Object.keys(fixPicks).forEach(function (id) { if (!live[id]) delete fixPicks[id]; });
  var rows = list.map(function (p) {
    return '<label class="gv7-row"><input type="checkbox" class="gv7-pick" value="' + esc(p.id) + '"' +
      (fixPicks[p.id] ? ' checked' : '') + ' onchange="gv7PickCount(this)">' +
      '<span><b>' + esc(p.emoji || '🌱') + ' ' + esc(p.name) + '</b><br><small>' +
      (p.plantedDate ? 'planting date saved: ' + esc(dateLabel(p.plantedDate)) : 'no planting date saved') +
      '</small></span></label>';
  }).join('');
  return '<div class="card" id="gv7-fix"><div class="label">Crops saved as planned</div>' +
    '<p class="small">These crops were saved with stage Planned before Planned meant \u201cnot planted\u201d. Planned crops are not watered or counted, so tick the ones that are already in the ground.</p>' +
    '<div class="gv7-picks">' + rows + '</div>' +
    '<div class="actions"><button class="gxbtn primary" id="gv7-apply" onclick="gv7ApplyPicks()" disabled>Mark checked as growing</button>' +
    '<button class="gxbtn" onclick="gv7KeepPlanned()">Leave them all as planned</button></div>' +
    '<p class="small">Unticked crops stay as plans. Any crop\u2019s stage can still be changed later from Garden \u2192 the crop \u2192 Edit.</p></div>';
}

function entryCard() {
  var bs = beds();
  return '<div class="card" id="gv7-entry"><div class="label">Visual garden</div>' +
    '<p class="small">Plan one of your soil beds to scale: tap a 12-inch cell to plant a variety, or auto-fill the bed in rows at the kit\'s spacing, and see spacing and neighbour conflicts before you plant.</p>' +
    '<div class="actions"><button class="gxbtn primary" onclick="gv7Beds()">Plan a bed</button>' +
    (bs.length ? '<span class="small" style="align-self:center">' + bs.length + ' bed' + (bs.length === 1 ? '' : 's') + ' with a size</span>' : '') +
    '</div></div>';
}
function inject() {
  try {
    var g = document.getElementById('garden');
    if (!g) return;
    var old = document.getElementById('gv7-entry');
    if (old) old.remove();
    var oldFix = document.getElementById('gv7-fix');
    if (oldFix) oldFix.remove();
    var hero = g.querySelector('.hero');
    if (hero) hero.insertAdjacentHTML('afterend', entryCard());
    var entry = document.getElementById('gv7-entry'), fix = fixCard();
    if (entry && fix) entry.insertAdjacentHTML('afterend', fix);
    pickCount();
  } catch (e) {}
}
function css() {
  if (document.getElementById('gv7-css')) return;
  var s = document.createElement('style');
  s.id = 'gv7-css';
  s.textContent =
    '.gvp-canvas{margin:12px 0 6px;border:1px solid var(--line2);border-radius:14px;overflow:hidden;background:var(--panel-sunk)}' +
    '.gvp-canvas svg{display:block;width:100%;height:auto;touch-action:manipulation}' +
    '.gvp-soil{fill:#241d15;stroke:rgba(143,174,122,.35);stroke-width:.25}' +
    '.gvp-grid{stroke:rgba(143,174,122,.18);stroke-width:.12}' +
    '.gvp-cell{fill:rgba(255,255,255,.05);stroke:rgba(143,174,122,.3);stroke-width:.12}' +
    '.gvp-plant{stroke-width:.22;stroke-dasharray:.6 .45}' +
    '.gvp-ok{fill:rgba(143,174,122,.07);stroke:rgba(143,174,122,.75)}' +
    '.gvp-space{fill:rgba(214,92,92,.1);stroke:#d65c5c}' +
    '.gvp-keep{fill:rgba(227,185,104,.1);stroke:#e3b968}' +
    '.gvp-emoji{font-size:2.6px;text-anchor:middle;dominant-baseline:central;pointer-events:none}' +
    '.gvp-actions{display:flex;flex-wrap:wrap;gap:9px;margin:14px 0 2px}' +
    '#gvp-sel{position:sticky;bottom:10px;z-index:6;margin:10px 0 0}' +
    '#gvp-sel:empty{display:none}' +
    '.gvp-selcard{padding:10px 12px;border:1px solid var(--line2);border-radius:12px;background:var(--panel-sunk);box-shadow:0 8px 22px rgba(0,0,0,.5)}' +
    '.gvp-selcard .gxbtn{min-height:40px}' +
    '.gvp-selcard.moving{border-color:rgba(227,185,104,.85);background:#2b2419}' +
    '.gvp-canvas.gvp-moving{outline:2px dashed rgba(227,185,104,.8);outline-offset:2px}' +
    '.gv7-picks{margin:10px 0 0;border-top:1px solid var(--line)}' +
    '.gv7-row{display:flex;align-items:flex-start;gap:10px;padding:10px 0;border-bottom:1px solid var(--line);font-size:13px;line-height:1.45;cursor:pointer}' +
    '.gv7-row input{width:20px;height:20px;margin:1px 0 0;flex:0 0 auto;accent-color:var(--green2)}' +
    '.gv7-row span{min-width:0}' +
    '.gvp-selcard .gvp-actions{margin:8px 0 0}' +
    '.gvp-summary{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:10px 0 0}' +
    '.gvp-fill{margin:12px 0 0;padding:11px 12px 12px;border:1px solid var(--line2);border-radius:12px;background:var(--panel-sunk)}' +
    '.gvp-fill>b{font-size:13px}' +
    '.gvp-fill p{margin:6px 0 10px}' +
    '.gvp-fill .gxbtn[disabled]{opacity:.55}' +
    '.gvp-chip{display:inline-block;padding:4px 9px;border-radius:99px;font-size:11px;font-weight:700;letter-spacing:.2px}' +
    '.gvp-chip.ok{background:rgba(143,174,122,.15);color:var(--green2);border:1px solid rgba(143,174,122,.45)}' +
    '.gvp-chip.bad{background:rgba(214,92,92,.14);color:var(--red-soft);border:1px solid rgba(214,92,92,.5)}' +
    '.gvp-legend{display:flex;flex-wrap:wrap;align-items:center;gap:6px}' +
    '.gvp-dot{display:inline-block;width:10px;height:10px;border-radius:50%;border:1px solid}' +
    '.gvp-dot.ok{background:rgba(143,174,122,.25);border-color:rgba(143,174,122,.8)}' +
    '.gvp-dot.space{background:rgba(214,92,92,.3);border-color:#d65c5c}' +
    '.gvp-dot.keep{background:rgba(227,185,104,.3);border-color:#e3b968}' +
    '.gvp-conflicts{margin:8px 0 0;padding-left:18px}' +
    '.gvp-conflicts li{margin:4px 0;font-size:12px;line-height:1.5}' +
    '.gvp-conflicts li.space{color:var(--red-soft)}' +
    '.gvp-conflicts li.keep{color:var(--gold)}' +
    '.gvp-okline{color:var(--green2)}';
  document.head.appendChild(s);
}

window.gv7Beds = bedList;
window.gv7Bed = function (i) { var bs = beds(); if (bs[i]) openPlot(bs[i]); };
window.gv7Plot = openPlot;
window.gv7Fill = function () { if (currentBed) fill(currentBed); };
window.gv7Planted = markPlanted;
window.gv7Move = startMove;
window.gv7CancelMove = cancelMove;
/* Ticks live in module state so a Garden re-render keeps them, because the
 * card is re-injected from scratch on every render. */
function pickCount(el) {
  if (el && el.value != null) {
    if (el.checked) fixPicks[el.value] = 1;
    else delete fixPicks[el.value];
  }
  var btn = document.getElementById('gv7-apply');
  if (!btn) return;
  var n = document.querySelectorAll('#gv7-fix .gv7-pick:checked').length;
  btn.disabled = !n;
  btn.textContent = n ? 'Mark ' + n + ' as growing' : 'Mark checked as growing';
}
window.gv7PickCount = pickCount;
window.gv7ApplyPicks = function () {
  var s = S();
  if (!s) return;
  s.settings = s.settings || {};
  if (s.settings.plannedFix) return;
  var ids = {};
  document.querySelectorAll('#gv7-fix .gv7-pick:checked').forEach(function (c) { ids[c.value] = 1; });
  var moved = 0, left = 0;
  legacyPlans().forEach(function (p) {
    if (ids[p.id]) { p.stage = 'Growing'; moved++; } else left++;
  });
  if (!moved) return;
  s.settings.plannedFix = 'picked';
  fixPicks = {};
  saveH(); rer();
  toast(moved + ' crop' + (moved === 1 ? '' : 's') + ' marked as growing' + (left ? ' · ' + left + ' left as planned' : ''));
};
window.gv7KeepPlanned = function () {
  var s = S();
  if (!s) return;
  s.settings = s.settings || {};
  s.settings.plannedFix = 'kept';
  fixPicks = {};
  saveH(); rer();
  toast('Left as planned');
};
window.gv7Remove = removeCell;
window.gv7ClearSel = clearSel;
/* Called by the soil workspace when a bed is renamed: keep placements attached. */
window.gv7RenameBed = function (id, oldName, newName) {
  var s = S();
  if (!s) return;
  var changed = 0;
  (s.plants || []).forEach(function (p) {
    if (!p) return;
    var match = p.plotBedId ? (id && p.plotBedId === id) : (p.plotBed === oldName);
    if (!match) return;
    p.plotBed = newName;
    if (!p.plotBedId && id) p.plotBedId = id;
    changed++;
  });
  if (changed) saveH();
};

css();
(function () {
  if (typeof window.render !== 'function' || window.__gv7w) return;
  window.__gv7w = true;
  var o = window.render;
  window.render = function () { try { o(); } catch (e) {} setTimeout(inject, 0); };
})();
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(inject, 60); });
else setTimeout(inject, 60);
window.addEventListener('load', function () { setTimeout(inject, 60); });
})();
