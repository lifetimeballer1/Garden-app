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

    if (!tests.length) {
      add('soil-test-missing', 68, 'info', 'Establish a soil-test baseline',
        'If you plan to change pH or nutrient inputs, obtain a representative soil test first. Do not guess lime, sulfur, phosphorus, or potassium needs.',
        'No soil-test records were found. The engine therefore has no measured pH or nutrient values to use.',
        [evidence('soil', null, 'tests.length', 0, 'Saved soil-test count')], 'high');
      gaps.push({ id: 'soil-test', label: 'No soil-test results recorded' });
    } else {
      var datedTests = tests.map(function (record) {
        return { record: record, date: dateOnly(record && record.date) };
      }).filter(function (item) { return !!item.date; }).sort(function (a, b) { return b.date - a.date; });
      if (!datedTests.length) {
        gaps.push({ id: 'soil-test-date', label: 'Soil tests exist but none has a valid sample date' });
      } else {
        var latest = datedTests[0];
        var age = daysBetween(latest.date, now);
        if (age > 365) {
          add('soil-test-aging', 42, 'info', 'Your latest soil test is over a year old',
            'Consider a new test before making significant amendment decisions, especially if beds or crops have changed.',
            'This is a record-age reminder, not evidence that the soil is deficient or needs treatment.',
            [evidence('soil', latest.record, 'date', latest.record.date, 'Latest soil sample date')], 'high');
        }
        var rating = text(latest.record.pRating).toLowerCase();
        if (rating === 'high' || rating === 'very high') {
          add('soil-phosphorus-high', 94, 'warning', 'The latest lab rated phosphorus high',
            'Do not add manure, compost, bone meal, or other phosphorus-containing inputs automatically. Review the lab recommendation and crop needs before applying anything.',
            'The latest dated soil test explicitly records a high phosphorus rating. This engine does not calculate an application rate.',
            [evidence('soil', latest.record, 'pRating', latest.record.pRating, 'Laboratory phosphorus rating'),
             evidence('soil', latest.record, 'date', latest.record.date, 'Sample date'),
             evidence('soil', latest.record, 'recommendations', latest.record.recommendations || latest.record.lime || null, 'Saved lab guidance')], 'high');
        }
      }
    }

    var finishedCompost = compost.filter(function (record) { return text(record && record.status).toLowerCase() === 'finished'; });
    if (finishedCompost.length) {
      add('compost-finished-review', 35, 'info', 'Compost marked finished still needs a safety check',
        'Treat “Finished” as the recorded batch status, not a pathogen-safety certification. Verify the process and intended use before applying it to food beds.',
        'The app explicitly distinguishes a user-entered finished status from validated compost safety.',
        finishedCompost.slice(0, 5).map(function (record) {
          return evidence('soil.compostRecords', record, 'status', record.status, 'Recorded compost status');
        }), 'high');
    }

    if (woodPiles.length) {
      add('wood-chip-use-review', 30, 'info', 'Review wood-chip maturity before using it in beds',
        'Check the pile condition and intended use first. Keep fresh high-carbon wood chips as surface mulch rather than mixing them into vegetable-bed soil.',
        'The wood-chip tracker contains saved pile records, but age alone does not establish readiness.',
        woodPiles.slice(0, 5).map(function (record) {
          return evidence('garden.compostPileTracker', record, 'started', record.started || null, 'Tracked pile start date');
        }), 'moderate');
    }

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
