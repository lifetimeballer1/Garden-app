/* Garden AI — enhancements module (consolidated).
 * Single home for the Command Center: growth stages, fertilizer / soil /
 * pest / harvest logs, seed inventory, rain report, seasonal planner,
 * alerts, and backup export/import.
 * Supersedes garden-enhancements-v2.js and garden-enhancements-v3.js
 * (v3 remains only as a thin loader shim; v2 is deleted).
 * Safe to load twice: execution is idempotent via window.__gxLoaded.
 * Depends on index.html globals (S, save, render, open/close, toast,
 * plantScore, rainHistory) but degrades gracefully when any are missing.
 */
(function () {
'use strict';
if (window.__gxLoaded) return;
window.__gxLoaded = true;

/* ---------- storage (one key + migration from legacy keys) ---------- */
var STORE_KEY = 'garden-ai-enhancements-v1';
var LEGACY_KEYS = ['garden-ai-toolkit-v3', 'garden-ai-toolkit-v2'];

function baseState() {
  return { fertilizer: [], amendments: [], pests: [], harvest: [], seeds: [],
           reminders: [], photos: [], journal: [], seasons: [], plantsMeta: {} };
}
function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
function arr(x) { return Array.isArray(x) ? x : []; }
/* Map a v2/v3 toolkit payload ({fertilizer,soil,pests,harvest,seeds,stages})
 * onto the consolidated schema. */
function fromLegacy(g) {
  var b = baseState();
  if (!isObj(g)) return b;
  b.fertilizer = arr(g.fertilizer);
  b.amendments = arr(g.amendments).concat(arr(g.soil));
  b.pests = arr(g.pests);
  b.harvest = arr(g.harvest);
  b.seasons = arr(g.seasons);
  b.seeds = arr(g.seeds).map(function (s) {
    if (!isObj(s)) return s;
    if (s.note != null && s.notes == null) s.notes = s.note;
    return s;
  });
  var stages = isObj(g.stages) ? g.stages : (isObj(g.plantsMeta) ? g.plantsMeta : {});
  Object.keys(stages).forEach(function (id) {
    if (isObj(stages[id])) b.plantsMeta[id] = stages[id];
  });
  return b;
}
function isEmptyState(st) {
  if (!isObj(st)) return true;
  var keys = ['fertilizer', 'amendments', 'pests', 'harvest', 'seeds', 'reminders', 'photos', 'journal', 'seasons'];
  for (var i = 0; i < keys.length; i++) if (arr(st[keys[i]]).length) return false;
  return Object.keys(isObj(st.plantsMeta) ? st.plantsMeta : {}).length === 0;
}
function hasLegacyData(g) {
  return isObj(g) && (arr(g.harvest).length || arr(g.seeds).length ||
    arr(g.fertilizer).length || arr(g.pests).length || arr(g.soil).length ||
    arr(g.amendments).length || Object.keys(isObj(g.stages) ? g.stages : {}).length);
}
function adoptLegacy() {
  for (var i = 0; i < LEGACY_KEYS.length; i++) {
    try {
      var lg = JSON.parse(localStorage.getItem(LEGACY_KEYS[i]) || 'null');
      if (hasLegacyData(lg)) return fromLegacy(lg);
    } catch (e) { /* ignore corrupt legacy payloads */ }
  }
  return null;
}
function loadX() {
  var st = baseState();
  try {
    var raw = null;
    try { raw = localStorage.getItem(STORE_KEY); } catch (e) { raw = null; }
    if (raw) {
      var parsed = JSON.parse(raw);
      if (isObj(parsed)) {
        Object.keys(st).forEach(function (k) {
          if (k === 'plantsMeta') {
            if (isObj(parsed[k])) st[k] = parsed[k];
          } else if (k in parsed) {
            st[k] = arr(parsed[k]);
          }
        });
        if (window.GardenSeasons) st.seasons = window.GardenSeasons.normalizeSeasons(st.seasons);
      }
    }
    /* Adopt legacy v2/v3 payloads when consolidated state is empty. */
    if (isEmptyState(st)) {
      var mig = adoptLegacy();
      if (mig) st = mig;
      X = st;
      saveX();
    }
  } catch (e) {
    st = baseState();
    try {
      if (localStorage.getItem(STORE_KEY)) {
        setTimeout(function () { toastMsg('Saved toolkit records could not be read — lists may look empty, but that does not prove they are gone. Restore a backup from More if you have one.'); }, 600);
      }
    } catch (ignored) {}
  }
  return st;
}
var X = loadX();
function persist() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(X)); }
  catch (e) { toastMsg('Could not save toolkit records on this device. Export a backup or free storage, then try again.'); }
}
function saveX() {
  persist();
  LEGACY_KEYS.forEach(function (k) {
    try { localStorage.removeItem(k); } catch (e) { /* keep going */ }
  });
}

