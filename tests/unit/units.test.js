'use strict';
/* Localization readiness: settings.units is additive and defaults to US,
 * so existing gardens and old backups display exactly as before. Metric
 * only changes display; stored °F / inches / feet are never rewritten. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const U = require('../../garden-units.js');
const root = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('units default to US for missing, old-backup, and junk settings', () => {
  assert.equal(U.normalize(undefined), 'us');
  assert.equal(U.normalize(null), 'us');
  assert.equal(U.normalize({}), 'us'); // backup from before the setting existed
  assert.equal(U.normalize({ units: 'metric' }), 'metric');
  assert.equal(U.normalize({ units: 'imperial' }), 'us');
  assert.equal(U.normalize({ units: 42 }), 'us');
  assert.equal(U.normalize('metric'), 'metric');
  assert.equal(U.isMetric({ units: 'metric' }), true);
  assert.equal(U.isMetric({}), false);
});

test('withUnits is additive and never mutates the saved settings', () => {
  const before = { city: 'Rogersville, Alabama', zone: '7b/8a', features: { compost: true } };
  const after = U.withUnits(before, 'metric');
  assert.equal(after.units, 'metric');
  assert.equal(after.city, before.city);
  assert.deepEqual(after.features, before.features);
  assert.equal('units' in before, false);
  assert.equal(U.withUnits(before, 'bogus').units, 'us');
});

test('US display is preserved exactly; metric converts at display time', () => {
  assert.equal(U.tempF(72, 'us'), '72°F');
  assert.equal(U.tempF(72), '72°F'); // default
  assert.equal(U.tempF(72, 'metric'), '22°C');
  assert.equal(U.tempF(36, 'metric'), '2°C'); // frost-watch threshold
  assert.equal(U.tempF(32, 'metric'), '0°C');
  assert.equal(U.rainIn(0.5, 'us'), '0.50″');
  assert.equal(U.rainIn(1.4, 'us', 1), '1.4″');
  assert.equal(U.rainIn(0.5, 'metric'), '13 mm');
  assert.equal(U.bedSize(4, 8, 'us'), '4.0 × 8.0 ft');
  assert.equal(U.bedSize(4, 8, 'metric'), '1.2 × 2.4 m');
  assert.equal(U.lengthIn(12, 'us'), '12 inches');
  assert.equal(U.lengthIn(1, 'us'), '1 inch');
  assert.equal(U.lengthIn(12, 'metric'), '30 cm');
});

test('missing data stays unknown in both systems, never a guessed reading', () => {
  for (const bad of [null, undefined, '', NaN, 'warm']) {
    assert.equal(U.tempF(bad, 'us'), '—');
    assert.equal(U.tempF(bad, 'metric'), '—');
    assert.equal(U.rainIn(bad, 'metric'), '—');
  }
  assert.equal(U.bedSize(null, 8, 'metric'), '—');
  assert.equal(U.lengthIn(undefined, 'us'), '—');
});

test('conversions round-trip', () => {
  assert.ok(Math.abs(U.cToF(U.fToC(98.6)) - 98.6) < 1e-9);
  assert.ok(Math.abs(U.mmToIn(U.inToMm(2.5)) - 2.5) < 1e-9);
  assert.equal(U.ftToM(1), 0.3048);
  assert.equal(U.inToCm(1), 2.54);
});

test('dates and numbers follow the given locale, not a hard-coded en-US', () => {
  const day = new Date(2026, 11, 15, 12);
  assert.equal(U.fmtDate(day, { month: 'short', day: 'numeric' }, 'en-US'), 'Dec 15');
  assert.match(U.fmtDate(day, { month: 'short', day: 'numeric' }, 'de-DE'), /15\. Dez/);
  assert.equal(U.fmtNumber(1234.5, { minimumFractionDigits: 1 }, 'en-US'), '1,234.5');
  assert.equal(U.fmtNumber(1234.5, { minimumFractionDigits: 1 }, 'de-DE'), '1.234,5');
  assert.equal(U.fmtDate('not a date'), '');
  assert.equal(U.locale('fr-FR'), 'fr-FR');
});

test('pluralization uses Intl.PluralRules categories, not n===1 only', () => {
  assert.equal(U.pluralCategory(1, 'en-US'), 'one');
  assert.equal(U.pluralCategory(2, 'en-US'), 'other');
  // Russian has one/few/many — an English ternary cannot express this.
  assert.equal(U.pluralCategory(1, 'ru-RU'), 'one');
  assert.equal(U.pluralCategory(2, 'ru-RU'), 'few');
  assert.equal(U.pluralCategory(5, 'ru-RU'), 'many');
  assert.equal(U.plural(2, { one: 'night', other: 'nights' }, 'en-US'), 'nights');
  assert.equal(U.plural(2, { one: 'ночь', few: 'ночи', many: 'ночей', other: 'ночей' }, 'ru-RU'), 'ночи');
  assert.equal(U.countLabel(1, { one: 'night', other: 'nights' }, 'en-US'), '1 night');
  assert.equal(U.countLabel(3, { one: 'night', other: 'nights' }, 'en-US'), '3 nights');
});

test('strings are separable: catalog lookup, placeholders, count forms', () => {
  assert.equal(U.t('settings.units.label'), 'Units');
  assert.equal(U.t('no.such.key'), 'no.such.key'); // visible, never blank
  assert.equal(U.tCount('frost.nights', 1, { threshold: '36°F' }, 'en', 'en-US'),
    '1 night at 36°F or below');
  assert.equal(U.tCount('frost.nights', 3, { threshold: '2°C' }, 'en', 'en-US'),
    '3 nights at 2°C or below');
});

test('no app source pins dates to en-US outside the units fallback', () => {
  const sources = fs.readdirSync(root).filter((f) => f.endsWith('.js') && f !== 'garden-units.js');
  sources.push('index.html');
  for (const file of sources) {
    assert.ok(!read(file).includes("'en-US'"), file + ' must not hard-code en-US dates');
    assert.ok(!read(file).includes('"en-US"'), file + ' must not hard-code en-US dates');
  }
});

test('shell wiring: lang, units module first, settings control, precache', () => {
  const html = read('index.html');
  assert.ok(html.includes('<html lang="en">'), 'UI text is English, so lang stays en');
  assert.ok(html.indexOf('./garden-units.js') < html.indexOf('./garden-features.js'),
    'units must load before the modules that read it');
  assert.ok(html.includes('id="unitsInput"') && html.includes('function unitsSave('),
    'More → Settings must offer the units choice');
  assert.ok(html.includes("units:'us'"), 'fresh gardens default to US units');
  assert.ok(read('sw.js').includes("'./garden-units.js'"), 'offline shell must precache units');
});

test('bed verdict rain follows settings.units when GardenUnits is present', () => {
  globalThis.GardenUnits = U;
  try {
    delete require.cache[require.resolve('../../garden-bed-verdict.js')];
    const verdict = require('../../garden-bed-verdict.js');
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
      '-' + String(d.getDate()).padStart(2, '0');
    const base = {
      soil: { beds: [{ id: 'b1', name: 'Bed 1' }], tests: [], inputs: [], compost: [], manure: [] },
      now: today
    };
    const rain = [{ date: iso(today), amount: 1.4 }];
    const us = verdict.build({ ...base, garden: { rain, settings: {} } });
    assert.match(us.beds[0].lines[0].text, /1\.40″ of rain was logged/);
    const metric = verdict.build({ ...base, garden: { rain, settings: { units: 'metric' } } });
    assert.match(metric.beds[0].lines[0].text, /36 mm of rain was logged/);
  } finally {
    delete globalThis.GardenUnits;
  }
});
