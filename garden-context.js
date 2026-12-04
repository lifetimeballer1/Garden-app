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
        plantsMeta: objectAt(enhancements, 'plantsMeta')
      }
    };
  }

  root.GardenContext = Object.freeze({
    version: 1,
    read: read
  });

  // A date- and location-aware seasonal profile for Today. It derives only
  // from the local calendar and saved settings; it does not infer weather,
  // soil measurements, frost safety, or completed garden work.
  function readSeasonProfile(options) {
    options = isObject(options) ? options : {};
    var now = options.now instanceof Date ? new Date(options.now.getTime()) :
      (options.now ? new Date(options.now) : new Date());
    if (!Number.isFinite(now.getTime())) now = new Date();
    var snapshot = read();
    var settings = snapshot.garden.settings || {};
    var latitude = Number(settings.lat);
    var northern = !Number.isFinite(latitude) || latitude >= 0;
    var month = now.getMonth();
    var phase;
    if (northern) phase = month === 11 || month <= 1 ? 'Winter' : month <= 4 ? 'Spring' : month <= 7 ? 'Summer' : 'Autumn';
    else phase = month >= 4 && month <= 6 ? 'Winter' : month >= 7 && month <= 9 ? 'Spring' : month >= 10 || month <= 0 ? 'Summer' : 'Autumn';

    var tasks = [];
    if (phase === 'Winter') {
      var piles = snapshot.garden.compostPileTracker;
      tasks.push([
        'compost-review',
        piles.length ? 'Check the wood-chip compost pile' : 'Set up the wood-chip compost pile',
        piles.length
          ? 'Check moisture by feel and look for compaction or sour odor. Add water only if the material is dry; aim for a wrung-out-sponge feel.'
          : 'Combine the stored wood chips with nitrogen-rich material, moisten evenly and record the starting conditions. Keep fresh chips out of vegetable-bed soil.'
      ]);
      tasks.push([
        'bed-review',
        'Inspect beds and plan soil care',
        'Check bed cover, drainage and surface condition. Avoid digging or compacting beds while the soil is wet.'
      ]);
      tasks.push([
        'seed-review',
        'Review seeds and spring bed layout',
        'Check seed packet instructions, saved zone and crop-family rotation before deciding what to start or plant.'
      ]);
    } else if (phase === 'Spring') {
      tasks.push(['bed-workability', 'Check whether beds are workable', 'Use a soil squeeze test before digging or adding materials; delay work if soil is wet and smears or compacts.']);
      tasks.push(['sowing-plan', 'Review sowing windows', 'Use the saved zone, local forecast and seed packet instructions together. A calendar estimate is not a frost-safety guarantee.']);
      tasks.push(['young-crops', 'Inspect young crops and bed cover', 'Check establishment, weeds and mulch depth; record observations before changing care.']);
    } else if (phase === 'Summer') {
      tasks.push(['root-zone', 'Check root-zone moisture', 'Check soil at the crop’s root depth before watering. A surface reading alone does not establish that the root zone is dry.']);
      tasks.push(['harvest-review', 'Harvest ready crops', 'Check crops regularly and record harvest amounts with their original units.']);
      tasks.push(['crop-inspection', 'Inspect leaves and stems', 'Look for pest activity, disease symptoms and heat stress; record what you observe before choosing a response.']);
    } else {
      tasks.push(['bed-cleanup', 'Review spent crops and bed cleanup', 'Remove diseased material carefully and leave healthy organic matter only where it will not harbor pests or disease.']);
      tasks.push(['soil-cover', 'Protect bare soil', 'Use suitable finished compost or a protective surface mulch; keep fresh high-carbon wood chips out of vegetable-bed soil.']);
      tasks.push(['rotation-review', 'Plan next season’s crop rotation', 'Review crop families, bed history and seed inventory before assigning next year’s beds.']);
    }
    return {
      phase: phase,
      date: now,
      city: settings.city || 'Your garden',
      zone: settings.zone || 'Zone not recorded',
      tasks: tasks
    };
  }
  root.GardenSeasonProfile = Object.freeze({ version: 1, read: readSeasonProfile });
})(typeof window !== 'undefined' ? window : null);
