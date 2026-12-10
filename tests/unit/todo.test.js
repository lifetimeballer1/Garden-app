// tests/unit/todo.test.js
// Node builtin node:test. The to-do engine is pure, so it loads with require and takes a fixed `now`.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../garden-todo.js');

const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const at = (y, m, d, h = 9) => new Date(y, m - 1, d, h, 0, 0, 0);
const plant = (o) => Object.assign({ depth: 12, interval: 3, sun: 'Full sun', stage: 'Growing', moisture: 55 }, o);
const bed = (id, name) => ({ id, name });
const inBed = (b) => ({ plotBedId: b.id, plotBed: b.name });
const B1 = bed('b1', 'Bed 1'), B2 = bed('b2', 'Bed 2');
const TOMATO = { k: 'tom', n: 'Brandywine Pink Tomato', c: 'Tomato', ind: 7, out: 2, dtm: [78, 90], hw: 6 };
const CUKE = { k: 'cuc', n: 'Marketmore Cucumber', c: 'Cucumber', ind: null, out: 1, dtm: [50, 60], hw: 4 };

/* Forecast rows start on `now`'s calendar date unless `startOffset` moves them. */
function wx(now, opts) {
  opts = opts || {};
  const n = opts.lo ? opts.lo.length : 10, rows = { time: [], lo: [], hi: [] };
  for (let i = 0; i < n; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i + (opts.startOffset || 0), 12);
    rows.time.push(iso(d));
    rows.lo.push(opts.lo ? opts.lo[i] : 50);
    rows.hi.push(opts.hi ? opts.hi[i] : 70);
  }
  return { fresh: opts.fresh !== false, daily: rows };
}
const run = (o) => T.build(Object.assign({ frost: ['04-05', '10-25'], plants: [], beds: [B1, B2], lookup: () => null, baseTasks: [] }, o));
const ids = (tasks) => tasks.map(t => t.id);
const find = (tasks, re) => tasks.filter(t => re.test(t.id));

test('classify follows the Purdue and SDSU extension lists', () => {
  const expected = {
    tender: ['Tomatoes', 'Bell Pepper', 'Jalapeño Pepper', 'Eggplant', 'Cucumber', 'Zucchini', 'Winter Squash', 'Pumpkin',
      'Watermelon', 'Cantaloupe', 'Okra', 'Bush Bean', 'Sweet Corn', 'Potato'],
    semi: ['Beet', 'Carrot', 'Cauliflower', 'Butterhead Lettuce', 'Romaine', 'Swiss Chard', 'Celery', 'Bunching Onion', 'Snap Pea',
      'Radish', 'Spinach', 'Parsley'],
    hardy: ['Broccoli', 'Brussels Sprout', 'Cabbage', 'Kale', 'Kohlrabi', 'Turnip', 'Collards']
  };
  for (const tier of Object.keys(expected)) for (const name of expected[tier]) assert.equal(T.classify(name), tier, name);
  /* In neither source: no tier, so no frost task is invented. */
  for (const name of ['Basil', 'Cilantro', 'Thyme', 'Oregano', 'Bok Choy', 'Arugula', 'Peppermint', 'Mystery plant']) assert.equal(T.classify(name), null, name);
  assert.equal(T.profileFor({ name: 'Strawberries' }, null).perennial, true);
});

test('December starter data: summer crops get one honest status question, not daily care', () => {
  const now = at(2026, 12, 6);
  const plants = [
    plant({ id: 'tomato', name: 'Tomatoes' }), plant({ id: 'pepper', name: 'Peppers' }), plant({ id: 'cucumber', name: 'Cucumbers' }),
    plant({ id: 'watermelon', name: 'Watermelons' }), plant({ id: 'strawberry', name: 'Strawberries' })
  ];
  const base = plants.map(p => ({ id: 'check-' + p.id, n: 'Check soil for ' + p.name, note: 'No watering has been logged.', tag: 'CHECK', kind: 'no-history' }))
    .concat([{ id: 'soil', n: 'x', note: 'x', tag: 'CHECK' }, { id: 'pests', n: 'x', note: 'x', tag: 'PEST' }, { id: 'harvest', n: 'x', note: 'x', tag: 'HARVEST' },
      { id: 'compost-start', n: 'Log your compost pile', note: 'Track turns.', tag: 'COMPOST' }, { id: 'winter-plan', n: 'Winter plan', note: 'Plan.', tag: 'PLAN' }]);
  const tasks = run({ now, plants, baseTasks: base, weather: wx(now, { lo: [18, 18, 18, 18, 18] }) });
  assert.deepEqual(ids(tasks), ['status-check', 'compost-start', 'winter-plan']);
  const status = tasks[0];
  assert.match(status.note, /Tomatoes, Peppers and 2 more are marked Growing, but the average first frost here was Oct 25\./);
  assert.equal(status.plantIds.length, 4); /* strawberries are perennial and dormant, so they are not asked about */
  assert.ok(!status.plantIds.includes('strawberry'));
  assert.ok(tasks.every(t => Number.isFinite(t.rank)));
});

