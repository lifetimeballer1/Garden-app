/* Garden AI — localization readiness: locale, units, plurals, strings.
 *
 * One small, additive contract: settings.units = 'us' | 'metric'.
 * The default is 'us', so existing gardens (and backups made before this
 * existed) keep exactly the display they had: °F, inches of rain, bed
 * sizes in feet. Choosing 'metric' only changes how saved values are
 * shown — stored records stay in their canonical units (°F forecast,
 * inches of rain, feet for beds) and are converted at display time, so
 * flipping the switch back and forth never rewrites or loses a record.
 *
 * Dates and numbers follow the device locale (navigator.language)
 * instead of a hard-coded 'en-US'; a US device sees no change. The UI
 * text itself is still English, so <html lang="en"> stays correct for
 * screen readers until real translations exist — STRINGS below is the
 * separable catalog those translations will fill, starting with the
 * units settings surface. No translation is claimed here.
 *
 * Pure and dependency-free so it can be unit-tested in Node and read by
 * every browser module, including the inline host script. It must load
 * before the other garden modules.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GardenUnits = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULT_UNITS = 'us';
  var SYSTEMS = ['us', 'metric'];

  /* Separable UI strings. Keys are stable; {name} placeholders are
   * filled by t(). A future locale adds a sibling catalog with the
   * same keys — callers never concatenate sentence fragments. */
  var STRINGS = {
    en: {
      'settings.units.label': 'Units',
      'settings.units.us': 'US · °F, inches, feet',
      'settings.units.metric': 'Metric · °C, millimetres, metres',
      'settings.units.help': 'Applies as soon as you choose it. Saved records are kept as they are — only how temperatures, rain and bed sizes are shown changes.',
      'settings.units.updated': 'Units updated',
      'frost.nights': '{count} night at {threshold} or below',
      'frost.nights.other': '{count} nights at {threshold} or below'
    }
  };

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  /* Accept a settings object, a bare 'us'/'metric' string, or junk.
   * Anything unrecognised falls back to the US default, so a typo or an
   * old backup can never flip a garden's display by accident. */
  function normalize(settingsOrUnits) {
    var value = isObject(settingsOrUnits) ? settingsOrUnits.units : settingsOrUnits;
    return SYSTEMS.indexOf(value) >= 0 ? value : DEFAULT_UNITS;
  }

  function isMetric(settingsOrUnits) {
    return normalize(settingsOrUnits) === 'metric';
  }

  /* Returns a new settings object with the units choice applied; the
   * input is not mutated and no other setting or record is touched. */
  function withUnits(settings, units) {
    var out = {};
    if (isObject(settings)) {
      Object.keys(settings).forEach(function (key) { out[key] = settings[key]; });
    }
    out.units = normalize(units);
    return out;
  }

  /* The locale dates/numbers/plurals should follow: the device's own,
   * falling back to en-US only when the device reports none. An
   * explicit override wins (tests, future language picker). */
  function locale(override) {
    if (typeof override === 'string' && override) return override;
    if (typeof navigator !== 'undefined' && navigator.language) return navigator.language;
    return 'en-US';
  }

  function fmtDate(date, options, localeOverride) {
    var d = date instanceof Date ? date : new Date(date);
    if (isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat(locale(localeOverride), options || { month: 'short', day: 'numeric' }).format(d);
  }

  function fmtNumber(value, options, localeOverride) {
    var n = Number(value);
    if (!Number.isFinite(n)) return '';
    return new Intl.NumberFormat(locale(localeOverride), options || {}).format(n);
  }

  /* Plural category for a count in a locale ('one', 'other', 'few', …)
   * via Intl.PluralRules, instead of an English-only n===1 ternary. */
  function pluralCategory(count, localeOverride) {
    try {
      return new Intl.PluralRules(locale(localeOverride)).select(Number(count));
    } catch (e) {
      return Number(count) === 1 ? 'one' : 'other';
    }
  }

  /* Pick the right form from {one, other, few, many, zero, two};
   * missing categories fall back to 'other', then 'one'. */
  function plural(count, forms, localeOverride) {
    var f = isObject(forms) ? forms : {};
    var category = pluralCategory(count, localeOverride);
    if (typeof f[category] === 'string') return f[category];
    if (typeof f.other === 'string') return f.other;
    return typeof f.one === 'string' ? f.one : '';
  }

  /* "3 nights" with locale number formatting and plural form. */
  function countLabel(count, forms, localeOverride) {
    return fmtNumber(count, {}, localeOverride) + ' ' + plural(count, forms, localeOverride);
  }

  /* String catalog lookup with {placeholder} filling. Unknown keys
   * return the key itself so a missing string is visible, never blank. */
  function t(key, vars, lang) {
    var catalog = STRINGS[lang] || STRINGS.en;
    var text = typeof catalog[key] === 'string' ? catalog[key] : key;
    if (isObject(vars)) {
      Object.keys(vars).forEach(function (name) {
        text = text.split('{' + name + '}').join(String(vars[name]));
      });
    }
    return text;
  }

  /* A catalog string that varies by count: 'frost.nights' for the
   * singular form, 'frost.nights.other' (etc.) for other categories. */
  function tCount(key, count, vars, lang, localeOverride) {
    var category = pluralCategory(count, localeOverride);
    var catalog = STRINGS[lang] || STRINGS.en;
    var chosen = category !== 'one' && typeof catalog[key + '.' + category] === 'string'
      ? key + '.' + category : key;
    var merged = { count: fmtNumber(count, {}, localeOverride) };
    if (isObject(vars)) {
      Object.keys(vars).forEach(function (name) { merged[name] = vars[name]; });
    }
    return t(chosen, merged, lang);
  }

  /* ---- conversions (canonical storage stays US; display converts) ---- */
  function fToC(f) { return (Number(f) - 32) * 5 / 9; }
  function cToF(c) { return Number(c) * 9 / 5 + 32; }
  function inToMm(inches) { return Number(inches) * 25.4; }
  function mmToIn(mm) { return Number(mm) / 25.4; }
  function ftToM(feet) { return Number(feet) * 0.3048; }
  function inToCm(inches) { return Number(inches) * 2.54; }

  function finite(value) {
    var n = Number(value);
    return value !== null && value !== undefined && value !== '' && Number.isFinite(n) ? n : null;
  }

  /* A stored °F temperature, shown in the chosen system.
   * US: "72°F" · metric: "22°C" · missing data: "—" (never a guess). */
  function tempF(valueF, settingsOrUnits) {
    var n = finite(valueF);
    if (n === null) return '—';
    return isMetric(settingsOrUnits)
      ? Math.round(fToC(n)) + '°C'
      : Math.round(n) + '°F';
  }

  /* Stored inches of rain. US keeps the app's existing inch mark and
   * precision ("0.50″"); metric shows millimetres ("13 mm"). */
  function rainIn(valueIn, settingsOrUnits, digits) {
    var n = finite(valueIn);
    if (n === null) return '—';
    if (isMetric(settingsOrUnits)) return Math.round(inToMm(n)) + ' mm';
    var d = Number.isInteger(digits) ? digits : 2;
    return n.toFixed(d) + '″';
  }

  /* A bed's stored width × length in feet.
   * US: "4.0 × 8.0 ft" · metric: "1.2 × 2.4 m". */
  function bedSize(widthFt, lengthFt, settingsOrUnits) {
    var w = finite(widthFt), l = finite(lengthFt);
    if (w === null || l === null) return '—';
    if (isMetric(settingsOrUnits)) {
      return ftToM(w).toFixed(1) + ' × ' + ftToM(l).toFixed(1) + ' m';
    }
    return w.toFixed(1) + ' × ' + l.toFixed(1) + ' ft';
  }

  /* A stored length in inches (root depth, spacing).
   * US: "12 inches" · metric: "30 cm". */
  function lengthIn(valueIn, settingsOrUnits) {
    var n = finite(valueIn);
    if (n === null) return '—';
    return isMetric(settingsOrUnits)
      ? Math.round(inToCm(n)) + ' cm'
      : fmtNumber(n) + (n === 1 ? ' inch' : ' inches');
  }

  return {
    defaultUnits: DEFAULT_UNITS,
    systems: SYSTEMS.slice(),
    strings: STRINGS,
    normalize: normalize,
    isMetric: isMetric,
    withUnits: withUnits,
    locale: locale,
    fmtDate: fmtDate,
    fmtNumber: fmtNumber,
    pluralCategory: pluralCategory,
    plural: plural,
    countLabel: countLabel,
    t: t,
    tCount: tCount,
    fToC: fToC,
    cToF: cToF,
    inToMm: inToMm,
    mmToIn: mmToIn,
    ftToM: ftToM,
    inToCm: inToCm,
    tempF: tempF,
    rainIn: rainIn,
    bedSize: bedSize,
    lengthIn: lengthIn
  };
});
