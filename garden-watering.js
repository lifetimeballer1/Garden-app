// garden-watering.js
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GardenWatering = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  // Engine semantics, adapted to the live plant shape:
  // threshold base is the generic 45 (live plants carry no preset threshold);
  // soil factor is read from stateLike.soilType ('sand'|'clay'|'loam');
  // unknown/absent defaults to loam = 1. The host passes the matched bed's
  // soil type, container/grow-bag kind and mulch flag, with plant-level
  // container/mulch choices winning. Shade comes only from p.sun === 'Shade'.
  // Logged rain (stateLike.rain: [{date:'YYYY-MM-DD', amount}]) is folded
  // into moisture decay day by day; rain on the anchor's own date is not
  // counted, because the tap/watering may already reflect it.
  var TAP = { dry: 25, good: 55, wet: 80 };
  var SOIL_FACTOR = { sand: 1.3, loam: 1, clay: 0.75 };
  var STAGE_ADJ = { seedling: 5, transplant: 0, vegetative: -5, growing: -5, flowering: 5, fruitset: 8, harvest: 0, finished: -25 };
  var STAGE_NEED = { seedling: 1.1, transplant: 1, vegetative: 1, growing: 1, flowering: 1.2, fruitset: 1.25, harvest: 1.1, finished: 0.3 };
  var FRESH_HRS = 36; // spec §6: a soil tap <36h old is trusted over the model

  function fin(v, fb) { if (v == null) return fb; var n = Number(v); return isFinite(n) ? n : fb; }
  function clamp100(v) { return Math.max(0, Math.min(100, fin(v, 50))); }
  function has(obj, k) { return Object.prototype.hasOwnProperty.call(obj, k); }
  function normStage(stage) { return String(stage == null ? '' : stage).toLowerCase().replace(/[^a-z]/g, ''); }
  function arr(v) { return Array.isArray(v) ? v : []; }

  function stageAdj(stage) {
    var k = normStage(stage);
    return has(STAGE_ADJ, k) ? STAGE_ADJ[k] : 0;
  }

  function stageNeedOf(stage) {
    var k = normStage(stage);
    return has(STAGE_NEED, k) ? STAGE_NEED[k] : 1;
  }

  // One day of dry-down / rain gain, clamped 0-100:
  // loss = et0*60*stageNeed*soilFactor*exposure, gain = rainIn*18.
  function applyDay(moisture, opts) {
    var o = opts || {};
    var loss = fin(o.et0, 0) * 60 * fin(o.stageNeed, 1) * fin(o.soilFactor, 1) * fin(o.exposure, 1);
    var gain = fin(o.rainIn, 0) * 18;
    return clamp100(fin(moisture, 50) - loss + gain);
  }

  function nowMs(now) {
    if (now == null) return Date.now();
    if (now instanceof Date) return now.getTime();
    var n = Number(now);
    return isFinite(n) ? n : Date.now();
  }

  // stateLike: { soilChecks:[{plantId,ts,level}], water:[{id,ts}], weather,
  //              forecastFresh:boolean, soilType?:'sand'|'clay'|'loam',
  //              rain?:[{date:'YYYY-MM-DD', amount:number}] }
  // When forecastFresh === false, the ET0 and rain forecast inputs are 0.
  // Logged rain is observed data, so it still counts in decay then; only
  // the forecast is suppressed. Without a rain log, decay keeps the legacy
  // expected-rain gain so older callers see unchanged numbers.
  function predict(state, plant, now) {
    state = state || {};
    plant = plant || {};
    var thr = 45 + stageAdj(plant.stage);

    // Planned plants are not in the ground yet: nothing to water.
    if (normStage(plant.stage) === 'planned') {
      return {
        moisturePct: null,
        action: 'SKIP',
        why: { tapLevel: null, tapAgeHrs: null, rain24In: 0, rain24Prob: 0, loggedRainIn: 0, soilType: 'loam', container: false, mulch: false, threshold: thr, et0: 0 }
      };
    }

    var forecastOk = state.forecastFresh !== false;
    var daily = (state.weather && state.weather.daily) || {};
    var et0s = arr(daily.et0), rains = arr(daily.rain), probs = arr(daily.prob);
    var et0 = forecastOk ? fin(et0s[0], 0) : 0;
    var step = normStage(plant.stage);
    var stageNeed = stageNeedOf(plant.stage);

    var soilKey = String(state.soilType == null ? '' : state.soilType).trim().toLowerCase();
    var soilFactor = has(SOIL_FACTOR, soilKey) ? SOIL_FACTOR[soilKey] : 1; // loam default when absent/unknown
    var exposure = (plant.container ? 1.6 : 1) * (plant.mulch ? 0.8 : 1) * (plant.sun === 'Shade' ? 0.75 : 1);

    // rain24: expected rain (rain*prob/100) summed over day0-1;
    // rain24Prob is the higher daily probability in that window.
    var expected = forecastOk
      ? [0, 1].map(function (i) { return fin(rains[i], 0) * fin(probs[i], 0) / 100; })
      : [0, 0];
    var rain24In = expected[0] + expected[1];
    var rain24Prob = forecastOk ? Math.max(fin(probs[0], 0), fin(probs[1], 0)) : 0;

    var at = nowMs(now);

    // Freshest soil tap for this plant (valid level + timestamp only).
    var tap = null;
    arr(state.soilChecks).forEach(function (c) {
      if (!c || c.plantId !== plant.id) return;
      var level = String(c.level == null ? '' : c.level).toLowerCase();
      var ts = fin(c.ts, NaN);
      if (!has(TAP, level) || !isFinite(ts)) return;
      if (!tap || ts > tap.ts) tap = { ts: ts, level: level };
    });
    var tapAgeHrs = tap ? Math.max(0, (at - tap.ts) / 3600e3) : null;

    // Logged rain by local calendar date. Invalid rows are ignored, amounts
    // are clamped to the same 0-20in the rain log accepts, and duplicate
    // dates add up (a manual entry beside an automatic one is two readings
    // the gardener chose to keep).
    var rainLog = null;
    if (Array.isArray(state.rain)) {
      rainLog = {};
      state.rain.forEach(function (r) {
        if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.date || ''))) return;
        var amt = fin(r.amount, NaN);
        if (!isFinite(amt) || amt < 0) return;
        rainLog[r.date] = (rainLog[r.date] || 0) + Math.min(20, amt);
      });
    }
    function dateKey(ms) {
      var d = new Date(ms);
      var mm = String(d.getMonth() + 1), dd = String(d.getDate());
      return d.getFullYear() + '-' + (mm.length < 2 ? '0' + mm : mm) + '-' + (dd.length < 2 ? '0' + dd : dd);
    }
    var loggedRainIn = 0;

    // Confidence decay: decay an anchor per full elapsed day since its ts,
    // using today's ET0. Each elapsed day gains that date's logged rain
    // when a rain log is supplied; without one it gains today's expected
    // rain, the legacy behaviour.
    function decayFrom(start, ts) {
      var m = start;
      var days = Math.min(36600, Math.max(0, Math.floor((at - ts) / 86400e3)));
      for (var d = 1; d <= days; d++) {
        var rainIn = expected[0];
        if (rainLog) {
          rainIn = rainLog[dateKey(ts + d * 86400e3)] || 0;
          loggedRainIn += rainIn;
        }
        m = applyDay(m, { et0: et0, stageNeed: stageNeed, soilFactor: soilFactor, exposure: exposure, rainIn: rainIn });
      }
      return m;
    }

    // Anchor moisture: freshest tap (mapped, then decayed) else last watering
    // (80 at its ts, decayed; live records are {id, ts}) else plant.moisture
    // (no timestamp, so no decay) else unknown (null): missing data is
    // never a mid-range reading, so the action is CHECK. Freshness (<36h) gates only the
    // priority rules below, not the decay.
    var moisture;
    if (tap) {
      moisture = decayFrom(TAP[tap.level], tap.ts);
    } else {
      var lastWater = null;
      arr(state.water).forEach(function (w) {
        if (!w || (w.plantId !== plant.id && w.id !== plant.id)) return;
        var ts = fin(w.ts, NaN);
        if (!isFinite(ts) || ts < 0) return;
        if (!lastWater || ts > lastWater) lastWater = ts;
      });
      var anchor = fin(plant.moisture, NaN);
      moisture = lastWater != null ? decayFrom(80, lastWater) : (isFinite(anchor) ? clamp100(anchor) : null);
    }

    var fresh = !!tap && tapAgeHrs < FRESH_HRS;
    var thirstSensitive = step === 'flowering' || step === 'fruitset';
    var rainDowngrade = rain24In >= 0.5 && rain24Prob >= 60;

    var action;
    if (fresh && tap.level === 'wet') {
      action = 'SKIP';
    } else if (fresh && tap.level === 'dry') {
      action = (rainDowngrade && !thirstSensitive) ? 'CHECK' : 'WATER';
    } else if (moisture == null) {
      action = 'CHECK';
    } else if (moisture >= thr + 15) {
      action = 'SKIP';
    } else if (moisture <= thr - 10) {
      action = 'WATER';
    } else {
      action = 'CHECK';
    }

    return {
      moisturePct: moisture,
      action: action,
      why: {
        tapLevel: tap ? tap.level : null,
        tapAgeHrs: tapAgeHrs,
        rain24In: rain24In,
        rain24Prob: rain24Prob,
        loggedRainIn: loggedRainIn,
        soilType: has(SOIL_FACTOR, soilKey) ? soilKey : 'loam',
        container: !!plant.container,
        mulch: !!plant.mulch,
        threshold: thr,
        et0: et0
      }
    };
  }

  return { applyDay: applyDay, stageAdj: stageAdj, stageNeedOf: stageNeedOf, predict: predict };
});