/* ---------- helpers ---------- */
function num(x, fb) {
  var n = Number(x);
  return Number.isFinite(n) ? n : (fb === undefined ? 0 : fb);
}
function jsArg(v) { return esc(JSON.stringify(String(v == null ? '' : v))); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c;
  });
}
function todayStr() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function daysAgoStr(n) { var d = new Date(); d.setDate(d.getDate() - Math.max(0, Number(n) || 0)); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function S() { return (typeof window.S !== 'undefined' && isObj(window.S)) ? window.S : null; }
function plants() {
  var s = S();
  return s && Array.isArray(s.plants) ? s.plants : [];
}
function modal(html) {
  var m = document.getElementById('modal'), sh = document.getElementById('sheet');
  if (!m || !sh) return;
  if (typeof window.gardenModalOpen === 'function') { window.gardenModalOpen(html); return; }
  if (typeof window.openSheet === 'function') { window.openSheet(html); return; }
  sh.innerHTML = html; m.classList.add('open');
}
function toastMsg(x) {
  if (typeof window.toast === 'function') window.toast(x);
}
function rerender() {
  if (typeof window.render === 'function') { try { window.render(); } catch (e) { /* host render failed */ } }
}
function saveHost() {
  if (typeof window.save === 'function') { try { window.save(); } catch (e) { /* ignore */ } }
}
/* Forecast rain is unknown (null) without a fresh forecast — never 0.00in,
 * which would read as a dry forecast nobody made. */
function forecastRainIn() {
  try {
    var s = S();
    if (!s || !s.weather || !s.lastWeather || Date.now() - Number(s.lastWeather) > 36 * 60 * 60 * 1000) return null;
    var r = s.weather.daily && Array.isArray(s.weather.daily.rain)
      ? s.weather.daily.rain.slice(0, 7) : [];
    if (!r.length || r.some(function (x) { return x == null || x === '' || !Number.isFinite(Number(x)); })) return null;
    return r.reduce(function (a, x) { return a + Number(x); }, 0);
  } catch (e) { return null; }
}
function plantScoreIn(p) {
  if (typeof window.plantScore === 'function') {
    try { var score = window.plantScore(p); return score == null || !Number.isFinite(Number(score)) ? null : Number(score); } catch (e) { return null; }
  }
  return null;
}

/* ---------- garden health (hardened) ---------- */
/* Health is computed only from recorded signals. No crops, no recorded
 * moisture and no watering history means unknown (null) — never 0/100 for
 * an empty garden and never a mid-range score invented from defaults. */
function health() {
  try {
    var ps = plants().filter(function (p) { return String(p && p.stage || '').toLowerCase() !== 'planned'; });
    var parts = [];
    var recorded = ps.filter(function (p) { return p && p.moisture != null && p.moisture !== '' && Number.isFinite(Number(p.moisture)); });
    if (recorded.length) {
      parts.push({ weight: 0.65, value: recorded.reduce(function (a, p) {
        var m = Number(p.moisture);
        return a + (m >= 40 && m <= 80 ? 100 : m < 25 ? 20 : 65);
      }, 0) / recorded.length });
    }
    var scored = ps.map(plantScoreIn).filter(function (v) { return v != null; });
    if (scored.length) {
      parts.push({ weight: 0.35, value: scored.reduce(function (a, v) { return a + Math.max(0, 100 - v); }, 0) / scored.length });
    }
    if (!parts.length) return null;
    var totalWeight = parts.reduce(function (a, p) { return a + p.weight; }, 0);
    var value = parts.reduce(function (a, p) { return a + p.value * p.weight; }, 0) / totalWeight;
    return Math.max(0, Math.min(100, Math.round(value)));
  } catch (e) { return null; }
}
function healthText() {
  var h = health();
  return h == null ? 'Not enough recorded yet' : h + '/100';
}

/* ---------- styles ---------- */
function addStyles() {
  if (document.getElementById('gxstyle')) return;
  var s = document.createElement('style');
  s.id = 'gxstyle';
  s.textContent = '.gxgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}' +
    '.gxbtn{min-height:44px;padding:9px 11px;border:1px solid var(--line);background:var(--panel2);border-radius:11px;color:var(--text)}' +
    '.gxbtn.primary{background:var(--btn-primary-2-hover);border-color:var(--btn-primary-line)}' +
    '.gxstat{background:var(--panel2);border:1px solid var(--line);border-radius:12px;padding:11px}' +
    '.gxstat b{display:block;font:700 21px var(--font-display);margin-top:4px}' +
    '.gxlist>div{border-top:1px solid var(--line);padding:10px 0}' +
    '.gxlist>div:first-child{border-top:0}' +
    '.gxscore{font:700 28px var(--font-display)}' +
    '.gxwarn{color:var(--orange)}.gxgood{color:var(--green2)}.gxbad{color:var(--red)}';
  document.head.appendChild(s);
}

/* ---------- growth stages ---------- */
function stageOf(p) {
  return (X.plantsMeta[p.id] && X.plantsMeta[p.id].stage) || p.stage || 'Growing';
}
function plantTimeline() {
  var ps = plants();
  if (!ps.length) { modal('<h3>'+lineIcon('leaf')+'Growth &amp; Care Timeline</h3><div class="empty">No crops tracked yet. Add a crop in Garden to start its growth timeline.</div><div class="actions" style="margin-top:12px"><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>'); return; }
  modal('<h3>'+lineIcon('leaf')+'Growth &amp; Care Timeline</h3><p class="small">Track where each crop is and what should happen next. This is your season-long memory, not just today\'s checklist.</p><div class="gxlist">' +
    ps.map(function (p) {
      var m = X.plantsMeta[p.id] || {};
      return '<div><div class="row"><b>' + esc(p.emoji) + ' ' + esc(p.name) + '</b><span class="' +
        (p.moisture == null || p.moisture === '' || !Number.isFinite(Number(p.moisture)) ? '' : Number(p.moisture) < 40 ? 'gxwarn' : 'gxgood') + '">' +
        (p.moisture == null || p.moisture === '' || !Number.isFinite(Number(p.moisture)) ? 'moisture not recorded' : Math.round(Number(p.moisture)) + '% moisture') + '</span></div>' +
        '<div class="field"><label for="gxstage-' + esc(p.id) + '">Growth stage</label><select id="gxstage-' + esc(p.id) + '">' +
        ['Seedling', 'Transplant', 'Vegetative', 'Flowering', 'Fruit set', 'Harvest', 'Finished'].map(function (o) {
          return '<option' + (stageOf(p) === o ? ' selected' : '') + '>' + o + '</option>';
        }).join('') + '</select></div>' +
        '<div class="field"><label for="gxharv-' + esc(p.id) + '">Expected first harvest</label><input id="gxharv-' + esc(p.id) + '" type="date" value="' + esc(m.harvest || '') + '"></div>' +
        '<button class="gxbtn primary" onclick="gxSaveStage('+jsArg(p.id)+')">Save ' + esc(p.name) + '</button></div>';
    }).join('') + '</div><div class="actions" style="margin-top:12px"><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>');
}
window.gxSaveStage = function (id) {
  var s = S();
  var p = plants().find(function (x) { return x.id === id; });
  if (!p) return;
  var stEl = document.getElementById('gxstage-' + id);
  var hvEl = document.getElementById('gxharv-' + id);
  X.plantsMeta[id] = Object.assign({}, X.plantsMeta[id],
    { stage: stEl ? stEl.value : 'Growing', harvest: hvEl ? hvEl.value : '' });
  p.stage = X.plantsMeta[id].stage;
  saveX(); saveHost();
  if (typeof window.closeSheet === 'function') window.gardenModalClose();
  toastMsg('Growth stage saved');
  rerender();
};

/* ---------- log forms (fertilizer / amendments / pests / harvest) ---------- */
var LOG_CFG = {
  fertilizer: ['🧪 Fertilizer', 'Product or material', 'Amount / strength', 'Why you applied it'],
  amendments: ['🌿 Soil Amendment', 'Material (compost, manure, coffee grounds, etc.)', 'Amount', 'Where / why'],
  pests: ['🐛 Pest & Disease Log', 'Pest or symptom', 'Severity (1–5)', 'What you did'],
  harvest: ['🧺 Harvest Log', 'Crop', 'Amount', 'Notes']
};
function harvestBeds() {
  var beds = typeof window.gsBedNames === 'function' ? window.gsBedNames() : [];
  return ['Whole garden'].concat(arr(beds)).filter(function (v, i, a) { return a.indexOf(v) === i; });
}
function harvestUnits() { return ['lb', 'oz', 'g', 'kg', 'count', 'baskets']; }
function harvestForm(record, prefill) {
  /* prefill only applies when there is no stored record: the crop and bed of a
   * crop that has never been harvested, so the one-tap task can open the form. */
  var h = record || (isObj(prefill) ? prefill : {}), bedOptions = harvestBeds(), units = harvestUnits();
  if (h.bed && bedOptions.indexOf(h.bed) < 0) bedOptions.push(h.bed);
  var crop = h.crop || h.a || '';
  var amount = h.amount != null ? h.amount : '';
  var unit = h.unit || 'lb';
  var date = h.date || todayStr();
  var note = h.notes != null ? h.notes : (h.c || '');
  var bed = h.bed || 'Whole garden';
  modal('<h3>'+lineIcon('leaf') + (record ? 'Edit harvest' : 'Log harvest') + '</h3>' +
    '<div class="field"><label for="gh-crop">Crop</label><input id="gh-crop" maxlength="120" value="' + esc(crop) + '" placeholder="Tomatoes, peppers, strawberries…"></div>' +
    '<div class="field"><label for="gh-bed">Garden bed</label><select id="gh-bed">' + bedOptions.map(function (x) { return '<option value="' + esc(x) + '" ' + (x === bed ? 'selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select></div>' +
    '<div class="grid"><div class="field"><label for="gh-amount">Harvest amount</label><input id="gh-amount" type="number" min="0.0001" step="any" value="' + esc(amount) + '" placeholder="e.g. 2.5"></div>' +
    '<div class="field"><label for="gh-unit">Unit</label><select id="gh-unit">' + units.map(function (x) { return '<option ' + (x === unit ? 'selected' : '') + '>' + x + '</option>'; }).join('') + '</select></div></div>' +
    '<div class="field"><label for="gh-date">Harvest date</label><input id="gh-date" type="date" value="' + esc(date) + '"></div>' +
    '<div class="field"><label for="gh-notes">Notes (optional)</label><textarea id="gh-notes" maxlength="2000">' + esc(note) + '</textarea></div>' +
    '<div class="actions"><button class="gxbtn primary" onclick="gxSaveHarvest(' + (record ? X.harvest.indexOf(record) : -1) + ')">Save harvest</button>' +
    '<button class="gxbtn" onclick="gardenModalClose()">Cancel</button></div>');
}
function logForm(kind) {
  if (kind === 'harvest') return harvestForm(null);
  var c = LOG_CFG[kind];
  if (!c) return;
  /* Pests get the IPM shape: identify, set a tolerance, act least-toxic first. */
  if (kind === 'pests') {
    var tol = ['None - act now', 'Light damage', 'Some damage', 'Heavy damage'];
    modal('<h3>' + c[0] + '</h3>' +
      '<div class="field"><label for="gx1">' + esc(c[1]) + '</label><input id="gx1" placeholder="Aphids on kale, slug damage..."></div>' +
      '<div class="field"><label for="gx2">Severity (1-5)</label><input id="gx2" inputmode="numeric" placeholder="e.g. 2"></div>' +
      '<div class="field"><label for="gxtol">Damage you will accept before acting</label><select id="gxtol">' +
      tol.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="gx3">' + esc(c[3]) + '</label><textarea id="gx3" placeholder="Least first: hand-pick, barrier, airflow and spacing, then a labelled organic product."></textarea></div>' +
      '<div class="field"><label for="gxdate">Date</label><input id="gxdate" type="date" value="' + todayStr() + '"></div>' +
      '<div class="actions"><button class="gxbtn primary" onclick="gxSaveLog(\'pests\')">Save</button>' +
      '<button class="gxbtn" onclick="gardenModalClose()">Cancel</button></div>');
    return;
  }
  modal('<h3>' + c[0] + '</h3><div class="field"><label for="gx1">' + esc(c[1]) + '</label><input id="gx1"></div>' +
    '<div class="field"><label for="gx2">' + esc(c[2]) + '</label><input id="gx2"></div>' +
    '<div class="field"><label for="gx3">' + esc(c[3]) + '</label><textarea id="gx3"></textarea></div>' +
    '<div class="field"><label for="gxdate">Date</label><input id="gxdate" type="date" value="' + todayStr() + '"></div>' +
    '<div class="actions"><button class="gxbtn primary" onclick="gxSaveLog(\'' + kind + '\')">Save</button>' +
    '<button class="gxbtn" onclick="gardenModalClose()">Cancel</button></div>');
}
window.gxSaveLog = function (kind) {
  if (!LOG_CFG[kind] || !Array.isArray(X[kind])) return;
  var a = document.getElementById('gx1'), b = document.getElementById('gx2'),
      c = document.getElementById('gx3'), d = document.getElementById('gxdate');
  var v = a ? a.value.trim() : '';
  if (!v) { toastMsg('Enter the main detail first'); return; }
  var note = c ? c.value.slice(0, 2000) : '';
  var tol = document.getElementById('gxtol');
  if (tol && tol.value) note = 'Tolerance: ' + tol.value + '. ' + note;
  X[kind].push({ ts: Date.now(), date: d && d.value ? d.value : todayStr(),
    a: v.slice(0, 500), b: b ? b.value.slice(0, 500) : '', c: note });
  saveX();
  if (typeof window.closeSheet === 'function') window.gardenModalClose();
  toastMsg('Garden record saved');
  rerender();
};
window.gxSaveHarvest = function (index) {
  var crop = document.getElementById('gh-crop').value.trim();
  var bed = document.getElementById('gh-bed').value;
  var raw = document.getElementById('gh-amount').value;
  var amount = raw === '' ? NaN : Number(raw);
  var unit = document.getElementById('gh-unit').value;
  var date = document.getElementById('gh-date').value;
  var notes = document.getElementById('gh-notes').value.trim().slice(0, 2000);
  if (!crop || !bed || !date || !Number.isFinite(amount) || amount <= 0 || harvestUnits().indexOf(unit) < 0) {
    toastMsg('Enter a crop, bed, date and positive amount with a valid unit.');
    return;
  }
  var item = { id: index >= 0 && X.harvest[index] ? (X.harvest[index].id || 'harvest-' + Date.now()) : 'harvest-' + Date.now(),
    ts: index >= 0 && X.harvest[index] ? num(X.harvest[index].ts, Date.now()) : Date.now(),
    date: date, a: crop, b: String(amount) + ' ' + unit, c: notes,
    crop: crop, bed: bed, amount: amount, unit: unit, notes: notes };
  if (index >= 0 && X.harvest[index]) X.harvest[index] = item;
  else X.harvest.push(item);
  saveX();
  records('harvest', 'Harvest', '🧺');
  toastMsg(index >= 0 ? 'Harvest updated' : 'Harvest saved');
};
function harvestSummary(list) {
  var groups = {};
  list.forEach(function (x) {
    if (x.amount == null || !x.unit || !Number.isFinite(Number(x.amount))) return;
    var key = (x.bed || 'Whole garden') + '|' + (x.crop || x.a || 'Crop not named') + '|' + x.unit;
    groups[key] = (groups[key] || 0) + Number(x.amount);
  });
  var keys = Object.keys(groups).sort();
  return keys.length ? '<div class="section">Totals by bed, crop and unit</div><div class="gxlist">' +
    keys.map(function (k) { var p = k.split('|'); return '<div><b>' + esc(p[1]) + '</b><div class="small">' +
      esc(p[0]) + ' · ' + groups[k].toLocaleString(undefined, { maximumFractionDigits: 3 }) + ' ' + esc(p[2]) + '</div></div>'; }).join('') +
    '</div><p class="small">Totals include structured entries only. Different units are kept separate; older entries are not guessed or converted.</p>' :
    '<p class="small">Add structured harvest entries to see totals. Older harvest notes remain in your history.</p>';
}
function records(kind, title, emoji) {
  var list = arr(X[kind]).slice().sort(function (a, b) { return num(b && b.ts) - num(a && a.ts); });
  modal('<h3>' + emoji + ' ' + esc(title) + '</h3><div class="actions">' +
    '<button class="gxbtn primary" onclick="gxForm(\'' + kind + '\')">＋ Add record</button></div>' +
    (kind === 'harvest' ? harvestSummary(list) : '') +
    '<div class="gxlist" style="margin-top:10px">' + (list.length ? list.map(function (x) {
      var actualIndex = X[kind].indexOf(x);
      var detail = kind === 'harvest' && x.amount != null
        ? esc(x.amount) + ' ' + esc(x.unit || '') + ' · ' + esc(x.bed || 'Whole garden')
        : esc(x.b || '') + (x.c ? ' · ' + esc(x.c) : '');
      return '<div><div class="row"><b>' + esc(x.crop || x.a) + '</b><span class="small">' + esc(x.date) + '</span></div>' +
        '<div class="small">' + detail + '</div>' +
        (kind === 'harvest' ? '<button class="gxbtn" style="margin-top:7px" onclick="gxEditHarvest(' + actualIndex + ')">Edit</button> ' : '') +
        '<button class="gxbtn" style="margin-top:7px" onclick="gxDelete(\'' + kind + '\',' + actualIndex + ')">Delete</button></div>';
    }).join('') : '<div class="empty">No records yet. Log a harvest or add a garden observation to start your history.</div>') + '</div>' +
    '<div class="actions" style="margin-top:12px"><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>');
}
window.gxRenameBedRecords = function (oldName, newName) {
  if (!oldName || !newName || oldName === newName) return;
  var changed = false;
  X.harvest.forEach(function (x) { if (x.bed === oldName) { x.bed = newName; changed = true; } });
  if (changed) saveX();
};
/* Season archive bridge: garden-season-archive.js reads/writes seasons
 * through here so the in-memory enhancements state stays the single copy —
 * a direct localStorage write would be overwritten by the next saveX(). */
window.gxSeasonStore = {
  seasons: function () { return arr(X.seasons); },
  harvest: function () { return arr(X.harvest); },
  saveSeasons: function (list) {
    X.seasons = window.GardenSeasons ? window.GardenSeasons.normalizeSeasons(list) : arr(list);
    saveX();
    return X.seasons;
  }
};
window.gxEditHarvest = function (index) {
  if (index < 0 || !X.harvest[index]) return;
  harvestForm(X.harvest[index]);
};
/* ---------- one-tap capture from a Today task ----------
 * These write into the same harvest and pest records the forms write, so the
 * records stay in one place and tomorrow's advice reads them. */
function sameCrop(record, crop) {
  return String((record && (record.crop || record.a)) || '').trim().toLowerCase() === String(crop || '').trim().toLowerCase();
}
function logDayLabel(value) {
  var day = /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))
    ? new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)), 12)
    : new Date(num(value, Date.now()));
  return isNaN(day.getTime()) ? 'on a saved date' : 'on ' + day.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
