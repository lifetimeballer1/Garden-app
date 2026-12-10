// tests/unit/bed-verdict.test.js
// Node builtin node:test. The verdict engine is pure, so it loads with require
// and takes a fixed `now`.
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../../garden-bed-verdict.js');

const DAY = 864e5;
const NOW = new Date(2026, 9, 20, 9, 0, 0, 0); // Oct 20, 2026, local calendar date
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const ago = n => iso(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - n, 12));
const bed = (id, name) => ({ id, name, kind: 'Raised bed', area: 32 });
const BED = bed('b1', 'Bed 1');

/* A fresh three-day forecast starting today; `rain` is inches per day. */
function forecast(rain, opts) {
  opts = opts || {};
  const time = rain.map((_, i) => ago(-i));
  return { stale: opts.stale === true, payload: { daily: { time, rain } } };
}

const build = o => V.build(Object.assign({ now: NOW, soil: { beds: [BED], tests: [], inputs: [], compostRecords: [], manureRecords: [] }, garden: { rain: [], weather: null } }, o));
const lineOf = (report, key) => report.beds[0].lines.find(x => x.key === key);
const statuses = report => report.beds[0].lines.map(x => x.status);

test('a bed with no records is unknown everywhere, never fine', () => {
  const report = build();
  assert.equal(report.beds.length, 1);
  assert.equal(report.beds[0].name, 'Bed 1');
  assert.deepEqual(report.beds[0].lines.map(x => x.key), ['workable', 'covered', 'fed', 'compost']);
  assert.deepEqual(statuses(report), ['unknown', 'unknown', 'unknown', 'unknown']);
  assert.equal(report.beds[0].worst, 'unknown');
  assert.match(report.beds[0].headline, /Partly not recorded/);
  assert.equal(report.counts.watch, 0);
  assert.equal(report.readOnly, true);
});

test('logged or forecast rain puts "workable" first and never claims dry soil', () => {
  const wet = build({ garden: { rain: [{ date: ago(1), amount: 1.4 }], weather: forecast([0, 0, 0]) } });
  const workable = lineOf(wet, 'workable');
  assert.equal(workable.status, 'watch');
  assert.match(workable.text, /1\.40″ of rain was logged in the last 3 days/);
  assert.match(workable.text, /squeeze test/);
  assert.equal(wet.beds[0].worst, 'watch');
  assert.equal(wet.beds[0].lines[0].key, 'workable', 'the worst signal comes first');

  const ahead = build({ garden: { rain: [], weather: forecast([0.8, 0.4, 0]) } });
  assert.equal(lineOf(ahead, 'workable').status, 'watch');
  assert.match(lineOf(ahead, 'workable').text, /1\.20″ of rain is forecast over the next 3 days/);

  /* Old rain and a dry forecast: the only "ok" the rainfall data can support. */
  const dry = build({ garden: { rain: [{ date: ago(6), amount: 2 }], weather: forecast([0, 0, 0]) } });
  assert.equal(lineOf(dry, 'workable').status, 'ok');
  assert.match(lineOf(dry, 'workable').text, /Squeeze a handful/);
});

test('a stale or missing forecast is unknown, not dry soil', () => {
  for (const weather of [forecast([2, 2, 0], { stale: true }), null]) {
    const report = build({ garden: { rain: [], weather } });
    const workable = lineOf(report, 'workable');
    assert.equal(workable.status, 'unknown');
    assert.match(workable.text, /not dry soil/);
  }
  const stale = build({ garden: { rain: [], weather: forecast([0, 0, 0]), weatherAgeMs: 37 * 60 * 60 * 1000 } });
  assert.equal(lineOf(stale, 'workable').status, 'unknown');
});

test('cover comes only from a recorded mulch input for that bed', () => {
  const mulched = build({ soil: { beds: [BED], tests: [], inputs: [{ bed: 'Bed 1', date: ago(9), material: 'Straw mulch' }], compostRecords: [], manureRecords: [] } });
  assert.equal(lineOf(mulched, 'covered').status, 'ok');
  assert.match(lineOf(mulched, 'covered').text, /Straw mulch/);

  /* A compost topdress is feeding, not cover. */
  const fedOnly = build({ soil: { beds: [BED], tests: [], inputs: [{ bed: 'Bed 1', date: ago(9), material: 'Finished plant compost' }], compostRecords: [], manureRecords: [] } });
  assert.equal(lineOf(fedOnly, 'covered').status, 'unknown');

  /* An old mulch record is no longer this bed's cover. */
  const old = build({ soil: { beds: [BED], tests: [], inputs: [{ bed: 'Bed 1', date: ago(V.COVER_DAYS + 5), material: 'Straw mulch' }], compostRecords: [], manureRecords: [] } });
  assert.equal(lineOf(old, 'covered').status, 'unknown');

  /* A record on another bed says nothing about this one. */
  const other = build({ soil: { beds: [BED], tests: [], inputs: [{ bed: 'Bed 2', date: ago(3), material: 'Straw mulch' }], compostRecords: [], manureRecords: [] } });
  assert.equal(lineOf(other, 'covered').status, 'unknown');
});

