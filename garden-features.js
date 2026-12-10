/* Garden AI — optional-feature preferences.
 *
 * One small, additive contract: settings.features = { compost, seedKit,
 * journal }. Every feature defaults ON, so existing gardens (and backups made
 * before this existed) keep exactly the app they had. Turning a feature off
 * only hides its prompts and entry points — it never deletes or rewrites the
 * records behind it, and turning it back on restores them as they were.
 *
 * Pure and dependency-free so it can be unit-tested in Node and read by every
 * browser module, including the inline host script.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GardenFeatures = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFINITIONS = [
    {
      id: 'compost',
      label: 'Compost',
      description: 'Compost piles, batches, reminders and advice. Turn this off if you do not compost — your saved compost records are kept.'
    },
    {
      id: 'seedKit',
      label: 'Seed kit',
      description: 'The saved seed-variety kit and its sowing reminders. Turn this off if you buy plants or seeds another way.'
    },
    {
      id: 'journal',
      label: 'Field journal',
      description: 'The garden journal in More tools. Turn this off if you keep notes somewhere else — saved notes are kept.'
    }
  ];

  var DEFAULTS = {};
  DEFINITIONS.forEach(function (definition) { DEFAULTS[definition.id] = true; });

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  /* Accept either a settings object or a features object, so callers can pass
   * whichever they already hold. Unknown keys are dropped; anything that is
   * not an explicit boolean falls back to the default (on). */
  function featuresOf(settingsOrFeatures) {
    if (!isObject(settingsOrFeatures)) return null;
    if (isObject(settingsOrFeatures.features)) return settingsOrFeatures.features;
    return settingsOrFeatures;
  }

  function normalize(settingsOrFeatures) {
    var source = featuresOf(settingsOrFeatures) || {};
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

  /* Unknown features are treated as on: a typo must never hide part of the app. */
  function isOn(settingsOrFeatures, id) {
    if (!isKnown(id)) return true;
    return normalize(settingsOrFeatures)[id];
  }

  /* Returns a new normalized features object with one flag changed. The input
   * is not mutated, and no other settings or records are touched. */
  function withFeature(settingsOrFeatures, id, on) {
    var out = normalize(settingsOrFeatures);
    if (isKnown(id)) out[id] = !!on;
    return out;
  }

  return {
    definitions: DEFINITIONS,
    defaults: DEFAULTS,
    normalize: normalize,
    isOn: isOn,
    withFeature: withFeature
  };
});
