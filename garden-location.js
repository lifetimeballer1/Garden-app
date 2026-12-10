// garden-location.js
// Friendly location helpers: place lookup shaping and the gardener's own
// frost dates. Pure and dependency-free so Node tests can load it.
//
// Settings contract (all additive, all optional):
//   settings.frostLast / settings.frostFirst: 'MM-DD' overrides. When set,
//     every frost engine uses them instead of the USDA-zone estimate.
//   settings.frostLog: [{type:'last'|'first', date:'YYYY-MM-DD'}] actual
//     frosts the gardener logged, used to suggest an override.
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GardenLocation = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  var DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // Accept 'MM-DD' or a full 'YYYY-MM-DD' date input value; return 'MM-DD'
  // or null. Feb 29 is allowed and means Feb 28 in common years downstream
  // (Date arithmetic rolls it), which is close enough for a frost estimate.
  function normalizeMD(v) {
    var m = /^(?:\d{4}-)?(\d{1,2})-(\d{1,2})$/.exec(String(v == null ? '' : v).trim());
    if (!m) return null;
    var month = Number(m[1]), day = Number(m[2]);
    if (month < 1 || month > 12 || day < 1 || day > DAYS[month - 1]) return null;
    return pad(month) + '-' + pad(day);
  }

  function validDate(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v == null ? '' : v).trim());
    if (!m) return null;
    return normalizeMD(m[2] + '-' + m[3]) ? m[0] : null;
  }

  // Resolve the frost pair engines should use: the gardener's overrides win
  // over the zone estimate, per date, so setting only one is fine.
  function resolve(settings, zonePair) {
    var s = settings && typeof settings === 'object' ? settings : {};
    var pair = Array.isArray(zonePair) ? zonePair : [];
    var lastOverride = normalizeMD(s.frostLast);
    var firstOverride = normalizeMD(s.frostFirst);
    return {
      last: lastOverride || normalizeMD(pair[0]) || '04-05',
      first: firstOverride || normalizeMD(pair[1]) || '10-25',
      lastIsOverride: !!lastOverride,
      firstIsOverride: !!firstOverride
    };
  }

  function cleanLog(log) {
    if (!Array.isArray(log)) return [];
    return log.filter(function (r) {
      return r && (r.type === 'last' || r.type === 'first') && validDate(r.date);
    }).map(function (r) { return { type: r.type, date: r.date }; });
  }

  // Latest logged actual frost of each type, as a suggested override when it
  // differs from what the engines currently use.
  function suggestions(settings, zonePair) {
    var current = resolve(settings, zonePair);
    var out = {};
    cleanLog(settings && settings.frostLog).forEach(function (r) {
      if (!out[r.type] || r.date > out[r.type].date) out[r.type] = r;
    });
    ['last', 'first'].forEach(function (type) {
      var r = out[type];
      if (!r) return;
      var md = normalizeMD(r.date);
      if (md === current[type]) delete out[type];
      else out[type] = { type: type, date: r.date, md: md };
    });
    return out;
  }

  // Open-Meteo geocoding: free, no key, same provider as the forecast.
  // The query text is the only thing sent, and only when the gardener taps
  // Find. ZIP/postal codes work for many countries; place names always do.
  function geocodeUrl(query) {
    return 'https://geocoding-api.open-meteo.com/v1/search?name=' +
      encodeURIComponent(String(query || '').trim()) +
      '&count=5&language=en&format=json';
  }

  function parseResults(json) {
    var rows = json && Array.isArray(json.results) ? json.results : [];
    return rows.filter(function (r) {
      return r && isFinite(Number(r.latitude)) && isFinite(Number(r.longitude)) && r.name;
    }).map(function (r) {
      var parts = [r.name, r.admin1, r.country].filter(function (x, i, a) {
        return x && a.indexOf(x) === i;
      });
      return {
        name: String(r.name),
        label: parts.join(', '),
        lat: Number(r.latitude),
        lon: Number(r.longitude)
      };
    });
  }

  return {
    normalizeMD: normalizeMD,
    validDate: validDate,
    resolve: resolve,
    cleanLog: cleanLog,
    suggestions: suggestions,
    geocodeUrl: geocodeUrl,
    parseResults: parseResults
  };
});