test('July starter data with no watering history: one grouped soil check, pest scouting, no Water task', () => {
  const now = at(2026, 7, 14);
  const plants = [plant({ id: 'tomato', name: 'Tomatoes' }), plant({ id: 'pepper', name: 'Peppers' }), plant({ id: 'strawberry', name: 'Strawberries' })];
  const base = plants.map(p => ({ id: 'check-' + p.id, n: 'Check soil for ' + p.name, note: 'No watering has been logged.', tag: 'CHECK', kind: 'no-history' }));
  const tasks = run({ now, plants, baseTasks: base });
  assert.deepEqual(ids(tasks), ['check-soil-none', 'pests']);
  assert.equal(tasks[0].n, 'Check soil for 3 crops');
  assert.match(tasks[0].note, /^No watering is logged for Tomatoes, Peppers and Strawberries, so their watering interval cannot be estimated\./);
  assert.ok(!tasks.some(t => t.tag === 'WATER'));
});

test('cold risk table: tier, forecast low and time of day decide the task', () => {
  const cases = [
    // [label, now, plantName, lows (row 0 = today), expected cold task id or null]
    ['tender at 33°F tomorrow', at(2026, 10, 20), 'Tomatoes', [50, 33, 50, 50], 'cold-2026-10-21'],
    ['tender at 37°F is above the frost range', at(2026, 10, 20), 'Tomatoes', [50, 37, 38, 39], null],
    ['tender frost on day 4 is not yet a task', at(2026, 10, 20), 'Tomatoes', [50, 50, 50, 50, 30], null],
    ['semi-hardy lettuce at 27°F', at(2026, 11, 20), 'Lettuce', [50, 27, 50], 'cold-2026-11-21'],
    ['semi-hardy lettuce at 29°F is fine', at(2026, 11, 20), 'Lettuce', [50, 29, 50], null],
    ['hardy kale at 25°F is fine', at(2026, 12, 6), 'Kale', [40, 25, 40], null],
    ['hardy kale at 22°F', at(2026, 12, 6), 'Kale', [40, 22, 40], 'cold-2026-12-07'],
    ['crop with no tier gets no frost task', at(2026, 12, 6), 'Basil', [40, 10, 40], null],
    ['today\'s low after 6 am has already happened', at(2026, 11, 20, 9), 'Lettuce', [20, 50, 50], null],
    ['today\'s low before 6 am is still ahead', at(2026, 11, 20, 3), 'Lettuce', [20, 50, 50], 'cold-2026-11-20']
  ];
  for (const [label, now, name, lows, want] of cases) {
    const tasks = run({ now, plants: [plant({ id: 'p', name })], weather: wx(now, { lo: lows }) });
    const cold = find(tasks, /^cold-/);
    if (want === null) assert.equal(cold.length, 0, label);
    else {
      assert.equal(cold.length, 1, label);
      assert.equal(cold[0].id, want, label);
      assert.equal(cold[0].rank, T.RANK.cold, label);
      assert.equal(tasks[0].id, want, label + ': cold risk comes first');
    }
  }
});

test('a stale forecast makes no cold or heat claim, and past forecast rows are dropped', () => {
  const now = at(2026, 10, 20);
  const plants = [plant({ id: 'p', name: 'Tomatoes' })];
  const stale = run({ now, plants, weather: wx(now, { lo: [50, 25, 50], hi: [95, 95, 95], fresh: false }) });
  assert.equal(find(stale, /^cold-|^heat$/).length, 0);
  /* Saved 30 hours ago: row 0 is yesterday, with a 27°F low that is already over. */
  const old = wx(now, { lo: [27, 50, 50, 50], startOffset: -1 });
  assert.equal(old.daily.time[0], '2026-10-19');
  assert.equal(find(run({ now, plants, weather: old }), /^cold-/).length, 0);
  assert.equal(find(run({ now, plants }), /^cold-/).length, 0, 'no weather at all');
});