test('high phosphorus blocks stacking and recent feeding is named before adding more', () => {
  const high = build({ soil: { beds: [BED], tests: [{ bed: 'Bed 1', date: ago(20), pRating: 'Very high' }], inputs: [], compostRecords: [], manureRecords: [] } });
  const fed = lineOf(high, 'fed');
  assert.equal(fed.status, 'watch');
  assert.match(fed.text, /rates soil phosphorus very high/);
  assert.match(fed.text, /Do not stack manure, compost or phosphorus/);

  const recent = build({ soil: { beds: [BED], tests: [], inputs: [{ bed: 'Bed 1', date: ago(4), material: 'Fish emulsion' }], compostRecords: [], manureRecords: [] } });
  assert.equal(lineOf(recent, 'fed').status, 'watch');
  assert.match(lineOf(recent, 'fed').text, /1 organic input in the last 30 days, latest .*Fish emulsion/);

  /* A current lab result with nothing applied is a baseline, not a warning. */
  const baseline = build({ soil: { beds: [BED], tests: [{ bed: 'Bed 1', date: ago(30), pRating: 'Optimum' }], inputs: [], compostRecords: [], manureRecords: [] } });
  assert.equal(lineOf(baseline, 'fed').status, 'ok');
  assert.match(lineOf(baseline, 'fed').text, /30 days old/);
});

test('finished compost is available; unfinished batches stay out of beds', () => {
  const finished = build({ soil: { beds: [BED], tests: [], inputs: [], compostRecords: [{ id: 'c1', name: 'Backyard pile', status: 'Finished' }], manureRecords: [] } });
  assert.equal(lineOf(finished, 'compost').status, 'ok');
  assert.match(lineOf(finished, 'compost').text, /Backyard pile/);
  assert.match(lineOf(finished, 'compost').text, /Confirm it is dark, crumbly and earthy/);

  const curing = build({ soil: { beds: [BED], tests: [], inputs: [], compostRecords: [{ id: 'c2', name: 'Winter chips', status: 'Curing' }], manureRecords: [] } });
  assert.equal(lineOf(curing, 'compost').status, 'unknown');
  assert.match(lineOf(curing, 'compost').text, /Unfinished compost stays out of beds/);
});

test('a manure record is the only thing that starts a safety countdown', () => {
  const with_ = build({ soil: { beds: [BED], tests: [], inputs: [], compostRecords: [], manureRecords: [{ bed: 'Bed 1', date: ago(10), contact: 'Soil-contact crop' }] } });
  const manure = lineOf(with_, 'manure');
  assert.equal(manure.status, 'watch');
  assert.match(manure.text, /110 days remain/);

  const elapsed = build({ soil: { beds: [BED], tests: [], inputs: [], compostRecords: [], manureRecords: [{ bed: 'Bed 1', date: ago(130), contact: 'Soil-contact crop' }] } });
  assert.equal(lineOf(elapsed, 'manure').status, 'ok');

  /* No manure record: no line at all, rather than an "ok". */
  assert.equal(lineOf(build(), 'manure'), undefined);
});

test('whole-garden records apply to every bed and the worst signal leads', () => {
  const report = V.build({
    now: NOW,
    soil: {
      beds: [BED, bed('b2', 'Bed 2')],
      /* Old enough to be cover, not recent feeding. */
      tests: [{ bed: 'Bed 1', date: ago(100), pRating: 'Optimum' }],
      inputs: [{ bed: 'Whole garden', date: ago(45), material: 'Leaf mulch' }],
      compostRecords: [{ id: 'c1', name: 'Pile', status: 'Finished' }],
      manureRecords: [{ bed: 'Bed 2', date: ago(1), contact: 'Crop does not contact soil' }]
    },
    garden: { rain: [], weather: forecast([0, 0, 0]) }
  });
  assert.equal(report.beds.length, 2);
  for (const verdict of report.beds) {
    assert.equal(verdict.lines.find(x => x.key === 'covered').status, 'ok', verdict.name);
    assert.equal(verdict.lines.find(x => x.key === 'compost').status, 'ok', verdict.name);
  }
  assert.equal(report.beds[0].worst, 'ok');
  assert.equal(report.beds[1].worst, 'watch', 'the manure countdown leads Bed 2');
  assert.match(report.beds[1].headline, /Worth a look/);
  assert.equal(report.counts.watch, 1);
  assert.equal(report.counts.ok, 1);
});

test('the verdict never mutates its inputs and copes with bad data', () => {
  const context = {
    soil: {
      beds: [BED, null, { name: 'no id' }],
      tests: [{ bed: 'Bed 1', date: 'not-a-date', pRating: 'High' }],
      inputs: [{ bed: 'Bed 1', date: null, material: 'Straw' }],
      compostRecords: [{}],
      manureRecords: [{ bed: 'Bed 1', ts: 'x' }]
    },
    garden: { rain: [{ date: 'x', amount: 'y' }, null], weather: { payload: { daily: { time: ['bogus'], rain: [1] } } } }
  };
  const before = JSON.stringify(context);
  const report = V.build(context, { now: NOW });
  assert.equal(JSON.stringify(context), before, 'inputs are not mutated');
  assert.equal(report.beds.length, 1, 'only beds with a stable id are summarised');
  assert.equal(lineOf(report, 'fed').status, 'unknown', 'a lab rating with no usable date is not used');
  assert.equal(V.build().beds.length, 0);
  assert.match(V.build().summary, /No bed profiles are recorded yet/);
});
