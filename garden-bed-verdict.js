/* Garden AI — one-glance bed verdict.
 *
 * Answers one question per bed: "is this bed OK?" — workable soil, soil cover,
 * feeding, compost and manure safety — from the records the app already holds.
 * It is a summary of saved records, never a measurement: a bed with no record
 * says "not recorded", and missing or stale data is never shown as fine.
 *
 * Pure and read-only: injectable `now`, no DOM, no storage, no writes. The
 * thresholds below are app rules, each with the source it follows.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GardenBedVerdict = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 864e5;

  /* Rain logged in the last three days at or above which beds may still be too
   * wet to work. An app rule and a heads-up only: the squeeze test decides. */
  var WET_3DAY_IN = 1;
  /* Forecast rain over the next three days at or above which digging and loose
   * amendments are worth delaying. */
  var RAIN_AHEAD_IN = 1;
  /* How long an organic-input record still counts as this bed's latest cover. */
  var COVER_DAYS = 60;
  /* How long an input record still counts as recent feeding. */
  var FEED_DAYS = 30;
  /* A saved lab result older than this is historical context, not a baseline. */
  var TEST_DAYS = 365;
  /* USDA National Organic Program pre-harvest intervals for raw manure, the same
   * intervals garden-soil.js tracks: 120 days where the edible part touches soil,
   * 90 days where it does not. */
  var MANURE_DAYS = { soilContact: 120, noSoilContact: 90 };
  /* The same 36-hour forecast freshness limit the rest of the app uses. */
  var WEATHER_STALE_MS = 36 * 60 * 60 * 1000;
  /* Materials that count as soil cover rather than feeding. */
  var COVER = /mulch|straw|hay|leaves|leaf mold|wood chip|cover crop|shredded bark/;

  var STATUS_ORDER = { watch: 0, unknown: 1, ok: 2 };

  /* ---------- small helpers ---------- */
  function text(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function obj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function dayOf(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0); }
  function parseDay(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(v));
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
    return isNaN(d.getTime()) ? null : d;
  }
  function stampDay(v) {
    var n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return null;
    return dayOf(new Date(n));
  }
  function daysBetween(a, b) { return Math.round((b.getTime() - a.getTime()) / DAY); }
  function fmt(d) { var u = typeof globalThis !== 'undefined' && globalThis.GardenUnits; return d.toLocaleDateString(u ? u.locale() : undefined, { month: 'short', day: 'numeric' }); }
  function inches(v, units) { var u = typeof globalThis !== 'undefined' && globalThis.GardenUnits; return u ? u.rainIn(v, units) : (Math.round(v * 100) / 100).toFixed(2) + '″'; }
  function line(key, label, status, message) { return { key: key, label: label, status: status, text: message }; }
  function recordDay(record) { return parseDay(record && record.date) || stampDay(record && record.ts); }
  /* A record covers the bed when it names it, or when it was logged garden-wide. */
  function onBed(record, bedName) {
    var bed = text(record && record.bed);
    return !!bed && (bed.toLowerCase() === bedName.toLowerCase() || bed.toLowerCase() === 'whole garden');
  }

  /* ---------- signals ---------- */
  function loggedRain(garden, today) {
    var total = 0, newest = null;
    arr(garden.rain).forEach(function (record) {
      if (!obj(record)) return;
      var date = parseDay(record.date);
      if (!date) return;
      var age = daysBetween(date, today);
      if (age < 0 || age > 2) return; /* today and the two days before */
      var amount = Number(record.amount);
      if (!Number.isFinite(amount) || amount < 0) return;
      total += amount;
      if (!newest || date > newest) newest = date;
    });
    return { inches: total, date: newest };
  }

  /* The saved forecast's next three days, or why it cannot be used. A forecast
   * saved more than 36 hours ago is never treated as current. */
  function forecastRain(garden, today) {
    var weather = obj(garden.weather) ? garden.weather : {};
    var age = Number(garden.weatherAgeMs);
    if (weather.stale === true || (Number.isFinite(age) && age > WEATHER_STALE_MS)) return { status: 'stale', inches: null };
    var payload = obj(weather.payload) ? weather.payload : weather;
    var daily = obj(payload.daily) ? payload.daily : null;
    if (!daily || !Array.isArray(daily.time) || !Array.isArray(daily.rain)) return { status: 'missing', inches: null };
    var total = 0, days = 0;
    for (var i = 0; i < daily.time.length && days < 3; i++) {
      var date = parseDay(daily.time[i]);
      if (!date) continue;
      if (daysBetween(today, date) < 0) continue;
      var amount = Number(daily.rain[i]);
      if (!Number.isFinite(amount)) continue;
      total += amount;
      days++;
    }
    return days ? { status: 'ok', inches: total } : { status: 'missing', inches: null };
  }

  function workable(garden, today, units) {
    var rain = loggedRain(garden, today);
    var forecast = forecastRain(garden, today);
    if (rain.inches >= WET_3DAY_IN) {
      return line('workable', 'Workable?', 'watch',
        inches(rain.inches, units) + ' of rain was logged in the last 3 days' + (rain.date ? ' (latest ' + fmt(rain.date) + ')' : '') +
        '. Stay off wet beds and use the squeeze test before digging or topdressing.');
    }
    if (forecast.status === 'ok' && forecast.inches >= RAIN_AHEAD_IN) {
      return line('workable', 'Workable?', 'watch',
        'About ' + inches(forecast.inches, units) + ' of rain is forecast over the next 3 days. Delay digging and loose amendments until the beds drain.');
    }
    if (forecast.status !== 'ok') {
      return line('workable', 'Workable?', 'unknown',
        'No recent rain is logged, but the forecast is ' + (forecast.status === 'stale' ? 'out of date' : 'missing') +
        '. Missing data is not dry soil: use the squeeze test and keep off beds that smear.');
    }
    return line('workable', 'Workable?', 'ok',
      'No rain is logged in the last 3 days and none is forecast in the next 3. Squeeze a handful before digging.');
  }

  function covered(inputs, bedName, today) {
    var recent = arr(inputs).filter(function (record) {
      if (!obj(record) || !onBed(record, bedName)) return false;
      if (!COVER.test(text(record.material).toLowerCase())) return false;
      var date = recordDay(record);
      if (!date) return false;
      var age = daysBetween(date, today);
      return age >= 0 && age <= COVER_DAYS;
    }).sort(function (a, b) { return recordDay(b) - recordDay(a); });
    if (recent.length) {
      var pick = recent[0], date = recordDay(pick);
      return line('covered', 'Covered?', 'ok',
        'A cover record from ' + fmt(date) + ': ' + (text(pick.material) || 'material not named') + '.');
    }
    return line('covered', 'Covered?', 'unknown',
      'No mulch or cover record for this bed. Keep soil covered and log it, or this verdict cannot say.');
  }

  function fed(tests, inputs, bedName, today) {
    var rated = arr(tests).filter(function (record) {
      return obj(record) && onBed(record, bedName) && recordDay(record);
    }).sort(function (a, b) { return recordDay(b) - recordDay(a); })[0] || null;
    var feeds = arr(inputs).filter(function (record) {
      if (!obj(record) || !onBed(record, bedName)) return false;
      var date = recordDay(record);
      if (!date) return false;
      var age = daysBetween(date, today);
      return age >= 0 && age <= FEED_DAYS;
    }).sort(function (a, b) { return recordDay(b) - recordDay(a); });
    var rating = rated ? text(rated.pRating).toLowerCase() : '';
    if (rating === 'high' || rating === 'very high') {
      return line('fed', 'Fed / don\u2019t stack', 'watch',
        'A saved lab result (' + fmt(recordDay(rated)) + ') rates soil phosphorus ' + rating +
        '. Do not stack manure, compost or phosphorus on this bed; follow the lab plan instead.');
    }
    if (feeds.length) {
      var last = feeds[0], date = recordDay(last);
      return line('fed', 'Fed / don\u2019t stack', 'watch',
        feeds.length + (feeds.length === 1 ? ' organic input' : ' organic inputs') + ' in the last ' + FEED_DAYS + ' days, latest ' +
        fmt(date) + ': ' + (text(last.material) || 'material not named') + '. Review amounts before adding more.');
    }
    if (rated) {
      var age = daysBetween(recordDay(rated), today);
      return line('fed', 'Fed / don\u2019t stack', 'ok',
        'The latest saved lab result is ' + age + (age === 1 ? ' day' : ' days') + ' old (' + fmt(recordDay(rated)) + ')' +
        (age > TEST_DAYS ? ', so treat it as context rather than a current measurement.' : ', with no input logged in the last ' + FEED_DAYS + ' days.'));
    }
    return line('fed', 'Fed / don\u2019t stack', 'unknown',
      'No recent organic input and no saved lab result for this bed. Feed only from crop evidence, product analysis and label directions.');
  }

  function compostReady(records) {
    var finished = arr(records).filter(function (record) { return /^finished$/i.test(text(record && record.status)); });
    var active = arr(records).filter(function (record) {
      return obj(record) && !!text(record.status) && !/^finished$/i.test(text(record.status));
    });
    if (finished.length) {
      return line('compost', 'Compost ready?', 'ok',
        finished.length + (finished.length === 1 ? ' batch is' : ' batches are') + ' marked finished (' +
        finished.slice(0, 3).map(function (record) { return text(record.name) || 'unnamed batch'; }).join(', ') +
        '). Confirm it is dark, crumbly and earthy before using it on a bed.');
    }
    if (active.length) {
      return line('compost', 'Compost ready?', 'unknown',
        active.length + (active.length === 1 ? ' batch is' : ' batches are') + ' still tracked and none is marked finished. Unfinished compost stays out of beds.');
    }
    return line('compost', 'Compost ready?', 'unknown',
      'No compost batch is recorded, so there is nothing to assign to this bed.');
  }

  function manureSafe(records, bedName, today) {
    var found = arr(records).filter(function (record) {
      return obj(record) && onBed(record, bedName) && recordDay(record);
    });
    if (!found.length) return null; /* no record is not a safety signal */
    var wait = 0, latest = null;
    found.forEach(function (record) {
      var contact = text(record.contact).toLowerCase();
      var days = contact === 'soil-contact crop' ? MANURE_DAYS.soilContact : MANURE_DAYS.noSoilContact;
      var remaining = days - daysBetween(recordDay(record), today);
      if (remaining > wait) { wait = remaining; latest = record; }
    });
    if (latest && wait > 0) {
      return line('manure', 'Manure safe?', 'watch',
        'Raw manure was recorded on ' + fmt(recordDay(latest)) + '. ' + wait + ' days remain before harvesting where the recorded contact category applies; check the current local rule.');
    }
    var last = found.sort(function (a, b) { return recordDay(b) - recordDay(a); })[0];
    return line('manure', 'Manure safe?', 'ok',
      'The recorded interval has passed for the manure logged ' + fmt(recordDay(last)) + '. Confirm the crop category and local rules before harvest.');
  }

  /* ---------- the verdict ---------- */
  function headline(worst) {
    if (worst === 'watch') return 'Worth a look before you work this bed';
    if (worst === 'unknown') return 'Partly not recorded yet';
    return 'Nothing flagged in the saved records';
  }

  function build(context, options) {
    options = obj(options) ? options : {};
    context = obj(context) ? context : {};
    /* `now` may sit in the read context or in the call options, so a fixed date
     * can be injected and the rules tested without the DOM. */
    var when = options.now != null ? options.now : context.now;
    var now = when instanceof Date ? new Date(when.getTime()) : (when ? new Date(when) : new Date());
    if (!Number.isFinite(now.getTime())) now = new Date();
    var today = dayOf(now);
    var soil = obj(context.soil) ? context.soil : {};
    var garden = obj(context.garden) ? context.garden : {};
    var tests = arr(soil.tests);
    var inputs = arr(soil.inputs);
    var compostRecords = arr(soil.compostRecords).length ? arr(soil.compostRecords) : arr(soil.compost);
    var manureRecords = arr(soil.manureRecords).length ? arr(soil.manureRecords) : arr(soil.manure);
    var beds = arr(soil.beds).filter(function (bed) { return obj(bed) && bed.id != null; });
    /* Compost is optional: when the gardener has turned it off, beds get no
     * compost line at all. Records are untouched and return with the toggle. */
    var featureSettings = obj(options.features) ? { features: options.features }
      : (obj(garden.settings) ? garden.settings : {});
    var compostOn = !(obj(featureSettings.features) && featureSettings.features.compost === false);

    var verdicts = beds.map(function (bed) {
      var name = text(bed.name) || 'Bed';
      var lines = [workable(garden, today, obj(garden.settings) ? garden.settings.units : undefined), covered(inputs, name, today), fed(tests, inputs, name, today)];
      if (compostOn) lines.push(compostReady(compostRecords));
      var manure = manureSafe(manureRecords, name, today);
      if (manure) lines.push(manure);
      /* Worst signal first, then as checked: the gardener reads the top line. */
      lines = lines.map(function (x, i) { return { line: x, i: i }; })
        .sort(function (a, b) { return (STATUS_ORDER[a.line.status] - STATUS_ORDER[b.line.status]) || (a.i - b.i); })
        .map(function (x) { return x.line; });
      var worst = lines.length ? lines[0].status : 'unknown';
      return {
        bedId: bed.id,
        name: name,
        kind: text(bed.kind),
        area: Number(bed.area) > 0 ? Number(bed.area) : null,
        worst: worst,
        headline: headline(worst),
        lines: lines
      };
    });

    return {
      schemaVersion: 1,
      readOnly: true,
      generatedAt: now.toISOString(),
      summary: verdicts.length ?
        verdicts.length + (verdicts.length === 1 ? ' bed' : ' beds') + ' summarised from saved records; missing records stay unknown.' :
        'No bed profiles are recorded yet.',
      beds: verdicts,
      counts: {
        beds: verdicts.length,
        watch: verdicts.filter(function (v) { return v.worst === 'watch'; }).length,
        unknown: verdicts.filter(function (v) { return v.worst === 'unknown'; }).length,
        ok: verdicts.filter(function (v) { return v.worst === 'ok'; }).length
      }
    };
  }

  return {
    build: build,
    /* Exposed for tests and for callers that already have one signal. */
    WET_3DAY_IN: WET_3DAY_IN,
    RAIN_AHEAD_IN: RAIN_AHEAD_IN,
    COVER_DAYS: COVER_DAYS,
    FEED_DAYS: FEED_DAYS,
    TEST_DAYS: TEST_DAYS,
    MANURE_DAYS: MANURE_DAYS
  };
});