test('heat appears only on a hot day with something growing', () => {
  const now = at(2026, 7, 14);
  const plants = [plant({ id: 'p', name: 'Tomatoes', ...inBed(B1) })];
  const hot = run({ now, plants, weather: wx(now, { hi: [94, 90, 90] , lo: [70, 70, 70] }) });
  const heat = hot.find(t => t.id === 'heat');
  assert.ok(heat);
  assert.equal(heat.n, 'Hot day: 94°F expected');
  assert.equal(heat.where, 'Bed 1');
  assert.equal(find(run({ now, plants, weather: wx(now, { hi: [89, 95, 95], lo: [70, 70, 70] }) }), /^heat$/).length, 0);
  assert.equal(find(run({ now, plants: [], weather: wx(now, { hi: [99], lo: [70] }) }), /^heat$/).length, 0);
});

test('planned crops: start indoors, set out, hold for frost, then ask if planted', () => {
  const planned = plant({ id: 'pt', name: 'Brandywine Pink Tomato', stage: 'Planned', plantedDate: '2027-04-19', harvestDate: '2027-07-06', ...inBed(B2) });
  const lookup = () => TOMATO;
  /* Last frost Apr 5: set out Apr 19, seeds go in 9 weeks earlier, on Feb 15. */
  const tooEarly = run({ now: at(2027, 1, 10), plants: [planned], lookup });
  assert.equal(tooEarly.length, 0);
  const indoors = run({ now: at(2027, 2, 17), plants: [planned], lookup });
  assert.deepEqual(ids(indoors), ['sow-indoors-bb2']);
  assert.equal(indoors[0].where, 'Bed 2');
  assert.match(indoors[0].n, /^Start Brandywine Pink Tomato indoors$/);
  const out = run({ now: at(2027, 4, 15), plants: [planned], lookup, weather: wx(at(2027, 4, 15), { lo: [50, 50, 50] }) });
  assert.deepEqual(ids(out), ['sow-out-bb2']);
  assert.match(out[0].n, /^Set out Brandywine Pink Tomato$/);
  assert.deepEqual(out[0].go, { edit: 'pt', label: 'Mark planted' });
  const hold = run({ now: at(2027, 4, 15), plants: [planned], lookup, weather: wx(at(2027, 4, 15), { lo: [50, 33, 50] }) });
  assert.deepEqual(ids(hold), ['sow-hold-bb2']);
  assert.match(hold[0].note, /^A forecast low of 33°F on Fri is in frost range for frost-tender crops\./);
  const planted = run({ now: at(2027, 5, 20), plants: [planned], lookup });
  assert.deepEqual(ids(planted), ['plant-yet-bb2']);
  assert.equal(planted[0].n, 'Is Brandywine Pink Tomato planted yet?');
  assert.ok(planted[0].go.edit === 'pt', 'the stage is changed by the gardener, never by the engine');
});

test('planned crop with no saved date rolls to next spring after the current one has passed', () => {
  const planned = plant({ id: 'pt', name: 'Tomato', stage: 'Planned' });
  const lookup = () => TOMATO;
  assert.equal(run({ now: at(2026, 12, 20), plants: [planned], lookup }).length, 0);
  const feb14 = run({ now: at(2027, 2, 14), plants: [planned], lookup });
  assert.deepEqual(ids(feb14), ['sow-indoors-none']);
  assert.equal(run({ now: at(2027, 1, 1), plants: [planned], lookup }).length, 0, 'Jan 1 rollover');
});

