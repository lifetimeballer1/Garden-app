/* Garden AI — shared, read-only data context.
 * Reads the existing stores without migrating, writing, or merging records.
 * Keep source provenance explicit; especially keep the two compost trackers
 * separate until their workflows and semantics have been reconciled.
 */
(function (root) {
  'use strict';
  if (!root || root.GardenContext) return;

  var PRIMARY = 'garden-ai-v6';
  var SOIL = 'garden-ai-soil-v1';
  var ENHANCEMENTS = 'garden-ai-enhancements-v1';
  var PRIMARY_LEGACY = ['garden-ai-v5', 'garden-ai-v4', 'garden-ai-v3', 'garden-ai-v2', 'garden-ai-v1'];
  var ENHANCEMENT_LEGACY = ['garden-ai-toolkit-v3', 'garden-ai-toolkit-v2'];

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }
  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }
  function emptyObject(value) {
    return isObject(value) && Object.keys(value).length === 0;
  }
  function isEmptyPayload(value) {
    if (Array.isArray(value)) return value.length === 0;
    if (!isObject(value)) return true;
    return Object.keys(value).every(function (key) {
      var child = value[key];
      return Array.isArray(child) ? child.length === 0 :
        (isObject(child) ? emptyObject(child) : child == null || child === '');
    });
  }
  function readKey(key) {
    var raw;
    try {
      raw = root.localStorage.getItem(key);
    } catch (error) {
      return { status: 'unavailable', key: key, data: null, error: 'storage-access-denied' };
    }
    if (raw == null) return { status: 'absent', key: key, data: null };
    try {
      var parsed = JSON.parse(raw);
      if (!isObject(parsed)) {
        return { status: 'invalid', key: key, data: null, error: 'expected-object' };
      }
      return {
        status: isEmptyPayload(parsed) ? 'valid-empty' : 'valid',
        key: key,
        data: clone(parsed)
      };
    } catch (error) {
      return { status: 'invalid', key: key, data: null, error: 'invalid-json' };
    }
  }
  function readWithFallback(primary, legacyKeys) {
    var result = readKey(primary);
    if (result.status !== 'absent') return result;
    for (var i = 0; i < legacyKeys.length; i++) {
      var legacy = readKey(legacyKeys[i]);
      if (legacy.status !== 'absent') {
        legacy.legacy = true;
        legacy.preferredKey = primary;
        return legacy;
      }
    }
    return result;
  }
  function arrayAt(data, key) {
    return data && Array.isArray(data[key]) ? clone(data[key]) : [];
  }
  function objectAt(data, key) {
    return data && isObject(data[key]) ? clone(data[key]) : {};
  }
  function read() {
    var gardenSource = readWithFallback(PRIMARY, PRIMARY_LEGACY);
    var soilSource = readKey(SOIL);
    var enhancementSource = readWithFallback(ENHANCEMENTS, ENHANCEMENT_LEGACY);
    var garden = gardenSource.data || {};
    var soil = soilSource.data || {};
    var enhancements = enhancementSource.data || {};
    var settings = objectAt(garden, 'settings');
    var weather = garden.weather == null ? null : clone(garden.weather);
    var lastWeather = Number(garden.lastWeather);
    var weatherDate = Number.isFinite(lastWeather) && lastWeather > 0 ? new Date(lastWeather) : null;
    var validWeatherDate = weatherDate && Number.isFinite(weatherDate.getTime());
    var weatherAgeMs = validWeatherDate ? Math.max(0, Date.now() - lastWeather) : null;

    return {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      readOnly: true,
      sources: {
        garden: gardenSource,
        soil: soilSource,
        enhancements: enhancementSource
      },
      garden: {
        settings: settings,
        plants: arrayAt(garden, 'plants'),
        rain: arrayAt(garden, 'rain'),
        water: arrayAt(garden, 'water'),
        journal: arrayAt(garden, 'journal'),
        completedTasks: objectAt(garden, 'done'),
        weather: {
          payload: weather,
          lastUpdatedAt: validWeatherDate ? weatherDate.toISOString() : null,
          ageMs: weatherAgeMs,
          stale: weatherAgeMs == null ? null : weatherAgeMs > 36 * 60 * 60 * 1000
        },
        features: (function () {
          var raw = isObject(settings.features) ? settings.features : {};
          return {
            compost: raw.compost !== false,
            seedKit: raw.seedKit !== false,
            journal: raw.journal !== false,
            seasonMemory: raw.seasonMemory !== false
          };
        })(),
        compostPileTracker: arrayAt(settings, 'piles')
      },
      soil: {
        beds: arrayAt(soil, 'beds'),
        tests: arrayAt(soil, 'tests'),
        organicInputs: arrayAt(soil, 'inputs'),
        compostRecords: arrayAt(soil, 'compost'),
        manureRecords: arrayAt(soil, 'manure'),
        seasonalChecks: objectAt(soil, 'seasonChecks')
      },
      enhancements: {
        fertilizer: arrayAt(enhancements, 'fertilizer'),
        amendments: arrayAt(enhancements, 'amendments'),
        pests: arrayAt(enhancements, 'pests'),
        harvest: arrayAt(enhancements, 'harvest'),
        seeds: arrayAt(enhancements, 'seeds'),
        reminders: arrayAt(enhancements, 'reminders'),
        photos: arrayAt(enhancements, 'photos'),
        journal: arrayAt(enhancements, 'journal'),
        seasons: arrayAt(enhancements, 'seasons'),
        plantsMeta: objectAt(enhancements, 'plantsMeta')
      }
    };
  }

  root.GardenContext = Object.freeze({
    version: 1,
    read: read
  });

})(typeof window !== 'undefined' ? window : null);