window.gxLastHarvest = function (crop) {
  var list = arr(X.harvest).filter(function (record) {
    return sameCrop(record, crop) && Number.isFinite(Number(record.amount)) && !!record.unit;
  }).sort(function (a, b) { return num(b.ts) - num(a.ts); });
  return list[0] || null;
};
window.gxQuickHarvest = function (entry) {
  entry = isObj(entry) ? entry : {};
  var crop = String(entry.crop || '').trim();
  var amount = Number(entry.amount), unit = String(entry.unit || '');
  if (!crop || !Number.isFinite(amount) || amount <= 0 || harvestUnits().indexOf(unit) < 0) return false;
  var notes = String(entry.notes || '').slice(0, 2000), bed = String(entry.bed || 'Whole garden');
  X.harvest.push({
    id: 'harvest-' + Date.now(), ts: Date.now(), date: todayStr(),
    a: crop, b: String(amount) + ' ' + unit, c: notes,
    crop: crop, bed: bed, amount: amount, unit: unit, notes: notes
  });
  saveX();
  return true;
};
window.gxQuickHarvestForm = function (crop, bed) {
  harvestForm(null, { crop: String(crop || ''), bed: String(bed || 'Whole garden') });
};
window.gxQuickPestForm = function () {
  logForm('pests');
};
/* Harvest records are per crop; pest records carry the observation, not a crop,
 * so the pest line is the garden-wide log and says so. */