test('harvest: ready, coming soon and past window, grouped by bed', () => {
  const mk = (id, b, extra) => plant(Object.assign({ id, name: 'Marketmore Cucumber', plantedDate: '2026-06-01', harvestDate: '2026-07-21', ...inBed(b) }, extra));
  const plants = [mk('c1', B1), mk('c2', B1), mk('c3', B2, { name: 'Zucchini' })];
  const now = at(2026, 7, 25);
  const tasks = run({ now, plants, lookup: () => CUKE });
  const harvest = find(tasks, /^harvest-/);
  assert.deepEqual(harvest.map(t => t.id).sort(), ['harvest-bb1', 'harvest-bb2']);
  const one = harvest.find(t => t.id === 'harvest-bb1');
  assert.equal(one.n, 'Harvest Marketmore Cucumber ×2');
  assert.equal(one.where, 'Bed 1');
  assert.match(one.note, /^Ready by their dates: Marketmore Cucumber since Jul 21\./);
  const soon = run({ now: at(2026, 7, 16), plants: [mk('c1', B1)], lookup: () => CUKE });
  assert.deepEqual(ids(find(soon, /^harvest-/)), ['harvest-soon-bb1']);
  /* Planting Jun 1 + 60 days + 4 weeks ends Aug 28. After that the crop is asked about, not harvested. */
  const past = run({ now: at(2026, 9, 5), plants: [mk('c1', B1)], lookup: () => CUKE });
  assert.deepEqual(ids(past), ['status-check']);
  assert.match(past[0].note, /usual harvest window ended Aug 28/);
});

test('no harvest estimate without a date on the record', () => {
  const now = at(2026, 7, 25);
  const tasks = run({ now, plants: [plant({ id: 'c1', name: 'Marketmore Cucumber' })], lookup: () => CUKE });
  assert.equal(find(tasks, /^harvest/).length, 0);
});

test('a Growing crop dated in the future is asked about, not given care', () => {
  const now = at(2026, 12, 6);
  const tasks = run({ now, plants: [plant({ id: 'k', name: 'Kale', plantedDate: '2027-01-20' })], baseTasks: [{ id: 'check-k', n: 'Check Kale', note: 'x', tag: 'CHECK' }] });
  assert.deepEqual(ids(tasks), ['status-check']);
  assert.equal(tasks[0].n, 'Is Kale still growing?');
  assert.match(tasks[0].note, /^Kale: planting date is Jan 20, but it is marked Growing\./);
});

test('finished crops and planned crops get no care tasks', () => {
  const now = at(2026, 7, 14);
  const plants = [plant({ id: 'a', name: 'Tomatoes', stage: 'Finished' }), plant({ id: 'b', name: 'Peppers', stage: 'Planned' })];
  const base = [{ id: 'check-a', n: 'x', note: 'x', tag: 'CHECK' }, { id: 'water-a', n: 'x', note: 'x', tag: 'WATER' }];
  assert.deepEqual(ids(run({ now, plants, baseTasks: base })), []);
});

test('watering tasks keep their id alone in a bed and group when two crops share one', () => {
  const now = at(2026, 7, 14);
  const water = (p) => ({ id: 'water-' + p, n: 'Water ' + p, note: 'Last watering was logged 3 days ago. Check soil.', tag: 'WATER' });
  const check = (p) => ({ id: 'check-' + p, n: 'Check ' + p, note: 'Moisture and weather suggest a closer look today.', tag: 'CHECK' });
  const plants = [plant({ id: 't1', name: 'Tomato A', ...inBed(B1) }), plant({ id: 't2', name: 'Tomato B', ...inBed(B1) }), plant({ id: 'c1', name: 'Cucumber', ...inBed(B2) }), plant({ id: 'p1', name: 'Pepper', ...inBed(B2) })];
  const tasks = run({ now, plants, baseTasks: [water('t1'), water('t2'), water('c1'), check('p1')] });
  assert.deepEqual(ids(tasks), ['water-bed-bb1', 'water-c1', 'check-p1', 'pests'].sort((a, b) => ids(tasks).indexOf(a) - ids(tasks).indexOf(b)));
  const g = tasks.find(t => t.id === 'water-bed-bb1');
  assert.equal(g.n, 'Water Tomato A and Tomato B');
  assert.equal(g.where, 'Bed 1');
  assert.equal(g.lines.length, 2);
  assert.equal(tasks.find(t => t.id === 'water-c1').where, 'Bed 2');
  assert.ok(tasks.indexOf(g) < tasks.findIndex(t => t.id === 'check-p1'), 'water outranks a check');
});

