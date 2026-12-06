/* Garden AI — visual garden.
 * Draws one existing soil bed to scale on a 12-inch grid and lets you tap a
 * cell to plant a seed-kit variety. A cell holds as many plants as the kit's
 * spacing allows (six 2" carrots, one 8" lettuce), and different small crops
 * can share one cell at their own points, so a 4x8 ft bed is not capped at 32
 * plants and carrots can be interplanted with radishes. Each placement is a normal plant record
 * (plotBed / plotCell / plotSlot / plotKey), so Garden, Water and Soil all see
 * it without a second data store.
 * Spacing and neighbour checks reuse the kit's own numbers and are planning
 * hints, not guarantees: the plan cannot see shade, slope or a fence. */
(function () {
'use strict';
if (window.__gv7) return;
window.__gv7 = true;

var SOIL_KEY = 'garden-ai-soil-v1', CELL = 12, pick = 0, currentBed = null, fixPicks = {}, moving = null, selC = null, selR = null, seasonDate = null;
var gvpOverlay = 'off', gvpShadeDate = '', gvpUndoStack = [];
var gvpDrag = null, gvpSuppressTap = false;
var gvpZoom = null;

function S() { return (window.S && typeof window.S === 'object') ? window.S : null; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
  return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function toast(x) { try { if (typeof window.toast === 'function') window.toast(x); } catch (e) {} }
function saveH() { try { if (typeof window.save === 'function') window.save(); } catch (e) {} }
function rer() { try { if (typeof window.render === 'function') window.render(); } catch (e) {} }
function modal(h) { try { if (typeof window.openSheet === 'function') window.openSheet(h); } catch (e) {} }
/* Session-only undo: each entry is a deep clone of S.plants taken BEFORE one
 * user-level mutation, pushed once at that mutation's entry point only —
 * shared helpers (recordFor, removeP, assignGroup) never push themselves. */
function syncUndoBtn() {
  var b = document.getElementById('gvp-undo-btn');
  if (b) b.disabled = !gvpUndoStack.length;
}
function pushUndo() {
  var s = S();
  if (!s) return;
  gvpUndoStack.push(JSON.parse(JSON.stringify(s.plants || [])));
  if (gvpUndoStack.length > 20) gvpUndoStack.shift();
  syncUndoBtn();
}
function undo() {
  var s = S();
  if (!s || !gvpUndoStack.length) return;
  s.plants = gvpUndoStack.pop();
  saveH(); rer();
  cleanupDrag();
  if (moving) cancelMove(); else clearSel();
  if (currentBed) refresh(currentBed);
  syncUndoBtn();
  toast('Undone');
}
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
/* Which bed edge faces north (default top). vec is the north direction and
 * east the east direction in plot coordinates (x right, y down). */
function northOf(bed) {
  var edge = bed && ['top', 'bottom', 'left', 'right'].indexOf(bed.north) >= 0 ? bed.north : 'top';
  var vec = edge === 'bottom' ? { x: 0, y: 1 } : edge === 'left' ? { x: -1, y: 0 } :
    edge === 'right' ? { x: 1, y: 0 } : { x: 0, y: -1 };
  return { edge: edge, vec: vec, east: { x: -vec.y, y: vec.x } };
}
/* Distance from the north edge, in cells, for the placer. */
function northDist(r, c, area, edge) {
  if (edge === 'bottom') return r;
  if (edge === 'left') return area.C - 1 - c;
  if (edge === 'right') return c;
  return area.R - 1 - r;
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
/* Between-row spacing from the kit, falling back to the in-row number. */
function rowGap(v) {
  var k = kit();
  if (k && v && typeof k.rowOf === 'function') {
    var r = k.rowOf(v);
    if (+r > 0) return +r;
  }
  return v && +v.sp > 0 ? +v.sp : CELL;
}

/* Local-calendar day handling for season derivations: build from parts. */
function parseDay(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
function dayOnly(d) { return d ? new Date(d.getFullYear(), d.getMonth(), d.getDate()) : null; }
/* Stage of one plant on a date, per spec F2 precedence: variety plan wins,
 * the record's own planted/harvest dates are the fallback. */
function stageOn(p, date) {
  var d = dayOnly(date instanceof Date ? date : parseDay(date));
  if (!p || !d) return 'unknown';
  var k = kit(), v = varietyOf(p);
  if (k && v && typeof k.plan === 'function') {
    var pl = k.plan(v);
    if (pl.sowIn && d < dayOnly(pl.sowIn)) return 'not-yet';
    if (pl.sowIn && d < dayOnly(pl.out)) return 'indoors';
    if (d < dayOnly(pl.h0)) return 'growing';
    if (d <= dayOnly(pl.hEnd)) return 'harvest';
    return 'done';
  }
  var planted = parseDay(p.plantedDate), harvest = parseDay(p.harvestDate);
  if (!planted && !harvest) return 'unknown';
  if (planted && d < planted) return 'not-yet';
  if (harvest && d > harvest) return 'done';
  return 'growing';
}
/* Planned (and growing-with-a-sowIn) varieties grouped by indoor-start week;
 * direct-sow-only varieties grouped by outdoor date. Read-only derivation. */
function indoorGroups(plants) {
  var k = kit(), indoors = {}, direct = {}, out = { indoors: [], direct: [] };
  if (!k || typeof k.plan !== 'function') return out;
  (plants || []).forEach(function (p) {
    if (!p || !p.name) return;
    var v = varietyOf(p);
    if (!v) return;
    var planned = /^planned$/i.test(String(p.stage || '').trim());
    var pl = k.plan(v);
    if (!planned && !pl.sowIn) return;
    var item = { name: p.name, bed: p.plotBed || 'Not in a bed', count: 1 };
    var bucket = null;
    if (pl.sowIn) {
      var gi = iso(dayOnly(pl.sowIn));
      bucket = (indoors[gi] = indoors[gi] || { dateISO: gi, items: [] });
    } else {
      var gd = iso(dayOnly(pl.out));
      bucket = (direct[gd] = direct[gd] || { dateISO: gd, items: [] });
    }
    var existing = null;
    bucket.items.forEach(function (x) { if (x.name === item.name && x.bed === item.bed) existing = x; });
    if (existing) existing.count++; else bucket.items.push(item);
  });
  out.indoors = Object.keys(indoors).sort().map(function (x) { return indoors[x]; });
  out.direct = Object.keys(direct).sort().map(function (x) { return direct[x]; });
  return out;
}

/* How many of this variety fit inside one 12-inch cell: whole in-row gaps
 * across, whole between-row gaps down, never fewer than one. */
function capFor(v) {
  var sp = v && +v.sp > 0 ? +v.sp : CELL;
  var rg = rowGap(v);
  return { cols: Math.max(1, Math.floor(CELL / sp)), rows: Math.max(1, Math.floor(CELL / rg)) };
}
function slotCount(v) { var c = capFor(v); return c.cols * c.rows; }
/* A slot is a one-inch point inside the cell, numbered y * 12 + x with both
 * coordinates 0 to 11. A 2" crop uses x = 0, 2, 4, ... so two small crops
 * share those points and can be interplanted one for one; the slot is fixed to
 * the point, not to the variety, so adding a neighbour never renumbers it. */
function slotOf(p) {
  var n = +p.plotSlot;
  if (!Number.isFinite(n)) return 0;
  n = Math.abs(Math.floor(n));
  return n >= CELL * CELL ? n % (CELL * CELL) : n;
}
function slotXy(slot) { return { x: slot % CELL, y: Math.floor(slot / CELL) }; }
/* Where a plant sits inside its cell, in inches from the bed's top-left. */
function posOf(p) {
  var xy = slotXy(slotOf(p));
  return { x: p.plotCell[0] * CELL + xy.x + 0.5, y: p.plotCell[1] * CELL + xy.y + 0.5 };
}
/* The points in a cell this variety can use on its own: whole in-row gaps
 * across and whole between-row gaps down, at least one each way. */
function gridSlots(v) {
  var cap = capFor(v), out = [];
  for (var ry = 0; ry < cap.rows; ry++) {
    for (var cx = 0; cx < cap.cols; cx++) {
      out.push(Math.round((ry * CELL) / cap.rows) * CELL + Math.round((cx * CELL) / cap.cols));
    }
  }
  return out;
}
function plantsInCell(bed, c, r) {
  return placed(bed).filter(function (p) { return p.plotCell[0] === c && p.plotCell[1] === r; });
}
function cellsOf(bed) {
  var map = {};
  placed(bed).forEach(function (p) {
    var key = p.plotCell.join(',');
    (map[key] = map[key] || { c: p.plotCell[0], r: p.plotCell[1], plants: [] }).plants.push(p);
  });
  return Object.keys(map).map(function (k) { return map[k]; });
}
/* Points in the cell where this variety still fits: free of every plant in
 * the bed at slot distance, whatever crop stands beside it. */
function freeSlotsIn(bed, c, r, v) {
  if (!v) return [];
  var all = placed(bed);
  return gridSlots(v).filter(function (slot) {
    var cand = { name: v.n, plotKey: v.k, plotCell: [c, r], plotSlot: slot, plotSpacing: +v.sp };
    return !all.some(function (p) { return !!pairIssue(cand, p); });
  });
}
function sameVariety(p, v) {
  if (!p || !v) return false;
  if (p.plotKey && v.k) return p.plotKey === v.k;
  return String(p.name || '').toLowerCase() === String(v.n).toLowerCase();
}
/* Older placements stored a slot in their own variety's grid; rewrite it as a
 * point in the cell once, so plants from either layout keep their place. */
function migrateSlots(bed) {
  var s = S();
  if (!s) return;
  var changed = 0;
  cellsOf(bed).forEach(function (cell) {
    var used = {};
    cell.plants.forEach(function (p) {
      if (+p.plotSlotV >= 2) { used[slotOf(p)] = 1; return; }
      var cap = capFor(varietyOf(p));
      var n = Number.isFinite(+p.plotSlot) ? Math.abs(Math.floor(+p.plotSlot)) : 0;
      var xy = { x: Math.round(((n % cap.cols) * CELL) / cap.cols), y: Math.round((Math.floor(n / cap.cols) * CELL) / cap.rows) };
      var slot = xy.y * CELL + xy.x;
      while (used[slot] && xy.x < CELL - 1) { xy.x++; slot = xy.y * CELL + xy.x; }
      while (used[slot] && xy.y < CELL - 1) { xy.y++; slot = xy.y * CELL + xy.x; }
      used[slot] = 1;
      p.plotSlot = slot;
      p.plotSlotV = 2;
      changed++;
    });
  });
  if (changed) saveH();
}

/* Kind-normalized companion matching: the kit's avoid lists are written in
 * labels ("Cabbage family", "Beans") while a variety's c is a specific crop
 * ("Kale", "Bush Bean"), so compare kinds instead of raw labels. Plants with
 * no kit variety (custom names) still get a kind from their own name. */
function kindOfPlant(p) {
  var v = varietyOf(p);
  var kind = v ? cropKind(v) : '';
  return kind || cropKind({ n: p.name });
}
function labelKind(label) {
  return cropKind({ c: label });
}
/* Memoized by entry object: kit comp entries are long-lived, and pairIssue
 * would otherwise re-derive the same label kinds on every pair check. */
var avoidKindsCache = typeof WeakMap === 'function' ? new WeakMap() : null;
function avoidKinds(entry) {
  if (!entry || !Array.isArray(entry.avoid)) return [];
  if (avoidKindsCache) {
    var hit = avoidKindsCache.get(entry);
    if (hit) return hit;
  }
  var out = [];
  entry.avoid.forEach(function (label) {
    var kind = labelKind(label);
    if (kind && out.indexOf(kind) < 0) out.push(kind);
  });
  if (avoidKindsCache) avoidKindsCache.set(entry, out);
  return out;
}
/* Memoized by kind: without this every pair check rescans kit.flat. */
var compCache = {};
function compByKind(kind) {
  if (!kind) return null;
  if (Object.prototype.hasOwnProperty.call(compCache, kind)) return compCache[kind];
  var k = kit();
  if (!k || !Array.isArray(k.flat)) return null;
  var v = k.flat.filter(function (x) { return cropKind(x) === kind; })[0];
  var entry = v ? k.comp(v) : null;
  compCache[kind] = entry;
  return entry;
}

/* One pair: too close for the wider in-row spacing at their real positions, or
 * on the kit's keep-apart list and within three feet. Null when the pair is fine. */
function pairIssue(a, b) {
  var pa = posOf(a), pb = posOf(b);
  var dx = pa.x - pb.x, dy = pa.y - pb.y;
  var dist = Math.round(Math.sqrt(dx * dx + dy * dy));
  var need = Math.max(spOf(a), spOf(b));
  if (dist < need) return { kind: 'space', dist: dist, need: need,
    text: 'Too tight: ' + a.name + ' and ' + b.name + ' are ' + dist + '" apart; the wider one needs ' + need + '".' };
  var k = kit();
  if (k) {
    var ka = kindOfPlant(a), kb = kindOfPlant(b);
    var ca = compByKind(ka), cb = compByKind(kb);
    var apart = avoidKinds(ca).indexOf(kb) >= 0 || avoidKinds(cb).indexOf(ka) >= 0;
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

/* One colour per crop kind, reused by the plant mark, the planner block tint
 * and the crop chip, so a bed reads by colour before it reads by emoji. */
var CROP_COLORS = {
  tomato: '#d9635a', pepper: '#d98b4a', eggplant: '#9b74c4', brassica: '#7fa3c8',
  bokchoy: '#7fb98a', lettuce: '#8fbf6a', spinach: '#5f9e57', arugula: '#79b36a',
  chard: '#4f9b6b', celery: '#a9c47a', carrot: '#d9822b', beet: '#a5476b',
  turnip: '#c9a86a', radish: '#d6567a', onion: '#c9b47a', pea: '#8fbf6a',
  bean: '#6f9e57', okra: '#8aa85a', squash: '#d9a25e', cucumber: '#5d9e6b',
  melon: '#c8d06a', wintersquash: '#b98a5a', corn: '#d9c05e', basil: '#6fae6a',
  oregano: '#8a9e6a', thyme: '#9aa87a', cilantro: '#7fbf7a'
};
var CROP_FALLBACK = ['#d9822b', '#7fa3c8', '#d6567a', '#8fbf6a', '#c9a86a', '#9b74c4', '#5d9e6b', '#d9635a'];
/* Variety keys are short (car-scarletnantes), so the crop kind comes from the
 * variety's own crop name: "Butterhead Lettuce" reads as lettuce. */
var KIND_HINTS = [
  ['brussels', 'brassica'], ['cauliflower', 'brassica'], ['broccoli', 'brassica'], ['collard', 'brassica'],
  ['cabbage', 'brassica'], ['kohlrabi', 'brassica'], ['kale', 'brassica'], ['bok choy', 'bokchoy'], ['pak choi', 'bokchoy'],
  ['watermelon', 'melon'], ['pumpkin', 'wintersquash'], ['zucchini', 'squash'], ['butternut', 'wintersquash'],
  ['cucumber', 'cucumber'], ['eggplant', 'eggplant'], ['pepper', 'pepper'], ['tomato', 'tomato'],
  ['lettuce', 'lettuce'], ['spinach', 'spinach'], ['arugula', 'arugula'], ['chard', 'chard'],
  ['carrot', 'carrot'], ['radish', 'radish'], ['beet', 'beet'], ['turnip', 'turnip'], ['onion', 'onion'], ['leek', 'onion'],
  ['celery', 'celery'], ['okra', 'okra'], ['squash', 'squash'], ['melon', 'melon'], ['corn', 'corn'],
  ['basil', 'basil'], ['oregano', 'oregano'], ['thyme', 'thyme'], ['cilantro', 'cilantro'],
  ['pea', 'pea'], ['bean', 'bean']
];
function cropKind(v) {
  var name = String((v && (v.c || v.n)) || '').toLowerCase(), best = '';
  KIND_HINTS.forEach(function (hint) {
    if (name.indexOf(hint[0]) >= 0 && hint[0].length > best.length) best = hint[0];
  });
  if (best) return KIND_HINTS.filter(function (h) { return h[0] === best; })[0][1];
  return '';
}
function cropColor(v) {
  if (v && v.plotCell) v = varietyOf(v);
  if (!v) return '#' + '8fae7a';
  var kind = cropKind(v);
  if (CROP_COLORS[kind]) return CROP_COLORS[kind];
  var key = v.k || v.n || kind, h = 0;
  for (var i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return CROP_FALLBACK[h % CROP_FALLBACK.length];
}

/* Harvest timing (spec §6): a valid harvestDate wins, else plantedDate plus
 * the variety dtm midpoint (defensive read: array -> mean of its finite
 * bounds, scalar -> itself, missing -> null). Planned plants never ring. */
function isoDayMs(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return null;
  var p = String(s).split('-'), y = +p[0], m = +p[1], d = +p[2];
  var t = Date.UTC(y, m - 1, d), dt = new Date(t);
  return (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) ? t : null;
}
function dtmMidOf(p) {
  var v = varietyOf(p);
  if (!v) return null;
  var vals = (Array.isArray(v.dtm) ? v.dtm : [v.dtm])
    .filter(function (n) { return n !== null && n !== '' && isFinite(+n); })
    .map(function (n) { return +n; });
  if (!vals.length) return null;
  return Math.round(vals.reduce(function (a, n) { return a + n; }, 0) / vals.length);
}
function harvestBucket(p, today) {
  if (!p) return 'unknown';
  if (/^planned$/i.test(String(p.stage || '').trim())) return 'planned';
  var target = isoDayMs(p.harvestDate);
  if (target == null) {
    var planted = isoDayMs(p.plantedDate), mid = dtmMidOf(p);
    if (planted == null || mid == null) return 'unknown';
    target = planted + mid * 86400000;
  }
  var now = isoDayMs(typeof today === 'string' ? today : today instanceof Date ? iso(today) : '');
  if (now == null) now = isoDayMs(iso(new Date()));
  var left = Math.round((target - now) / 86400000);
  return left <= 0 ? 'ready' : left <= 7 ? 'soon' : 'growing';
}

function svg(bed) {
  var d = dims(bed), W = d.cols * CELL, H = d.rows * CELL, items = placed(bed), conf = conflicts(bed);
  var flag = {};
  conf.forEach(function (c) { [c.a.id, c.b.id].forEach(function (id) { if (flag[id] !== 'space') flag[id] = c.kind; }); });
  var out = '<svg id="gvp-svg" viewBox="' + viewBoxOf(bed) +
    '" role="img" aria-label="Plot of ' + esc(bed.name) + '">';
  out += '<defs><linearGradient id="gvp-soilg" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="var(--map-soil-top)"/><stop offset="1" stop-color="var(--map-soil-bottom)"/></linearGradient>' +
    '<pattern id="gvp-furrow" width="12" height="3" patternUnits="userSpaceOnUse">' +
    '<rect width="12" height="3" fill="#33261a"/><rect y="1.4" width="12" height="1.6" fill="#2c1f12"/><rect y="2.75" width="12" height="0.25" fill="#201609"/></pattern>' +
    '<linearGradient id="gvp-wood" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#7d5a36"/><stop offset=".5" stop-color="#5d4126"/><stop offset="1" stop-color="#6e4f2e"/></linearGradient>' +
    '<clipPath id="gvp-clip"><rect x="-3" y="-3" width="' + (W + 6) + '" height="' + (H + 6) + '"/></clipPath></defs>';
  out += '<rect class="gvp-frame" x="-3.2" y="-3.2" width="' + (W + 6.4) + '" height="' + (H + 6.4) + '" rx="3" fill="none" stroke="url(#gvp-wood)" stroke-width="2.8"/>';
  out += '<rect x="-1.6" y="-1.6" width="' + (W + 3.2) + '" height="' + (H + 3.2) + '" rx="1.6" fill="none" stroke="#3a2a16" stroke-width=".5"/>';
  out += '<rect class="gvp-soil" x="0" y="0" width="' + W + '" height="' + H + '"/>';
  out += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="url(#gvp-furrow)"/>';
  for (var c = 1; c < d.cols; c++) out += '<line class="gvp-grid" x1="' + (c * CELL) + '" y1="0" x2="' + (c * CELL) + '" y2="' + H + '"/>';
  for (var r = 1; r < d.rows; r++) out += '<line class="gvp-grid" x1="0" y1="' + (r * CELL) + '" x2="' + W + '" y2="' + (r * CELL) + '"/>';
  out += '<g clip-path="url(#gvp-clip)">';
  ghostTint.forEach(function (t) {
    out += '<rect class="gvp-tint" x="' + (t.c * CELL + 0.8) + '" y="' + (t.r * CELL + 0.8) + '" width="' + (CELL - 1.6) +
      '" height="' + (CELL - 1.6) + '" rx="1.6" fill="' + t.color + '"/>';
  });
  cellsOf(bed).forEach(function (cell) {
    out += '<rect class="gvp-cell" x="' + (cell.c * CELL + 0.6) + '" y="' + (cell.r * CELL + 0.6) +
      '" width="' + (CELL - 1.2) + '" height="' + (CELL - 1.2) + '" rx="1.4"/>';
  });
  /* Drag-drop target highlight (hidden until a long-press lift moves it). */
  out += '<rect class="gvp-dropcell" x="0" y="0" width="' + CELL + '" height="' + CELL + '" style="display:none"/>';
  var cellCount = {}, labels = '';
  items.forEach(function (p) { var key = p.plotCell.join(','); cellCount[key] = (cellCount[key] || 0) + 1; });
  var cellLists = {};
  items.forEach(function (p) { var k2 = p.plotCell.join(','); (cellLists[k2] = cellLists[k2] || []).push(p); });
  /* Display position: plants sit inside their cell (centred by count),
   * not on their stored slot point, which is often the cell corner. */
  function disp(p) {
    var list = cellLists[p.plotCell.join(',')] || [p], i = list.indexOf(p), n = list.length;
    if (i < 0) i = 0;
    var c = p.plotCell[0] * CELL, r = p.plotCell[1] * CELL;
    if (n === 1) return { x: c + 6, y: r + 6, n: n };
    if (n === 2) return { x: c + (i ? 8.6 : 3.4), y: r + 6, n: n };
    if (n === 3) return { x: c + [6, 3.2, 8.8][i], y: r + [3.4, 8.6, 8.6][i], n: n };
    var sp = posOf(p); return { x: sp.x, y: sp.y, n: n };
  }
  /* Shade overlay: quad hull + translated disc per plant per evaluation,
   * drawn under the plant discs (overlaps darken). */
  if (gvpOverlay === 'shade') {
    out += '<g class="gvp-shade-group">';
    shadeZones(bed, items, currentShadeDate(), function (p) { return disp(p); }).forEach(function (z) {
      var pts = z.points.map(function (q) { return q.x.toFixed(2) + ',' + q.y.toFixed(2); }).join(' ');
      out += '<polygon class="gvp-shade" points="' + pts + '" fill="rgb(10,16,28)" fill-opacity="' + z.op + '"/>';
      out += '<circle class="gvp-shade" cx="' + z.cx.toFixed(2) + '" cy="' + z.cy.toFixed(2) + '" r="' + z.r.toFixed(2) +
        '" fill="rgb(10,16,28)" fill-opacity="' + z.op + '"/>';
    });
    out += '</g>';
  }
  items.forEach(function (p) {
    var key = p.plotCell.join(','), many = (cellCount[key] || 1) > 3;
    var dp = disp(p), pos = dp, col = cropColor(p);
    var state = flag[p.id] === 'keep' ? 'gvp-keep' : flag[p.id] === 'space' ? 'gvp-space' : '';
    /* Marks are compact, not full footprints: a 30" tomato would otherwise
     * draw a ring across two and a half cells and drown the bed. */
    var planOnly = /^planned$/i.test(String(p.stage || '').trim());
    var stage = seasonDate ? stageOn(p, seasonDate) : '';
    var rad = many ? 1.15 : Math.min(5.6, Math.max(4.2, spOf(p) / 2), dp.n === 2 ? 3.1 : dp.n === 3 ? 2.7 : 5.6);
    var fillOp = planOnly ? (many ? .5 : .3) : (many ? .95 : .5);
    /* Growing plants get a solid crop-colour rim; a plan is dashed and faded
     * so a bed of plans never looks planted. */
    var planStroke = planOnly
      ? ' stroke="' + col + '" stroke-width=".5" stroke-dasharray="1.6 1.1"'
      : ' stroke="' + col + '" stroke-width=".45"';
    if (gvpOverlay === 'spacing' && !many) {
      out += '<circle class="gvp-ring-spacing" cx="' + pos.x + '" cy="' + pos.y + '" r="' + (spOf(p) / 2) +
        '" fill="none" stroke="rgba(240,234,216,.75)" stroke-width=".35" stroke-dasharray="1.8 1.2"/>';
    }
    if (gvpOverlay === 'harvest') {
      var hb = harvestBucket(p);
      var hcls = hb === 'ready' ? 'gvp-hready' : hb === 'soon' ? 'gvp-hsoon' : hb === 'growing' ? 'gvp-hgrow' : '';
      if (hcls) {
        var hstroke = hb === 'ready' ? 'stroke="#ffb020" stroke-width=".8"' :
          hb === 'soon' ? 'stroke="#8fd694" stroke-width=".5" stroke-dasharray="1.8 1.2"' :
          'stroke="rgba(240,234,216,.35)" stroke-width=".35"';
        out += '<circle class="' + hcls + '" cx="' + pos.x + '" cy="' + pos.y + '" r="' + (rad + 0.9).toFixed(2) +
          '" fill="none" ' + hstroke + '/>';
      }
    }
    out += '<circle class="gvp-mark ' + state + (stage ? ' gvp-mark-stage-' + stage : '') + '" data-pid="' + esc(p.id) + '" data-cell="' + p.plotCell[0] + ',' + p.plotCell[1] +
      '" cx="' + pos.x + '" cy="' + pos.y + '" r="' + rad.toFixed(2) +
      '" fill="' + col + '" fill-opacity="' + fillOp + '"' + planStroke + '><title>' + esc(p.name) + (planOnly ? ' · planned' : '') +
      ' · needs ' + spOf(p) + ' in</title></circle>';
    if (stage === 'harvest') {
      out += '<circle class="gvp-harvestring" cx="' + pos.x + '" cy="' + pos.y + '" r="' + (rad + 0.9).toFixed(2) + '"><title>' + esc(p.name) + ' · harvesting</title></circle>';
    }
    if (!many) {
      /* Glyphs stay unclipped so an edge plant is not cut in half. */
      var fs = Math.min(6.8, rad * (dp.n > 1 ? 1.45 : 1.25));
      labels += '<text class="gvp-emoji" style="font-size:' + fs.toFixed(2) + 'px"' + (planOnly ? ' opacity=".65"' : '') +
        ' x="' + pos.x + '" y="' + pos.y + '">' + esc(p.emoji || '🌱') + '</text>';
      if (flag[p.id]) labels += '<text class="gvp-conflict" x="' + (pos.x + rad*0.72).toFixed(2) + '" y="' + (pos.y - rad*0.72).toFixed(2) + '" text-anchor="middle" dominant-baseline="central">⚠</text>';
    }
  });
  /* Above three plants a cell drops the emoji for coloured dots and a count. */
  Object.keys(cellCount).forEach(function (key) {
    if (cellCount[key] <= 3) return;
    var xy = key.split(','), c = +xy[0], r = +xy[1];
    var bx = c * CELL + CELL - 4.2, by = r * CELL + 0.8;
    out += '<rect class="gvp-countbg" x="' + bx + '" y="' + by + '" width="3.4" height="3.4" rx=".8"/>';
    out += '<text class="gvp-count" x="' + (bx + 1.7) + '" y="' + (by + 1.7) + '" text-anchor="middle" dominant-baseline="central">' +
      cellCount[key] + '</text>';
  });
  (ghost || []).forEach(function (p) {
    var gs = (ghost || []).filter(function (q) { return q.plotCell && p.plotCell && q.plotCell[0] === p.plotCell[0] && q.plotCell[1] === p.plotCell[1]; });
    var gi = Math.max(0, gs.indexOf(p)), gn = gs.length, gc = p.plotCell[0] * CELL, gr = p.plotCell[1] * CELL;
    var pos = gn === 1 ? { x: gc + 6, y: gr + 6 } : gn === 2 ? { x: gc + (gi ? 8.6 : 3.4), y: gr + 6 } : gn === 3 ? { x: gc + [6, 3.2, 8.8][gi], y: gr + [3.4, 8.6, 8.6][gi] } : posOf(p);
    out += '<circle class="gvp-ghost" cx="' + pos.x + '" cy="' + pos.y + '" r="' + Math.max(0.62, Math.min(spOf(p) / 2, 4.6)).toFixed(2) +
      '" fill="' + cropColor(p) + '"><title>Planned ' + esc(p.name) + '</title></circle>';
  });
  out += '</g>';
  out += labels;
  for (var rc = 0; rc < d.cols; rc++) out += '<text class="gvp-ruler" x="' + (rc * CELL + 6) + '" y="-2.2" text-anchor="middle">' + (rc + 1) + '</text>';
  for (var rr = 0; rr < d.rows; rr++) out += '<text class="gvp-ruler" x="-2.3" y="' + (rr * CELL + 6) + '" text-anchor="end">' + (rr + 1) + '</text>';
  return out + '</svg>';
}

/* The tiles above the bed: growing and planned are counted apart, because a
 * bed of plans is not a planted bed. */
function stats(bed) {
  var d = dims(bed), items = placed(bed), total = d.cols * d.rows, used = cellsOf(bed).length;
  var growing = items.filter(function (p) { return !/^planned$/i.test(String(p.stage || '').trim()); }).length;
  var planned = items.length - growing;
  var conf = conflicts(bed).length;
  return '<div class="gvp-stat grow"><b>' + growing + '</b><span>growing</span></div>' +
    '<div class="gvp-stat plan"><b>' + planned + '</b><span>planned</span></div>' +
    '<div class="gvp-stat"><b>' + used + '<small>/' + total + '</small></b><span>cells</span></div>' +
    '<div class="gvp-stat ' + (conf ? 'bad' : 'ok') + '"><b>' + conf + '</b><span>conflict' + (conf === 1 ? '' : 's') + '</span></div>';
}

function report(bed) {
  var conf = conflicts(bed), h = '';
  if (conf.length) {
    h = '<p class="small"><b>' + conf.length + '</b> conflict' + (conf.length === 1 ? '' : 's') + ' to look at:</p><ul class="gvp-conflicts">';
    conf.forEach(function (c) { h += '<li class="' + c.kind + '">' + esc(c.text) + '</li>'; });
    h += '</ul>';
  } else {
    h = '<p class="small gvp-okline">No spacing or neighbour conflicts in this bed.</p>';
  }
  /* Shade section after the pair conflicts; the stats tile count stays
   * pair-conflicts only (spec §5). */
  var shade = shadeWarnings(bed);
  if (shade.length) {
    h += '<p class="small"><b>' + shade.length + '</b> shade warning' + (shade.length === 1 ? '' : 's') + ':</p><ul class="gvp-conflicts">';
    shade.forEach(function (w) {
      h += '<li class="shade">Shade: ' + esc(w.plant.name) + ' is mostly shaded ' + esc(w.date) +
        ' — tall neighbours may be crowding its sun.</li>';
    });
    h += '</ul>';
  }
  return h;
}

function seasonYearNow() {
  var k = kit();
  if (k && k.flat && k.flat[0] && typeof k.plan === 'function') return k.plan(k.flat[0]).year;
  return new Date().getFullYear();
}
function seasonSummary(bed, date) {
  var out = { 'not-yet': 0, indoors: 0, growing: 0, harvest: 0, done: 0, unknown: 0 };
  placed(bed).forEach(function (p) { out[stageOn(p, date)]++; });
  return out;
}
function seasonLine(bed, date) {
  var s = seasonSummary(bed, date), parts = [];
  if (s.indoors) parts.push(s.indoors + ' to start indoors');
  if (s.growing) parts.push(s.growing + ' planned/growing');
  if (s.harvest) parts.push(s.harvest + ' harvesting');
  return 'On ' + dateLabel(iso(dayOnly(date))) + (new Date().getFullYear() !== date.getFullYear() ? ' ' + date.getFullYear() : '') +
    ': ' + (parts.length ? parts.join(' · ') : 'nothing scheduled');
}
function timelineHtml(idPrefix) {
  var y = seasonYearNow();
  var cur = seasonDate || new Date();
  var dayIndex = Math.max(0, Math.min(364, Math.round((dayOnly(cur) - new Date(y, 0, 1)) / 864e5)));
  return '<div class="gvp-seasonbar"><label for="' + idPrefix + '-season">Season</label>' +
    '<input type="range" id="' + idPrefix + '-season" min="0" max="364" step="1" value="' + dayIndex + '" aria-describedby="' + idPrefix + '-seasonline">' +
    '<span id="' + idPrefix + '-seasonline" class="gvp-seasonline"></span></div>';
}

function refresh(bed) {
  var c = document.getElementById('gvp-canvas');
  if (c) c.innerHTML = svg(bed);
  var rep = document.getElementById('gvp-report');
  if (rep) rep.innerHTML = report(bed);
  var st = document.getElementById('gvp-stats');
  if (st) st.innerHTML = stats(bed);
  syncWant(bed);
  var sl = document.getElementById('gvp-seasonline');
  if (sl) sl.textContent = seasonLine(bed, seasonDate || new Date());
  syncUndoBtn();
}

/* Overlay legend line per mode (final strings, spec §§4-6). */
function overlayLegend(mode) {
  var m = mode == null ? gvpOverlay : mode;
  if (m === 'spacing') return 'Dashed circle = spacing the plant needs.';
  if (m === 'shade') return 'Dark area = shade from taller plants (10:00 darkest, 15:00 lighter).';
  if (m === 'harvest') return 'Gold ring = ready · green dash = within a week · faint = growing';
  return '';
}
function syncOverlayChrome() {
  ['off', 'spacing', 'shade', 'harvest'].forEach(function (x) {
    var b = document.getElementById('gvp-overlay-' + x);
    if (b) b.setAttribute('aria-pressed', String(gvpOverlay === x));
  });
  var legend = document.getElementById('gvp-overlay-legend');
  if (legend) {
    var t = overlayLegend();
    legend.textContent = t;
    if (t) legend.removeAttribute('hidden'); else legend.setAttribute('hidden', '');
  }
  var wrap = document.getElementById('gvp-shade-date-wrap');
  if (wrap) {
    if (gvpOverlay === 'shade') wrap.removeAttribute('hidden'); else wrap.setAttribute('hidden', '');
    var din = document.getElementById('gvp-shade-date');
    if (din && document.activeElement !== din) din.value = currentShadeDate();
  }
}
function setOverlayMode(m) {
  if (['off', 'spacing', 'shade', 'harvest'].indexOf(m) < 0) return;
  gvpOverlay = m;
  syncOverlayChrome();
  if (currentBed) {
    var c = document.getElementById('gvp-canvas');
    if (c) c.innerHTML = svg(currentBed);
  }
}
window.gv7OverlayMode = setOverlayMode;
window.gv7OverlayLegend = function (m) { return overlayLegend(m); };
window.gv7ShadeDateChange = function (el) {
  var v = el && el.value;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) gvpShadeDate = v;
  if (currentBed) refresh(currentBed);
  syncOverlayChrome();
};
window.gv7HarvestBucket = harvestBucket;
window.gv7SunAt = sunAt;
window.gv7SunVectors = sunVectors;
window.gv7ShadeZones = shadeZones;
window.gv7NorthOf = northOf;
function overlayControls() {
  return '<div class="gvp-overlayrow" role="group" aria-label="Overlay">' +
    [['off', 'Off'], ['spacing', 'Spacing'], ['shade', 'Shade'], ['harvest', 'Harvest']].map(function (o) {
      return '<button type="button" class="gxbtn gvp-overlaybtn" id="gvp-overlay-' + o[0] +
        '" aria-pressed="' + (gvpOverlay === o[0]) + '" onclick="gv7OverlayMode(\'' + o[0] + '\')">' + o[1] + '</button>';
    }).join('') +
    '<button type="button" class="gxbtn gvp-zoombtn" id="gvp-zoom-out" onclick="gv7ZoomStep(0.8)" aria-label="Zoom out">−</button>' +
    '<button type="button" class="gxbtn gvp-zoombtn" id="gvp-zoom-in" onclick="gv7ZoomStep(1.25)" aria-label="Zoom in">+</button>' +
    '<button type="button" class="gxbtn gvp-zoombtn" id="gvp-zoom-reset" onclick="gv7ZoomReset()">Reset</button>' +
    '<span id="gvp-shade-date-wrap" class="gvp-shadedate"' + (gvpOverlay === 'shade' ? '' : ' hidden') + '>' +
    '<label class="small" for="gvp-shade-date">Shade date</label>' +
    '<input id="gvp-shade-date" type="date" value="' + esc(currentShadeDate()) + '" onchange="gv7ShadeDateChange(this)"></span></div>';
}

function options() {
  var k = kit();
  if (!k) return '';
  return k.groups.map(function (g) {
    return '<optgroup label="' + esc(g.name) + '">' + g.crops.map(function (x) {
      var cap = capFor(x), per = cap.cols * cap.rows;
      return '<option value="' + k.flat.indexOf(x) + '">' + esc(x.n) + ' · ' + x.sp + '" in-row' +
        (per > 1 ? ' · ' + per + ' per cell' : '') + '</option>';
    }).join('') + '</optgroup>';
  }).join('');
}

/* One normal plant record, so Garden, Water and Soil all read the placement. */
function recordFor(bed, v, c, r, n, slot) {
  var pl = kit().plan(v), at = slot != null ? slot : 0;
  return {
    id: 'plot-' + Date.now().toString(36) + '-' + c + '-' + r + '-' + at + (n != null ? '-' + n : ''),
    name: v.n, emoji: v.e, depth: v.d, interval: +v.w >= 1.5 ? 3 : 2,
    sun: v.sun, stage: 'Planned', moisture: 55,
    plantedDate: iso(pl.out), harvestDate: iso(pl.h0),
    plotBedId: bed.id, plotBed: bed.name, plotCell: [c, r], plotSlot: at, plotSlotV: 2, plotKey: v.k, plotSpacing: +v.sp,
    notes: 'Plotted in ' + bed.name + ' at ' + v.sp + '" in-row spacing' + (n != null ? ' by row fill' : '') +
      '. Germination ~' + v.g + ' days, harvest ~' + v.dtm[0] + '–' + v.dtm[1] + ' days. ' + v.harv
  };
}

function place(bed, v, c, r) {
  var s = S();
  if (!s) return;
  var free = freeSlotsIn(bed, c, r, v);
  if (!free.length) { toast('No room for ' + v.n + ' in this cell'); return; }
  pushUndo();
  s.plants.push(recordFor(bed, v, c, r, null, free[0]));
  saveH(); rer(); refresh(bed);
  var n = plantsInCell(bed, c, r).length;
  toast(v.n + ' in ' + bed.name + ' · ' + n + ' plant' + (n === 1 ? '' : 's') + ' in this cell');
}

/* ---- Plant what I want ---------------------------------------------------
 * The grower adds the crops they want, gives each a number of plants,
 * chooses how many rows and columns to fill, and sees the planting ghosted on
 * the bed before anything is written. arrangePlan places the largest-spacing
 * (then tallest) crops first, hard-rejecting spacing/keep-apart conflicts, so
 * tall crops land to the north and good companions cluster together. */
var want = [], wantRows = null, wantCols = null, ghost = [], ghostTint = [];

function cropByKey(key) {
  var k = kit();
  if (!k) return null;
  return k.flat.filter(function (x) { return x.k === key; })[0] || null;
}
function clampInt(n, lo, hi) {
  var v = Math.round(+n);
  if (!Number.isFinite(v)) v = lo;
  return Math.max(lo, Math.min(hi, v));
}
function wantArea(bed) {
  var d = dims(bed);
  wantRows = clampInt(wantRows == null ? d.rows : wantRows, 1, d.rows);
  wantCols = clampInt(wantCols == null ? d.cols : wantCols, 1, d.cols);
  return { R: wantRows, C: wantCols };
}
/* Height in inches by crop kind, for ordering/scoring only. (The kit's `hw`
 * field is harvest-window weeks, not height, so heights come from this table
 * keyed by cropKind; unknown kinds default to 18.) */
var KIND_HEIGHTS = {
  tomato: 72, pepper: 30, eggplant: 36, brassica: 24, bokchoy: 12, lettuce: 8,
  spinach: 8, arugula: 6, chard: 14, celery: 20, carrot: 8, beet: 10,
  turnip: 10, radish: 6, onion: 18, pea: 60, bean: 72, okra: 60, squash: 18,
  cucumber: 72, melon: 12, wintersquash: 18, corn: 96, basil: 18, oregano: 20,
  thyme: 12, cilantro: 14
};
function heightIn(v) {
  var h = KIND_HEIGHTS[cropKind(v)];
  return h == null ? 18 : h;
}
/* The candidate crop's good-companion kinds, labels normalized via labelKind. */
function goodKindsOf(v) {
  var entry = v ? compByKind(cropKind(v)) : null;
  if (!entry || !Array.isArray(entry.good)) return [];
  var out = [];
  entry.good.forEach(function (label) {
    var kind = labelKind(label);
    if (kind && out.indexOf(kind) < 0) out.push(kind);
  });
  return out;
}
var BORDER_KINDS = ['squash', 'cucumber', 'melon', 'wintersquash'];
var TRAP_KINDS_A = ['squash', 'wintersquash'], TRAP_KINDS_B = ['cucumber', 'melon'];
var TRIO_KINDS = ['corn', 'bean', 'squash'];
var SHADE_KINDS = ['lettuce', 'spinach', 'arugula', 'chard', 'cilantro', 'bokchoy'];
var SLOW_KINDS = ['tomato', 'corn', 'pepper'];
function kindHeight(kind) {
  var h = KIND_HEIGHTS[kind];
  return h == null ? 18 : h;
}

/* ---- Sun & shade (spec §5) -------------------------------------------------
 * Documented approximation: shadow zones are evaluated at 10:00 and 15:00 solar
 * time from the declination / hour-angle sun position at the garden latitude.
 * Each plant casts the quad hull between its canopy disc and that disc
 * translated by the shadow vector, plus the translated disc itself; no terrain,
 * fences or neighbouring canopies beyond kind-table heights are modelled. */
var SUN_LOVER_KINDS = ['tomato', 'pepper', 'eggplant', 'cucumber', 'squash', 'melon', 'wintersquash', 'corn', 'okra'];
function shadeLat() {
  var s = S(), lat = s && s.settings ? +s.settings.lat : NaN;
  return isFinite(lat) && lat >= -90 && lat <= 90 ? lat : 34.83;
}
function currentShadeDate() {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(gvpShadeDate || '')) gvpShadeDate = iso(new Date());
  return gvpShadeDate;
}
function dayOfYear(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) return null;
  var p = dateStr.split('-'), y = +p[0], m = +p[1], d = +p[2];
  var t = Date.UTC(y, m - 1, d), dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return Math.floor((t - Date.UTC(y, 0, 0)) / 86400000);
}
/* Stage height factors (spec §5): a plan still casts its future shade. */
function stageFactorOf(p) {
  var s = String((p && p.stage) || '').trim().toLowerCase();
  if (!s) return .8;
  if (s.indexOf('planned') >= 0) return .6;
  if (s.indexOf('seedling') >= 0) return .25;
  if (s.indexOf('transplant') >= 0) return .4;
  if (s.indexOf('flower') >= 0 || s.indexOf('fruitset') >= 0 || s.indexOf('fruit set') >= 0 || s.indexOf('fruiting') >= 0) return 1;
  if (s.indexOf('harvest') >= 0) return .9;
  if (s.indexOf('vegetative') >= 0 || s.indexOf('growing') >= 0) return .65;
  return .8;
}
/* Canopy disc radius from the normal mark sizing (never below the spec's 2"). */
function shadeDiscRadius(p) {
  return Math.min(5.6, Math.max(4.2, spOf(p) / 2));
}
/* Sun position for one hour angle. vec is the shadow direction as an absolute
 * compass unit {x: east, y: north}; lenFactor is shadow inches per inch of
 * height (1/tan altitude), 0 when the sun is at or below 2°. */
function sunAt(dateStr, latDeg, hourAngleDeg) {
  var zero = { vec: { x: 0, y: 0 }, lenFactor: 0, alt: 0 };
  var doy = dayOfYear(dateStr);
  var lat = isFinite(+latDeg) && +latDeg >= -90 && +latDeg <= 90 ? +latDeg : shadeLat();
  if (doy == null) return zero;
  var phi = lat * Math.PI / 180;
  var dec = -23.44 * Math.PI / 180 * Math.cos(2 * Math.PI / 365 * (doy + 10));
  var H = (+hourAngleDeg || 0) * Math.PI / 180;
  var sinAlt = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H);
  sinAlt = Math.max(-1, Math.min(1, sinAlt));
  var alt = Math.asin(sinAlt), altDeg = alt * 180 / Math.PI;
  if (altDeg <= 2) return { vec: { x: 0, y: 0 }, lenFactor: 0, alt: altDeg };
  var sunE = -Math.cos(dec) * Math.sin(H);
  var sunN = Math.sin(dec) * Math.cos(phi) - Math.cos(dec) * Math.cos(H) * Math.sin(phi);
  var mag = Math.sqrt(sunE * sunE + sunN * sunN);
  if (mag < 1e-9) return { vec: { x: 0, y: 0 }, lenFactor: 0, alt: altDeg };
  return { vec: { x: -sunE / mag, y: -sunN / mag }, lenFactor: 1 / Math.tan(alt), alt: altDeg };
}
/* Shadow vectors at 10:00 (hour angle -30°) and 15:00 (+30°) solar time. */
function sunVectors(dateStr, lat) {
  return [sunAt(dateStr, lat, -30), sunAt(dateStr, lat, 30)].map(function (s) {
    return { vec: s.vec, lenFactor: s.lenFactor };
  });
}
/* One zone per plant per evaluation: quad-hull points plus the translated
 * disc centre/radius, in plot inches. posFn defaults to posOf; the SVG passes
 * its display positions so shade emanates from the drawn discs. */
function shadeZones(bed, plants, dateStr, posFn) {
  var basis = northOf(bed);
  var date = (typeof dateStr === 'string' && dateStr) ? dateStr : currentShadeDate();
  var lat = shadeLat();
  var evals = [{ s: sunAt(date, lat, -30), op: .32 }, { s: sunAt(date, lat, 30), op: .22 }];
  var zones = [];
  (plants || []).forEach(function (p, i) {
    if (!p) return;
    var h = kindHeight(kindOfPlant(p)) * stageFactorOf(p);
    if (!(h > 0)) return;
    var r = shadeDiscRadius(p);
    var c = posFn ? posFn(p) : posOf(p);
    if (!c || !isFinite(c.x) || !isFinite(c.y)) return;
    evals.forEach(function (ev) {
      if (!(ev.s.lenFactor > 0)) return;
      var L = h * ev.s.lenFactor;
      var dx = (basis.east.x * ev.s.vec.x + basis.vec.x * ev.s.vec.y) * L;
      var dy = (basis.east.y * ev.s.vec.x + basis.vec.y * ev.s.vec.y) * L;
      var len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1e-9) return;
      var ux = dx / len, uy = dy / len, px = -uy, py = ux;
      var c2 = { x: c.x + dx, y: c.y + dy };
      zones.push({
        points: [
          { x: c.x + px * r, y: c.y + py * r }, { x: c2.x + px * r, y: c2.y + py * r },
          { x: c2.x - px * r, y: c2.y - py * r }, { x: c.x - px * r, y: c.y - py * r }
        ],
        cx: c2.x, cy: c2.y, r: r, op: ev.op, src: i, id: p.id || null
      });
    });
  });
  return zones;
}
function pointOnSegment(pt, a, b) {
  var dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
  var t = len2 ? ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  var ex = pt.x - (a.x + t * dx), ey = pt.y - (a.y + t * dy);
  return ex * ex + ey * ey <= 1e-12;
}
function pointInPolygon(pt, poly) {
  var i, j, inside = false;
  for (i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    if (pointOnSegment(pt, poly[j], poly[i])) return true;
    var xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
    if ((yi > pt.y) !== (yj > pt.y) && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function pointInShadeZone(pt, z) {
  if (!pt || !z) return false;
  var dx = pt.x - z.cx, dy = pt.y - z.cy;
  if (dx * dx + dy * dy <= z.r * z.r) return true;
  return pointInPolygon(pt, z.points);
}
/* Sun-lovers whose centre + 4 offsets (at r/2) are at least half covered by
 * other plants' zones — the union of the 10:00 and 15:00 shadows stands in
 * for the 13:00-equivalent shade (spec §5). */
function shadeWarnings(bed, dateStr) {
  var items = placed(bed);
  if (items.length < 2) return [];
  var date = (typeof dateStr === 'string' && dateStr) ? dateStr : currentShadeDate();
  var zones = shadeZones(bed, items, date);
  var out = [];
  items.forEach(function (p, i) {
    if (SUN_LOVER_KINDS.indexOf(kindOfPlant(p)) < 0) return;
    var c = posOf(p), off = shadeDiscRadius(p) / 2;
    var pts = [
      { x: c.x, y: c.y }, { x: c.x + off, y: c.y }, { x: c.x - off, y: c.y },
      { x: c.x, y: c.y + off }, { x: c.x, y: c.y - off }
    ];
    var hits = 0;
    pts.forEach(function (pt) {
      if (zones.some(function (z) { return z.src !== i && pointInShadeZone(pt, z); })) hits++;
    });
    if (hits * 2 >= pts.length) out.push({ plant: p, hits: hits, total: pts.length, date: date });
  });
  return out;
}
/* Root depth in inches: the variety's `d`, falling back to the plant record's
 * depth, then 12. */
function rootDepthOf(p) {
  var v = varietyOf(p);
  if (v && isFinite(+v.d)) return +v.d;
  return isFinite(+p.depth) ? +p.depth : 12;
}
/* A radish or lettuce variety that finishes in 60 days or less. `dtm` is an
 * array on most kit varieties and a scalar on some, read defensively. */
function quickVariety() {
  var k = kit();
  if (!k || !Array.isArray(k.flat)) return false;
  return k.flat.some(function (x) {
    var kind = cropKind(x);
    if (kind !== 'radish' && kind !== 'lettuce') return false;
    var n = +(Array.isArray(x.dtm) ? x.dtm[1] : x.dtm);
    return isFinite(n) && n <= 60;
  });
}
/* Count-based best-setup placement (spec §5), deterministic: instances are
 * placed largest-spacing first, then tallest, then in want-add order. Each
 * instance scans cells row-major within the area x gridSlots(v), is rejected
 * outright on any pairIssue against obstacles/already-placed plants, and is
 * otherwise scored by the evidence terms in the loop below (good companions,
 * diversity, trap crops, Three Sisters, root complementarity, shade
 * understory, plus the tall-north / low-south and creeping-border terms);
 * ties keep the first scanned. */
function arrangePlan(bed, area) {
  var R = area.R, C = area.C;
  var northEdge = northOf(bed).edge;
  var maxNorthDist = (northEdge === 'left' || northEdge === 'right') ? C - 1 : R - 1;
  var placedList = placed(bed).slice();
  /* Placed kinds/positions precomputed once and appended as plants are
   * placed, so scoring never re-derives them per candidate per neighbour. */
  var placedKinds = placedList.map(function (p) { return kindOfPlant(p); });
  var placedPos = placedList.map(function (p) { return posOf(p); });
  var placedHeights = placedList.map(function (p, i) { return kindHeight(placedKinds[i]); });
  var placedDepths = placedList.map(function (p) { return rootDepthOf(p); });
  var obstacleCount = placedList.length;
  /* Obstacle shade zones precomputed once per plan (spec §5): only plants
   * already in the bed cast shade for candidates — not takes placed during
   * this plan — to bound the cost. */
  var obstacleShade = shadeZones(bed, placedList.slice(0, obstacleCount), currentShadeDate());
  var take = [], total = 0;
  var crops = want.map(function (w) {
    var v = cropByKey(w.k);
    if (!v) return null;
    var n = Math.max(0, Math.round(+w.n) || 0);
    total += n;
    return { v: v, total: n, placed: 0, missing: n };
  });
  /* Per-variety scoring data computed once per crop (not per instance):
   * kind, height from the kind table, good-kind set, slots, border flag. */
  var meta = crops.map(function (info) {
    if (!info) return null;
    var kind = cropKind(info.v), goodSet = {};
    goodKindsOf(info.v).forEach(function (k) { goodSet[k] = 1; });
    return {
      kind: kind, h: heightIn(info.v), goodSet: goodSet,
      d: isFinite(+info.v.d) ? +info.v.d : 12,
      slots: gridSlots(info.v), border: BORDER_KINDS.indexOf(kind) >= 0
    };
  });
  var instances = [];
  want.forEach(function (w, i) {
    var info = crops[i];
    if (!info) return;
    for (var j = 0; j < info.total; j++) instances.push({ v: info.v, info: info, meta: meta[i], order: i, seq: instances.length });
  });
  instances.sort(function (a, b) {
    var sa = +a.v.sp || 0, sb = +b.v.sp || 0;
    if (sb !== sa) return sb - sa;
    if (b.meta.h !== a.meta.h) return b.meta.h - a.meta.h;
    if (a.order !== b.order) return a.order - b.order;
    return a.seq - b.seq;
  });
  instances.forEach(function (inst) {
    var v = inst.v, h = inst.meta.h, kind = inst.meta.kind, goodSet = inst.meta.goodSet, slots = inst.meta.slots;
    var best = null, bestScore = -Infinity;
    for (var r = 0; r < R; r++) {
      for (var c = 0; c < C; c++) {
        for (var s = 0; s < slots.length; s++) {
          var cand = { name: v.n, plotKey: v.k, emoji: v.e, plotCell: [c, r], plotSlot: slots[s], plotSpacing: +v.sp };
          var blocked = false;
          for (var qi = 0; qi < placedList.length; qi++) {
            if (pairIssue(cand, placedList[qi])) { blocked = true; break; }
          }
          if (blocked) continue;
          var pc = posOf(cand), score = 0;
          var divCount = 0, trapCount = 0, rootCount = 0, shadeCount = 0;
          var trioSeen = {}, isTrio = TRIO_KINDS.indexOf(kind) >= 0;
          var isTrapA = TRAP_KINDS_A.indexOf(kind) >= 0, isTrapB = TRAP_KINDS_B.indexOf(kind) >= 0;
          var isShade = SHADE_KINDS.indexOf(kind) >= 0;
          /* Sun-loving candidate centred in an obstacle's midday-equivalent
           * shade (union of its 10:00 and 15:00 zones) loses 25. */
          if (SUN_LOVER_KINDS.indexOf(kind) >= 0 && obstacleShade.length &&
            obstacleShade.some(function (z) { return pointInShadeZone(pc, z); })) score -= 25;
          for (var pi = 0; pi < placedList.length; pi++) {
            var pp = placedPos[pi], dx = pc.x - pp.x, dy = pc.y - pp.y;
            var dist = Math.sqrt(dx * dx + dy * dy), pk = placedKinds[pi];
            if (isTrio && dist <= 36 && TRIO_KINDS.indexOf(pk) >= 0) trioSeen[pk] = 1;
            if (dist > 24) continue;
            if (pk && goodSet[pk]) score += 30;
            if (pk && kind && pk !== kind) divCount++;
            if (pk && ((isTrapA && TRAP_KINDS_B.indexOf(pk) >= 0) ||
              (isTrapB && TRAP_KINDS_A.indexOf(pk) >= 0))) trapCount++;
            if (Math.abs(inst.meta.d - placedDepths[pi]) >= 6) rootCount++;
            if (isShade && placedHeights[pi] >= 60) shadeCount++;
          }
          score += Math.min(24, divCount * 8);
          score += Math.min(70, trapCount * 35);
          score += Math.min(45, rootCount * 15);
          score += Math.min(40, shadeCount * 20);
          if (isTrio) {
            var trioOk = true;
            TRIO_KINDS.forEach(function (tk) { if (tk !== kind && !trioSeen[tk]) trioOk = false; });
            if (trioOk) score += 40;
          }
          var nd = northDist(r, c, area, northEdge);
          if (h >= 36) score += nd * Math.min(10, h / 6);
          if (h <= 12) score += (maxNorthDist - nd) * 2;
          if (inst.meta.border && (r === 0 || r === R - 1 || c === 0 || c === C - 1)) score += 5;
          if (score > bestScore) { bestScore = score; best = { p: cand, v: v }; }
        }
      }
    }
    if (best) {
      take.push(best);
      placedList.push(best.p);
      placedKinds.push(kind);
      placedPos.push(posOf(best.p));
      placedHeights.push(kindHeight(kind));
      placedDepths.push(inst.meta.d);
      inst.info.placed++;
    }
  });
  crops.forEach(function (info) { if (info) info.missing = info.total - info.placed; });
  /* Succession hint: an empty area cell (no obstacle or take plant in it)
   * within 24" of a placed slow crop's centre, when the kit offers a radish
   * or lettuce that finishes in 60 days or less. Informational only. */
  var suggestions = [];
  var slowTake = take.filter(function (x) { return SLOW_KINDS.indexOf(cropKind(x.v)) >= 0; });
  if (slowTake.length && quickVariety()) {
    var occupied = {};
    placedList.slice(0, obstacleCount).forEach(function (p) { occupied[p.plotCell[0] + ',' + p.plotCell[1]] = 1; });
    take.forEach(function (x) { occupied[x.p.plotCell[0] + ',' + x.p.plotCell[1]] = 1; });
    var hintNear = false;
    for (var hr = 0; hr < R && !hintNear; hr++) {
      for (var hc = 0; hc < C && !hintNear; hc++) {
        if (occupied[hc + ',' + hr]) continue;
        var cx = hc * CELL + 6, cy = hr * CELL + 6;
        slowTake.forEach(function (x) {
          if (hintNear) return;
          var sp = posOf(x.p), dx = cx - sp.x, dy = cy - sp.y;
          if (Math.sqrt(dx * dx + dy * dy) <= 24) hintNear = true;
        });
      }
    }
    if (hintNear) suggestions.push('Quick fill beside the slow crops: radish or lettuce can finish before they need the room.');
  }
  return { R: R, C: C, take: take, crops: crops, total: total, suggestions: suggestions };
}
function wantRowHtml(w, i, plan) {
  var v = cropByKey(w.k);
  if (!v) return '';
  var info = plan.crops[i] || { v: v, total: Math.max(0, Math.round(+w.n) || 0), placed: 0, missing: Math.max(0, Math.round(+w.n) || 0) };
  var missing = Math.max(0, info.missing || 0);
  return '<div class="gvp-wantrow"><span><b><span class="gvp-swatch" style="background:' + cropColor(v) + '"></span>' + esc(v.n) + '</b><br><small><b>' + info.placed + '/' + info.total + ' plants</b>' +
    (missing ? ' · missing ' + missing : '') + '</small></span>' +
    '<span class="gvp-stepper"><button class="gxbtn" onclick="gv7WantStep(' + i + ',-1)" aria-label="One fewer plant">−</button>' +
    '<b>' + info.total + ' plant' + (info.total === 1 ? '' : 's') + '</b>' +
    '<button class="gxbtn" onclick="gv7WantStep(' + i + ',1)" aria-label="One more plant">+</button>' +
    '<button class="gxbtn danger" onclick="gv7WantDrop(' + i + ')" aria-label="Remove ' + esc(v.n) + '">✕</button></span></div>';
}
function syncWant(bed) {
  var list = document.getElementById('gvp-want-list');
  if (!bed || !list) return;
  var drawer = document.getElementById('gvp-plan-drawer');
  /* With the planner closed the bed shows only what is really planted. */
  if (drawer && drawer.hasAttribute('hidden')) {
    ghost = [];
    ghostTint = [];
    var closedCanvas = document.getElementById('gvp-canvas');
    if (closedCanvas) closedCanvas.innerHTML = svg(bed);
    return;
  }
  var area = wantArea(bed), plan = arrangePlan(bed, area);
  ghost = plan.take.map(function (x) { return x.p; });
  ghostTint = [];
  var tintSeen = {};
  plan.take.forEach(function (x) {
    var col = cropColor(x.v), key = x.p.plotCell[0] + ',' + x.p.plotCell[1] + ',' + col;
    if (tintSeen[key]) return;
    tintSeen[key] = 1;
    ghostTint.push({ c: x.p.plotCell[0], r: x.p.plotCell[1], color: col });
  });
  list.innerHTML = want.length
    ? want.map(function (w, i) { return wantRowHtml(w, i, plan); }).join('')
    : '<p class="small">No crops yet. Pick a variety above and add it.</p>';
  var rowsEl = document.getElementById('gvp-want-rows'), colsEl = document.getElementById('gvp-want-cols');
  if (rowsEl && document.activeElement !== rowsEl) rowsEl.value = String(area.R);
  if (colsEl && document.activeElement !== colsEl) colsEl.value = String(area.C);
  var line = document.getElementById('gvp-want-line');
  if (line) {
    var missingTotal = Math.max(0, plan.total - plan.take.length);
    line.textContent = (!want.length
      ? 'Add the crops you want, then set how many rows and columns to fill.'
      : plan.take.length + ' of ' + plan.total + ' plants fit' +
        (missingTotal ? ' · ' + missingTotal + ' couldn\'t fit' : '')) +
      (plan.suggestions && plan.suggestions.length ? ' ' + plan.suggestions.join(' ') : '');
  }
  var btn = document.getElementById('gvp-want-btn');
  if (btn) {
    btn.disabled = !plan.take.length;
    btn.textContent = plan.take.length ? 'Auto-fill ' + plan.take.length + ' plant' + (plan.take.length === 1 ? '' : 's') : 'Auto-fill';
  }
  var canvas = document.getElementById('gvp-canvas');
  if (canvas) canvas.innerHTML = svg(bed);
}
function wantPanel(bed) {
  var d = dims(bed);
  return '<div class="gvp-drawer" id="gvp-plan-drawer" hidden><b>Plant what I want</b>' +
    '<p class="small">Pick a variety above and add it, give each crop how many plants you want, then choose the rows and columns to fill. Best setup places the largest and tallest crops first and keeps good neighbours together. The bed previews the planting before anything is saved.</p>' +
    '<button class="gxbtn" onclick="gv7AddWant()">Add the picked variety</button>' +
    '<div class="gvp-want-list" id="gvp-want-list"></div>' +
    '<div class="gvp-gridline"><label class="small">Rows <input id="gvp-want-rows" type="number" inputmode="numeric" min="1" max="' + d.rows + '" value="' + d.rows + '" onchange="gv7WantGrid()"></label>' +
    '<label class="small">Columns <input id="gvp-want-cols" type="number" inputmode="numeric" min="1" max="' + d.cols + '" value="' + d.cols + '" onchange="gv7WantGrid()"></label></div>' +
    '<p class="small" id="gvp-want-line"></p>' +
    '<button class="gxbtn primary" id="gvp-want-btn" onclick="gv7FillWant()" disabled>Auto-fill</button></div>';
}

/* Tapping a planted cell opens its actions inline. The actions are per cell,
 * because that is how many plants share one square foot. */
function selectCell(c, r, bed) {
  var box = document.getElementById('gvp-sel');
  var group = plantsInCell(bed, c, r);
  if (!box || !group.length) return;
  selC = c; selR = r;
  var k = kit(), pv = (k && k.flat[pick]) ? k.flat[pick] : null;
  var kinds = [];
  group.forEach(function (p) {
    var v = varietyOf(p), key = (v && v.k) || String(p.name).toLowerCase();
    var row = kinds.filter(function (x) { return x.key === key; })[0];
    if (!row) { row = { key: key, name: p.name, emoji: p.emoji || (v && v.e) || '🌱', n: 0 }; kinds.push(row); }
    row.n++;
  });
  var free = pv ? freeSlotsIn(bed, c, r, pv) : [];
  var planned = group.filter(function (p) { return /^planned$/i.test(String(p.stage || '').trim()); }).length;
  var stageText = planned === group.length ? 'Planned' : planned ? planned + ' still planned' : 'Growing';
  var label = kinds.map(function (x) { return esc(x.emoji + ' ' + x.name) + (x.n > 1 ? ' ×' + x.n : ''); }).join(' · ');
  var addLine = '';
  if (pv) {
    addLine = free.length
      ? 'Adding ' + esc(pv.n) + ' · ' + pv.sp + '" in-row · ' + free.length + ' fit here'
      : 'No free spot for ' + esc(pv.n) + ' at ' + pv.sp + '" in this cell';
  }
  /* Neighbour line per distinct kind shown in the cell (the panel aggregates
   * ×n repeats of one variety, so one line per kind, not per record). */
  var neighLine = '', seenKinds = [];
  group.forEach(function (p) {
    var kind = kindOfPlant(p);
    if (!kind || seenKinds.indexOf(kind) >= 0) return;
    seenKinds.push(kind);
    var entry = compByKind(kind);
    if (!entry) return;
    neighLine += '<p class="small">Good beside: ' +
      (entry.good || []).slice(0, 3).map(function (x) { return esc(x); }).join(', ') +
      '. Keep apart: ' +
      (entry.avoid || []).slice(0, 3).map(function (x) { return esc(x); }).join(', ') + '.</p>';
  });
  box.innerHTML = '<div class="gvp-selcard"><div><b>' + label + '</b> <span class="small">cell ' + (c + 1) + ',' + (r + 1) +
    ' · ' + group.length + ' plant' + (group.length === 1 ? '' : 's') + ' · ' + stageText + '</span></div>' +
    (addLine ? '<div class="small gvp-addline">' + addLine + '</div>' : '') + neighLine +
    '<div class="gvp-actions">' +
    (free.length ? '<button class="gxbtn primary" onclick="gv7AddHere()">Add another</button>' : '') +
    (free.length > 1 ? '<button class="gxbtn" onclick="gv7AddHere(true)">Fill +' + free.length + '</button>' : '') +
    (planned ? '<button class="gxbtn' + (free.length ? '' : ' primary') + '" onclick="gv7PlantedCell()">Mark planted</button>' : '') +
    '<button class="gxbtn" onclick="gv7MoveCell()">Move cell</button>' +
    '<button class="gxbtn danger" onclick="gv7RemoveOne()">Remove one</button>' +
    '<button class="gxbtn danger" onclick="gv7RemoveCell()">Remove' + (group.length > 1 ? ' all ' + group.length : '') + '</button>' +
    '<button class="gxbtn" onclick="gv7ClearSel()">Close</button></div></div>';
}
function clearSel() { var box = document.getElementById('gvp-sel'); if (box) box.innerHTML = ''; }
function plantById(id) {
  var s = S();
  if (!s) return null;
  return (s.plants || []).filter(function (x) { return x && x.id === id; })[0] || null;
}
function addHere(all) {
  var bed = currentBed, k = kit();
  if (!bed || !k) return;
  var v = k.flat[pick], group = plantsInCell(bed, selC, selR), s = S();
  if (!v || !group.length || !s) return;
  var free = freeSlotsIn(bed, selC, selR, v);
  if (!free.length) { toast('No room for ' + v.n + ' in this cell'); return; }
  var n = all ? free.length : 1;
  pushUndo();
  for (var i = 0; i < n; i++) s.plants.push(recordFor(bed, v, selC, selR, null, free[i]));
  saveH(); rer(); refresh(bed);
  var now = plantsInCell(bed, selC, selR).length;
  toast('Added ' + n + ' ' + v.n + ' · ' + now + ' plant' + (now === 1 ? '' : 's') + ' in cell ' + (selC + 1) + ',' + (selR + 1));
  selectCell(selC, selR, bed);
}
function markCell() {
  var bed = currentBed, group = bed ? plantsInCell(bed, selC, selR) : [], changed = 0;
  if (!group.length) return;
  group.forEach(function (p) {
    if (!/^growing$/i.test(String(p.stage || '').trim())) changed++;
  });
  if (!changed) return;
  pushUndo();
  group.forEach(function (p) { p.stage = 'Growing'; });
  saveH(); rer(); refresh(bed);
  toast(changed + ' plant' + (changed === 1 ? '' : 's') + ' marked as planted');
  selectCell(selC, selR, bed);
}
function removeOne() {
  var bed = currentBed;
  if (!bed) return;
  var group = plantsInCell(bed, selC, selR).slice().sort(function (a, b) { return slotOf(a) - slotOf(b); });
  if (!group.length) return;
  var p = group[group.length - 1];
  if (!confirm('Remove one ' + p.name + ' from ' + bed.name + '?')) return;
  pushUndo();
  removeP(p.id, bed);
  clearSel();
}
function removeAll() {
  var bed = currentBed, s = S();
  if (!bed || !s) return;
  var group = plantsInCell(bed, selC, selR);
  if (!group.length) return;
  var what = group.length === 1 ? group[0].name : group.length + ' plants';
  if (!confirm('Remove all ' + what + ' from cell ' + (selC + 1) + ',' + (selR + 1) + '?')) return;
  var ids = {};
  group.forEach(function (p) { ids[p.id] = 1; });
  pushUndo();
  s.plants = s.plants.filter(function (p) { return !ids[p.id]; });
  saveH(); rer(); clearSel(); refresh(bed);
  toast('Removed ' + group.length + ' plant' + (group.length === 1 ? '' : 's'));
}
function moveCell() {
  var bed = currentBed;
  if (!bed) return;
  var group = plantsInCell(bed, selC, selR);
  if (!group.length) return;
  moving = { c: selC, r: selR };
  var canvas = document.getElementById('gvp-canvas');
  if (canvas) canvas.classList.add('gvp-moving');
  var box = document.getElementById('gvp-sel');
  if (!box) return;
  var names = [];
  group.forEach(function (p) { if (names.indexOf(p.name) < 0) names.push(p.name); });
  var what = group.length === 1 ? esc(group[0].name)
    : group.length + ' plants (' + names.map(function (n) { return esc(n); }).join(' + ') + ')';
  box.innerHTML = '<div class="gvp-selcard moving"><div><b>Moving ' + what + '</b> <span class="small">tap a cell in ' +
    esc(bed.name) + ' with room for every plant, or cancel to leave them where they are.</span></div>' +
    '<div class="gvp-actions"><button class="gxbtn" onclick="gv7CancelMove()">Cancel move</button></div></div>';
}
function cancelMove() {
  moving = null;
  var canvas = document.getElementById('gvp-canvas');
  if (canvas) canvas.classList.remove('gvp-moving');
  clearSel();
}
/* Find a point in the target cell for every plant being moved, one at a time,
 * so a mixed cell travels together only when the target has room for each
 * crop at its own spacing. */
function assignGroup(bed, group, c, r) {
  var taken = placed(bed).filter(function (x) { return group.indexOf(x) < 0; });
  var plan = [];
  for (var i = 0; i < group.length; i++) {
    var p = group[i], v = varietyOf(p) || { n: p.name, sp: spOf(p), k: p.plotKey };
    var free = gridSlots(v).filter(function (slot) {
      var cand = { name: p.name, plotKey: p.plotKey, plotCell: [c, r], plotSlot: slot, plotSpacing: spOf(p) };
      return !taken.some(function (x) { return !!pairIssue(cand, x); });
    });
    if (!free.length) return null;
    var use = free[0];
    plan.push({ p: p, slot: use });
    taken.push({ id: p.id, name: p.name, plotKey: p.plotKey, plotCell: [c, r], plotSlot: use, plotSpacing: spOf(p) });
  }
  return plan;
}
function dropHere(c, r, bed) {
  if (!moving) return;
  var src = plantsInCell(bed, moving.c, moving.r);
  if (!src.length) { cancelMove(); return; }
  if (moving.c === c && moving.r === r) { cancelMove(); return; }
  var plan = assignGroup(bed, src, c, r);
  if (!plan) { toast('Not enough room in that cell for every plant'); return; }
  pushUndo();
  plan.forEach(function (x) { x.p.plotCell = [c, r]; x.p.plotSlot = x.slot; x.p.plotSlotV = 2; });
  var n = src.length;
  moving = null;
  var canvas = document.getElementById('gvp-canvas');
  if (canvas) canvas.classList.remove('gvp-moving');
  clearSel();
  saveH(); rer(); refresh(bed);
  toast('Moved ' + n + ' plant' + (n === 1 ? '' : 's') + ' to cell ' + (c + 1) + ',' + (r + 1));
}
function removeP(id, bed) {
  var s = S();
  if (!s) return;
  s.plants = s.plants.filter(function (p) { return p.id !== id; });
  saveH(); rer(); refresh(bed);
  toast('Removed from ' + bed.name);
}

/* Client point -> plot inches. The rulers add margin to the viewBox, so map
 * through the SVG matrix instead of assuming the whole rendered box is soil. */
function plotPoint(e, bed) {
  var el = document.getElementById('gvp-svg');
  if (!el) return null;
  var d = dims(bed);
  try {
    var m = el.getScreenCTM();
    if (!m) return null;
    var pt = el.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(m.inverse());
  } catch (err) {
    var rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return { x: ((e.clientX - rect.left) / rect.width) * d.cols * CELL,
      y: ((e.clientY - rect.top) / rect.height) * d.rows * CELL };
  }
}

function tap(e, bed) {
  var d = dims(bed);
  var u = plotPoint(e, bed);
  if (!u) return;
  var x = u.x, y = u.y;
  var c = Math.floor(x / CELL);
  var r = Math.floor(y / CELL);
  if (c < 0 || r < 0 || c >= d.cols || r >= d.rows) return;
  if (moving) { dropHere(c, r, bed); return; }
  if (plantsInCell(bed, c, r).length) { selectCell(c, r, bed); return; }
  var k = kit();
  if (!k) return;
  var v = k.flat[pick];
  if (v) place(bed, v, c, r);
}

/* ---- Pinch zoom / pan / buttons ---------------------------------------------
 * gvpZoom is null (the fit viewBox, computed exactly as before) or
 * {x,y,w,h} in plot inches, consumed by svg() via viewBoxOf(). Width is
 * clamped to [fitW/4, fitW] with the height following the fit aspect, and
 * the origin is clamped so the view may overhang the fit box by at most
 * 25% of the fit size on any side (the pan clamp). Zooming back out to the
 * fit width collapses gvpZoom to null, so Reset and the fit view agree.
 *
 * Gesture precedence (the zoom handlers are registered on #gvp-canvas
 * before the drag handlers, and both delegate from the canvas so they
 * survive svg() re-renders):
 *  - Two pointers always win: the second pointerdown cancels any pending
 *    or lifted long-press drag (plant unmoved, ghost removed) and starts a
 *    pinch about the midpoint; no drag starts while two pointers are down.
 *    The pointer still down when a pinch ends is "dead" — it neither pans
 *    nor taps until it lifts.
 *  - One pointer: once a long-press has lifted on a mark, the drag owns
 *    that pointer. Before lift, movement past 10px — the same threshold
 *    that cancels a pending drag — pans instead, only when zoomed, so
 *    8–10px drift neither pans nor disturbs a pending lift (the view never
 *    shifts under a mark about to lift). A tap (<8px, <400ms) is untouched:
 *    the click still reaches tap() exactly as before, at fit and zoomed.
 *  - A pan or pinch that actually moved suppresses the synthetic click
 *    that follows it (existing gvpSuppressTap); a pointercancel never
 *    suppresses, matching the drag cancel rule.
 *  - Double-tap (two taps <300ms apart, <24px apart, neither a lifted
 *    drag) resets the zoom — but only while zoomed. At fit it is a no-op
 *    and both taps keep their normal plant/select behaviour, so rapid
 *    double taps at fit are unaffected. The second tap's click is
 *    suppressed so it does not plant or select again. */
var gvpPointers = new Map(), gvpPinch = null, gvpPan = null, gvpLastTap = null, gvpDeadPointers = {};

function fitBoxOf(bed) {
  var d = dims(bed), PAD = 7.5; /* inches of margin for the row and column rulers */
  return { x: -PAD, y: -PAD, w: d.cols * CELL + PAD + 2.5, h: d.rows * CELL + PAD + 2.5 };
}
function clampBoxOf(z, bed) {
  var fit = fitBoxOf(bed);
  var w = Math.max(fit.w / 4, Math.min(fit.w, +z.w || fit.w));
  var h = w * fit.h / fit.w;
  var x = Math.max(fit.x - fit.w * .25, Math.min(fit.x + fit.w - w + fit.w * .25, +z.x || 0));
  var y = Math.max(fit.y - fit.h * .25, Math.min(fit.y + fit.h - h + fit.h * .25, +z.y || 0));
  return { x: x, y: y, w: w, h: h };
}
function boxOf(bed) { return gvpZoom ? clampBoxOf(gvpZoom, bed) : fitBoxOf(bed); }
function viewBoxOf(bed) { var b = boxOf(bed); return b.x + ' ' + b.y + ' ' + b.w + ' ' + b.h; }
function applyZoomBox(box) {
  if (!currentBed) return;
  if (!box) gvpZoom = null;
  else {
    var c = clampBoxOf(box, currentBed);
    gvpZoom = c.w >= fitBoxOf(currentBed).w - 1e-9 ? null : c;
  }
  var svgEl = document.getElementById('gvp-svg');
  if (svgEl) svgEl.setAttribute('viewBox', viewBoxOf(currentBed));
}
function zoomStep(factor) {
  if (!currentBed) return;
  var f = +factor;
  if (!isFinite(f) || f <= 0) return;
  var fit = fitBoxOf(currentBed), box = boxOf(currentBed);
  var w = Math.max(fit.w / 4, Math.min(fit.w, box.w / f));
  if (w >= fit.w - 1e-9) { applyZoomBox(null); return; }
  var anchor = { x: box.x + box.w / 2, y: box.y + box.h / 2 }, ratio = w / box.w;
  applyZoomBox({
    x: anchor.x - (anchor.x - box.x) * ratio, y: anchor.y - (anchor.y - box.y) * ratio,
    w: w, h: w * fit.h / fit.w
  });
}
function zoomReset() { applyZoomBox(null); }
window.gv7ZoomStep = zoomStep;
window.gv7ZoomReset = zoomReset;
function resetZoomGesture() {
  gvpZoom = null;
  gvpPinch = null;
  gvpPan = null;
  gvpLastTap = null;
  gvpDeadPointers = {};
  gvpPointers.clear();
}
function plotAt(cx, cy) {
  return currentBed ? plotPoint({ clientX: cx, clientY: cy }, currentBed) : null;
}
function svgTouchNone(on) {
  var svgEl = document.getElementById('gvp-svg');
  if (svgEl) svgEl.style.touchAction = on ? 'none' : '';
}
function pinchPoints() {
  var pts = [];
  gvpPointers.forEach(function (p) { if (pts.length < 2) pts.push(p); });
  return pts;
}
function pinchStart() {
  var pts = pinchPoints();
  if (pts.length < 2) return null;
  var dx = pts[1].x - pts[0].x, dy = pts[1].y - pts[0].y;
  return { dist: Math.sqrt(dx * dx + dy * dy),
    midX: (pts[0].x + pts[1].x) / 2, midY: (pts[0].y + pts[1].y) / 2, moved: false };
}
function pinchMove() {
  var pts = pinchPoints();
  if (pts.length < 2 || !gvpPinch) return;
  var dx = pts[1].x - pts[0].x, dy = pts[1].y - pts[0].y;
  var dist = Math.sqrt(dx * dx + dy * dy);
  var midX = (pts[0].x + pts[1].x) / 2, midY = (pts[0].y + pts[1].y) / 2;
  if (!(gvpPinch.dist > 0) || !(dist > 0)) {
    gvpPinch.dist = dist; gvpPinch.midX = midX; gvpPinch.midY = midY;
    return;
  }
  /* Anchor on the content under the previous midpoint (CTM-converted with
   * the pre-move viewBox), scale about it, then follow the midpoint delta. */
  var anchor = plotAt(gvpPinch.midX, gvpPinch.midY), nowMid = plotAt(midX, midY);
  if (!anchor || !nowMid) return;
  var fit = fitBoxOf(currentBed), box = boxOf(currentBed);
  var w = Math.max(fit.w / 4, Math.min(fit.w, box.w * gvpPinch.dist / dist));
  var ratio = box.w ? w / box.w : 1;
  gvpPinch.moved = true;
  gvpPinch.dist = dist; gvpPinch.midX = midX; gvpPinch.midY = midY;
  applyZoomBox({
    x: anchor.x - (anchor.x - box.x) * ratio + (nowMid.x - anchor.x),
    y: anchor.y - (anchor.y - box.y) * ratio + (nowMid.y - anchor.y),
    w: w, h: w * fit.h / fit.w
  });
}
function endPinch(suppress) {
  if (!gvpPinch) return;
  var moved = gvpPinch.moved;
  gvpPinch = null;
  gvpPointers.forEach(function (p, id) { gvpDeadPointers[id] = true; });
  svgTouchNone(false);
  if (suppress && moved) suppressNextTap();
}
function zoomPointerDown(e) {
  if (!currentBed) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  gvpPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  delete gvpDeadPointers[e.pointerId];
  if (gvpPointers.size >= 2) {
    /* Pinch precedence over a pending or lifted drag (and any pan). */
    if (gvpDrag) cleanupDrag();
    gvpPan = null;
    gvpPinch = pinchStart();
    svgTouchNone(true);
    var canvasEl = document.getElementById('gvp-canvas');
    if (canvasEl) { try { canvasEl.setPointerCapture(e.pointerId); } catch (err) {} }
    return;
  }
  gvpPan = { pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, t0: Date.now(),
    moved: false, box: boxOf(currentBed) };
}
function zoomPointerMove(e) {
  if (!currentBed || !gvpPointers.has(e.pointerId)) return;
  if (gvpDeadPointers[e.pointerId]) return;
  var rec = gvpPointers.get(e.pointerId);
  rec.x = e.clientX; rec.y = e.clientY;
  if (gvpPinch && gvpPointers.size >= 2) { pinchMove(); return; }
  if (!gvpPan || e.pointerId !== gvpPan.pointerId) return;
  /* Once a long-press has lifted, the drag owns this pointer. */
  if (gvpDrag && gvpDrag.lifted && gvpDrag.pointerId === e.pointerId) { gvpPan = null; return; }
  if (!gvpZoom && !gvpPan.moved) return; /* one-pointer pan only when zoomed */
  var totalDx = e.clientX - gvpPan.x0, totalDy = e.clientY - gvpPan.y0;
  if (!gvpPan.moved && totalDx * totalDx + totalDy * totalDy <= 100) return; /* pan starts past 10px, aligned with the drag pre-lift cancel */
  gvpPan.moved = true;
  svgTouchNone(true);
  var origin = plotAt(gvpPan.x0, gvpPan.y0), cur = plotAt(e.clientX, e.clientY);
  if (!origin || !cur) return;
  var box = gvpPan.box;
  applyZoomBox({ x: box.x - (cur.x - origin.x), y: box.y - (cur.y - origin.y), w: box.w, h: box.h });
}
function zoomPointerUp(e) {
  var wasPinch = !!gvpPinch, dead = !!gvpDeadPointers[e.pointerId];
  gvpPointers.delete(e.pointerId);
  delete gvpDeadPointers[e.pointerId];
  if (wasPinch) {
    if (gvpPointers.size < 2) endPinch(true);
    return;
  }
  if (dead) return;
  var pan = (gvpPan && e.pointerId === gvpPan.pointerId) ? gvpPan : null;
  gvpPan = null;
  if (!pan) return;
  if (pan.moved) { svgTouchNone(false); suppressNextTap(); return; }
  if (gvpDrag && gvpDrag.lifted && gvpDrag.pointerId === e.pointerId) return;
  var dx = e.clientX - pan.x0, dy = e.clientY - pan.y0;
  if (Date.now() - pan.t0 >= 400 || dx * dx + dy * dy >= 64) return; /* not a tap */
  var now = Date.now();
  if (gvpZoom && gvpLastTap && now - gvpLastTap.t < 300) {
    var tdx = e.clientX - gvpLastTap.x, tdy = e.clientY - gvpLastTap.y;
    if (tdx * tdx + tdy * tdy < 576) { /* double-tap: <24px apart */
      gvpLastTap = null;
      zoomReset();
      suppressNextTap();
      return;
    }
  }
  gvpLastTap = { x: e.clientX, y: e.clientY, t: now };
}
function zoomPointerCancel(e) {
  var wasPinch = !!gvpPinch;
  gvpPointers.delete(e.pointerId);
  delete gvpDeadPointers[e.pointerId];
  if (wasPinch) {
    if (gvpPointers.size < 2) endPinch(false);
    return;
  }
  if (gvpPan && e.pointerId === gvpPan.pointerId) {
    var wasMoved = gvpPan.moved;
    gvpPan = null;
    if (wasMoved && !(gvpDrag && gvpDrag.lifted)) svgTouchNone(false);
  }
}

/* ---- Long-press drag to move (spec §3) --------------------------------------
 * pointerdown on a mark starts a 250ms lift timer; moving >10px before it
 * fires cancels (scroll/pan proceeds, and the eventual click still arrives
 * for tap-to-select). On lift the svg gets touch-action:none, a 44px HTML
 * ghost (in the canvas container, fixed-positioned) follows the pointer and
 * the .gvp-dropcell rect highlights the hovered cell. pointerup executes the
 * existing move logic (assignGroup + one pushUndo, as dropHere does);
 * pointercancel cleans up with no change and never suppresses the next tap.
 * Handlers delegate from #gvp-canvas (like the click handler) so they survive
 * svg() re-renders replacing the svg element; the events themselves originate
 * on #gvp-svg marks. Pointer capture is taken on the canvas at pointerdown
 * so an up/cancel outside the canvas still reaches these handlers, and the
 * drop cell is recomputed from the pointerup coordinates (not the last
 * pointermove) so a coalesced final move+up cannot drop in a stale cell. */
function dragCellOf(e, bed) {
  var u = plotPoint(e, bed);
  if (!u) return null;
  var d = dims(bed), c = Math.floor(u.x / CELL), r = Math.floor(u.y / CELL);
  if (c < 0 || r < 0 || c >= d.cols || r >= d.rows) return null;
  return { c: c, r: r };
}
function dragGhostAt(e) {
  if (!gvpDrag || !gvpDrag.ghost) return;
  gvpDrag.ghost.style.left = e.clientX + 'px';
  gvpDrag.ghost.style.top = e.clientY + 'px';
}
function dragHighlight(e) {
  var bed = currentBed;
  var svgEl = document.getElementById('gvp-svg');
  var rect = svgEl ? svgEl.querySelector('.gvp-dropcell') : null;
  var cell = bed ? dragCellOf(e, bed) : null;
  if (gvpDrag) gvpDrag.cell = cell;
  if (!rect) return;
  if (!cell) { rect.style.display = 'none'; return; }
  rect.setAttribute('x', String(cell.c * CELL));
  rect.setAttribute('y', String(cell.r * CELL));
  rect.style.display = '';
}
function liftDrag() {
  if (!gvpDrag || gvpDrag.lifted) return;
  var p = plantById(gvpDrag.pid);
  if (!p) { cleanupDrag(); return; }
  var svgEl = document.getElementById('gvp-svg');
  var canvas = document.getElementById('gvp-canvas');
  if (svgEl) svgEl.style.touchAction = 'none';
  if (canvas) {
    var ghost = document.createElement('div');
    ghost.className = 'gvp-dragghost';
    ghost.textContent = p.emoji || '🌱';
    ghost.style.background = cropColor(p);
    canvas.appendChild(ghost);
    gvpDrag.ghost = ghost;
  }
  gvpDrag.lifted = true;
  dragGhostAt({ clientX: gvpDrag.lastX, clientY: gvpDrag.lastY });
  dragHighlight({ clientX: gvpDrag.lastX, clientY: gvpDrag.lastY });
}
function cleanupDrag() {
  if (!gvpDrag) return;
  if (gvpDrag.timer) { clearTimeout(gvpDrag.timer); gvpDrag.timer = null; }
  if (gvpDrag.captureEl) {
    try { gvpDrag.captureEl.releasePointerCapture(gvpDrag.pointerId); } catch (err) {}
  }
  if (gvpDrag.ghost && gvpDrag.ghost.parentNode) gvpDrag.ghost.parentNode.removeChild(gvpDrag.ghost);
  var svgEl = document.getElementById('gvp-svg');
  if (svgEl) {
    svgEl.style.touchAction = '';
    var rect = svgEl.querySelector('.gvp-dropcell');
    if (rect) rect.style.display = 'none';
  }
  gvpDrag = null;
}
function suppressNextTap() {
  gvpSuppressTap = true;
  setTimeout(function () { gvpSuppressTap = false; }, 400);
}
function endDrag(e, cancelled) {
  if (!gvpDrag) return;
  if (e && e.pointerId !== gvpDrag.pointerId) return;
  var lifted = gvpDrag.lifted, pid = gvpDrag.pid, bed = currentBed;
  /* Drop cell from the up event itself, not the last move's cached cell. */
  var cell = (!cancelled && lifted && e && bed) ? dragCellOf(e, bed) : null;
  /* Only a completed up suppresses the synthetic click; a cancel must leave
   * the next tap working (and clear any stale suppression). */
  if (cancelled) gvpSuppressTap = false;
  else if (lifted) suppressNextTap();
  cleanupDrag();
  if (cancelled || !lifted || !cell || !bed) return;
  var p = plantById(pid);
  if (!p) return;
  if (p.plotCell[0] === cell.c && p.plotCell[1] === cell.r) return;
  /* Existing move logic: assignGroup finds the first slot passing pairIssue
   * against every other plant (its gridSlots+pairIssue gate, excluding the
   * dragged plant itself — freeSlotsIn would self-block adjacent cells). */
  var plan = assignGroup(bed, [p], cell.c, cell.r);
  if (!plan) { toast('No room for ' + p.name + ' in that cell'); return; }
  pushUndo();
  plan.forEach(function (x) { x.p.plotCell = [cell.c, cell.r]; x.p.plotSlot = x.slot; x.p.plotSlotV = 2; });
  saveH(); rer(); refresh(bed);
  toast('Moved 1 plant to cell ' + (cell.c + 1) + ',' + (cell.r + 1));
}
function dragPointerDown(e) {
  if (!currentBed || moving) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  /* Pinch precedence: while a second pointer is down the zoom handlers own
   * the gesture; a drag never starts (the zoom pointerdown already
   * cancelled any drag in flight). */
  if (gvpPinch || gvpPointers.size >= 2) return;
  var svgEl = document.getElementById('gvp-svg');
  if (!svgEl) return;
  var mark = e.target && e.target.closest ? e.target.closest('.gvp-mark') : null;
  if (!mark || !svgEl.contains(mark)) return;
  var pid = mark.getAttribute('data-pid');
  if (!pid) return;
  cleanupDrag();
  gvpSuppressTap = false;
  gvpDrag = { pid: pid, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY,
    lastX: e.clientX, lastY: e.clientY, lifted: false, cell: null, ghost: null, timer: null, captureEl: null };
  /* Capture on the canvas so up/cancel reach us even off-canvas (pre-lift
   * included); released in cleanupDrag. */
  var canvasEl = document.getElementById('gvp-canvas');
  gvpDrag.captureEl = canvasEl;
  if (canvasEl) {
    try { canvasEl.setPointerCapture(e.pointerId); } catch (err) {}
  }
  gvpDrag.timer = setTimeout(liftDrag, 250);
}
function dragPointerMove(e) {
  if (gvpPinch) return;
  if (!gvpDrag || e.pointerId !== gvpDrag.pointerId) return;
  gvpDrag.lastX = e.clientX; gvpDrag.lastY = e.clientY;
  if (!gvpDrag.lifted) {
    var dx = e.clientX - gvpDrag.x0, dy = e.clientY - gvpDrag.y0;
    if (dx * dx + dy * dy > 100) cleanupDrag();
    return;
  }
  dragGhostAt(e);
  dragHighlight(e);
}
function dragPointerUp(e) { endDrag(e, false); }
function dragPointerCancel(e) { endDrag(e, true); }

function openPlot(bed) {
  claim(bed);
  migrateSlots(bed);
  cleanupDrag();
  resetZoomGesture(); /* bed open/switch always starts at the fit view */
  moving = null;
  selC = null; selR = null;
  var d = dims(bed);
  var h = '<h3>Plot · ' + esc(bed.name) + '</h3>';
  var allBeds = beds();
  if (allBeds.length > 1) {
    h += '<label class="gvp-bedswitch"><span>Bed</span><select id="gvp-bedswitch" aria-label="Switch bed">' +
      allBeds.map(function (b, i) {
        return '<option value="' + i + '"' + (b.id === bed.id || (!bed.id && b.name === bed.name) ? ' selected' : '') + '>' + esc(b.name) + '</option>';
      }).join('') + '</select></label>';
  }
  h += '<p class="small">' + d.cols + ' × ' + d.rows + ' cells at 12 in · ' + (+bed.w).toFixed(1) + ' × ' + (+bed.l).toFixed(1) +
    ' ft. Tap a free cell to plant the picked variety; tap a planted cell to add, move or remove plants.</p>';
  h += '<div class="gvp-plantbar"><select id="gvp-variety" aria-label="Variety to plant">' + options() + '</select>' +
    '<button class="gxbtn primary" id="gvp-plan-btn" onclick="gv7Plan()">+ Plant</button>' +
    '<button class="gxbtn" id="gvp-undo-btn" onclick="gv7Undo()" disabled>Undo</button></div>';
  h += overlayControls();
  h += '<div class="gvp-stats" id="gvp-stats">' + stats(bed) + '</div>';
  h += timelineHtml('gvp');
  h += '<div class="gvp-canvas" id="gvp-canvas">' + svg(bed) + '</div>';
  h += '<p class="small gvp-overlay-legend" id="gvp-overlay-legend"' + (overlayLegend() ? '' : ' hidden') + '>' + esc(overlayLegend()) + '</p>';
  h += '<div id="gvp-sel"></div>';
  h += '<p class="small gvp-legend"><span class="gvp-dot ok"></span> growing <span class="gvp-dot plan"></span> planned <span class="gvp-dot space"></span> too close <span class="gvp-dot keep"></span> keep apart. Hollow marks are plans, solid are planted. Colour marks the crop; cells with four or more plants show dots and a count. Spacing and neighbour notes are planning hints, not guarantees.</p>';
  h += wantPanel(bed);
  h += indoorPanelHtml(bed);
  h += '<div id="gvp-report">' + report(bed) + '</div>';
  h += '<div class="gvp-actions"><button class="gxbtn" onclick="gv7Beds()">Change bed</button><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';
  modal(h);
  currentBed = bed;
  want = [];
  ghost = [];
  ghostTint = [];
  wantRows = d.rows;
  wantCols = d.cols;
  var sel = document.getElementById('gvp-variety');
  if (sel) {
    if (pick >= 0 && pick < sel.options.length) sel.value = String(pick);
    sel.onchange = function () {
      pick = +this.value;
      if (selC != null && selR != null) selectCell(selC, selR, bed);
    };
  }
  var bedSel = document.getElementById('gvp-bedswitch');
  if (bedSel) bedSel.onchange = function () { gv7BedSwitch(+this.value); };
  var canvas = document.getElementById('gvp-canvas');
  if (canvas) {
    canvas.addEventListener('click', function (e) {
      if (gvpSuppressTap) { gvpSuppressTap = false; return; }
      tap(e, bed);
    });
    /* Zoom handlers register before the drag handlers so a second
     * pointerdown can cancel a drag before any new one starts. */
    canvas.addEventListener('pointerdown', zoomPointerDown);
    canvas.addEventListener('pointerdown', dragPointerDown);
    canvas.addEventListener('pointermove', zoomPointerMove);
    canvas.addEventListener('pointermove', dragPointerMove);
    canvas.addEventListener('pointerup', zoomPointerUp);
    canvas.addEventListener('pointerup', dragPointerUp);
    canvas.addEventListener('pointercancel', zoomPointerCancel);
    canvas.addEventListener('pointercancel', dragPointerCancel);
  }
  var seasonInput = document.getElementById('gvp-season');
  if (seasonInput) seasonInput.addEventListener('input', function () { gv7SeasonDay(+this.value); });
  var seasonLineEl = document.getElementById('gvp-seasonline');
  if (seasonLineEl) seasonLineEl.textContent = seasonLine(bed, seasonDate || new Date());
  syncUndoBtn();
}

function bedList() {
  var bs = beds(), h = '<h3>Plan a bed</h3>';
  if (!bs.length) {
    h += '<p class="small">No garden bed has a length and width yet. Add one in the soil workspace, then come back to plan it.</p>' +
      '<div class="actions"><button class="gxbtn primary" onclick="gsBedForm()">Add a garden bed</button>' +
      '<button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';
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
    '<button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';
  modal(h);
}

/* Whole-garden overview (spec F1): read-only tiles over existing beds. */
function overviewStats(bed) {
  var d = dims(bed), items = placed(bed);
  var planned = items.filter(function (p) { return /^planned$/i.test(String(p.stage || '').trim()); }).length;
  return {
    growing: items.length - planned,
    planned: planned,
    cellsUsed: cellsOf(bed).length,
    cellsTotal: d.cols * d.rows,
    conflicts: conflicts(bed).length
  };
}
function overviewHtml() {
  var bs = beds();
  if (!bs.length) {
    return '<h3>Whole garden</h3><p class="small">No garden bed has a length and width yet. Add one in the soil workspace, then come back to plan it.</p>' +
      '<div class="actions"><button class="gxbtn primary" onclick="gsBedForm()">Add a garden bed</button>' +
      '<button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';
  }
  var maxArea = Math.max.apply(null, bs.map(function (b) { return (+b.w || 1) * (+b.l || 1); }));
  var h = '<h3>Whole garden</h3><p class="small">Every sized bed, to scale. Tap a bed to open its plan.</p>' + timelineHtml('gvo') + '<div class="gvp-overview">';
  bs.forEach(function (b, i) {
    var st = overviewStats(b);
    var share = Math.round(28 + 44 * Math.sqrt(((+b.w || 1) * (+b.l || 1)) / maxArea));
    h += '<button type="button" class="gvp-tile" style="flex-basis:' + share + '%;aspect-ratio:' + (+b.w) + '/' + (+b.l) +
      '" onclick="gv7Bed(' + i + ')" aria-label="' + esc(b.name) + ', ' + st.planned + ' planned, ' + st.growing + ' growing, ' +
      st.conflicts + ' conflicts">' +
      '<b>' + esc(b.name) + '</b>' +
      '<span>' + (+b.w).toFixed(1) + ' × ' + (+b.l).toFixed(1) + ' ft</span>' +
      '<span>' + st.planned + ' planned · ' + st.growing + ' growing</span>' +
      '<span>' + st.cellsUsed + '/' + st.cellsTotal + ' cells' + (st.conflicts ? ' · ' + st.conflicts + ' conflict' + (st.conflicts === 1 ? '' : 's') : '') + '</span>' +
      '</button>';
  });
  h += '</div>';
  h += indoorPanelHtml(null);
  h += '<div class="gvp-actions"><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';
  return h;
}
function indoorPanelHtml(bedOrNull) {
  var s = S();
  var plants = bedOrNull ? placed(bedOrNull) : ((s && s.plants) || []);
  var g = indoorGroups(plants);
  var today = iso(new Date());
  var h = '<div class="' + (bedOrNull ? 'gvp-indoor-compact' : 'gvp-indoor') + '"><b>Start indoors</b>' +
    '<p class="small">Zone-based estimates from your saved last frost — the packet and the weather still decide. Viewing this list schedules nothing.</p>';
  if (!g.indoors.length && !g.direct.length) {
    h += '<p class="small">No planned crops with sowing dates yet.</p></div>';
    return h;
  }
  g.indoors.forEach(function (grp) {
    h += '<div class="gvp-indoor-row"><span>' + esc(dateLabel(grp.dateISO)) + (grp.dateISO < today ? ' · due' : '') + '</span><span>' +
      grp.items.map(function (i) { return esc(i.name) + (i.count > 1 ? ' ×' + i.count : '') + ' (' + esc(i.bed) + ')'; }).join(', ') + '</span></div>';
  });
  if (g.direct.length) {
    h += '<b class="gvp-indoor-sub">Direct sow</b>';
    g.direct.forEach(function (grp) {
      h += '<div class="gvp-indoor-row"><span>' + esc(dateLabel(grp.dateISO)) + '</span><span>' +
        grp.items.map(function (i) { return esc(i.name) + (i.count > 1 ? ' ×' + i.count : '') + ' (' + esc(i.bed) + ')'; }).join(', ') + '</span></div>';
    });
  }
  return h + '</div>';
}
function overview() {
  modal(overviewHtml());
  var inp = document.getElementById('gvo-season'), line = document.getElementById('gvo-seasonline');
  var draw = function () {
    var base = new Date(seasonYearNow(), 0, 1); base.setDate(base.getDate() + (+inp.value || 0));
    seasonDate = base;
    if (line) line.textContent = 'Season: ' + dateLabel(iso(dayOnly(base))) + ' ' + base.getFullYear() + ' — open a bed to see stage marks';
  };
  if (inp) { inp.addEventListener('input', draw); draw(); }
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
    '<p class="small">Plan one of your soil beds to scale: tap a 12-inch cell to plant a variety, or auto-fill the bed in rows at the kit\'s spacing. Small crops fit several to a cell and different small crops can share one, and spacing and neighbour conflicts show before you plant.</p>' +
    '<div class="actions"><button class="gxbtn primary" onclick="gv7Beds()">Plan a bed</button>' +
    '<button class="gxbtn" onclick="gv7Overview()">View whole garden</button>' +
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
    '.gvp-canvas{margin:12px 0 6px;border:1px solid var(--line2);border-radius:14px;overflow:hidden;background:var(--panel-sunk);box-shadow:inset 0 2px 12px var(--map-shadow)}' +
    '.gvp-canvas svg{display:block;width:100%;height:auto;touch-action:manipulation}' +
    '.gvp-frame{fill:none}' +
    '.gvp-soil{fill:url(#gvp-soilg);stroke:var(--map-soil-border);stroke-width:.3}' +
    '.gvp-grid{stroke:rgba(240,234,216,.12);stroke-width:.12}' +
    '.gvp-cell{fill:transparent;stroke:var(--map-cell-border);stroke-width:.12}' +
    '.gvp-tint{opacity:.55;stroke:none}' +
    '.gvp-space{stroke:var(--map-space);stroke-width:.7}' +
    '.gvp-keep{stroke:var(--gold);stroke-width:.7}' +
    '.gvp-count{font-size:2.6px;font-weight:700;font-family:var(--font-ui);fill:var(--map-count-ink)}' +
    '.gvp-countbg{fill:var(--map-count-bg);stroke:none}' +
    '.gvp-ruler{font-size:3.8px;font-weight:700;font-family:var(--font-ui);fill:#e8c96a}' +
    '.gvp-emoji{text-anchor:middle;dominant-baseline:central;pointer-events:none}' +
    '.gvp-conflict{font-size:4.5px;fill:#ffb020;stroke:#201609;stroke-width:.4px;paint-order:stroke}' +
    '.gvp-actions{display:flex;flex-wrap:wrap;gap:9px;margin:14px 0 2px}' +
    '#gvp-sel{position:sticky;bottom:10px;z-index:6;margin:10px 0 0}' +
    '#gvp-sel:empty{display:none}' +
    '.gvp-selcard{padding:10px 12px;border:1px solid var(--line2);border-radius:12px;background:var(--panel-sunk);box-shadow:0 8px 22px var(--map-shadow)}' +
    '.gvp-selcard .gxbtn{min-height:40px}' +
    '.gvp-selcard.moving{border-color:var(--map-moving-line);background:var(--map-moving-bg)}' +
    '.gvp-canvas.gvp-moving{outline:2px dashed var(--map-moving-outline);outline-offset:2px}' +
    '.gv7-picks{margin:10px 0 0;border-top:1px solid var(--line)}' +
    '.gv7-row{display:flex;align-items:flex-start;gap:10px;padding:10px 0;border-bottom:1px solid var(--line);font-size:13px;line-height:1.45;cursor:pointer}' +
    '.gv7-row input{width:20px;height:20px;margin:1px 0 0;flex:0 0 auto;accent-color:var(--green2)}' +
    '.gv7-row span{min-width:0}' +
    '.gvp-selcard .gvp-actions{margin:8px 0 0}' +
    '.gvp-addline{margin:5px 0 0;color:var(--gold)}' +
    '.gvp-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:10px 0 0}' +
    '.gvp-stat{padding:7px 8px;border:1px solid var(--line2);border-radius:12px;background:var(--panel-sunk)}' +
    '.gvp-stat b{display:block;font-family:var(--font-display);font-size:19px;line-height:1.15}' +
    '.gvp-stat.grow b{color:var(--green2)}' +
    '.gvp-stat.plan b{color:var(--text-soft)}' +
    '.gvp-stat b small{font-family:var(--font-ui);font-size:11px;color:var(--muted)}' +
    '.gvp-stat span{display:block;font-size:9.5px;letter-spacing:.3px;text-transform:uppercase;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.gvp-stat.bad b{color:var(--red-soft)}' +
    '.gvp-stat.ok b{color:var(--green2)}' +
    /* Pinned below the sheet's own sticky header (65 px tall) so the variety
     * stays visible while the bed scrolls, without covering the close button. */
    '.gvp-plantbar{position:sticky;top:65px;z-index:4;display:flex;align-items:stretch;gap:8px;margin:12px -18px 0;padding:5px 18px;background:var(--panel);box-shadow:0 8px 14px -12px var(--map-shadow)}' +
    '.gvp-plantbar select{flex:1 1 auto;min-width:0;min-height:42px;padding:9px 12px;background:var(--panel-sunk);color:var(--text);border:1px solid var(--line2);border-radius:12px}' +
    '.gvp-plantbar .gxbtn{min-height:42px}' +
    '.gvp-plantbar .gxbtn{flex:0 0 auto;white-space:nowrap}' +
    '.gvp-drawer{margin:12px 0 0;padding:11px 12px 12px;border:1px solid var(--line2);border-radius:12px;background:var(--panel-sunk)}' +
    '.gvp-drawer[hidden]{display:none}' +
    '.gvp-drawer>b{font-size:13px}' +
    '.gvp-drawer p{margin:6px 0 10px}' +
    '.gvp-drawer .gxbtn[disabled]{opacity:.55}' +
    '.gvp-want-list{margin:10px 0 0}' +
    '.gvp-wantrow{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 0;border-top:1px solid var(--line)}' +
    '.gvp-wantrow small{line-height:1.4}' +
    '.gvp-stepper{display:flex;align-items:center;gap:6px;flex:0 0 auto}' +
    '.gvp-stepper .gxbtn{min-height:34px;padding:6px 9px}' +
    '.gvp-stepper b{font-size:12px;min-width:46px;text-align:center}' +
    '.gvp-gridline{display:flex;gap:14px;margin:10px 0 0;flex-wrap:wrap}' +
    '.gvp-gridline label{display:flex;align-items:center;gap:6px;font-size:12px}' +
    '.gvp-gridline input{width:62px;padding:8px 9px;border-radius:10px;border:1px solid var(--line2);background:var(--panel-sunk);color:inherit;font-size:15px}' +
    '.gvp-ghost{fill-opacity:.45;stroke:none}' +
    '.gvp-swatch{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:7px;vertical-align:-1px}' +
    '.gvp-overlayrow{display:flex;gap:6px;margin:10px 0 0;flex-wrap:wrap}' +
    '.gvp-overlaybtn{min-height:40px;flex:1 1 auto}' +
    '.gvp-overlaybtn[aria-pressed="true"]{background:var(--panel-sunk);border-color:var(--green2);color:var(--green2)}' +
    '.gvp-zoombtn{min-height:40px}' +
    '.gvp-overlay-legend[hidden]{display:none}' +
    '.gvp-shadedate{display:inline-flex;align-items:center;gap:6px;flex:1 1 auto}' +
    '.gvp-shadedate[hidden]{display:none}' +
    '.gvp-shadedate input{min-height:40px;padding:7px 9px;border:1px solid var(--line2);border-radius:10px;background:var(--panel-sunk);color:inherit;font-size:15px}' +
    '.gvp-ring-spacing{fill:none;stroke:rgba(240,234,216,.75);stroke-width:.35;stroke-dasharray:1.8 1.2}' +
    '.gvp-hready{fill:none;stroke:#ffb020;stroke-width:.8}' +
    '.gvp-hsoon{fill:none;stroke:#8fd694;stroke-width:.5;stroke-dasharray:1.8 1.2}' +
    '.gvp-hgrow{fill:none;stroke:rgba(240,234,216,.35);stroke-width:.35}' +
    '.gvp-dropcell{fill:rgba(255,176,32,.20);stroke:#ffb020;stroke-width:.6;stroke-dasharray:2 1.4;pointer-events:none}' +
    '.gvp-dragghost{position:fixed;width:44px;height:44px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:24px;pointer-events:none;z-index:9999;box-shadow:0 4px 14px rgba(0,0,0,.45);transform:translate(-50%,-50%)}' +
    '.gvp-legend{display:flex;flex-wrap:wrap;align-items:center;gap:6px}' +
    '.gvp-dot{display:inline-block;width:10px;height:10px;border-radius:50%;border:1px solid}' +
    '.gvp-dot.ok{background:var(--map-dot-ok-bg);border-color:var(--map-dot-ok-border)}' +
    '.gvp-dot.plan{background:transparent;border-color:var(--map-dot-ok-border);border-style:dashed}' +
    '.gvp-dot.space{background:var(--map-dot-space-bg);border-color:var(--map-dot-space-border)}' +
    '.gvp-dot.keep{background:var(--map-dot-keep-bg);border-color:var(--map-dot-keep-border)}' +
    '.gvp-conflicts{margin:8px 0 0;padding-left:18px}' +
    '.gvp-conflicts li{margin:4px 0;font-size:12px;line-height:1.5}' +
    '.gvp-conflicts li.space{color:var(--red-soft)}' +
    '.gvp-conflicts li.keep{color:var(--gold)}' +
    '.gvp-conflicts li.shade{color:var(--gold)}' +
    '.gvp-okline{color:var(--green2)}' +
    '.gvp-overview{display:flex;flex-wrap:wrap;gap:9px;margin:12px 0}' +
    '.gvp-tile{flex:1 1 28%;min-width:104px;min-height:64px;display:flex;flex-direction:column;justify-content:center;gap:2px;padding:10px;border:1px solid var(--line2);border-radius:12px;background:var(--panel-sunk);color:var(--text);cursor:pointer;text-align:left}' +
    '.gvp-tile b{font-family:var(--font-display);font-size:15px}' +
    '.gvp-tile span{font-size:11px;color:var(--muted)}' +
    '.gvp-seasonbar{display:flex;align-items:center;gap:9px;margin:10px 0 2px}' +
    '.gvp-seasonbar label{font-size:11px;text-transform:uppercase;letter-spacing:.3px;color:var(--muted)}' +
    '.gvp-seasonbar input[type=range]{flex:1 1 auto;min-height:40px}' +
    '.gvp-seasonline{font-size:12px;color:var(--text-soft)}' +
    '.gvp-mark-stage-not-yet{opacity:.25}' +
    '.gvp-mark-stage-done{opacity:.35}' +
    '.gvp-mark-stage-indoors{stroke-dasharray:1.2 .8}' +
    '.gvp-harvestring{fill:none;stroke:#e3b968;stroke-width:.55;pointer-events:none}' +
    '.gvp-indoor,.gvp-indoor-compact{margin:12px 0;padding:11px 12px;border:1px solid var(--line2);border-radius:12px;background:var(--panel-sunk)}' +
    '.gvp-indoor-row{display:flex;gap:10px;padding:7px 0;border-top:1px solid var(--line);font-size:13px}' +
    '.gvp-indoor-row span:first-child{flex:0 0 auto;color:var(--gold);font-weight:600}' +
    '.gvp-indoor-sub{display:block;margin-top:10px}' +
    '.gvp-bedswitch{display:flex;align-items:center;gap:9px;margin:8px 0}' +
    '.gvp-bedswitch select{flex:1 1 auto;min-height:42px;padding:9px 12px;background:var(--panel-sunk);color:var(--text);border:1px solid var(--line2);border-radius:12px}';
  document.head.appendChild(s);
}

/* The crop planner opens over the bed only when asked for, so the bed itself is
 * the first thing in the sheet. Closing it drops the preview back to reality. */
function togglePlan(open) {
  var drawer = document.getElementById('gvp-plan-drawer'), btn = document.getElementById('gvp-plan-btn');
  if (!drawer || !currentBed) return;
  var show = open != null ? !!open : drawer.hasAttribute('hidden');
  if (show) drawer.removeAttribute('hidden'); else drawer.setAttribute('hidden', '');
  if (btn) btn.textContent = show ? 'Close plan' : '+ Plant';
  if (show) {
    syncWant(currentBed);
    try { drawer.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    return;
  }
  ghost = [];
  ghostTint = [];
  var canvas = document.getElementById('gvp-canvas');
  if (canvas) canvas.innerHTML = svg(currentBed);
}
window.gv7Plan = function () { togglePlan(); };
window.gv7Beds = bedList;
window.gv7Overview = overview;
window.gv7Bed = function (i) { var bs = beds(); if (bs[i]) openPlot(bs[i]); };
window.gv7BedSwitch = function (i) { var bs = beds(); if (bs[i]) openPlot(bs[i]); };
window.gv7Plot = openPlot;
window.gv7StageOn = stageOn;
window.gv7IndoorGroups = indoorGroups;
window.gv7SeasonDay = function (n) {
  var base = new Date(seasonYearNow(), 0, 1);
  base.setDate(base.getDate() + (+n || 0));
  seasonDate = base;
  if (currentBed) refresh(currentBed);
};
window.gv7AddWant = function () {
  var bed = currentBed, k = kit();
  if (!bed || !k) return;
  var v = k.flat[pick];
  if (!v) return;
  if (want.some(function (w) { return w.k === v.k; })) { toast(v.n + ' is already in the mix'); return; }
  var sp = +v.sp || 0;
  want.push({ k: v.k, n: Math.max(1, sp >= 24 ? 4 : sp >= 12 ? 6 : 12) });
  syncWant(bed);
};
window.gv7WantDrop = function (i) {
  if (!want[i]) return;
  want.splice(i, 1);
  syncWant(currentBed);
};
window.gv7WantStep = function (i, delta) {
  var bed = currentBed;
  if (!bed || !want[i]) return;
  var cur = Math.round(+want[i].n) || 1;
  want[i].n = Math.max(1, cur + (delta > 0 ? 1 : delta < 0 ? -1 : 0));
  syncWant(bed);
};
window.gv7WantGrid = function () {
  var bed = currentBed;
  if (!bed) return;
  var d = dims(bed);
  var r = document.getElementById('gvp-want-rows'), c = document.getElementById('gvp-want-cols');
  wantRows = r ? clampInt(r.value, 1, d.rows) : wantRows;
  wantCols = c ? clampInt(c.value, 1, d.cols) : wantCols;
  syncWant(bed);
};
window.gv7FillWant = function () {
  var bed = currentBed, s = S();
  if (!bed || !s) return;
  var area = wantArea(bed), plan = arrangePlan(bed, area);
  if (!plan.take.length) { toast('No room for these crops in those rows and columns'); return; }
  pushUndo();
  var n = plan.take.length, missing = Math.max(0, plan.total - n);
  plan.take.forEach(function (x) {
    s.plants.push(recordFor(bed, x.v, x.p.plotCell[0], x.p.plotCell[1], null, x.p.plotSlot));
  });
  want = [];
  ghost = [];
  ghostTint = [];
  saveH(); rer(); refresh(bed);
  togglePlan(false);
  toast('Planted ' + n + ' plant' + (n === 1 ? '' : 's') + (missing ? ' · ' + missing + ' couldn\'t fit' : ''));
};
window.gv7Undo = undo;
window.gv7AddHere = addHere;
window.gv7PlantedCell = markCell;
window.gv7RemoveOne = removeOne;
window.gv7RemoveCell = removeAll;
window.gv7MoveCell = moveCell;
window.gv7CancelMove = cancelMove;
window.gv7ClearSel = clearSel;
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
  var moved = 0, left = 0, pending = legacyPlans();
  pending.forEach(function (p) { if (ids[p.id]) moved++; });
  if (!moved) return;
  pushUndo();
  moved = 0;
  pending.forEach(function (p) {
    if (ids[p.id]) { p.stage = 'Growing'; moved++; } else left++;
  });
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

window.GV7={cropColor:cropColor,cropKind:cropKind,colors:CROP_COLORS,northOf:northOf,sunAt:sunAt,sunVectors:sunVectors,shadeZones:shadeZones,shadeWarnings:shadeWarnings,harvestBucket:harvestBucket};
css();
window.GardenSections&&window.GardenSections.register('visual-garden-entry',50,inject);
})();
