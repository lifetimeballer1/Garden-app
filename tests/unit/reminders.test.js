// tests/unit/reminders.test.js
// In-app reminders: opt-out switches default on (existing gardens keep
// their reminders), and the frost-watch decision never presents a past
// night or a stale forecast as tonight's weather.
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../../garden-reminders.js');
const T = require('../../garden-todo.js');

test('every reminder defaults on for existing gardens and old backups', () => {
  for (const input of [undefined, null, {}, { settings: {} }, { reminders: {} },
    { reminders: { frost: 'yes' } }, { frost: 0 }]) {
    assert.deepEqual(R.normalize(input), { frost: true, watering: true, backup: true });
  }
  assert.equal(R.isOn({}, 'frost'), true);
  assert.equal(R.isOn(null, 'backup'), true);
});

test('an explicit off is honoured and changes nothing else', () => {
  assert.equal(R.isOn({ reminders: { watering: false } }, 'watering'), false);
  assert.equal(R.isOn({ watering: false }, 'watering'), false);
  assert.equal(R.isOn({ reminders: { watering: false } }, 'frost'), true, 'other reminders stay on');
  const settings = { reminders: { frost: true, watering: true, backup: true }, piles: [{ id: 'p1' }] };
  const off = R.withReminder(settings, 'backup', false);
  assert.deepEqual(off, { frost: true, watering: true, backup: false });
  assert.equal(settings.reminders.backup, true, 'input is not mutated');
  assert.deepEqual(settings.piles, [{ id: 'p1' }], 'saved records are untouched');
  assert.deepEqual(R.withReminder(settings, 'not-a-reminder', false), R.normalize(settings));
  assert.equal(R.isOn(settings, 'not-a-reminder'), true, 'a typo never hides a warning');
});

/* Dec 15 2026, 9am local: tonight's low is the Dec 16 daily row. */
const NOW = new Date(2026, 11, 15, 9, 0, 0);
const daily = (rows) => ({
  time: rows.map(r => r[0]),
  lo: rows.map(r => r[1])
});
const fresh = { lastWeather: NOW.getTime() - 60 * 60 * 1000, now: NOW };

test('frost watch: a cold night in the next three evenings warns, with its date', () => {
  const watch = R.frostWatch({ ...fresh, daily: daily([['2026-12-15', 44], ['2026-12-16', 31], ['2026-12-17', 35], ['2026-12-18', 40]]) });
  assert.equal(watch.kind, 'frost');
  assert.deepEqual(watch.first, { iso: '2026-12-16', low: 31, diff: 1 });
  assert.equal(watch.count, 2);
  assert.equal(R.frostWatch({ ...fresh, daily: daily([['2026-12-16', 37]]) }), null, '37°F is above the frost line');
  assert.equal(R.frostWatch({ ...fresh, daily: daily([['2026-12-19', 20]]) }), null,
    'a cold night four evenings out is not yet a reminder');
});

test('frost watch: past nights and a low that already happened stay quiet', () => {
  assert.equal(R.frostWatch({ ...fresh, daily: daily([['2026-12-03', 31]]) }), null,
    'a night twelve days ago is not upcoming');
  assert.equal(R.frostWatch({ ...fresh, daily: daily([['2026-12-15', 31]]) }), null,
    'at 9am today\'s daily low has already happened');
  const early = new Date(2026, 11, 15, 4, 0, 0);
  const watch = R.frostWatch({ daily: daily([['2026-12-15', 31]]), lastWeather: early.getTime(), now: early });
  assert.equal(watch.kind, 'frost', 'in the small hours today\'s low is still ahead');
  assert.equal(watch.first.iso, '2026-12-15');
  assert.equal(R.frostWatch({ ...fresh, daily: daily([['2026-02-31', 20], ['not-a-date', 20], ['2026-12-16', null]]) }), null,
    'impossible dates and missing lows are unknown, never a warning');
});

test('frost watch: dismissing quiets that night, not the next cold one', () => {
  const rows = daily([['2026-12-16', 31], ['2026-12-17', 30]]);
  assert.equal(R.frostWatch({ ...fresh, daily: rows, dismissedFor: '2026-12-16' }), null);
  const nextDay = new Date(2026, 11, 16, 9, 0, 0);
  const watch = R.frostWatch({ daily: rows, lastWeather: nextDay.getTime(), now: nextDay, dismissedFor: '2026-12-16' });
  assert.equal(watch.kind, 'frost', 'the Dec 17 night was never dismissed');
  assert.equal(watch.first.iso, '2026-12-17');
});

