/* Garden AI — evidence-first intelligence engine.
 * Deterministic local rules are the baseline; no network calls, record writes,
 * hidden estimates, or automatic amendments. Every recommendation carries
 * the source records and fields that caused it.
 */
(function (root) {
  'use strict';
  if (!root || root.GardenIntelligence) return;

  function arr(value) { return Array.isArray(value) ? value : []; }
  function obj(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
  function text(value) { return value == null ? '' : String(value).trim(); }
  function dateOnly(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(value));
    if (!match) return null;
    var date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
    return date.getFullYear() === Number(match[1]) && date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[3]) ? date : null;
  }
  function daysBetween(earlier, later) {
    return Math.floor((Date.UTC(later.getFullYear(), later.getMonth(), later.getDate()) -
      Date.UTC(earlier.getFullYear(), earlier.getMonth(), earlier.getDate())) / 86400000);
  }
  function evidence(source, record, field, value, label) {
    return {
      source: source,
      recordId: text(record && record.id) || null,
      field: field,
      value: value == null ? null : value,
      label: label || field
    };
  }
  function analyze(context, options) {
    options = obj(options);
    context = obj(context);
    var now = options.now instanceof Date ? new Date(options.now.getTime()) :
      (options.now ? new Date(options.now) : new Date());
    if (!Number.isFinite(now.getTime())) now = new Date();
    var insights = [];
    var gaps = [];
    var plants = arr(context.garden && context.garden.plants);
    var beds = arr(context.soil && context.soil.beds);
    var tests = arr(context.soil && context.soil.tests);
    var compost = arr(context.soil && context.soil.compostRecords);
    var manure = arr(context.soil && context.soil.manureRecords);
    var woodPiles = arr(context.garden && context.garden.compostPileTracker);
    var featureSettings = obj(context.garden && context.garden.settings);
    var compostOn = !(featureSettings.features && featureSettings.features.compost === false);
    var sources = obj(context.sources);

    function add(id, priority, severity, title, recommendation, why, refs, confidence) {
      insights.push({
        id: id,
        priority: priority,
        severity: severity,
        title: title,
        recommendation: recommendation,
        reasoning: why,
        evidence: refs || [],
        confidence: confidence || 'moderate',
        action: null,
        requiresUserApproval: true
      });
    }

    ['garden', 'soil', 'enhancements'].forEach(function (name) {
      var source = obj(sources[name]);
      if (source.status === 'invalid' || source.status === 'unavailable') {
        add('data-' + name, 100, 'warning', name.charAt(0).toUpperCase() + name.slice(1) + ' records need attention',
          'Check this data section before relying on recommendations that depend on it.',
          source.status === 'invalid' ? 'The saved data could not be parsed as a valid object.' : 'The browser did not allow this data source to be read.',
          [evidence('storage', source, 'status', source.status, 'Data source status')], 'high');
        gaps.push({ id: 'source-' + name, label: name + ' data unavailable or invalid', source: source.key || null });
      } else if (source.status === 'absent') {
        gaps.push({ id: 'source-' + name, label: name + ' data has not been saved yet', source: source.key || null });
      }
    });

    // Soil tests are optional supporting records, never a prerequisite for useful advice.
    // When a user has saved lab results, retain evidence-linked interpretation; otherwise
    // use observable garden, bed, compost, crop and weather records without a test nag.
    var datedTests = tests.map(function (record) {
      return { record: record, date: dateOnly(record && record.date) };
    }).filter(function (item) { return !!item.date; }).sort(function (a, b) { return b.date - a.date; });
    if (datedTests.length) {
      var latest = datedTests[0];
      var age = daysBetween(latest.date, now);
      if (age > 365) {
        add('soil-test-aging', 24, 'info', 'Saved soil-test information may be out of date',
          'Treat this older result as historical context, not a current measurement. Use observed crop and soil conditions when deciding what to do next.',
          'This reminder is optional context only; the Garden Advisor does not require a new test.',
          [evidence('soil', latest.record, 'date', latest.record.date, 'Latest saved soil sample date')], 'high');
      }
      var rating = text(latest.record.pRating).toLowerCase();
      if (rating === 'high' || rating === 'very high') {
        add('soil-phosphorus-high', 94, 'warning', 'A saved lab result rated phosphorus high',
          'Avoid adding phosphorus-rich inputs automatically. Review the saved lab guidance alongside crop needs before applying anything.',
          'A saved soil record explicitly reports high phosphorus. This optional record is used only because it exists; no new test is requested.',
          [evidence('soil', latest.record, 'pRating', latest.record.pRating, 'Saved laboratory phosphorus rating'),
           evidence('soil', latest.record, 'date', latest.record.date, 'Sample date'),
           evidence('soil', latest.record, 'recommendations', latest.record.recommendations || latest.record.lime || null, 'Saved lab guidance')], 'high');
      }
    }

    var finishedCompost = compostOn ? compost.filter(function (record) { return text(record && record.status).toLowerCase() === 'finished'; }) : [];
    if (finishedCompost.length) {
      add('compost-finished-review', 35, 'info', 'Compost marked finished still needs a safety check',
        'Treat “Finished” as the recorded batch status, not a pathogen-safety certification. Verify the process and intended use before applying it to food beds.',
        'The app explicitly distinguishes a user-entered finished status from validated compost safety.',
        finishedCompost.slice(0, 5).map(function (record) {
          return evidence('soil.compostRecords', record, 'status', record.status, 'Recorded compost status');
        }), 'high');
    }

    if (compostOn && woodPiles.length) {
      add('wood-chip-use-review', 30, 'info', 'Review wood-chip maturity before using it in beds',
        'Check the pile condition and intended use first. Keep fresh high-carbon wood chips as surface mulch rather than mixing them into vegetable-bed soil.',
        'The wood-chip tracker contains saved pile records, but age alone does not establish readiness.',
        woodPiles.slice(0, 5).map(function (record) {
          return evidence('garden.compostPileTracker', record, 'started', record.started || null, 'Tracked pile start date');
        }), 'moderate');
    }

    // Turn the existing wood-chip tracker fields into practical, record-specific coaching.
    // Only act on explicit numeric observations; blank or malformed values stay unknown.
    (compostOn ? woodPiles : []).forEach(function (pile) {
      var moisture = pile && pile.moisture !== '' && pile.moisture != null ? Number(pile.moisture) : NaN;
      var pileName = text(pile && pile.name) || 'Wood-chip pile';
      if (Number.isFinite(moisture) && moisture >= 0 && moisture <= 100 && moisture < 35) {
        add('wood-pile-dry-' + (text(pile.id) || 'record'), 82, 'warning',
          pileName + ' is recorded as too dry (' + moisture + '%)',
          'Add water gradually while mixing until the material feels like a wrung-out sponge. Recheck the center rather than soaking the pile all at once.',
          'The saved pile moisture reading is below the tracker’s 35% dry threshold.',
          [evidence('garden.compostPileTracker', pile, 'moisture', pile.moisture, 'Recorded pile moisture')], 'high');
      } else if (Number.isFinite(moisture) && moisture <= 100 && moisture > 70) {
        add('wood-pile-wet-' + (text(pile.id) || 'record'), 80, 'warning',
          pileName + ' is recorded as very wet (' + moisture + '%)',
          'Inspect for compaction or sour odor. Mix in dry leaves or wood chips and restore airflow; do not add more water until the pile is damp rather than soggy.',
          'The saved pile moisture reading is above the tracker’s 70% wet threshold.',
          [evidence('garden.compostPileTracker', pile, 'moisture', pile.moisture, 'Recorded pile moisture')], 'high');
      }
      if (pile && pile.n === false) {
        add('wood-pile-nitrogen-' + (text(pile.id) || 'record'), 68, 'info',
          pileName + ' has no nitrogen addition recorded',
          'If this pile is intended to become compost, blend in nitrogen-rich material such as cow manure, grass clippings or vegetable scraps. Mix it through the chips; avoid a fixed bucket ratio.',
          'The pile tracker’s nitrogen-added checkbox is currently off. This reflects the saved log, not a laboratory measurement of the pile.',
          [evidence('garden.compostPileTracker', pile, 'n', false, 'Nitrogen addition recorded')], 'moderate');
      }
      var readings = arr(pile && pile.readings).filter(function (reading) {
        return reading && dateOnly(reading.date) && Number.isFinite(Number(reading.temp));
      }).sort(function (a, b) { return dateOnly(b.date) - dateOnly(a.date); });
      if (readings.length && daysBetween(dateOnly(readings[0].date), now) > 7) {
        add('wood-pile-temperature-' + (text(pile.id) || 'record'), 38, 'info',
          'Update the temperature log for ' + pileName,
          'Take a fresh center reading if you are actively managing this pile. Compare it with previous readings; a single temperature does not prove compost safety or maturity.',
          'The most recent valid temperature record is more than seven days old.',
          [evidence('garden.compostPileTracker', pile, 'readings', readings[0].date, 'Most recent temperature date')], 'high');
      }
    });

    var weather = obj(context.garden && context.garden.weather);
    if (!weather.payload || weather.stale === true) {
      add('weather-refresh', 48, 'info', 'Weather data is missing or stale',
        'Refresh the forecast before making weather-sensitive watering, frost, or planting decisions.',
        weather.stale === true ? 'The saved forecast is older than the context freshness threshold.' : 'No saved forecast is available in the current garden context.',
        [evidence('garden.weather', null, 'lastUpdatedAt', weather.lastUpdatedAt || null, 'Forecast timestamp'),
         evidence('garden.weather', null, 'stale', weather.stale, 'Forecast stale flag')], 'high');
      gaps.push({ id: 'weather', label: 'Current weather forecast unavailable or stale' });
    }

    if (plants.length && !beds.length) {
      gaps.push({ id: 'beds', label: 'No soil-bed profiles are recorded; bed-specific advice will be limited' });
    }
    if (plants.length) {
      var withoutIds = plants.filter(function (plant) { return !text(plant && plant.id); }).length;
      if (withoutIds) gaps.push({ id: 'plant-ids', label: withoutIds + ' plant record(s) lack stable IDs; plant-specific linking may be limited' });
    }
    if (manure.length) {
      add('manure-record-review', 55, 'info', 'Review manure safety records before harvest',
        'Check each manure record’s date, crop-contact category, and recorded interval before harvesting from affected beds. Do not assume one interval fits every crop or manure source.',
        'Manure records exist. The engine does not infer a safe harvest date from incomplete records.',
        manure.slice(0, 5).map(function (record) {
          return evidence('soil.manureRecords', record, 'date', record.date || null, 'Recorded manure application date');
        }), 'high');
    }

    var season = obj(options.season);
    var seasonTasks = arr(season.tasks).filter(function (task) { return Array.isArray(task) && task.length >= 3 && text(task[1]) && text(task[2]); });
    if (season.phase && seasonTasks.length) {
      var focusTask = seasonTasks[0];
      add('seasonal-focus', 66, 'info', text(season.phase) + ': ' + text(focusTask[1]), text(focusTask[2]),
        'This priority follows the saved garden location and USDA zone (' + (text(season.city) || 'location not set') + ', ' + (text(season.zone) || 'zone not set') + ') and the current local calendar date. Weather and actual bed conditions still determine when it is safe to act.',
        [evidence('garden.settings', null, 'zone', season.zone || null, 'Saved USDA zone'), evidence('garden.settings', null, 'city', season.city || null, 'Saved garden location'), evidence('calendar', null, 'date', season.date instanceof Date ? season.date.toISOString().slice(0, 10) : season.date || null, 'Current local date')], 'moderate');
    }

    // Plant, weather and calendar signals. A "Planned" crop is a plan, not an
    // active plant, so it never produces a moisture or watering signal.
    var activePlants = plants.filter(function (plant) {
      return text(plant && plant.stage).toLowerCase() !== 'planned';
    });
    var dryPlants = activePlants.filter(function (plant) {
      var moisture = plant && plant.moisture != null && plant.moisture !== '' ? Number(plant.moisture) : NaN;
      return Number.isFinite(moisture) && moisture >= 0 && moisture <= 100 && moisture < 40;
    });
    if (dryPlants.length) {
      add('crop-moisture-low', 88, 'warning',
        dryPlants.length + ' active crop' + (dryPlants.length > 1 ? 's' : '') + ' recorded below 40% moisture',
        'Check the root zone before watering. Saved moisture is an observation, not a live sensor reading.',
        'Active crops in the saved garden record are below 40% moisture. Planned crops are excluded.',
        dryPlants.slice(0, 5).map(function (plant) {
          return evidence('garden.plants', plant, 'moisture', plant.moisture, 'Saved moisture for ' + (text(plant.name) || 'crop'));
        }), 'moderate');
    }

    var weatherState = obj(context.garden && context.garden.weather);
    var weatherFresh = weatherState.stale === false;
    var weatherPayload = obj(context.garden && context.garden.weather && context.garden.weather.payload);
    var daily = obj(weatherPayload.daily);
    var forecastRain = arr(daily.rain).slice(0, 7).reduce(function (sum, value) {
      var amount = value != null && value !== '' ? Number(value) : NaN;
      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);
    if (weatherFresh && forecastRain >= 0.5 && !dryPlants.length) {
      add('rain-forecast-hold', 62, 'info', 'Rain is forecast — hold off on irrigation',
        'Let the soil decide. Check the root zone before adding water ahead of forecast rain.',
        'The saved forecast totals at least 0.5 inches over seven days and no active crop is below 40% moisture.',
        [evidence('garden.weather', null, 'rain7', forecastRain, 'Seven-day forecast rain (inches)')], 'moderate');
    }
    var high = daily.hi && daily.hi[0] != null ? Number(daily.hi[0]) : NaN;
    if (weatherFresh && Number.isFinite(high) && high >= 90) {
      add('heat-water-demand', 58, 'info', 'Heat is raising water demand',
        'Check root-zone moisture more often during heat, and water the soil rather than the leaves.',
        'The saved forecast high for today is at least 90°F.',
        [evidence('garden.weather', null, 'hi', high, 'Forecast high temperature (°F)')], 'moderate');
    }

    var calendar = arr(options.calendar);
    var sowing = calendar.filter(function (row) {
      var status = text(row && row.st).toLowerCase();
      return status === 'open' || status === 'soon';
    });
    if (sowing.length) {
      add('sowing-window-open', 60, 'info', 'A sowing window is open or opening soon',
        'Sow or transplant only when local soil and weather conditions allow; these are planning dates from the saved zone.',
        'The seed-kit calendar reports a fall window that is open or within four weeks.',
        sowing.slice(0, 5).map(function (row) {
          return evidence('seedkit.calendar', row, 'status', row.st, 'Window status for ' + (text(row.x && row.x.n) || 'variety'));
        }), 'moderate');
    }

    var weekMs = 7 * 24 * 60 * 60 * 1000;
    var harvestLogs = arr(context.enhancements && context.enhancements.harvest).filter(function (record) {
      var ts = Number(record && record.ts);
      return Number.isFinite(ts) && now.getTime() - ts <= weekMs;
    });
    if (harvestLogs.length) {
      add('harvest-log-review', 40, 'info', 'Harvests were logged this week',
        'Keep harvesting regularly; frequent picking keeps productive crops producing.',
        'Harvest records in the enhancements store are dated within the last seven days.',
        harvestLogs.slice(0, 5).map(function (record) {
          return evidence('enhancements.harvest', record, 'ts', record.ts, 'Harvest record date');
        }), 'moderate');
    }
    var pestLogs = arr(context.enhancements && context.enhancements.pests).filter(function (record) {
      var ts = Number(record && record.ts);
      return Number.isFinite(ts) && now.getTime() - ts <= weekMs;
    });
    if (pestLogs.length) {
      add('pest-log-review', 45, 'warning', 'Pest observations were logged this week',
        'Inspect the affected crops again and note what changes; observations, not assumptions, guide treatment.',
        'Pest records in the enhancements store are dated within the last seven days.',
        pestLogs.slice(0, 5).map(function (record) {
          return evidence('enhancements.pests', record, 'ts', record.ts, 'Pest record date');
        }), 'moderate');
    }

    insights.sort(function (a, b) { return b.priority - a.priority || a.id.localeCompare(b.id); });
    return {
      schemaVersion: 1,
      generatedAt: now.toISOString(),
      readOnly: true,
      mode: 'evidence-first-local-rules',
      summary: insights.length ?
        insights.length + ' evidence-based item(s) to review; no garden records were changed.' :
        'No rule-based concerns were identified from the available records. Missing information may still limit advice.',
      insights: insights,
      dataGaps: gaps,
      counts: {
        plants: plants.length,
        beds: beds.length,
        soilTests: tests.length,
        compostBatches: compost.length,
        manureRecords: manure.length,
        woodChipPiles: woodPiles.length
      },
      limitations: [
        'This first intelligence layer uses transparent local rules, not a generative AI model.',
        'It does not diagnose plant disease, infer unrecorded soil values, or calculate amendment rates.',
        'Recommendations are advisory only; no task, application, watering, or garden record is changed.'
      ]
    };
  }

  root.GardenIntelligence = Object.freeze({ version: 1, analyze: analyze });
})(typeof window !== 'undefined' ? window : null);
