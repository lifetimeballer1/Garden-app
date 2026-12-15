/* Garden AI — v3 compatibility shim (thin loader, no logic).
 * The toolkit now lives in garden-enhancements.js, which index.html
 * loads directly. This file exists only for shells cached before that
 * tag existed: sw.js injects it when a served page has no
 * garden-enhancements.js, and it loads the shared helpers first
 * (the toolkit aliases window.GardenUtil) and then the toolkit,
 * exactly once. Keep it: deleting it would strand those old shells,
 * and it costs current shells nothing (never injected, only
 * precached for the rescue path).
 */
(function () {
'use strict';
if (window.__gxLoaded) return;
if (document.querySelector('script[src*="garden-enhancements.js"]')) return;
function load(src, done) {
  var s = document.createElement('script');
  s.src = src;
  s.defer = true;
  if (done) s.onload = done;
  document.head.appendChild(s);
}
if (window.GardenUtil) load('./garden-enhancements.js');
else load('./garden-util.js', function () { load('./garden-enhancements.js'); });
})();