test('frost watch: a stale forecast says unknown, snoozes, and never claims a low', () => {
  const rows = daily([['2026-12-16', 31]]);
  const staleAt = NOW.getTime() - 37 * 60 * 60 * 1000;
  const watch = R.frostWatch({ daily: rows, lastWeather: staleAt, now: NOW });
  assert.deepEqual(watch, { kind: 'stale', count: 1 }, 'no first/low is presented from stale data');
  assert.equal(R.frostWatch({ daily: rows, lastWeather: 0, now: NOW }).kind, 'stale', 'no timestamp is stale');
  assert.equal(R.frostWatch({ daily: rows, lastWeather: NOW.getTime() + 60 * 60 * 1000, now: NOW }).kind, 'stale',
    'a future timestamp cannot vouch for tonight');
  assert.equal(R.frostWatch({ daily: daily([['2026-12-16', 44]]), lastWeather: staleAt, now: NOW }), null,
    'a stale warm forecast raises no frost banner');
  assert.equal(R.frostWatch({ daily: daily([['2026-12-10', 20]]), lastWeather: staleAt, now: NOW }), null,
    'a stale forecast whose cold nights have passed stays quiet');
  assert.equal(R.frostWatch({ daily: rows, lastWeather: staleAt, now: NOW, staleDismissedAt: NOW.getTime() - 864e5 }), null,
    'dismissed yesterday: quiet for the week');
  assert.equal(R.frostWatch({ daily: rows, lastWeather: staleAt, now: NOW, staleDismissedAt: NOW.getTime() - 8 * 864e5 }).kind,
    'stale', 'after seven days it may ask again');
});

/* The to-do engine must respect the same switches: watering off drops
 * water/check/heat jobs, seed kit off drops sowing jobs — records and
 * other work stay. */
const todoBase = {
  now: new Date(2026, 6, 14, 9), frost: ['04-05', '10-25'], beds: [],
  plants: [
    { id: 't1', name: 'Tomatoes', stage: 'Growing', plantedDate: '2026-05-01' },
    { id: 'k1', name: 'Kale', stage: 'Planned' }
  ],
  lookup: (p) => p.id === 'k1' ? { c: 'Kale', n: 'Kale', out: -2, ind: null, dtm: [50, 60] } : null,
  baseTasks: [
    { id: 'water-t1', n: 'Water Tomatoes', note: 'Dry.', tag: 'WATER' },
    { id: 'check-t1', n: 'Check Tomatoes', note: 'Look.', tag: 'CHECK' }
  ],
  weather: { fresh: true, daily: { time: ['2026-07-14'], lo: [68], hi: [95] } },
  insights: [
    { id: 'crop-moisture-low', title: 'Dry crop', recommendation: 'Water.', evidence: [] },
    { id: 'sowing-window-open', title: 'Sowing window', recommendation: 'Sow.', evidence: [] }
  ]
};

test('today tasks: watering reminders off drops water, check and heat jobs only', () => {
  const on = T.build(todoBase).map(t => t.id);
  assert.ok(on.includes('water-t1') && on.includes('heat'), 'default keeps watering jobs');
  const off = T.build({ ...todoBase, reminders: { watering: false } });
  const offIds = off.map(t => t.id);
  assert.ok(!offIds.includes('water-t1') && !offIds.includes('check-t1') && !offIds.includes('heat'));
  assert.ok(!off.some(t => /dry crop/i.test(t.n)), 'moisture advice does not return as a review task');
  assert.ok(offIds.includes('pests'), 'non-watering work stays');
});

test('today tasks: seed kit off drops sowing jobs and sowing advice only', () => {
  const on = T.build({ ...todoBase, now: new Date(2026, 3, 1, 9), weather: { fresh: true, daily: { time: ['2026-04-01'], lo: [50], hi: [70] } } });
  assert.ok(on.some(t => /^sow-|^plant-yet-/.test(t.id)), 'default keeps sowing jobs for planned crops');
  const off = T.build({
    ...todoBase, now: new Date(2026, 3, 1, 9),
    weather: { fresh: true, daily: { time: ['2026-04-01'], lo: [50], hi: [70] } },
    features: { seedKit: false }
  });
  assert.ok(!off.some(t => /^sow-|^plant-yet-/.test(t.id)), 'no sowing job while the seed kit is off');
  assert.ok(!off.some(t => /sowing window/i.test(t.n)), 'sowing advice does not return as a review task');
  assert.ok(off.some(t => t.id === 'status-check'), 'non-sowing work stays');
});

test('today tasks: frost reminders off drops the cold-protection job only', () => {
  const cold = {
    now: new Date(2026, 9, 20, 9), frost: ['04-05', '10-25'], beds: [],
    plants: [{ id: 't1', name: 'Tomatoes', stage: 'Growing', plantedDate: '2026-05-01' }],
    lookup: () => null, baseTasks: [],
    weather: { fresh: true, daily: { time: ['2026-10-21'], lo: [30], hi: [55] } }
  };
  assert.ok(T.build(cold).some(t => /^cold-/.test(t.id)), 'default keeps the frost job');
  const off = T.build({ ...cold, reminders: { frost: false } });
  assert.ok(!off.some(t => /^cold-/.test(t.id)), 'no frost job while frost reminders are off');
});
