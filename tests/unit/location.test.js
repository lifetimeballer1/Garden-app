// tests/unit/location.test.js
const test = require('node:test');
const assert = require('node:assert');
const L = require('../../garden-location.js');

test('normalizeMD accepts MM-DD and full dates, rejects impossible days', () => {
  assert.strictEqual(L.normalizeMD('04-05'), '04-05');
  assert.strictEqual(L.normalizeMD('2026-4-5'), '04-05');
  assert.strictEqual(L.normalizeMD('02-29'), '02-29');
  assert.strictEqual(L.normalizeMD('02-30'), null);
  assert.strictEqual(L.normalizeMD('13-01'), null);
  assert.strictEqual(L.normalizeMD(''), null);
  assert.strictEqual(L.normalizeMD(null), null);
  assert.strictEqual(L.normalizeMD('April 5'), null);
});

test('resolve: overrides win per date, zone estimate fills the rest', () => {
  const pair = ['04-05', '10-25'];
  assert.deepStrictEqual(L.resolve({}, pair),
    { last: '04-05', first: '10-25', lastIsOverride: false, firstIsOverride: false });
  assert.deepStrictEqual(L.resolve({ frostLast: '04-20' }, pair),
    { last: '04-20', first: '10-25', lastIsOverride: true, firstIsOverride: false });
  assert.deepStrictEqual(L.resolve({ frostFirst: '2026-10-10', frostLast: 'bogus' }, pair),
    { last: '04-05', first: '10-10', lastIsOverride: false, firstIsOverride: true });
  assert.strictEqual(L.resolve(null, null).last, '04-05');
});

test('suggestions come from the latest logged actual frost that differs', () => {
  const settings = {
    frostLog: [
      { type: 'first', date: '2025-10-18' },
      { type: 'first', date: '2026-10-12' },
      { type: 'last', date: '2026-04-05' }, // matches estimate: no suggestion
      { type: 'first', date: 'not-a-date' },
      { type: 'middle', date: '2026-06-01' }
    ]
  };
  const sug = L.suggestions(settings, ['04-05', '10-25']);
  assert.deepStrictEqual(sug.first, { type: 'first', date: '2026-10-12', md: '10-12' });
  assert.strictEqual(sug.last, undefined);
  // Once applied as the override, the suggestion disappears.
  settings.frostFirst = '10-12';
  assert.strictEqual(L.suggestions(settings, ['04-05', '10-25']).first, undefined);
});

test('cleanLog drops malformed rows and keeps valid ones', () => {
  assert.deepStrictEqual(L.cleanLog([
    { type: 'last', date: '2026-04-01' },
    { type: 'last', date: '2026-02-30' },
    null, 'x', { date: '2026-04-01' }
  ]), [{ type: 'last', date: '2026-04-01' }]);
  assert.deepStrictEqual(L.cleanLog(undefined), []);
});

test('geocodeUrl encodes the query; parseResults shapes labels and drops bad rows', () => {
  assert.ok(L.geocodeUrl('Rogersville, AL').includes('name=Rogersville%2C%20AL'));
  const rows = L.parseResults({ results: [
    { name: 'Rogersville', admin1: 'Alabama', country: 'United States', latitude: 34.82, longitude: -87.28 },
    { name: 'Nowhere', latitude: 'x', longitude: 0 },
    { latitude: 1, longitude: 2 }
  ] });
  assert.deepStrictEqual(rows, [
    { name: 'Rogersville', label: 'Rogersville, Alabama, United States', lat: 34.82, lon: -87.28 }
  ]);
  assert.deepStrictEqual(L.parseResults(null), []);
  assert.deepStrictEqual(L.parseResults({}), []);
});
