/* Garden AI — in-app reminders on Today.
 *
 * There is no server and no push: reminders only ever appear inside the
 * app, on Today (and the same frost banner on Weather). This module owns
 * the opt-out switches and the frost-watch decision so both stay pure and
 * unit-testable.
 *
 * One additive contract: settings.reminders = { frost, watering, backup }.
 * Every switch defaults ON, so existing gardens (and backups made before
 * this existed) keep exactly the reminders they had. Turning one off only
 * hides that reminder — it never deletes or rewrites any record, and the
 * Water tab queue, weather screen and backup export keep working.
 * Sowing reminders follow the existing seed-kit switch and the season
 * wrap-up follows season memory, so those are not duplicated here.
 *
 * Dismissals are additive settings too:
 *   settings.frostBannerDismissedFor  'YYYY-MM-DD' of the first cold
 *     night the gardener dismissed; a different (new) cold night shows
 *     again, so one tap never silences a later frost.
 *   settings.frostStaleDismissedAt    timestamp; the stale-forecast
 *     banner then stays quiet for 7 days instead of nagging offline.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GardenReminders = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFINITIONS = [
    {
      id: 'frost',
      label: 'Frost watch',
      description: 'The banner and frost-protection jobs on Today when a forecast night at 36°F or below is coming in the next three nights. Dismissing the banner quiets that night only.'
    },
    {
      id: 'watering',
      label: 'Watering jobs',
      description: 'Water and soil-check jobs on Today. Turn this off to quiet them — the Water tab still shows the queue and your records are kept.'
    },
    {
      id: 'backup',
      label: 'Backup reminder',
      description: 'A gentle card when records exist but no backup has been exported in over 90 days. "Remind me later" quiets it for 30 days.'
    }
  ];

  var DEFAULTS = {};
  DEFINITIONS.forEach(function (definition) { DEFAULTS[definition.id] = true; });

  /* Same freshness line the rest of the app uses for a saved forecast. */
  var FRESH_MS = 36 * 60 * 60 * 1000;
  var STALE_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
  var FROST_AT = 36;
  /* Actionable window, matching the to-do engine's cold-risk task: the
   * next three evenings, plus the small hours of today. A cold night nine
   * days out is forecast trivia, not a reminder. */
  var NIGHT_END = 6; /* local hour; before this, today's low is still ahead */

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  /* Accept either a settings object or a reminders object, so callers can
   * pass whichever they already hold. Unknown keys are dropped; anything
   * that is not an explicit boolean falls back to the default (on). */
  function remindersOf(settingsOrReminders) {
    if (!isObject(settingsOrReminders)) return null;
    if (isObject(settingsOrReminders.reminders)) return settingsOrReminders.reminders;
    return settingsOrReminders;
  }

  function normalize(settingsOrReminders) {
    var source = remindersOf(settingsOrReminders) || {};
    var out = {};
    DEFINITIONS.forEach(function (definition) {
      var value = source[definition.id];
      out[definition.id] = typeof value === 'boolean' ? value : DEFAULTS[definition.id];
    });
    return out;
  }

  function isKnown(id) {
    return Object.prototype.hasOwnProperty.call(DEFAULTS, id);
  }

  /* Unknown reminders are treated as on: a typo must never hide a warning. */
  function isOn(settingsOrReminders, id) {
    if (!isKnown(id)) return true;
    return normalize(settingsOrReminders)[id];
  }

  /* Returns a new normalized reminders object with one flag changed. The
   * input is not mutated, and no other settings or records are touched. */
  function withReminder(settingsOrReminders, id, on) {
    var out = normalize(settingsOrReminders);
    if (isKnown(id)) out[id] = !!on;
    return out;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayOf(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0); }
  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  /* A real calendar date or null: '2026-02-31' must not roll into March. */
  function parseISO(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? '' : s));
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
    if (isNaN(d.getTime()) || isoOf(d) !== m[0]) return null;
    return d;
  }

  /* The frost-watch decision for a saved forecast.
   *
   * input: { daily: {time:[], lo:[]}, lastWeather, now,
   *          dismissedFor, staleDismissedAt }
   * Returns null (stay quiet) or one of:
   *   { kind:'frost', first:{iso, low}, count }  fresh forecast, cold
   *     night(s) inside the actionable window, not dismissed.
   *   { kind:'stale', count }  the saved forecast is out of date and it
   *     held cold nights in the window: frost is unknown, never claimed.
   *
   * Past nights never count: a forecast saved yesterday cannot present a
   * night that has already passed as an upcoming one, and today's daily
   * low only counts in the small hours, before it has happened. */
  function frostWatch(input) {
    var o = isObject(input) ? input : {};
    var daily = isObject(o.daily) ? o.daily : null;
    if (!daily || !Array.isArray(daily.time) || !Array.isArray(daily.lo)) return null;
    var now = o.now instanceof Date ? o.now
      : new Date(o.now == null ? Date.now() : o.now);
    if (isNaN(now.getTime())) return null;
    var today = dayOf(now), hour = now.getHours();

    var rows = [];
    for (var i = 0; i < daily.time.length; i++) {
      var date = parseISO(daily.time[i]);
      if (!date) continue;
      var low = daily.lo[i] == null || daily.lo[i] === '' ? NaN : Number(daily.lo[i]);
      if (!isFinite(low) || low > FROST_AT) continue;
      var diff = Math.round((date.getTime() - today.getTime()) / 864e5);
      if (!((diff >= 1 && diff <= 3) || (diff === 0 && hour < NIGHT_END))) continue;
      rows.push({ iso: isoOf(date), low: Math.round(low), diff: diff });
    }
    if (!rows.length) return null;
    rows.sort(function (a, b) { return a.diff - b.diff; });

    var savedAt = Number(o.lastWeather);
    var age = isFinite(savedAt) && savedAt > 0 ? now.getTime() - savedAt : null;
    /* Missing, older than the freshness line, or stamped in the future:
     * the forecast cannot speak for tonight. */
    var stale = age === null || age > FRESH_MS || age < -5 * 60 * 1000;
    if (stale) {
      var dismissedAt = Number(o.staleDismissedAt);
      if (isFinite(dismissedAt) && dismissedAt > 0 &&
          now.getTime() - dismissedAt < STALE_SNOOZE_MS &&
          dismissedAt <= now.getTime()) return null;
      return { kind: 'stale', count: rows.length };
    }
    if (typeof o.dismissedFor === 'string' && o.dismissedFor === rows[0].iso) return null;
    return { kind: 'frost', first: rows[0], count: rows.length };
  }

  return {
    definitions: DEFINITIONS,
    defaults: DEFAULTS,
    normalize: normalize,
    isOn: isOn,
    withReminder: withReminder,
    frostWatch: frostWatch,
    FROST_AT: FROST_AT,
    FRESH_MS: FRESH_MS,
    STALE_SNOOZE_MS: STALE_SNOOZE_MS
  };
});