window.gxRecentFor = function (crop) {
  var name = String(crop || '').trim().toLowerCase();
  var harvests = arr(X.harvest).filter(function (record) { return sameCrop(record, name); })
    .sort(function (a, b) { return num(b.ts) - num(a.ts); });
  var pests = arr(X.pests).filter(function (record) {
    var ts = num(record && record.ts, 0);
    return ts > 0 && Date.now() - ts <= 14 * 864e5;
  }).sort(function (a, b) { return num(b.ts) - num(a.ts); });
  var h = harvests[0], p = pests[0];
  return {
    crop: crop,
    harvestCount: harvests.length,
    lastHarvest: h ? { dateLabel: logDayLabel(h.date || h.ts), amount: h.amount, unit: h.unit, bed: h.bed || '' } : null,
    lastPest: p ? { dateLabel: logDayLabel(p.date || p.ts), detail: p.a || '' } : null
  };
};
window.gxForm = function (k) {
  if (typeof window.closeSheet === 'function') window.gardenModalClose();
  setTimeout(function () { logForm(k); }, 0);
};
window.gxDelete = function (k, i) {
  if (!Array.isArray(X[k])) return;
  var target = X[k][i];
  if (!target) return;
  X[k] = X[k].filter(function (x) { return x !== target; });
  saveX();
  toastMsg('Record deleted');
  records(k, k, '📋');
};

