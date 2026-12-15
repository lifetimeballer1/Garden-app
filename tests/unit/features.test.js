// tests/unit/features.test.js
// Optional-feature switches: defaults, persistence shape, and the engines
// that must go quiet when compost is off — without touching saved records.
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../../garden-features.js');
const V = require('../../garden-bed-verdict.js');
const T = require('../../garden-todo.js');

test('every feature defaults on for existing gardens and old backups', () => {
  for (const input of [undefined, null, {}, { settings: {} }, { features: {} }, { features: { compost: 'yes' } }]) {
    assert.deepEqual(F.normalize(input), { compost: true, seedKit: true, journal: true, seasonMemory: true });
  }
  assert.equal(F.isOn({}, 'compost'), true);
  assert.equal(F.isOn(null, 'seedKit'), true);
});

test('an explicit off is honoured from settings or a features object', () => {
  assert.equal(F.isOn({ features: { compost: false } }, 'compost'), false);
  assert.equal(F.isOn({ compost: false }, 'compost'), false);
  assert.equal(F.isOn({ features: { compost: false } }, 'seedKit'), true, 'other features stay on');
  assert.deepEqual(F.normalize({ features: { compost: false, journal: false, bogus: false } }),
    { compost: false, seedKit: true, journal: false, seasonMemory: true }, 'unknown keys are dropped');
});

test('withFeature changes one flag, mutates nothing, and round-trips', () => {
  const settings = { city: 'Somewhere', features: { compost: true, seedKit: true, journal: true, seasonMemory: true }, piles: [{ id: 'p1' }] };
  const off = F.withFeature(settings, 'compost', false);
  assert.deepEqual(off, { compost: false, seedKit: true, journal: true, seasonMemory: true });
  assert.equal(settings.features.compost, true, 'input is not mutated');
  assert.deepEqual(settings.piles, [{ id: 'p1' }], 'saved records are untouched');
  assert.deepEqual(F.withFeature({ features: off }, 'compost', true),
    { compost: true, seedKit: true, journal: true, seasonMemory: true }, 'turning it back on restores the default shape');
  assert.deepEqual(F.withFeature(settings, 'not-a-feature', false), F.normalize(settings));
  assert.equal(F.isOn(settings, 'not-a-feature'), true, 'a typo never hides part of the app');
});

test('bed verdicts drop the compost line when compost is off', () => {
  const context = {
    now: new Date(2026, 9, 20, 9),
    soil: {
      beds: [{ id: 'b1', name: 'Bed 1' }], tests: [], inputs: [],
      compostRecords: [{ name: 'Pile A', status: 'Active decomposition' }], manureRecords: []
    },
    garden: { rain: [], weather: null }
  };
  const on = V.build(context);
  assert.ok(on.beds[0].lines.some(x => x.key === 'compost'));
  const off = V.build(context, { features: { compost: false } });
  assert.deepEqual(off.beds[0].lines.map(x => x.key), ['workable', 'covered', 'fed']);
  const offViaSettings = V.build(Object.assign({}, context, {
    garden: { rain: [], weather: null, settings: { features: { compost: false } } }
  }));
  assert.ok(!offViaSettings.beds[0].lines.some(x => x.key === 'compost'));
  assert.equal(context.soil.compostRecords.length, 1, 'records are preserved');
});

test('today tasks drop compost jobs and compost advice when compost is off', () => {
  const base = {
    now: new Date(2026, 11, 6, 9), frost: ['04-05', '10-25'], plants: [], beds: [], lookup: () => null,
    baseTasks: [
      { id: 'compost-water', n: 'Water compost', note: 'Dry.', tag: 'COMPOST' },
      { id: 'compost-start', n: 'Log pile', note: 'Track.', tag: 'COMPOST' },
      { id: 'winter-plan', n: 'Plan', note: 'Plan.', tag: 'PLAN' }
    ],
    insights: [
      { id: 'compost-finished-review', title: 'Compost check', recommendation: 'Check it.', evidence: [] },
      { id: 'wood-pile-dry-p1', title: 'Pile dry', recommendation: 'Water it.', evidence: [] },
      { id: 'manure-record-review', title: 'Manure review', recommendation: 'Review it.', evidence: [] }
    ]
  };
  const on = T.build(base).map(t => t.id);
  assert.ok(on.includes('compost-water') && on.includes('compost-start'));
  const off = T.build(Object.assign({}, base, { features: { compost: false } }));
  const offIds = off.map(t => t.id);
  assert.ok(!offIds.includes('compost-water') && !offIds.includes('compost-start'));
  assert.ok(offIds.includes('winter-plan'), 'non-compost planning stays');
  assert.ok(!off.some(t => /compost|pile/i.test(t.n)), 'no compost advice task remains');
  assert.ok(off.some(t => /manure/i.test(t.n)), 'manure safety advice is not compost and stays');
});

test('presets set every switch in one tap and report honestly', () => {
  assert.deepEqual(F.applyPreset({}, 'basics'), { compost: false, seedKit: true, journal: false, seasonMemory: false },
    'basics keeps the seed kit and hides compost, the journal and season memory');
  assert.deepEqual(F.applyPreset({ features: { compost: false } }, 'everything'),
    { compost: true, seedKit: true, journal: true, seasonMemory: true });
  assert.equal(F.presetOf({}), 'everything', 'the long-standing default reads as Everything');
  assert.equal(F.presetOf({ features: F.applyPreset({}, 'basics') }), 'basics');
  assert.equal(F.presetOf({ features: { compost: false, seedKit: true, journal: true, seasonMemory: true } }), 'custom',
    'flipping one switch after a preset reads as custom, not as the preset');
  assert.deepEqual(F.applyPreset({ features: { compost: false } }, 'not-a-preset'),
    { compost: false, seedKit: true, journal: true, seasonMemory: true }, 'an unknown preset changes nothing');
  const settings = { features: { compost: true, seedKit: true, journal: true, seasonMemory: true }, piles: [{ id: 'p1' }] };
  F.applyPreset(settings, 'basics');
  assert.equal(settings.features.compost, true, 'input is not mutated');
  assert.deepEqual(settings.piles, [{ id: 'p1' }], 'saved records are untouched');
});
