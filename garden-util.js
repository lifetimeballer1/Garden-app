/* Garden AI — shared pure helpers.
 *
 * One home for the small functions every UI module used to copy-paste:
 * HTML escaping, inline-handler argument encoding, plain-object/array
 * guards, and local-date formatting. Loaded first in index.html (before
 * the inline host script and every deferred module) and precached in
 * sw.js, so window.GardenUtil is always present when a module runs.
 * The garden-enhancements-v3.js rescue loader loads this file before
 * the toolkit for shells cached before either tag existed.
 *
 * Pure engines that also run under Node tests (backup, calendar,
 * seasons, todo, watering, …) deliberately keep their own one-line
 * guards so they stay dependency-free; only browser UI modules and the
 * host page share these. No state, no storage, no DOM.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GardenUtil = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Escape a value for HTML text or a double-quoted attribute. */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* Argument for an inline handler: esc() alone is NOT safe inside
   * onclick="fn('...')" because the browser decodes &#39;/&quot; before
   * parsing the handler, so an imported id containing a quote could
   * break out. JSON-encode first, then HTML-escape. */
  function jsArg(v) { return esc(JSON.stringify(String(v == null ? '' : v))); }

  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function arr(x) { return Array.isArray(x) ? x : []; }

  /* Local calendar date as YYYY-MM-DD (never UTC: toISOString would
   * roll the day over for evening gardeners west of Greenwich). */
  function isoDate(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
      '-' + String(d.getDate()).padStart(2, '0');
  }
  function todayStr() { return isoDate(new Date()); }

  return { esc: esc, jsArg: jsArg, isObj: isObj, arr: arr, isoDate: isoDate, todayStr: todayStr };
});