/* ---------- seed inventory ---------- */
function seedInventory() {
  modal('<h3>'+lineIcon('seed')+'Seed Inventory</h3><p class="small">Track what you have before buying more.</p>' +
    '<div class="actions"><button class="gxbtn primary" onclick="gxSeedAdd()">＋ Add seed</button></div>' +
    '<div class="gxlist">' + (X.seeds.length ? X.seeds.map(function (x, i) {
      var age = window.GardenCalendar ? window.GardenCalendar.seedAgeYears(x.year, new Date().getFullYear()) : null;
      var ageText = age === null ? (x.year ? 'packet year ' + x.year : 'packet year not recorded')
        : age === 0 ? "this year's seed (" + x.year + ')' : age + (age === 1 ? ' year' : ' years') + ' old (' + x.year + ')';
      var planted = plants().some(function (pl) {
        return window.GardenCalendar
          ? window.GardenCalendar.normalizeName(pl && pl.name) === window.GardenCalendar.normalizeName(x.name)
          : String(pl && pl.name || '').toLowerCase() === String(x.name || '').toLowerCase();
      });
      return '<div><div class="row"><b>' + esc(x.name) + '</b><span>' + esc(x.qty || 'quantity not recorded') + '</span></div>' +
        '<div class="small">' + esc(ageText) + ' · ' + (planted ? 'in your garden plan' : 'not in your garden plan yet') + (x.notes ? ' · ' + esc(x.notes) : '') + '</div>' +
        '<button class="gxbtn" onclick="gxSeedDel(' + i + ')">Delete</button></div>';
    }).join('') : '<div class="empty">No seeds tracked. Use Add seed above to record the varieties you have.</div>') + '</div>' +
    '<div class="actions" style="margin-top:12px"><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>');
}
window.gxSeeds = seedInventory;
window.gxSeedAdd = function () {
  if (typeof window.closeSheet === 'function') window.gardenModalClose();
  setTimeout(function () {
    modal('<h3>Add seed</h3><div class="field"><label for="sn">Crop / variety</label><input id="sn"></div>' +
      '<div class="field"><label for="sq">Quantity</label><input id="sq"></div>' +
      '<div class="field"><label for="sy">Seed year</label><input id="sy" type="number" value="' + new Date().getFullYear() + '"></div>' +
      '<div class="field"><label for="sx">Notes</label><textarea id="sx"></textarea></div>' +
      '<div class="actions"><button class="gxbtn primary" onclick="gxSeedSave()">Save</button>' +
      '<button class="gxbtn" onclick="gardenModalClose()">Cancel</button></div>');
  }, 0);
};
window.gxSeedSave = function () {
  var nEl = document.getElementById('sn');
  var name = nEl ? nEl.value.trim() : '';
  if (!name) { toastMsg('Enter a crop or variety'); return; }
  var q = document.getElementById('sq'), y = document.getElementById('sy'), x = document.getElementById('sx');
  X.seeds.push({ name: name.slice(0, 200), qty: q ? q.value.slice(0, 100) : '',
    year: y ? y.value.slice(0, 10) : '', notes: x ? x.value.slice(0, 1000) : '' });
  saveX();
  if (typeof window.closeSheet === 'function') window.gardenModalClose();
  toastMsg('Seed added');
  rerender();
};
window.gxSeedDel = function (i) {
  X.seeds.splice(i, 1);
  saveX();
  seedInventory();
};

/* ---------- rain report / season / alerts ---------- */
function rainReport() {
  var s = S() || {};
  function tot(n) {
    var cut = daysAgoStr(n);
    return arr(s.rain).filter(function (x) { return x && x.date >= cut; })
      .reduce(function (a, x) { return a + num(x.amount, 0); }, 0);
  }
  modal('<h3>'+lineIcon('rain')+'Rain &amp; Water Report</h3><div class="gxgrid">' +
    '<div class="gxstat"><span class="label">7-day logged</span><b class="blue">' + tot(7).toFixed(2) + '”</b></div>' +
    '<div class="gxstat"><span class="label">30-day logged</span><b class="blue">' + tot(30).toFixed(2) + '”</b></div>' +
    '<div class="gxstat"><span class="label">Waterings logged</span><b>' + arr(s.water).length + '</b></div>' +
    '<div class="gxstat"><span class="label">Forecast 7-day</span><b class="blue">' + (forecastRainIn() == null ? 'Not available' : forecastRainIn().toFixed(2) + '”') + '</b></div></div>' +
    (arr(s.rain).length ? '' : '<p class="small">No rain is logged yet, so the logged totals above are records of nothing entered — not proof that no rain fell.</p>') +
    '<p class="small">Use this as a water-balance record. Forecast ET₀ is also available when weather data supplies it; ET₀ is a reference estimate, not a command to irrigate.</p>' +
    '<div class="actions"><button class="gxbtn primary" onclick="rainHistory()">Open rain history</button>' +
    '<button class="gxbtn" onclick="gardenModalClose()">Close</button></div>');
}
window.gxRain = rainReport;
function season() {
  var month = new Date().getMonth() + 1;
  var rows = [['Jan', 'Plan seeds, inspect tools, amend beds'],
    ['Feb', 'Start cool-season planning and seed inventory'],
    ['Mar', 'Warm-season bed prep; watch late cold'],
    ['Apr', 'Transplant warm crops as conditions allow'],
    ['May', 'Mulch, train vines, monitor pests'],
    ['Jun', 'Deep-water during dry spells; harvest often'],
    ['Jul', 'Heat management, mulch, pest scouting'],
    ['Aug', 'Fall crop planning and seed saving'],
    ['Sep', 'Fall planting and cleanup of finished crops'],
    ['Oct', 'Cool-season harvest and soil building'],
    ['Nov', 'Compost, cover crops, protect perennials'],
    ['Dec', 'Review journal and plan next season']];
  modal('<h3>'+lineIcon('calendar')+'Seasonal Planner</h3><p class="small">General planning guide. Actual planting should follow local weather and soil conditions.</p><div class="gxlist">' +
    rows.map(function (x, i) {
      return '<div class="row"><b>' + x[0] + '</b><span class="small" style="max-width:78%;text-align:right">' + x[1] +
        ((i + 1 === month) ? ' · <b class="gold">THIS MONTH</b>' : '') + '</span></div>';
    }).join('') + '</div><div class="actions" style="margin-top:12px"><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>');
}
window.gxSeason = season;
function alerts() {
  var list = [];
  var s = S();
  var w = s && s.weather && s.weather.daily;
  var fresh = !!(s && s.weather && s.lastWeather && Date.now() - Number(s.lastWeather) <= 36 * 60 * 60 * 1000);
  if (w && fresh) {
    var hi = w.hi && w.hi[0] != null ? Number(w.hi[0]) : NaN;
    if (Number.isFinite(hi) && hi >= 95) list.push('🔥 Extreme heat: check moisture more often and protect plants from heat stress.');
    if (Number.isFinite(hi) && hi <= 35) list.push('🥶 Cold risk: protect sensitive warm-season crops if your local forecast warrants it.');
    var fr = forecastRainIn();
    if (fr != null && fr >= 2) list.push('🌧️ Heavy rain potential: improve drainage and avoid adding irrigation before rain.');
  }
  plants().forEach(function (p) {
    if (!p || p.moisture == null || p.moisture === '' || !Number.isFinite(Number(p.moisture))) return;
    var m = Number(p.moisture);
    if (m < 30) list.push('💧 ' + p.name + ' is very dry in the recorded soil estimate — verify the root zone.');
    if (m > 85) list.push('🌊 ' + p.name + ' is very wet in the recorded estimate — avoid adding water.');
  });
  modal('<h3>'+lineIcon('snow')+'Garden Alerts</h3>' + (list.length
    ? list.map(function (x) { return '<div class="card">' + esc(x) + '</div>'; }).join('')
    : '<div class="empty">' + (!plants().length && !fresh
        ? 'No alerts can be assessed yet: no crops are recorded and there is no current forecast. That is unknown, not all-clear.'
        : !fresh
          ? 'No alerts from your saved crop records, and the forecast is missing or out of date, so weather alerts are unknown. Refresh weather to check.'
          : 'No major alerts from the data currently available. Keep recording observations; alerts appear when saved records show a concern.') + '</div>') +
    '<div class="actions"><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>');
}
window.gxAlerts = alerts;

