/* Garden AI - season and location aware to-do engine.
 *
 * Today's task list used to be the same generic list every day. This module
 * builds it from three things the app already knows:
 *   1. the season: the saved zone's average last and first frost dates, today's
 *      date and the forecast (when it is fresh);
 *   2. each crop's life stage: planned, growing, finished, plus its sow, set-out
 *      and harvest dates;
 *   3. where each crop is: the bed it was placed in, so jobs are grouped by bed.
 *
 * Every task carries its own reason as the first sentence of `note`. The engine
 * is pure (injectable `now`, no DOM, no storage) and read-only: it never changes a
 * crop's stage. It asks the gardener to confirm instead.
 *
 * Horticultural numbers live in TIERS and WINDOWS below, each with its source.
 * Anything marked "app rule" is not from an extension source and is unverified.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GardenTodo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 864e5;

  /* Frost tiers. Crop lists: Purdue Extension "Gardeners Should Prepare to Avoid
   * Frost" (tender / semi-hardy / hardy) and South Dakota State Extension "Fall
   * Frost Tolerance of Common Vegetables" (no / light / moderate-freeze tolerance).
   * Where the two disagree a crop takes the less hardy tier, so the app warns early.
   * warnAt is the forecast low (°F) at or below which a task appears:
   *   tender 36: the same 36°F frost-watch level the Today banner already uses
   *              (frost can form on the ground when the forecast low is in the mid 30s);
   *   semi   28: SDSU, light-frost tolerant crops handle freezes of 28 to 32°F;
   *   hardy  24: SDSU, frost-hardy crops handle moderate freezes of 24 to 28°F. */
  var TIERS = {
    tender: { warnAt: 36, label: 'frost-tender', phrase: 'is in frost range for frost-tender crops (36°F or below)' },
    semi: { warnAt: 28, label: 'semi-hardy', phrase: 'is below the 28°F that semi-hardy crops tolerate' },
    hardy: { warnAt: 24, label: 'hardy', phrase: 'is below the 24°F that hardy crops tolerate' }
  };
  var TIER_ORDER = ['tender', 'semi', 'hardy'];
  var TIER_PATTERNS = {
    tender: [/tomato/, /\bpeppers?\b/, /jalape|serrano|habanero|cayenne|poblano/, /eggplant/, /cucumber/, /zucchini/,
      /squash/, /pumpkin/, /melon|cantaloupe/, /\bokra\b/, /\bbeans?\b/, /\bcorn\b/, /potato/, /new zealand spinach/],
    semi: [/beet/, /carrot/, /cauliflower/, /lettuce|romaine|butterhead/, /chard/, /celery/, /onion/, /garlic/, /chive/,
      /parsley/, /\bpeas?\b/, /radish/, /spinach/, /endive/, /parsnip/, /salsify/, /chinese cabbage|napa/],
    hardy: [/broccoli/, /brussels/, /cabbage/, /collard/, /\bkale\b/, /kohlrabi/, /mustard/, /turnip/]
  };
  /* Crops with no entry in either source (basil, bok choy, arugula, herbs) get no
   * frost task rather than a guess. */
  var PERENNIAL = /strawberr|blueberr|raspberr|blackberr|asparagus|rhubarb|\bgrapes?\b|\bfigs?\b/;

  /* App rules (unverified, not from an extension): how long before the average last
   * frost and after the average first frost a crop of each kind counts as in season.
   * Outside its window a crop still marked Growing is treated as probably finished
   * and the app asks, instead of giving it daily care tasks. */
  var WINDOWS = {
    tender: { before: 42, after: 14 },
    perennial: { before: 21, after: 30 }
  };
  var NIGHT_END = 6; /* local hour; before this, today's forecast low is still ahead */
  var HOT_DAY = 90; /* °F, the same heat line the watering score already uses */

  var RANK = { cold: 10, water: 15, heat: 17, harvest: 20, hold: 22, sow: 30, check: 35, plant: 40, soon: 45,
    status: 48, compost: 50, other: 60, compostStart: 70, plan: 80, pests: 90 };

  /* ---------- small helpers ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayOf(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12, 0, 0, 0); }
  function daysBetween(a, b) { return Math.round((b.getTime() - a.getTime()) / DAY); }
  function parseISO(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s == null ? '' : s));
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
    return isNaN(d.getTime()) ? null : d;
  }
  function mdDate(md, y) {
    var p = String(md || '04-05').split('-');
    return new Date(y, Number(p[0]) - 1, Number(p[1]), 12, 0, 0, 0);
  }
  function fmtDay(d) { return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }
  function fmtWeekday(d) { return d.toLocaleDateString('en-US', { weekday: 'short' }); }
  function slug(s) { return String(s == null ? '' : s).replace(/[^a-z0-9_-]/gi, '_'); }
  function isNum(v) { return v !== null && v !== undefined && v !== '' && isFinite(Number(v)); }
  function listNames(list, max) {
    var n = list.length, cap = max || 3;
    if (n <= 1) return list[0] || '';
    if (n <= cap) return list.slice(0, n - 1).join(', ') + ' and ' + list[n - 1];
    return list.slice(0, cap - 1).join(', ') + ' and ' + (n - cap + 1) + ' more';
  }
  function plural(n, one, many) { return n === 1 ? one : (many || one + 's'); }
  function uniq(list) {
    var seen = {}, out = [];
    list.forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } });
    return out;
  }

  /* ---------- advice the rest of the app already computes ----------
   * The Garden Advisor (garden-intelligence.js), the watering engine and the
   * seasonal soil checklist keep their own rules. On Today an insight is never a
   * second card: it becomes the evidence behind the task it belongs to, or one
   * review task when no task covers it. Storage and weather gaps stay in the
   * Advisor card, where the refresh button is. */
  var INSIGHT_TAGS = {
    'crop-moisture-low': ['CHECK', 'WATER'],
    'rain-forecast-hold': ['CHECK', 'WATER', 'HEAT'],
    'heat-water-demand': ['HEAT', 'WATER', 'CHECK'],
    'weather-refresh': ['COLD', 'HEAT', 'WATER', 'CHECK', 'SOW', 'SOIL'],
    'soil-test-aging': ['SOIL', 'COMPOST'],
    'soil-phosphorus-high': ['SOIL', 'COMPOST'],
    'compost-finished-review': ['COMPOST', 'SOIL'],
    'wood-chip-use-review': ['COMPOST', 'SOIL'],
    'manure-record-review': ['COMPOST', 'SOIL'],
    'harvest-log-review': ['HARVEST'],
    'pest-log-review': ['PEST'],
    'sowing-window-open': ['SOW'],
    'seasonal-focus': ['SOIL']
  };
  var INSIGHT_PREFIX = [[/^wood-pile-/, ['COMPOST', 'SOIL']]];
  function tagsFor(id) {
    if (Object.prototype.hasOwnProperty.call(INSIGHT_TAGS, id)) return INSIGHT_TAGS[id];
    for (var i = 0; i < INSIGHT_PREFIX.length; i++) if (INSIGHT_PREFIX[i][0].test(id)) return INSIGHT_PREFIX[i][1];
    return [];
  }
  /* {label, value} pairs, the shape Today renders under "Why / based on what". */
  function evidenceOf(insight) {
    var lines = [];
    if (typeof insight.reasoning === 'string' && insight.reasoning.trim()) lines.push({ label: 'Why', value: insight.reasoning.trim() });
    (Array.isArray(insight.evidence) ? insight.evidence : []).slice(0, 4).forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var label = String(item.label || item.field || 'Saved record');
      var value = item.value == null || item.value === '' ? '' : String(item.value);
      lines.push({ label: label, value: value });
    });
    return lines;
  }

  /* ---------- what was already logged today ----------
   * A job that was just done is not asked for again: watering and soil taps use
   * the local calendar day, harvests the last two days. */
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function stampDay(value) {
    var n = Number(value);
    return Number.isFinite(n) && n > 0 ? dayOf(new Date(n)) : parseISO(value);
  }
  /* A logged harvest names the crop as the gardener typed it ("Cucumber"), which
   * may be shorter than the plant record ("Marketmore Cucumber"). */
  function harvestLogged(logged, name) {
    if (!name) return false;
    if (logged[name]) return true;
    for (var key in logged) if (key && (name.indexOf(key) >= 0 || key.indexOf(name) >= 0)) return true;
    return false;
  }

  /* Which frost tier a crop belongs to, from its name (and seed-kit record when known). */
  function classify(text) {
    var t = String(text || '').toLowerCase();
    for (var i = 0; i < TIER_ORDER.length; i++) {
      var pats = TIER_PATTERNS[TIER_ORDER[i]];
      for (var j = 0; j < pats.length; j++) if (pats[j].test(t)) return TIER_ORDER[i];
    }
    return null;
  }
  function profileFor(plant, info) {
    var text = [plant.name, info && info.c, info && info.n, plant.plotKey].join(' ');
    var tier = classify(text);
    return { tier: tier, perennial: !tier && PERENNIAL.test(text.toLowerCase()) };
  }
  function windowKind(prof) { return prof.tier === 'tender' ? 'tender' : prof.perennial ? 'perennial' : null; }
  function inWindow(kind, today, fd) {
    if (!kind) return true;
    var w = WINDOWS[kind];
    return today >= addDays(fd.last, -w.before) && today <= addDays(fd.first, w.after);
  }

  /* Forecast rows from today on. Rows are matched to the local date, so a forecast saved
   * yesterday cannot present a night that has already passed as an upcoming one. */
  function forecastRows(weather, today) {
    if (!weather || !weather.fresh || !weather.daily || !Array.isArray(weather.daily.time)) return [];
    var d = weather.daily, rows = [];
    for (var i = 0; i < d.time.length; i++) {
      var date = parseISO(d.time[i]);
      if (!date) continue;
      var diff = daysBetween(today, date);
      if (diff < 0) continue;
      rows.push({
        date: date, diff: diff,
        lo: isNum(d.lo && d.lo[i]) ? Number(d.lo[i]) : null,
        hi: isNum(d.hi && d.hi[i]) ? Number(d.hi[i]) : null
      });
    }
    return rows;
  }

  function byBed(items) {
    var map = {}, order = [];
    items.forEach(function (it) {
      if (!map[it.bedKey]) { map[it.bedKey] = { key: it.bedKey, bed: it.bed, items: [] }; order.push(it.bedKey); }
      map[it.bedKey].items.push(it);
    });
    return order.map(function (k) { return map[k]; });
  }
  function bedLines(items) {
    return byBed(items).map(function (g) {
      return (g.bed || 'Not in a bed') + ': ' + namesOf(g.items).join(', ');
    });
  }
  function whereOf(items) { return uniq(items.map(function (it) { return it.bed; })).join(', '); }
  function ids(items) { return items.map(function (it) { return it.p.id; }); }
  /* Crop names with a count for repeats: ["Lacinato Kale ×2", "Spinach"]. */
  function namesOf(items) {
    var counts = {}, order = [];
    items.forEach(function (it) {
      var n = it.p.name;
      if (!counts[n]) { counts[n] = 0; order.push(n); }
      counts[n]++;
    });
    return order.map(function (n) { return counts[n] > 1 ? n + ' ×' + counts[n] : n; });
  }
  function firstSentence(s) { return String(s || '').split('. ')[0].replace(/\.$/, ''); }

  function harvestWindow(it) {
    var p = it.p, info = it.info, hd = parseISO(p.harvestDate), pd = parseISO(p.plantedDate);
    var dtm = info && Array.isArray(info.dtm) && isNum(info.dtm[0]) && isNum(info.dtm[1]) ? info.dtm : null;
    var start = hd || (pd && dtm ? addDays(pd, Number(dtm[0])) : null);
    var end = pd && dtm ? addDays(pd, Number(dtm[1]) + (isNum(info.hw) ? Number(info.hw) : 3) * 7) : null;
    return { start: start, end: end };
  }

  /* Sow and set-out dates for a planned crop. A planting date on the record wins; otherwise
   * the dates come from the zone's last frost, rolling to next spring once the current
   * spring is well past (the same rule the seed kit uses). */
  function sowPlan(it, frost, today) {
    var info = it.info;
    if (!info || !isNum(info.out)) return null;
    var outW = Number(info.out);
    var ind = isNum(info.ind) && Number(info.ind) !== 99 ? Number(info.ind) : null;
    var out = parseISO(it.p.plantedDate), fromRecord = !!out;
    if (!out) {
      var y = today.getFullYear(), last = mdDate(frost[0], y);
      if (daysBetween(last, today) > 45) last = mdDate(frost[0], y + 1);
      out = addDays(last, outW * 7);
    }
    return { out: out, sowIn: ind !== null ? addDays(out, -(outW + ind) * 7) : null, indoor: ind !== null, fromRecord: fromRecord };
  }

  function baseRank(t) {
    var id = String(t.id || ''), tag = String(t.tag || '').toUpperCase();
    if (tag === 'WATER') return RANK.water;
    if (tag === 'CHECK') return RANK.check;
    if (id === 'compost-start') return RANK.compostStart;
    if (tag === 'COMPOST') return RANK.compost;
    if (tag === 'PLAN') return RANK.plan;
    return RANK.other;
  }

  /* ---------- the engine ---------- */
  function build(ctx) {
    ctx = ctx || {};
    var now = ctx.now instanceof Date ? ctx.now : new Date(ctx.now || Date.now());
    var today = dayOf(now), hour = now.getHours();
    var frost = Array.isArray(ctx.frost) && ctx.frost.length >= 2 ? ctx.frost : ['04-05', '10-25'];
    var fd = { last: mdDate(frost[0], today.getFullYear()), first: mdDate(frost[1], today.getFullYear()) };
    var lookup = typeof ctx.lookup === 'function' ? ctx.lookup : function () { return null; };
    var bedNames = {};
    (Array.isArray(ctx.beds) ? ctx.beds : []).forEach(function (b) { if (b && b.id != null) bedNames[b.id] = b.name; });
    var rows = forecastRows(ctx.weather, today);
    /* The next three evenings, plus the small hours of today. After 6 am today's low has already happened. */
    function upcomingNight(r) { return r.lo !== null && ((r.diff >= 1 && r.diff <= 3) || (r.diff === 0 && hour < NIGHT_END)); }
    var compostOn = !(ctx.features && ctx.features.compost === false);
    /* Sowing reminders belong to the seed kit, watering jobs to the
     * watering reminder switch. Off hides the jobs, never the records. */
    var seedKitOn = !(ctx.features && ctx.features.seedKit === false);
    var wateringOn = !(ctx.reminders && ctx.reminders.watering === false);
    var frostOn = !(ctx.reminders && ctx.reminders.frost === false);
    var base = (Array.isArray(ctx.baseTasks) ? ctx.baseTasks : []).filter(function (t) {
      if (!t) return true;
      var tag = String(t.tag || '').toUpperCase(), id = String(t.id || '');
      if (!compostOn && (tag === 'COMPOST' || /^compost-/.test(id))) return false;
      if (!wateringOn && (tag === 'WATER' || tag === 'CHECK' || /^(water|check)-/.test(id))) return false;
      return true;
    });
    var out = [];

    /* What was already logged today, so the same job is not offered twice. */
    var todayKey = dayKey(today), wateredToday = {}, tappedToday = {}, harvestedRecently = {};
    (Array.isArray(ctx.water) ? ctx.water : []).forEach(function (w) {
      var id = w && (w.plantId != null ? w.plantId : w.id);
      var day = w && stampDay(w.ts);
      if (id != null && day && dayKey(day) === todayKey) wateredToday[id] = true;
    });
    (Array.isArray(ctx.soilChecks) ? ctx.soilChecks : []).forEach(function (c) {
      var level = String(c && c.level || '').toLowerCase();
      var day = c && stampDay(c.ts);
      if (c && c.plantId != null && day && dayKey(day) === todayKey && ['dry', 'good', 'wet'].indexOf(level) >= 0) tappedToday[c.plantId] = true;
    });
    (Array.isArray(ctx.harvest) ? ctx.harvest : []).forEach(function (h) {
      var name = String((h && (h.crop || h.a)) || '').trim().toLowerCase();
      var day = h && (stampDay(h.date) || stampDay(h.ts));
      if (!name || !day) return;
      var age = daysBetween(day, today);
      if (age >= 0 && age <= 2) harvestedRecently[name] = true;
    });

    function add(t) {
      /* Always a copy: a task gains evidence and grouping fields here, and the
       * caller's plants, base tasks and records are never changed. */
      var copy = {};
      for (var k in t) if (Object.prototype.hasOwnProperty.call(t, k)) copy[k] = t[k];
      copy.where = copy.where || '';
      copy.lines = copy.lines || [];
      out.push(copy);
    }

    /* Classify every crop: stage, frost tier, bed. */
    var items = (Array.isArray(ctx.plants) ? ctx.plants : []).filter(function (p) { return p && p.id != null; }).map(function (p) {
      var stage = String(p.stage || '').trim().toLowerCase();
      var info = lookup(p) || null, prof = profileFor(p, info);
      var bed = (p.plotBedId != null && bedNames[p.plotBedId]) || p.plotBed || '';
      return {
        p: p, info: info, prof: prof, bed: String(bed || ''),
        bedKey: p.plotBedId != null ? 'b' + slug(p.plotBedId) : (p.plotBed ? 'n' + slug(p.plotBed) : 'none'),
        state: stage === 'planned' ? 'planned' : stage === 'finished' ? 'finished' : 'growing',
        flag: null, dormant: false, active: false
      };
    });
    var byId = {};
    items.forEach(function (it) { byId[it.p.id] = it; });

    /* A crop marked Growing is only "active" if its dates and the season agree. Anything
     * that does not is flagged for a status question instead of getting daily care. */
    items.forEach(function (it) {
      if (it.state !== 'growing') return;
      var p = it.p, pd = parseISO(p.plantedDate), kind = windowKind(it.prof), hw = harvestWindow(it);
      if (pd && daysBetween(today, pd) > 3) {
        it.flag = { type: 'ahead', text: p.name + ': planting date is ' + fmtDay(pd) + ', but it is marked ' + (p.stage || 'Growing') };
      } else if (!inWindow(kind, today, fd)) {
        if (kind === 'perennial') it.dormant = true;
        else it.flag = {
          type: 'season',
          text: p.name + ': frost-tender, and the average ' + (today > fd.first ? 'first frost here is ' + fmtDay(fd.first) : 'last frost here is ' + fmtDay(fd.last))
        };
      } else if (hw.end && today > hw.end) {
        it.flag = { type: 'past', text: p.name + ': its usual harvest window ended ' + fmtDay(hw.end) };
      }
      it.active = !it.flag && !it.dormant;
    });
    var active = items.filter(function (it) { return it.active; });

    /* 1. Cold risk. Covers the next three evenings; today's row only counts while it is
     *    still early morning, because a low earlier in the day has already happened. */
    if (frostOn && rows.length && active.length) {
      var nights = rows.filter(upcomingNight);
      var groups = {}, order = [];
      active.forEach(function (it) {
        var tier = it.prof.tier;
        if (!tier) return;
        for (var i = 0; i < nights.length; i++) {
          if (nights[i].lo <= TIERS[tier].warnAt) {
            var k = nights[i].diff;
            if (!groups[k]) { groups[k] = { row: nights[i], items: [] }; order.push(k); }
            groups[k].items.push(it);
            return;
          }
        }
      });
      order.forEach(function (k) {
        var g = groups[k], row = g.row, lo = Math.round(row.lo);
        var tiers = uniq(g.items.map(function (it) { return it.prof.tier; }));
        var worst = TIER_ORDER.filter(function (t) { return tiers.indexOf(t) >= 0; })[0];
        var when = row.diff <= 1 ? 'tonight' : fmtWeekday(addDays(row.date, -1)) + ' night';
        var lowAt = row.diff === 0 ? 'early this morning' : 'early ' + fmtWeekday(row.date) + ', ' + fmtDay(row.date);
        var names = namesOf(g.items);
        var lines = bedLines(g.items);
        var tomato = g.items.some(function (it) { return /tomato/i.test(it.p.name); });
        var advice = (worst === 'tender' ? 'Pick anything ripe, then cover' : 'Cover') + ' the plants with a sheet or frost cloth the evening before and uncover them in the morning.' +
          (tomato ? ' Mature green tomatoes can finish ripening indoors.' : '');
        add({
          id: 'cold-' + slug(row.date.getFullYear() + '-' + pad(row.date.getMonth() + 1) + '-' + pad(row.date.getDate())),
          n: 'Protect ' + listNames(names, 2) + ' from ' + (worst === 'tender' ? 'frost' : 'freeze') + ' ' + when,
          note: 'Forecast low of ' + lo + '°F ' + lowAt + ' ' + TIERS[worst].phrase + '. ' + advice,
          tag: 'COLD', rank: RANK.cold, where: whereOf(g.items), lines: lines,
          go: { tab: 'weather', label: 'Open forecast' }, plantIds: ids(g.items)
        });
      });
    }

    /* 2. Heat. */
    var today0 = rows.filter(function (r) { return r.diff === 0 && r.hi !== null; })[0];
    if (wateringOn && today0 && today0.hi >= HOT_DAY && active.length) {
      add({
        id: 'heat', n: 'Hot day: ' + Math.round(today0.hi) + '°F expected',
        note: 'Forecast high of ' + Math.round(today0.hi) + '°F today, so soil dries faster than usual. Check the root zone this morning, mulch bare soil, and water only what is actually drying.',
        tag: 'HEAT', rank: RANK.heat, where: whereOf(active), lines: [],
        go: { tab: 'water', label: 'Open watering' }, plantIds: ids(active)
      });
    }

    /* 3. Planned crops: start indoors, set out or sow, hold for frost, or "planted yet?". */
    var frostRow = rows.filter(function (r) { return upcomingNight(r) && r.lo <= TIERS.tender.warnAt; })[0];
    var frostSoon = frostOn && !!frostRow;
    var phases = { indoors: [], out: [], hold: [], planted: [] };
    if (seedKitOn) items.forEach(function (it) {
      if (it.state !== 'planned') return;
      var sp = sowPlan(it, frost, today);
      if (!sp) return;
      it.sow = sp;
      var toOut = daysBetween(today, sp.out);
      if (sp.indoor && daysBetween(today, sp.sowIn) <= 3 && daysBetween(today, sp.sowIn) >= -21 && toOut > 14) phases.indoors.push(it);
      else if (toOut <= 7 && toOut >= -21) (it.prof.tier === 'tender' && frostSoon ? phases.hold : phases.out).push(it);
      else if (toOut < -21) phases.planted.push(it);
    });
    byBed(phases.indoors).forEach(function (g) {
      var names = namesOf(g.items);
      var first = g.items[0].sow;
      add({
        id: 'sow-indoors-' + g.key, tag: 'SOW', rank: RANK.sow, where: g.bed, plantIds: ids(g.items),
        n: 'Start ' + listNames(names, 2) + ' indoors',
        note: 'The seed-starting window for ' + listNames(names, 3) + (g.items.length === 1 ? ' opened ' + fmtDay(first.sowIn) + ', counting back from its ' + fmtDay(first.out) + ' set-out date' : ' is open, counting back from each set-out date') + '. ' +
          'Sow in trays now and set them out once frost danger has passed.',
        lines: g.items.length > 1 ? g.items.map(function (it) { return it.p.name + ': start ' + fmtDay(it.sow.sowIn) + ', set out ' + fmtDay(it.sow.out); }) : [],
        go: { tab: 'garden', label: 'Open crops' }
      });
    });
    byBed(phases.out).forEach(function (g) {
      var names = namesOf(g.items);
      var transplant = g.items.every(function (it) { return it.sow.indoor; });
      var verb = transplant ? 'Set out' : 'Sow';
      add({
        id: 'sow-out-' + g.key, tag: 'SOW', rank: RANK.sow, where: g.bed, plantIds: ids(g.items),
        n: verb + ' ' + listNames(names, 2),
        note: (g.items.length === 1
          ? 'The planting window for ' + names[0] + ' opened ' + fmtDay(addDays(g.items[0].sow.out, -7)) + ', with a target date of ' + fmtDay(g.items[0].sow.out) +
            (g.items[0].sow.fromRecord ? ' saved on the crop' : ', from your ' + fmtDay(fd.last) + ' average last frost')
          : 'The planting window is open for ' + listNames(names, 3) + ', from their saved dates and your ' + fmtDay(fd.last) + ' average last frost') +
          '. Mark ' + (g.items.length === 1 ? 'it' : 'each') + ' Growing once it is in the ground.',
        lines: g.items.length > 1 ? g.items.map(function (it) { return it.p.name + ': target ' + fmtDay(it.sow.out); }) : [],
        go: g.items.length === 1 ? { edit: g.items[0].p.id, label: 'Mark planted' } : { tab: 'garden', label: 'Open crops' }
      });
    });
    byBed(phases.hold).forEach(function (g) {
      var names = namesOf(g.items);
      add({
        id: 'sow-hold-' + g.key, tag: 'SOW', rank: RANK.hold, where: g.bed, plantIds: ids(g.items),
        n: 'Hold off setting out ' + listNames(names, 2),
        note: 'A forecast low of ' + Math.round(frostRow.lo) + '°F ' + (frostRow.diff === 0 ? 'early this morning' : 'on ' + fmtWeekday(frostRow.date)) + ' is in frost range for frost-tender crops. Wait until the cold night has passed, then plant.',
        lines: [], go: { tab: 'weather', label: 'Open forecast' }
      });
    });
    byBed(phases.planted).forEach(function (g) {
      var names = namesOf(g.items);
      add({
        id: 'plant-yet-' + g.key, tag: 'PLANT', rank: RANK.plant, where: g.bed, plantIds: ids(g.items),
        n: g.items.length === 1 ? 'Is ' + names[0] + ' planted yet?' : 'Are these planned crops planted yet?',
        note: listNames(names, 3) + (g.items.length === 1 ? ' is' : ' are') + ' still marked Planned, but the planting window has passed. ' +
          'Change it to Growing once it is in the ground, or move the planting date.',
        lines: g.items.length > 1 ? g.items.map(function (it) { return it.p.name + ': was planned for ' + fmtDay(it.sow.out); }) : [],
        go: g.items.length === 1 ? { edit: g.items[0].p.id, label: 'Update status' } : { tab: 'garden', label: 'Open crops' }
      });
    });

    /* 4. Harvest: ready now, or coming within the week. Needs a planting or harvest date on the record. */
    var ready = [], soon = [];
    active.forEach(function (it) {
      var hw = harvestWindow(it);
      if (!hw.start) return;
      /* A harvest logged for this crop in the last two days quiets the task. */
      if (harvestLogged(harvestedRecently, String(it.p.name || '').trim().toLowerCase())) return;
      it.hw = hw;
      var toStart = daysBetween(today, hw.start);
      if (toStart <= 0 && (!hw.end || today <= hw.end)) ready.push(it);
      else if (toStart > 0 && toStart <= 7) soon.push(it);
    });
    byBed(ready).forEach(function (g) {
      var names = namesOf(g.items);
      add({
        id: 'harvest-' + g.key, tag: 'HARVEST', rank: RANK.harvest, where: g.bed, plantIds: ids(g.items),
        n: 'Harvest ' + (names.length <= 2 ? listNames(names, 2) : g.items.length + ' crops'),
        note: 'Ready by their dates: ' + uniq(g.items.map(function (it) { return it.p.name + ' since ' + fmtDay(it.hw.start); })).join(', ') + '. Pick often to keep them producing.',
        lines: [], go: g.items.length === 1 ? { plant: g.items[0].p.id, label: 'Open ' + names[0] } : { tab: 'garden', label: 'Open crops' }
      });
    });
    byBed(soon).forEach(function (g) {
      var names = namesOf(g.items);
      add({
        id: 'harvest-soon-' + g.key, tag: 'HARVEST', rank: RANK.soon, where: g.bed, plantIds: ids(g.items),
        n: 'Watch for first harvest: ' + listNames(names, 2),
        note: uniq(g.items.map(function (it) { return it.p.name + ' from ' + fmtDay(it.hw.start); })).join(', ') + ', from the planting date plus days to maturity. Look the plants over this week.',
        lines: [], go: { tab: 'garden', label: 'Open crops' }
      });
    });

    /* 5. Status questions: crops marked Growing that the season or dates contradict. The app
     *    asks; it never changes a stage itself. */
    var flagged = items.filter(function (it) { return !!it.flag; });
    if (flagged.length) {
      var types = uniq(flagged.map(function (it) { return it.flag.type; }));
      var fnames = namesOf(flagged);
      var reason;
      if (types.length === 1 && types[0] === 'season') {
        reason = listNames(fnames, 3) + (flagged.length === 1 ? ' is' : ' are') + ' marked Growing, but ' + (today > fd.first ? 'the average first frost here was ' + fmtDay(fd.first) : 'the average last frost here is ' + fmtDay(fd.last)) + '.';
      } else if (flagged.length === 1) {
        reason = flagged[0].flag.text + '.';
      } else {
        reason = flagged.length + ' crops are marked Growing, but the season or their dates say otherwise.';
      }
      add({
        id: 'status-check', tag: 'STATUS', rank: RANK.status, where: whereOf(flagged), plantIds: ids(flagged),
        n: flagged.length === 1 ? 'Is ' + fnames[0] + ' still growing?' : 'Which crops are still growing?',
        note: reason + ' Set finished crops to Finished, or not-yet-planted ones to Planned, from the crop profile so they stop appearing here.',
        lines: flagged.length > 1 || types[0] !== 'season' ? uniq(flagged.map(function (it) { return it.flag.text; })) : [],
        go: flagged.length === 1 ? { edit: flagged[0].p.id, label: 'Update status' } : { tab: 'garden', label: 'Open crops' }
      });
    }

    /* 6. Care tasks from the watering engine, kept only for crops that are active. Crops in the
     *    same bed are grouped so the list reads by place, not as a pile of single plants. */
    var queues = { water: [], check: [], none: [] }, baseOf = {};
    base.forEach(function (t) {
      var id = String(t.id || ''), m = /^(water|check)-(.+)$/.exec(id);
      if (id === 'soil' || id === 'pests' || id === 'harvest') return; /* generic tasks replaced above */
      var it = m ? byId[m[2]] : null;
      if (it) {
        if (!it.active) return;
        /* Watered or tapped today: the same job is not asked for twice. */
        if (m[1] === 'water' && wateredToday[it.p.id]) return;
        if (m[1] === 'check' && tappedToday[it.p.id]) return;
        baseOf[it.p.id + '|' + m[1]] = t;
        (t.kind === 'no-history' ? queues.none : m[1] === 'water' ? queues.water : queues.check).push(it);
        return;
      }
      var other = {};
      for (var key in t) if (Object.prototype.hasOwnProperty.call(t, key)) other[key] = t[key];
      other.rank = baseRank(t);
      if (!other.go && /^(COMPOST|PLAN)$/i.test(String(t.tag || ''))) other.go = { tab: 'soil', label: 'Open soil plan' };
      add(other);
    });
    function careGroup(list, kind, make) {
      byBed(list).forEach(function (g) {
        if (g.items.length === 1 && kind !== 'none') {
          var it = g.items[0], t = baseOf[it.p.id + '|' + kind], copy = {};
          for (var k in t) if (Object.prototype.hasOwnProperty.call(t, k)) copy[k] = t[k];
          copy.rank = kind === 'water' ? RANK.water : RANK.check;
          copy.where = g.bed; copy.plantIds = [it.p.id]; copy.go = { tab: 'water', label: 'Open watering' };
          add(copy);
          return;
        }
        var names = namesOf(g.items), line = function (it) { return it.p.name + ': ' + firstSentence((baseOf[it.p.id + '|' + kind] || {}).note); };
        add(make(g, names, line));
      });
    }
    careGroup(queues.water, 'water', function (g, names, line) {
      return {
        id: 'water-bed-' + g.key, tag: 'WATER', rank: RANK.water, where: g.bed, plantIds: ids(g.items),
        n: 'Water ' + (names.length <= 2 ? listNames(names, 2) : g.items.length + ' crops'),
        note: 'Watering looks due for ' + listNames(names, 3) + ', from logged watering, each crop\u2019s interval and the weather. Check soil at root depth first and water only where it is dry.',
        lines: g.items.map(line), go: { tab: 'water', label: 'Open watering' }
      };
    });
    careGroup(queues.check, 'check', function (g, names, line) {
      return {
        id: 'check-bed-' + g.key, tag: 'CHECK', rank: RANK.check, where: g.bed, plantIds: ids(g.items),
        n: 'Check ' + (names.length <= 2 ? listNames(names, 2) : g.items.length + ' crops'),
        note: 'Moisture, weather or recent rain suggest a closer look at ' + listNames(names, 3) + ' today. Check soil at root depth before deciding whether to water.',
        lines: g.items.map(line), go: { tab: 'water', label: 'Open watering' }
      };
    });
    careGroup(queues.none, 'none', function (g, names) {
      return {
        id: 'check-soil-' + g.key, tag: 'CHECK', rank: RANK.check, where: g.bed, plantIds: ids(g.items),
        n: 'Check soil for ' + (names.length <= 2 ? listNames(names, 2) : g.items.length + ' crops'),
        note: 'No watering is logged for ' + listNames(names, 3) + ', so ' + (g.items.length === 1 ? 'its' : 'their') + ' watering interval cannot be estimated. ' +
          'Check soil at root depth before deciding whether to water.',
        lines: names.length > 2 ? names : [], go: { tab: 'water', label: 'Open watering' }
      };
    });

    /* 7. Routine pest scouting, only while something is actually growing in season. */
    var month = today.getMonth();
    if (active.length && month >= 2 && month <= 10) {
      add({
        id: 'pests', tag: 'PEST', rank: RANK.pests, where: whereOf(active), plantIds: ids(active),
        n: 'Inspect undersides of leaves',
        note: 'Crops are growing, so look for aphids, ant trails, chewing damage and disease spots. Decide how much damage you will accept, then start with the least-toxic step.',
        lines: [], go: { tab: 'garden', label: 'Open crops' }
      });
    }

    /* 8. The seasonal soil checklist, grouped into one job. Several checklist
     *    rows would crowd out crop care, so Today names the first open job and
     *    the rest wait in the Soil plan. Only when there is a bed or a growing
     *    crop: an empty garden has nothing to prepare. */
    var season = ctx.season && typeof ctx.season === 'object' ? ctx.season : null;
    var hasBeds = (Array.isArray(ctx.beds) ? ctx.beds : []).some(function (b) { return b && b.id != null; });
    if (season && season.phase && (hasBeds || active.length)) {
      var checks = ctx.seasonDone && typeof ctx.seasonDone === 'object' ? ctx.seasonDone : {};
      var open = (Array.isArray(season.tasks) ? season.tasks : []).filter(function (job) {
        return Array.isArray(job) && job.length >= 3 && String(job[1]).trim() && String(job[2]).trim() && !checks[job[0]];
      });
      if (open.length) {
        var first = open[0], place = [season.city, season.zone].filter(Boolean).join(' · ');
        add({
          id: 'seasonal-soil', tag: 'SOIL', rank: RANK.compost, plantIds: [],
          n: 'Soil job this month: ' + String(first[1]).trim(),
          note: String(first[2]).trim() + ' One job is listed here; the rest of the ' + String(season.phase).toLowerCase() + ' checklist waits in the Soil plan.',
          lines: open.slice(1, 4).map(function (job) { return String(job[1]).trim(); }),
          go: { tab: 'soil', label: 'Open soil plan' },
          evidence: place
            ? [{ label: 'Season', value: String(season.phase) }, { label: 'Garden', value: place }]
            : [{ label: 'Season', value: String(season.phase) }]
        });
      }
    }

    /* 9. The Garden Advisor's insights become the evidence behind these tasks,
     *    so one list carries the advice and its reason. An insight that fits no
     *    task stays as one review task instead of disappearing. */
    (Array.isArray(ctx.insights) ? ctx.insights : []).filter(function (insight) {
      if (!insight) return true;
      var id = String(insight.id || '');
      if (!compostOn && /^(compost-|wood-chip-|wood-pile-)/.test(id)) return false;
      if (!seedKitOn && id === 'sowing-window-open') return false;
      if (!wateringOn && /^(crop-moisture-low|rain-forecast-hold|heat-water-demand)$/.test(id)) return false;
      return true;
    }).forEach(function (insight) {
      if (!insight || typeof insight.id !== 'string' || typeof insight.title !== 'string') return;
      var tags = tagsFor(insight.id);
      if (!tags.length) return;
      var targets = out.filter(function (t) { return tags.indexOf(String(t.tag || '').toUpperCase()) >= 0; });
      if (targets.length) {
        targets.forEach(function (t) {
          t.evidence = (Array.isArray(t.evidence) ? t.evidence : []).concat(evidenceOf(insight));
        });
        return;
      }
      if (/^(data-|weather-refresh$)/.test(insight.id)) return;
      add({
        id: 'advice-' + slug(insight.id), tag: 'REVIEW', rank: RANK.status, plantIds: [],
        n: insight.title,
        note: typeof insight.recommendation === 'string' && insight.recommendation.trim() ? insight.recommendation : insight.title,
        lines: [], go: { tab: 'soil', label: compostOn ? 'Open soil & compost' : 'Open soil plan' }, evidence: evidenceOf(insight)
      });
    });

    /* Stable order: most urgent first, then as added. */
    return out.map(function (t, i) { return { t: t, i: i }; })
      .sort(function (a, b) { return (a.t.rank - b.t.rank) || (a.i - b.i); })
      .map(function (x) { return x.t; });
  }

  var api = { build: build, classify: classify, profileFor: profileFor, tagsFor: tagsFor, TIERS: TIERS, WINDOWS: WINDOWS, RANK: RANK, HOT_DAY: HOT_DAY };

  /* ---------- browser wiring ---------- */
  if (typeof window !== 'undefined' && typeof window.tasks === 'function' && !window.__gardenTodo) {
    window.__gardenTodo = true;

    var flatList = function () { return (window.GV6 && Array.isArray(window.GV6.flat)) ? window.GV6.flat : []; };
    var singular = function (s) {
      s = String(s || '').trim().toLowerCase();
      if (/ies$/.test(s)) return s.replace(/ies$/, 'y');
      if (/(oes|ches|shes|xes)$/.test(s)) return s.replace(/es$/, '');
      return s.replace(/s$/, '');
    };
    /* Match a saved plant to its crop record: placed variety key, then the key inside its id,
     * then its name against the seed kit and the crop library. */
    var cropFor = function (p) {
      var flat = flatList(), i, key = p.plotKey;
      if (!key) {
        var m = /^v[46]-(.+)-[a-z0-9]+$/.exec(String(p.id || ''));
        if (m) key = m[1];
      }
      if (key) for (i = 0; i < flat.length; i++) if (flat[i].k === key) return flat[i];
      var name = String(p.name || '').trim().toLowerCase(), sing = singular(name);
      for (i = 0; i < flat.length; i++) if (String(flat[i].n).toLowerCase() === name) return flat[i];
      var db = (window.GV4 && Array.isArray(window.GV4.DB)) ? window.GV4.DB : [];
      for (i = 0; i < db.length; i++) {
        var r = db[i];
        if (r[0] === key || String(r[1]).toLowerCase() === name || String(r[1]).toLowerCase() === sing) {
          for (var j = 0; j < flat.length; j++) if (flat[j].k === r[0]) return flat[j];
          return { k: r[0], n: r[1], c: r[1], dtm: [Number(r[9]), Number(r[9])], ind: Number(r[10]) === 99 ? null : Number(r[10]), out: Number(r[11]), hw: 3 };
        }
      }
      return null;
    };
    var readBeds = function () {
      try {
        var raw = JSON.parse(window.localStorage.getItem('garden-ai-soil-v1') || 'null');
        return raw && Array.isArray(raw.beds) ? raw.beds.filter(function (b) { return b && b.id != null; }) : [];
      } catch (e) { return []; }
    };
    var previous = window.tasks;
    window.tasks = function () {
      var baseTasks = [];
      try { baseTasks = previous() || []; } catch (e) { baseTasks = []; }
      try {
        var S = window.S || {};
        var zone = S.settings && S.settings.zone;
        var frost = window.GV4 && typeof window.GV4.frostFor === 'function' ? window.GV4.frostFor(zone) : null;
        var fresh = typeof window.forecastFresh === 'function' ? !!window.forecastFresh() : false;
        /* The other modules stay the owners of their rules; Today only reads
         * their results, so it never invents advice of its own. */
        var soil = null;
        try { soil = JSON.parse(window.localStorage.getItem('garden-ai-soil-v1') || 'null'); } catch (e) { soil = null; }
        var season = null;
        try {
          season = window.GardenSeasonProfile && typeof window.GardenSeasonProfile.read === 'function'
            ? window.GardenSeasonProfile.read() : null;
        } catch (e) { season = null; }
        var insights = [];
        try {
          var context = window.GardenContext && typeof window.GardenContext.read === 'function' ? window.GardenContext.read() : null;
          if (context && window.GardenIntelligence && typeof window.GardenIntelligence.analyze === 'function') {
            insights = window.GardenIntelligence.analyze(context, { season: season, calendar: [] }).insights || [];
          }
        } catch (e) { insights = []; }
        var harvest = [];
        try {
          var enhancements = JSON.parse(window.localStorage.getItem('garden-ai-enhancements-v1') || 'null');
          harvest = enhancements && Array.isArray(enhancements.harvest) ? enhancements.harvest : [];
        } catch (e) { harvest = []; }
        return build({
          now: new Date(), plants: S.plants, beds: readBeds(), frost: frost, lookup: cropFor, baseTasks: baseTasks,
          features: S.settings && S.settings.features,
          reminders: S.settings && S.settings.reminders,
          weather: { fresh: fresh, daily: S.weather && S.weather.daily },
          water: S.water, soilChecks: S.soilChecks, harvest: harvest, insights: insights,
          season: season,
          seasonDone: soil && soil.seasonChecks && season && season.key ? soil.seasonChecks[season.key] : {}
        });
      } catch (e) {
        if (typeof console !== 'undefined' && console.error) console.error('Garden to-do engine failed; showing the basic list', e);
        return baseTasks;
      }
    };
  }

  return api;
});
