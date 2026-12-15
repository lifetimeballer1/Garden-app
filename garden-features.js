/* Garden AI — optional-feature preferences.
 *
 * One small, additive contract: settings.features = { compost, seedKit,
 * journal, seasonMemory }. Every feature defaults ON, so existing gardens
 * (and backups made before this existed) keep exactly the app they had.
 * Turning a feature off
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
    },
    {
      id: 'seasonMemory',
      label: 'Season memory',
      description: 'Wrap up each season into an archive, with bed-rotation warnings and variety verdicts next year. Turn this off to hide it — archived seasons are kept.'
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

  /* One-tap starting points for first run (and Settings). "Basics" keeps the
   * seed kit — it is what helps a new gardener pick and time crops — and
   * hides compost, the journal and season memory until they are wanted.
   * "Everything" is the
   * long-standing default. A preset only sets these switches; like turning a
   * feature off by hand, it never deletes the records behind a hidden tool,
   * and any switch can be flipped again afterwards. */
  var PRESETS = [
    {
      id: 'basics',
      label: 'Just the basics',
      description: 'Crops, watering, weather and the seed kit. Compost, the field journal and season memory stay hidden until you turn them on.',
      features: { compost: false, seedKit: true, journal: false, seasonMemory: false }
    },
    {
      id: 'everything',
      label: 'Everything',
      description: 'Compost, the seed kit, the field journal and season memory, all on.',
      features: { compost: true, seedKit: true, journal: true, seasonMemory: true }
    }
  ];

  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) {
      if (PRESETS[i].id === id) return PRESETS[i];
    }
    return null;
  }

  /* Returns a new normalized features object for a preset, or the current
   * normalized features unchanged when the preset name is unknown — a typo
   * must never hide part of the app. */
  function applyPreset(settingsOrFeatures, id) {
    var preset = presetById(id);
    if (!preset) return normalize(settingsOrFeatures);
    return normalize(preset.features);
  }

  /* Which preset the current switches match, or 'custom' when they match
   * neither — so the UI can show the active choice honestly after any
   * individual switch is flipped. */
  function presetOf(settingsOrFeatures) {
    var current = normalize(settingsOrFeatures);
    for (var i = 0; i < PRESETS.length; i++) {
      var wanted = PRESETS[i].features;
      var matches = DEFINITIONS.every(function (definition) {
        return current[definition.id] === wanted[definition.id];
      });
      if (matches) return PRESETS[i].id;
    }
    return 'custom';
  }

  return {
    definitions: DEFINITIONS,
    defaults: DEFAULTS,
    presets: PRESETS,
    normalize: normalize,
    isOn: isOn,
    withFeature: withFeature,
    applyPreset: applyPreset,
    presetOf: presetOf
  };
});