test('compost and plan tasks from other modules pass through with a rank', () => {
  const now = at(2026, 12, 6);
  const base = [{ id: 'compost-water', n: 'Water compost', note: 'Dry.', tag: 'COMPOST' }, { id: 'compost-start', n: 'Log pile', note: 'Track.', tag: 'COMPOST' },
    { id: 'winter-plan', n: 'Plan', note: 'Plan.', tag: 'PLAN' }, { id: 'custom', n: 'Other', note: 'Other.', tag: 'NOTE' }];
  const tasks = run({ now, baseTasks: base });
  assert.deepEqual(ids(tasks), ['compost-water', 'custom', 'compost-start', 'winter-plan']);
  assert.ok(tasks.every(t => t.rank >= T.RANK.compost));
  assert.deepEqual(tasks[0].go, { tab: 'soil', label: 'Open soil plan' });
});

test('another USDA zone moves the season window', () => {
  const now = at(2026, 12, 6);
  const plants = [plant({ id: 't', name: 'Tomatoes' })];
  assert.deepEqual(ids(run({ now, plants, frost: ['04-05', '10-25'] })), ['status-check']);
  /* Zone 9a: first frost Dec 5, so tomatoes are still in season on Dec 6. */
  const south = run({ now, plants, frost: ['02-25', '12-05'] });
  assert.ok(!ids(south).includes('status-check'));
  assert.ok(ids(south).includes('pests') === false, 'December has no pest-scouting task');
});

test('daylight-saving change days keep the same night and date labels', () => {
  const lows = [50, 26, 50]; // below the 28°F semi-hardy line for lettuce
  for (const now of [at(2026, 3, 8, 8), at(2026, 11, 1, 8), at(2026, 3, 7, 22), at(2026, 11, 1, 23)]) {
    const tasks = run({ now, frost: ['04-05', '10-25'], plants: [plant({ id: 'k', name: 'Lettuce' })], weather: wx(now, { lo: lows }) });
    const cold = find(tasks, /^cold-/);
    assert.equal(cold.length, 1, now.toString());
    assert.match(cold[0].n, /from freeze tonight$/, now.toString());
  }
});

test('thirty-plus crops across beds: unique ids, sorted by rank, nothing mutated', () => {
  const now = at(2026, 7, 14);
  const names = ['Tomato', 'Pepper', 'Cucumber', 'Zucchini', 'Kale', 'Lettuce', 'Carrot', 'Bean', 'Okra', 'Radish', 'Beet', 'Spinach', 'Broccoli', 'Cabbage', 'Squash', 'Corn', 'Eggplant', 'Onion', 'Garlic', 'Pea', 'Basil', 'Thyme', 'Cantaloupe', 'Watermelon', 'Pumpkin', 'Turnip', 'Celery', 'Parsley', 'Chard', 'Cauliflower', 'Kohlrabi', 'Strawberry'];
  const plants = names.map((n, i) => plant({ id: 'p' + i, name: n, plantedDate: '2026-06-01', harvestDate: iso(new Date(2026, 6, 1 + (i % 20))), ...inBed(i % 2 ? B1 : B2) }));
  const base = plants.map(p => ({ id: 'check-' + p.id, n: 'Check soil for ' + p.name, note: 'No watering has been logged.', tag: 'CHECK', kind: 'no-history' }));
  const before = JSON.stringify({ plants, base });
  const tasks = run({ now, plants, baseTasks: base, lookup: () => CUKE, weather: wx(now, { hi: [95], lo: [70] }) });
  assert.equal(JSON.stringify({ plants, base }), before, 'inputs are not mutated');
  assert.equal(new Set(ids(tasks)).size, tasks.length, 'ids are unique');
  for (let i = 1; i < tasks.length; i++) assert.ok(tasks[i - 1].rank <= tasks[i].rank);
  assert.ok(tasks.length < 15, 'grouping keeps the list readable, got ' + tasks.length);
  assert.ok(tasks.every(t => typeof t.n === 'string' && typeof t.note === 'string' && t.note.length > 10));
});

test('bad or missing inputs never throw', () => {
  assert.deepEqual(T.build(), []);
  assert.deepEqual(T.build({ plants: [null, { id: 'x' }, { name: 'no id' }], weather: { fresh: true, daily: { time: ['bad', null], lo: [null, 'x'] } }, now: at(2026, 7, 1) }).map(t => t.id), ['pests']);
});