/* ---------- dashboard ---------- */
function dashboard() {
  var h = health(), s = S() || {};
  modal('<h3>'+lineIcon('soil')+'Garden Command Center</h3><div class="gxgrid">' +
    '<div class="gxstat"><span class="label">Garden health</span><b class="' +
    (h == null ? '' : h >= 75 ? 'gxgood' : h >= 50 ? 'gxwarn' : 'gxbad') + '">' + healthText() + '</b></div>' +
    '<div class="gxstat"><span class="label">Crops</span><b>' + plants().length + '</b></div>' +
    '<div class="gxstat"><span class="label">Harvest records</span><b>' + X.harvest.length + '</b></div>' +
    '<div class="gxstat"><span class="label">Pest records</span><b>' + X.pests.length + '</b></div>' +
    '<div class="gxstat"><span class="label">Fertilizer records</span><b>' + X.fertilizer.length + '</b></div>' +
    '<div class="gxstat"><span class="label">Soil amendments</span><b>' + X.amendments.length + '</b></div></div>' +
    '<div class="section">Management</div><div class="actions">' +
    '<button class="gxbtn primary" onclick="plantTimeline()">🌱 Growth</button>' +
    '<button class="gxbtn" onclick="records(\'fertilizer\',\'Fertilizer Log\',\'🧪\')">🧪 Fertilizer</button>' +
    '<button class="gxbtn" onclick="records(\'amendments\',\'Soil Log\',\'🌿\')">🌿 Soil</button>' +
    '<button class="gxbtn" onclick="records(\'pests\',\'Pest & Disease\',\'🐛\')">🐛 Pests</button>' +
    '<button class="gxbtn" onclick="records(\'harvest\',\'Harvest\',\'🧺\')">🧺 Harvest</button>' +
    '<button class="gxbtn" onclick="gxSeeds()">🌰 Seeds</button>' +
    '<button class="gxbtn" onclick="gxRain()">🌧️ Rain</button>' +
    '<button class="gxbtn" onclick="gxSeason()">📅 Season</button>' +
    '<button class="gxbtn" onclick="gxAlerts()">🚨 Alerts</button></div>' +
    '<div class="section">Data</div><div class="actions">' +
    '<button class="gxbtn primary" onclick="gxExport()">⬇️ Export backup</button>' +
    '<button class="gxbtn" onclick="gxImport()">⬆️ Import backup</button></div>' +
    '<div class="actions" style="margin-top:12px"><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>');
}

/* Export/import (records() intentionally global: dashboard buttons call it). */
window.records = records;
window.plantTimeline = plantTimeline;
window.gxCenter = dashboard;
window.dashboard = window.dashboard || dashboard;

