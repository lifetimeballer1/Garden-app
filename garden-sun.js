/* Garden AI — sun & shade engine (extracted from garden-plot.js).
 *
 * Pure and dependency-free: no DOM, no storage, no host state. The plot
 * module owns everything stateful (saved latitude, chosen shade date,
 * plant positions, crop heights, canopy radius) and passes those in, so
 * this file can be unit-tested in Node and reused by any view.
 *
 * Documented approximation (unchanged from the plot module): shadow zones
 * are evaluated at 10:00 and 15:00 solar time from the declination /
 * hour-angle sun position at the garden latitude. Each plant casts the
 * quad hull between its canopy disc and that disc translated by the
 * shadow vector, plus the translated disc itself; no terrain, fences or
 * neighbouring canopies beyond the caller's heights are modelled.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GardenSun = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  /* Latitude used when neither the caller nor its fallback supplies a
   * usable one (the host's long-standing default). */
  var DEFAULT_LAT = 34.83;
  var SUN_LOVER_KINDS = ['tomato', 'pepper', 'eggplant', 'cucumber', 'squash', 'melon', 'wintersquash', 'corn', 'okra'];

  function validLat(v) {
    return isFinite(+v) && +v >= -90 && +v <= 90 ? +v : null;
  }

  /* Which bed edge faces north (default top). vec is the north direction and
   * east the east direction in plot coordinates (x right, y down). */
  function northOf(bed) {
    var edge = bed && ['top', 'bottom', 'left', 'right'].indexOf(bed.north) >= 0 ? bed.north : 'top';
    var vec = edge === 'bottom' ? { x: 0, y: 1 } : edge === 'left' ? { x: -1, y: 0 } :
      edge === 'right' ? { x: 1, y: 0 } : { x: 0, y: -1 };
    return { edge: edge, vec: vec, east: { x: -vec.y, y: vec.x } };
  }

  function dayOfYear(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) return null;
    var p = dateStr.split('-'), y = +p[0], m = +p[1], d = +p[2];
    var t = Date.UTC(y, m - 1, d), dt = new Date(t);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return Math.floor((t - Date.UTC(y, 0, 0)) / 86400000);
  }

  /* Stage height factors: a plan still casts its future shade. */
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

  /* Sun position for one hour angle. vec is the shadow direction as an absolute
   * compass unit {x: east, y: north}; lenFactor is shadow inches per inch of
   * height (1/tan altitude), 0 when the sun is at or below 2°. An unusable
   * latDeg falls back to fallbackLat, then to DEFAULT_LAT. */
  function sunAt(dateStr, latDeg, hourAngleDeg, fallbackLat) {
    var zero = { vec: { x: 0, y: 0 }, lenFactor: 0, alt: 0 };
    var doy = dayOfYear(dateStr);
    var lat = validLat(latDeg);
    if (lat == null) lat = validLat(fallbackLat);
    if (lat == null) lat = DEFAULT_LAT;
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
  function sunVectors(dateStr, lat, fallbackLat) {
    return [sunAt(dateStr, lat, -30, fallbackLat), sunAt(dateStr, lat, 30, fallbackLat)].map(function (s) {
      return { vec: s.vec, lenFactor: s.lenFactor };
    });
  }

  /* One zone per plant per evaluation: quad-hull points plus the translated
   * disc centre/radius, in plot inches.
   * options: { date, lat, fallbackLat, posFn, heightOf, radiusOf } — posFn(p)
   * is the plant's centre, heightOf(p) its full height in inches (stage
   * factor included by the caller, or via stageFactorOf), radiusOf(p) its
   * canopy disc radius. A plant with no usable height or position casts
   * nothing rather than a guessed shadow. */
  function shadeZones(bed, plants, options) {
    var o = options || {};
    var basis = northOf(bed);
    var evals = [
      { s: sunAt(o.date, o.lat, -30, o.fallbackLat), op: .32 },
      { s: sunAt(o.date, o.lat, 30, o.fallbackLat), op: .22 }
    ];
    var zones = [];
    (plants || []).forEach(function (p, i) {
      if (!p) return;
      var h = typeof o.heightOf === 'function' ? o.heightOf(p) : NaN;
      if (!(h > 0)) return;
      var r = typeof o.radiusOf === 'function' ? o.radiusOf(p) : NaN;
      if (!isFinite(r)) return;
      var c = typeof o.posFn === 'function' ? o.posFn(p) : null;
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
   * for the 13:00-equivalent shade. options as shadeZones, plus kindOf(p)
   * returning the crop kind; the zones are recomputed from the same items so
   * src indexes line up. */
  function shadeWarningsFor(items, options) {
    var o = options || {};
    var list = items || [];
    if (list.length < 2) return [];
    var zones = shadeZones(o.bed, list, o);
    var out = [];
    list.forEach(function (p, i) {
      var kind = typeof o.kindOf === 'function' ? o.kindOf(p) : '';
      if (SUN_LOVER_KINDS.indexOf(kind) < 0) return;
      var c = typeof o.posFn === 'function' ? o.posFn(p) : null;
      if (!c || !isFinite(c.x) || !isFinite(c.y)) return;
      var off = (typeof o.radiusOf === 'function' ? o.radiusOf(p) : NaN) / 2;
      var pts = [
        { x: c.x, y: c.y }, { x: c.x + off, y: c.y }, { x: c.x - off, y: c.y },
        { x: c.x, y: c.y + off }, { x: c.x, y: c.y - off }
      ];
      var hits = 0;
      pts.forEach(function (pt) {
        if (zones.some(function (z) { return z.src !== i && pointInShadeZone(pt, z); })) hits++;
      });
      if (hits * 2 >= pts.length) out.push({ plant: p, hits: hits, total: pts.length, date: o.date });
    });
    return out;
  }

  return {
    DEFAULT_LAT: DEFAULT_LAT,
    SUN_LOVER_KINDS: SUN_LOVER_KINDS,
    northOf: northOf,
    dayOfYear: dayOfYear,
    stageFactorOf: stageFactorOf,
    sunAt: sunAt,
    sunVectors: sunVectors,
    shadeZones: shadeZones,
    pointInShadeZone: pointInShadeZone,
    shadeWarningsFor: shadeWarningsFor
  };
});