test('an Advisor insight becomes the evidence of the task it belongs to, never a second list', () => {
  const now = at(2026, 12, 6);
  const base = [{ id: 'check-k', n: 'Check soil for Kale', note: 'No watering has been logged.', tag: 'CHECK' }];
  const insights = [{
    id: 'crop-moisture-low', title: '1 active crop recorded below 40% moisture', recommendation: 'Check the root zone.',
    reasoning: 'Active crops are below 40% moisture.', evidence: [{ label: 'Saved moisture for Kale', field: 'moisture', value: 25, recordId: 'k' }]
  }];
  const tasks = run({ now, plants: [plant({ id: 'k', name: 'Kale' })], baseTasks: base, insights });
  const check = tasks.find(t => t.id === 'check-k');
  assert.ok(check, 'the task keeps its own row');
  assert.ok(check.evidence.some(e => e.label === 'Why' && /below 40% moisture/.test(e.value)), 'the reason is kept');
  assert.ok(check.evidence.some(e => e.label === 'Saved moisture for Kale' && e.value === '25'), 'the saved record is cited');
  assert.ok(!ids(tasks).some(id => id.indexOf('advice-') === 0), 'an attached insight is not repeated as a task');
});

test('an insight that fits no task stays as one review task', () => {
  const tasks = run({
    now: at(2026, 12, 6),
    insights: [{
      id: 'soil-phosphorus-high', title: 'A saved lab result rated phosphorus high',
      recommendation: 'Avoid adding phosphorus-rich inputs automatically.', reasoning: 'A saved record reports it.',
      evidence: [{ label: 'Saved laboratory phosphorus rating', value: 'High' }]
    }]
  });
  assert.deepEqual(ids(tasks), ['advice-soil-phosphorus-high']);
  assert.equal(tasks[0].tag, 'REVIEW');
  assert.equal(tasks[0].rank, T.RANK.status);
  assert.ok(tasks[0].evidence.some(e => e.label === 'Saved laboratory phosphorus rating' && e.value === 'High'));
  /* A storage or weather gap belongs to the Advisor card, not to the work list. */
  assert.deepEqual(ids(run({ now: at(2026, 12, 6), insights: [{ id: 'weather-refresh', title: 'Weather data is stale', reasoning: 'Old.', evidence: [] }] })), []);
});

test('a job already logged today is not asked for again', () => {
  const now = at(2026, 7, 14);
  const p = plant({ id: 'c', name: 'Marketmore Cucumber', plantedDate: '2026-06-01', harvestDate: '2026-07-12', ...inBed(B1) });
  const base = [
    { id: 'water-c', n: 'Water Marketmore Cucumber', note: 'Last watering was logged 3 days ago.', tag: 'WATER' },
    { id: 'check-c', n: 'Check Marketmore Cucumber', note: 'Moisture suggests a closer look.', tag: 'CHECK' }
  ];
  const at8 = d => new Date(2026, 6, d, 8).getTime();
  const watered = run({ now, plants: [p], baseTasks: base, water: [{ id: 'c', ts: at8(14) }], lookup: () => CUKE });
  assert.ok(!ids(watered).includes('water-c'), 'watering logged today quiets the water task');
  assert.ok(ids(watered).includes('check-c'), 'it says nothing about a soil check');
  const tapped = run({ now, plants: [p], baseTasks: base, soilChecks: [{ plantId: 'c', ts: at8(14), level: 'good' }], lookup: () => CUKE });
  assert.ok(!ids(tapped).includes('check-c'), 'a soil check logged today quiets the check task');
  assert.ok(ids(run({ now, plants: [p], baseTasks: base, water: [{ id: 'c', ts: at8(13) }], lookup: () => CUKE })).includes('water-c'), 'yesterday does not count as today');
  const harvestTask = run({ now, plants: [p], lookup: () => CUKE });
  assert.ok(ids(harvestTask).some(id => id.indexOf('harvest-') === 0), 'the harvest is ready');
  const logged = run({ now, plants: [p], lookup: () => CUKE, harvest: [{ crop: 'Marketmore Cucumber', date: '2026-07-12' }] });
  assert.ok(!ids(logged).some(id => id.indexOf('harvest-') === 0), 'a harvest logged two days ago quiets the task');
  const older = run({ now, plants: [p], lookup: () => CUKE, harvest: [{ crop: 'Cucumber', date: '2026-06-20' }] });
  assert.ok(ids(older).some(id => id.indexOf('harvest-') === 0), 'an older harvest does not');
});