window.gxExport = function () {
  try {
    var soil = null;
    try {
      var soilRaw = localStorage.getItem('garden-ai-soil-v1');
      soil = soilRaw ? JSON.parse(soilRaw) : null;
    } catch (e) { throw new Error('Soil records could not be read'); }
    var payload = {
      version: 5,
      exported: new Date().toISOString(),
      garden: S(),
      enhancements: X,
      soil: isObj(soil) ? soil : { beds: [], tests: [], inputs: [], compost: [], manure: [], seasonChecks: {} }
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'garden-ai-backup-' + todayStr() + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    try {
      var host = S();
      if (host && host.settings) {
        host.settings.lastBackupAt = Date.now();
        delete host.settings.backupNudgeDismissedAt;
        if (typeof window.save === 'function') window.save();
      }
    } catch (e) { /* the file still downloaded; the stamp is a nicety */ }
    toastMsg('Full garden backup exported');
    rerender();
  } catch (e) { toastMsg('Backup export failed. Check storage access and try again.'); }
};

function normalizeBackupEnhancements(source) {
  if (!isObj(source)) return null;
  var keys = ['fertilizer', 'amendments', 'pests', 'harvest', 'seeds', 'reminders', 'photos', 'journal', 'seasons'];
  var recognized = keys.some(function (k) { return Object.prototype.hasOwnProperty.call(source, k); }) ||
    isObj(source.plantsMeta) || isObj(source.stages);
  if (!recognized) return null;
  for (var i = 0; i < keys.length; i++) {
    if (Object.prototype.hasOwnProperty.call(source, keys[i]) && !Array.isArray(source[keys[i]])) return null;
  }
  if (source.plantsMeta != null && !isObj(source.plantsMeta)) return null;
  if (source.stages != null && !isObj(source.stages)) return null;
  if (source.soil != null && !Array.isArray(source.soil)) return null;
  var out = baseState();
  keys.forEach(function (k) { out[k] = arr(source[k]); });
  if (!out.amendments.length && arr(source.soil).length) out.amendments = arr(source.soil);
  if (window.GardenSeasons) out.seasons = window.GardenSeasons.normalizeSeasons(out.seasons);
  out.plantsMeta = isObj(source.plantsMeta) ? source.plantsMeta : (isObj(source.stages) ? source.stages : {});
  return out;
}
function normalizeBackupSoil(source) {
  if (!isObj(source)) return null;
  var keys = ['beds', 'tests', 'inputs', 'compost', 'manure'];
  var recognized = keys.some(function (k) { return Object.prototype.hasOwnProperty.call(source, k); }) ||
    Object.prototype.hasOwnProperty.call(source, 'seasonChecks');
  if (!recognized) return null;
  for (var i = 0; i < keys.length; i++) {
    if (Object.prototype.hasOwnProperty.call(source, keys[i]) && !Array.isArray(source[keys[i]])) return null;
  }
  if (source.seasonChecks != null && !isObj(source.seasonChecks)) return null;
  var out = { beds: [], tests: [], inputs: [], compost: [], manure: [], seasonChecks: {} };
  keys.forEach(function (k) { out[k] = arr(source[k]); });
  out.seasonChecks = isObj(source.seasonChecks) ? source.seasonChecks : {};
  return out;
}
function downloadText(name, text, type) {
  var blob = new Blob([text], { type: type });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
window.gxCsv = function (kind) {
  try {
    if (!window.GardenBackup) throw new Error('backup helpers unavailable');
    if (kind === 'harvest') {
      downloadText('garden-harvest-' + todayStr() + '.csv', window.GardenBackup.harvestCsv(X.harvest), 'text/csv');
      toastMsg('Harvest CSV exported');
    } else {
      var host = S();
      var notes = (host && Array.isArray(host.journal) ? host.journal : []).concat(arr(X.journal));
      downloadText('garden-journal-' + todayStr() + '.csv', window.GardenBackup.journalCsv(notes), 'text/csv');
      toastMsg('Journal CSV exported');
    }
  } catch (e) { toastMsg('CSV export failed. Check storage access and try again.'); }
};
/* Calendar (.ics) + print season plan: export-only, dates the app only
 * estimates stay labelled as estimates (garden-calendar.js). */
function frostOpts() {
  var host = S(), settings = (host && host.settings) || {};
  var pair = null;
  try {
    if (window.GV4 && window.GV4.frostFor) pair = window.GV4.frostFor(settings.zone || '7b/8a');
  } catch (e) { pair = null; }
  if (!Array.isArray(pair)) return null;
  return {
    last: pair[0], first: pair[1],
    lastIsOverride: !!settings.frostLast, firstIsOverride: !!settings.frostFirst
  };
}
window.gxCalendar = function () {
  try {
    if (!window.GardenCalendar) throw new Error('calendar helpers unavailable');
    var result = window.GardenCalendar.plantsToEvents(plants(), {
      today: todayStr(), frost: frostOpts()
    });
    if (!result.events.length) {
      toastMsg('Nothing to export yet: add a sowing or harvest date to a crop first.');
      return;
    }
    downloadText('garden-season-' + todayStr() + '.ics',
      window.GardenCalendar.buildIcs(result.events, {}), 'text/calendar');
    toastMsg('Calendar exported: ' + result.events.length + ' events' +
      (result.undated ? ' (' + result.undated + (result.undated === 1 ? ' crop' : ' crops') +
        ' with no dates left out)' : ''));
  } catch (e) { toastMsg('Calendar export failed. Check storage access and try again.'); }
};
window.gxPrintPlan = function () {
  try {
    if (!window.GardenCalendar) throw new Error('calendar helpers unavailable');
    var host = S(), settings = (host && host.settings) || {};
    var frost = frostOpts();
    var rows = window.GardenCalendar.seasonPlanRows(plants());
    var body = rows.length ? rows.map(function (r) {
      var seed = window.GardenCalendar.seedStatusFor(r.name, X.seeds, {});
      var seedText = seed.status === 'owned' || seed.status === 'out' ? seed.label
        : seed.status === 'none-recorded' ? 'None in inventory — may need to order'
        : 'Inventory not recorded (unknown)';
      return '<tr><td><b>' + esc(r.name) + '</b>' + (r.bed ? '<br>' + esc(r.bed) : '') + '</td>' +
        '<td>' + esc(r.stage) + '</td>' +
        '<td>' + esc(r.sowDate || 'Not recorded') + '</td>' +
        '<td>' + esc(r.harvestDate ? r.harvestDate + ' (estimate)' : 'Not recorded') + '</td>' +
        '<td>' + esc(seedText) + '</td></tr>';
    }).join('') : '<tr><td colspan="5">No crops in the garden yet. Add crops, then print the plan.</td></tr>';
    var frostText = frost
      ? ' Last frost ~' + frost.last + (frost.lastIsOverride ? ' (your date)' : ' (estimate)') +
        ', first frost ~' + frost.first + (frost.firstIsOverride ? ' (your date)' : ' (estimate)') + '.'
      : '';
    var el = document.getElementById('season-print');
    if (!el) { el = document.createElement('div'); el.id = 'season-print'; document.body.appendChild(el); }
    el.innerHTML = '<h1>Garden season plan</h1><p>Zone ' + esc(settings.zone || '7b/8a') +
      ' · printed ' + todayStr() + '.' + esc(frostText) +
      ' Harvest dates are estimates; weather and the crop itself decide.</p>' +
      '<table><thead><tr><th>Crop</th><th>Stage</th><th>Sow / plant</th>' +
      '<th>Target first harvest</th><th>Seeds</th></tr></thead><tbody>' + body + '</tbody></table>';
    var cleanup = function () { el.remove(); window.removeEventListener('afterprint', cleanup); };
    window.addEventListener('afterprint', cleanup);
    window.print();
  } catch (e) { toastMsg('Print plan failed. Try again.'); }
};
window.gxBackupNudgeDismiss = function () {
  try {
    var host = S();
    if (host && host.settings) {
      host.settings.backupNudgeDismissedAt = Date.now();
      if (typeof window.save === 'function') window.save();
    }
  } catch (e) { /* dismissal is best-effort */ }
  rerender();
};
window.gxRestoreConfirm = function () {
  var run = window.__gxRestorePending;
  window.__gxRestorePending = null;
  if (typeof window.gardenModalClose === 'function') window.gardenModalClose();
  if (run) run();
};
window.gxImport = function () {
  var i = document.createElement('input');
  i.type = 'file';
  i.accept = 'application/json,.json';
  i.onchange = function () {
    var f = i.files && i.files[0];
    if (!f) return;
    f.text().then(function (t) {
      var j;
      try { j = JSON.parse(t); } catch (e) { toastMsg('Invalid backup: the file is not valid JSON.'); return; }
      if (!isObj(j)) { toastMsg('Invalid backup file.'); return; }

      var hasEnhancementField = Object.prototype.hasOwnProperty.call(j, 'enhancements') ||
        Object.prototype.hasOwnProperty.call(j, 'toolkit');
      var sourceEnh = isObj(j.enhancements) ? j.enhancements : (isObj(j.toolkit) ? j.toolkit : null);
      var nextEnh = sourceEnh ? normalizeBackupEnhancements(sourceEnh) : null;
      var hasSoilField = Object.prototype.hasOwnProperty.call(j, 'soil');
      var nextSoil = hasSoilField ? normalizeBackupSoil(j.soil) : null;
      var hasGarden = isObj(j.garden) && (Array.isArray(j.garden.plants) || isObj(j.garden.settings));
      var hasEnh = !!nextEnh;
      var hasSoil = !!nextSoil;
      if (hasEnhancementField && !hasEnh) { toastMsg('Invalid toolkit data: the enhancement section is malformed.'); return; }
      if (hasSoilField && !hasSoil) { toastMsg('Invalid soil data: the soil section is malformed.'); return; }
      if (!hasGarden && !hasEnh && !hasSoil) {
        toastMsg('This file does not contain a recognized Garden AI backup.');
        return;
      }
      if (hasGarden && (j.garden.plants != null && !Array.isArray(j.garden.plants))) {
        toastMsg('Invalid garden data: plant records are not in the expected format.');
        return;
      }
      var previewHtml = '';
      try {
        var B = window.GardenBackup;
        var soilNow = null;
        try { soilNow = JSON.parse(localStorage.getItem('garden-ai-soil-v1') || 'null'); } catch (e) { soilNow = null; }
        var incoming = B ? B.summarize(j) : null;
        var current = B ? B.summarize({ garden: S(), enhancements: X, soil: soilNow }) : null;
        var labels = { plants: 'crops', journal: 'journal notes', rain: 'rain records', watering: 'watering records', soilChecks: 'soil checks', harvest: 'harvest records', pests: 'pest records', seeds: 'seed inventory', fertilizer: 'fertilizer records', amendments: 'amendment records', photos: 'photos', seasons: 'archived seasons', beds: 'beds', tests: 'soil tests', inputs: 'soil inputs', compost: 'compost batches', manure: 'manure records' };
        var rows = '';
        ['garden', 'enhancements', 'soil'].forEach(function (section) {
          if (!incoming || !incoming[section]) return;
          Object.keys(incoming[section]).forEach(function (field) {
            var nowCount = current && current[section] ? current[section][field] : 0;
            rows += '<div class="tableline"><span>' + labels[field] + '</span><b class="small">' +
              nowCount + ' now \u2192 ' + incoming[section][field] + ' in backup</b></div>';
          });
        });
        var exported = incoming && incoming.exported ? new Date(incoming.exported) : null;
        previewHtml = '<h3>Restore this backup?</h3><p class="small">' +
          (exported && !isNaN(exported) ? 'Exported ' + exported.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) + '. ' : '') +
          'Sections in the file replace what is on this device; sections the file does not contain are left alone. Export your current data first if you want a safety copy.</p>' +
          rows +
          '<div class="actions" style="margin-top:12px"><button class="gxbtn primary" onclick="gxRestoreConfirm()">Restore backup</button>' +
          '<button class="gxbtn" onclick="gardenModalClose()">Cancel</button></div>';
      } catch (e) { previewHtml = ''; }
      if (!previewHtml) {
        if (!window.confirm('Restore the data contained in this backup? Matching Garden AI records will be replaced. Export your current data first if you want a safety copy.')) return;
      }
      window.__gxRestorePending = function () {

      var changes = [];
      try {
        if (hasGarden) {
          if (typeof window.deepMerge !== 'function' || !window.S) throw new Error('Garden app is not ready');
          var nextGarden = window.deepMerge(window.S, j.garden);
          changes.push({ key: 'garden-ai-v6', value: JSON.stringify(nextGarden) });
        }
        if (hasEnh) changes.push({ key: STORE_KEY, value: JSON.stringify(nextEnh) });
        if (hasSoil) changes.push({ key: 'garden-ai-soil-v1', value: JSON.stringify(nextSoil) });

        var previous = changes.map(function (x) {
          return { key: x.key, value: localStorage.getItem(x.key) };
        });
        try {
          changes.forEach(function (x) { localStorage.setItem(x.key, x.value); });
        } catch (writeError) {
          previous.forEach(function (x) {
            try {
              if (x.value == null) localStorage.removeItem(x.key);
              else localStorage.setItem(x.key, x.value);
            } catch (rollbackError) { /* report the original write failure */ }
          });
          throw writeError;
        }
        if (hasGarden) window.S = JSON.parse(changes.filter(function (x) { return x.key === 'garden-ai-v6'; })[0].value);
        if (hasEnh) X = nextEnh;
        if (hasEnh) LEGACY_KEYS.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
        toastMsg('Backup restored. Reloading garden…');
        setTimeout(function () { window.location.reload(); }, 350);
      } catch (e) {
        toastMsg('Restore failed. Existing records were kept where storage allowed.');
      }
      };
      if (previewHtml) { modal(previewHtml); return; }
      window.__gxRestorePending();
    }).catch(function () { toastMsg('Could not read the selected backup file.'); });
  };
  i.click();
};

/* ---------- inject cards + wrap render ---------- */
function inject() {
  try {
    addStyles();
    var more = document.getElementById('more-records');
    if (more && !document.getElementById('gx-command')) {
      var box = document.createElement('div');
      box.id = 'gx-command';
      box.className = 'card';
      box.innerHTML = '<div class="label">Garden tools</div>' +
        '<p class="small">Review garden health, alerts, growth history and rainfall records.</p>' +
        '<div class="actions"><button class="gxbtn" onclick="gxCenter()">'+lineIcon('soil')+'Command Center</button>' +
        '<button class="gxbtn" onclick="gxAlerts()">'+lineIcon('snow')+'Alerts</button>' +
        '<button class="gxbtn" onclick="plantTimeline()">'+lineIcon('history')+'Growth history</button>' +
        '<button class="gxbtn" onclick="gxRain()">'+lineIcon('rain')+'Rain report</button></div>';
      more.prepend(box);
    }
    if (more && !document.getElementById('gx-health-card')) {
      var healthBox = document.createElement('div');
      healthBox.id = 'gx-health-card';
      healthBox.className = 'card';
      healthBox.innerHTML = '<div class="row"><div><div class="label">Garden health</div>' +
        '<div class="gxscore">' + healthText() + '</div>' +
        '<div class="small">' + (health() == null
          ? 'Record soil moisture or log a watering and this becomes a score. Until then it stays unknown, not zero.'
          : 'Based only on recorded moisture and watering history.') + '</div></div>' +
        '<button class="gxbtn" onclick="gxCenter()" style="white-space:nowrap">Open center</button></div>';
      var command = document.getElementById('gx-command');
      if (command && command.parentNode === more) more.insertBefore(healthBox, command.nextSibling);
      else more.appendChild(healthBox);
    }
  } catch (e) { /* never break host render */ }
}

window.GardenSections&&window.GardenSections.register('advanced-garden-tools',10,inject);
})();
