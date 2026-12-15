// tests/unit/watering.test.js
// Node builtin node:test; loads garden-watering.js via vm (Phase 1 loader pattern, no deps).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const MODULE = path.join(__dirname, '..', '..', 'garden-watering.js');
function loadSandbox() {
  const sandbox = { console, module: { exports: {} } };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(MODULE, 'utf8'), sandbox);
  return sandbox;
}
function load() { return loadSandbox().module.exports; }

const NOW = Date.now();
// Live plant shape: moisture anchor, sun text, stage text; container/mulch only if present.
const plant = { id: 't1', stage: 'Flowering', moisture: 55, sun: 'Full sun' };
// Live stateLike shape: water records are {id, ts}; forecastFresh is a boolean.
const base = {
  soilChecks: [{ plantId: 't1', ts: NOW - 2 * 3600e3, level: 'dry' }],
  water: [],
  weather: { daily: { et0: [0.25, 0.25], rain: [0.1, 0.1], prob: [20, 20] } },
  forecastFresh: true,
};
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function near(a, b) { return Math.abs(a - b) < 1e-9; }

test('exposes window.GardenWatering as the module exports', () => {
  const sb = loadSandbox();
  assert.strictEqual(sb.GardenWatering, sb.module.exports);
  assert.strictEqual(typeof sb.GardenWatering.predict, 'function');
  assert.strictEqual(typeof sb.GardenWatering.applyDay, 'function');
  assert.strictEqual(typeof sb.GardenWatering.stageAdj, 'function');
  assert.strictEqual(typeof sb.GardenWatering.stageNeedOf, 'function');
});

test('fresh Dry tap, no rain -> WATER (threshold 50)', () => {
  const r = load().predict(clone(base), plant, NOW);
  assert.strictEqual(r.action, 'WATER');
  assert.strictEqual(r.moisturePct, 25);
  assert.strictEqual(r.why.tapLevel, 'dry');
  assert.strictEqual(r.why.tapAgeHrs, 2);
  assert.strictEqual(r.why.threshold, 50);
  assert.strictEqual(r.why.et0, 0.25);
});

test('fresh Wet tap -> SKIP', () => {
  const s = clone(base); s.soilChecks[0].level = 'wet';
  const r = load().predict(s, plant, NOW);
  assert.strictEqual(r.action, 'SKIP');
  assert.strictEqual(r.moisturePct, 80);
});

test('fresh Dry + heavy rain at Growing stage -> CHECK', () => {
  const s = clone(base);
  s.soilChecks[0].level = 'dry';
  s.weather.daily.rain = [0.8, 0]; s.weather.daily.prob = [80, 10];
  const p = { ...plant, stage: 'Growing' };
  const r = load().predict(s, p, NOW);
  assert.strictEqual(r.action, 'CHECK');
  assert.ok(near(r.why.rain24In, 0.64), `rain24In ${r.why.rain24In}`);
  assert.strictEqual(r.why.rain24Prob, 80);
  assert.strictEqual(r.why.threshold, 40); // 45 + Growing(-5)
});

test('heavy rain does not downgrade Dry at flowering stage', () => {
  const s = clone(base);
  s.weather.daily.rain = [0.8, 0]; s.weather.daily.prob = [80, 10];
  assert.strictEqual(load().predict(s, plant, NOW).action, 'WATER');
});

test('stale Wet tap anchor decays per elapsed day (no longer 80)', () => {
  const s = clone(base);
  s.soilChecks[0].level = 'wet';
  s.soilChecks[0].ts = NOW - 4 * 86400e3;
  const r = load().predict(s, plant, NOW);
  // Flowering: loss .25*60*1.2 = 18/day, gain expected rain .1*.2=.02in -> .36
  assert.ok(near(r.moisturePct, 80 - 4 * (18 - 0.36)), `moisture ${r.moisturePct}`);
  assert.strictEqual(r.why.tapLevel, 'wet');
  assert.strictEqual(r.why.tapAgeHrs, 96);
  // not fresh -> no SKIP priority; decayed 9.44 <= threshold 50-10 -> WATER
  assert.strictEqual(r.action, 'WATER');
});

test('freshest tap wins', () => {
  const s = clone(base);
  s.soilChecks = [
    { plantId: 't1', ts: NOW - 5 * 3600e3, level: 'dry' },
    { plantId: 't1', ts: NOW - 1 * 3600e3, level: 'wet' },
    { plantId: 'other', ts: NOW - 3600e3, level: 'dry' },
  ];
  const r = load().predict(s, plant, NOW);
  assert.strictEqual(r.action, 'SKIP');
  assert.strictEqual(r.why.tapLevel, 'wet');
  assert.strictEqual(r.why.tapAgeHrs, 1);
});

test('container factor via p.container:true dries faster than in-ground twin', () => {
  const W = load();
  const mk = (container) => {
    const s = clone(base);
    s.soilChecks = [];
    s.water = [{ id: 't1', ts: NOW - 86400e3 }]; // live shape {id, ts}
    return W.predict(s, { ...plant, stage: 'Growing', container }, NOW).moisturePct;
  };
  // 1 day: loss .25*60*1*1*exposure, gain expected rain .02in*18 = .36
  assert.ok(near(mk(true), 80 - 24 + 0.36), `container ${mk(true)}`);
  assert.ok(near(mk(false), 80 - 15 + 0.36), `in-ground ${mk(false)}`);
  assert.ok(mk(true) < mk(false));
});

test("mulch factor via p.mulch:true slows dry-down", () => {
  const W = load();
  const mk = (mulch) => {
    const s = clone(base);
    s.soilChecks = [];
    s.water = [{ id: 't1', ts: NOW - 86400e3 }];
    return W.predict(s, { ...plant, stage: 'Growing', mulch }, NOW).moisturePct;
  };
  // loss .25*60*1*1*0.8 = 12 mulched / 15 unmulched, gain .36
  assert.ok(near(mk(true), 80 - 12 + 0.36), `mulched ${mk(true)}`);
  assert.ok(near(mk(false), 80 - 15 + 0.36), `unmulched ${mk(false)}`);
});

test("shade via p.sun:'Shade' slows dry-down from a watering anchor", () => {
  const W = load();
  const mk = (sun) => {
    const s = clone(base);
    s.soilChecks = [];
    s.water = [{ id: 't1', ts: NOW - 86400e3 }];
    return W.predict(s, { ...plant, stage: 'Growing', sun }, NOW).moisturePct;
  };
  // loss .25*60*1*1*0.75 = 11.25 shaded / 15 unshaded, gain .36
  assert.ok(near(mk('Shade'), 80 - 11.25 + 0.36), `shaded ${mk('Shade')}`);
  assert.ok(near(mk('Full sun'), 80 - 15 + 0.36), `unshaded ${mk('Full sun')}`);
  assert.ok(mk('Shade') > mk('Full sun'));
});

test("shade comes only from p.sun === 'Shade' (legacy p.shade is ignored)", () => {
  const W = load();
  const mk = (extra) => {
    const s = clone(base);
    s.soilChecks = [];
    s.water = [{ id: 't1', ts: NOW - 86400e3 }];
    return W.predict(s, { ...plant, stage: 'Growing', sun: 'Full sun', ...extra }, NOW).moisturePct;
  };
  // loss .25*60*1*1*1 = 15 unshaded, gain .36 — p.shade:true must not shade
  assert.ok(near(mk({ shade: true }), 80 - 15 + 0.36), `p.shade ignored ${mk({ shade: true })}`);
  assert.ok(near(mk({}), 80 - 15 + 0.36), `unshaded ${mk({})}`);
});

test('soilType via predict: sand dries faster, clay slower than loam (same inputs)', () => {
  const W = load();
  const mk = (soilType) => {
    const s = clone(base);
    s.soilChecks = [];
    s.water = [{ id: 't1', ts: NOW - 86400e3 }];
    if (soilType !== undefined) s.soilType = soilType;
    return W.predict(s, { ...plant, stage: 'Growing' }, NOW).moisturePct;
  };
  // 1 day from watering anchor 80: loss .25*60*1*soilFactor, gain expected rain .02in*18 = .36
  assert.ok(near(mk('sand'), 80 - 19.5 + 0.36), `sand ${mk('sand')}`); // 1.3 factor
  assert.ok(near(mk('loam'), 80 - 15 + 0.36), `loam ${mk('loam')}`); // 1 factor
  assert.ok(near(mk('clay'), 80 - 11.25 + 0.36), `clay ${mk('clay')}`); // 0.75 factor
  assert.ok(near(mk(undefined), 80 - 15 + 0.36), `absent defaults loam ${mk(undefined)}`);
  assert.ok(near(mk('silt'), 80 - 15 + 0.36), `unknown defaults loam ${mk('silt')}`);
  assert.ok(mk('sand') < mk('loam') && mk('loam') < mk('clay'));
});

test('no tap/watering -> p.moisture anchor, low band WATER (threshold 45)', () => {
  const s = clone(base); s.soilChecks = []; s.water = [];
  const p = { ...plant, stage: 'Transplant', moisture: 20 }; // adj 0 -> threshold 45
  const r = load().predict(s, p, NOW);
  assert.strictEqual(r.moisturePct, 20);
  assert.strictEqual(r.why.threshold, 45);
  assert.strictEqual(r.why.tapLevel, null);
  assert.strictEqual(r.why.tapAgeHrs, null);
  assert.strictEqual(r.action, 'WATER'); // 20 <= 45-10
});

test('no tap/watering -> p.moisture anchor, high band SKIP (threshold 45)', () => {
  const s = clone(base); s.soilChecks = []; s.water = [];
  const p = { ...plant, stage: 'Transplant', moisture: 80 };
  const r = load().predict(s, p, NOW);
  assert.strictEqual(r.moisturePct, 80);
  assert.strictEqual(r.action, 'SKIP'); // 80 >= 45+15
});

test('no tap/watering and no p.moisture -> unknown (null), CHECK', () => {
  const s = clone(base); s.soilChecks = []; s.water = [];
  const p = { ...plant }; delete p.moisture;
  const r = load().predict(s, p, NOW); // Flowering thr 50
  assert.strictEqual(r.moisturePct, null);
  assert.strictEqual(r.action, 'CHECK'); // 50 is between 50-10 and 50+15
});

test('planned plant -> SKIP with moisturePct null', () => {
  const p = { ...plant, stage: 'Planned', moisture: 20 };
  const r = load().predict(clone(base), p, NOW); // even with a fresh Dry tap present
  assert.strictEqual(r.action, 'SKIP');
  assert.strictEqual(r.moisturePct, null);
  assert.strictEqual(r.why.threshold, 45);
});

test('forecastFresh=false zeros ET0/rain forecast inputs', () => {
  const s = clone(base);
  s.forecastFresh = false;
  s.weather.daily.rain = [0.8, 0]; s.weather.daily.prob = [80, 10];
  const p = { ...plant, stage: 'Growing' };
  const r = load().predict(s, p, NOW); // fresh Dry tap
  assert.strictEqual(r.why.et0, 0);
  assert.strictEqual(r.why.rain24In, 0);
  assert.strictEqual(r.why.rain24Prob, 0);
  assert.strictEqual(r.action, 'WATER'); // stale forecast cannot downgrade Dry -> CHECK
  assert.strictEqual(r.moisturePct, 25);
});

test('forecastFresh=false: stale anchor does not decay', () => {
  const s = clone(base);
  s.forecastFresh = false;
  s.soilChecks[0].level = 'wet';
  s.soilChecks[0].ts = NOW - 4 * 86400e3;
  const r = load().predict(s, plant, NOW);
  assert.strictEqual(r.moisturePct, 80); // ET0 and expected rain zeroed -> no decay
  assert.strictEqual(r.why.et0, 0);
});

test('applyDay: loss et0*60*stageNeed*soilFactor*exposure, gain rainIn*18, clamped 0-100', () => {
  const W = load();
  assert.strictEqual(W.applyDay(50, { et0: 0.25, stageNeed: 1, soilFactor: 1, exposure: 1, rainIn: 1 }), 53);
  assert.strictEqual(W.applyDay(95, { et0: 0, stageNeed: 1, soilFactor: 1, exposure: 1, rainIn: 10 }), 100);
  assert.strictEqual(W.applyDay(5, { et0: 1, stageNeed: 1, soilFactor: 1, exposure: 1, rainIn: 0 }), 0);
});

test('stageAdj table (incl. live Growing alias and Planned)', () => {
  const W = load();
  assert.strictEqual(W.stageAdj('Seedling'), 5);
  assert.strictEqual(W.stageAdj('Transplant'), 0);
  assert.strictEqual(W.stageAdj('Growing'), -5);
  assert.strictEqual(W.stageAdj('Vegetative'), -5);
  assert.strictEqual(W.stageAdj('Flowering'), 5);
  assert.strictEqual(W.stageAdj('Fruit set'), 8);
  assert.strictEqual(W.stageAdj('fruitset'), 8);
  assert.strictEqual(W.stageAdj('Harvest'), 0);
  assert.strictEqual(W.stageAdj('Finished'), -25);
  assert.strictEqual(W.stageAdj('Planned'), 0);
  assert.strictEqual(W.stageAdj('Mystery'), 0);
  assert.strictEqual(W.stageAdj(undefined), 0);
});

test('stageNeedOf table (incl. live Growing alias)', () => {
  const W = load();
  assert.strictEqual(W.stageNeedOf('Seedling'), 1.1);
  assert.strictEqual(W.stageNeedOf('Transplant'), 1);
  assert.strictEqual(W.stageNeedOf('Growing'), 1);
  assert.strictEqual(W.stageNeedOf('Vegetative'), 1);
  assert.strictEqual(W.stageNeedOf('Flowering'), 1.2);
  assert.strictEqual(W.stageNeedOf('Fruit set'), 1.25);
  assert.strictEqual(W.stageNeedOf('Harvest'), 1.1);
  assert.strictEqual(W.stageNeedOf('Finished'), 0.3);
  assert.strictEqual(W.stageNeedOf('Planned'), 1);
  assert.strictEqual(W.stageNeedOf('Mystery'), 1);
});

test('fruitset Dry is exempt from rain downgrade (thirst-sensitive)', () => {
  const s = clone(base);
  s.weather.daily.rain = [0.8, 0]; s.weather.daily.prob = [80, 10];
  const p = { ...plant, stage: 'Fruit set' };
  const r = load().predict(s, p, NOW);
  assert.strictEqual(r.why.threshold, 53);
  assert.strictEqual(r.action, 'WATER');
});

function dateKeyOffset(days) {
  const d = new Date(NOW + days * 86400e3);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

test('logged rain folds into decay day by day and is reported in why', () => {
  const s = clone(base);
  s.soilChecks = [];
  s.water = [{ id: 't1', ts: NOW - 3 * 86400e3 }];
  s.rain = [{ date: dateKeyOffset(-1), amount: 1 }];
  const r = load().predict(s, { ...plant, stage: 'Growing' }, NOW);
  // loss 15/day; yesterday's 1in adds 18: 80 -> 65 -> 68 -> 53
  assert.ok(near(r.moisturePct, 53), `moisture ${r.moisturePct}`);
  assert.strictEqual(r.why.loggedRainIn, 1);
  // Without a rain log the legacy expected-rain gain applies instead.
  const legacy = clone(s); delete legacy.rain;
  assert.ok(load().predict(legacy, { ...plant, stage: 'Growing' }, NOW).moisturePct < 40);
});

test('rain logged on the anchor date is not double-counted', () => {
  const s = clone(base);
  s.soilChecks = [];
  s.water = [{ id: 't1', ts: NOW - 2 * 86400e3 }];
  s.rain = [{ date: dateKeyOffset(-2), amount: 2 }];
  const r = load().predict(s, { ...plant, stage: 'Growing' }, NOW);
  assert.ok(near(r.moisturePct, 80 - 30), `moisture ${r.moisturePct}`);
  assert.strictEqual(r.why.loggedRainIn, 0);
});

test('logged rain still counts when the forecast is stale', () => {
  const s = clone(base);
  s.forecastFresh = false;
  s.soilChecks[0].level = 'wet';
  s.soilChecks[0].ts = NOW - 2 * 86400e3;
  s.rain = [{ date: dateKeyOffset(-1), amount: 0.5 }];
  const r = load().predict(s, plant, NOW);
  assert.strictEqual(r.why.et0, 0); // forecast suppressed
  assert.ok(near(r.moisturePct, 89), `moisture ${r.moisturePct}`); // 80 + 0.5*18
  assert.strictEqual(r.why.loggedRainIn, 0.5);
});

test('invalid rain rows are ignored and duplicate dates add up', () => {
  const s = clone(base);
  s.soilChecks = [];
  s.water = [{ id: 't1', ts: NOW - 86400e3 }];
  s.rain = [
    { date: dateKeyOffset(0), amount: 0.25 },
    { date: dateKeyOffset(0), amount: 0.25 },
    { date: 'not-a-date', amount: 5 },
    { date: dateKeyOffset(0), amount: -3 },
    { date: dateKeyOffset(0), amount: 'lots' },
    null,
  ];
  const r = load().predict(s, { ...plant, stage: 'Growing' }, NOW);
  assert.strictEqual(r.why.loggedRainIn, 0.5);
  assert.ok(near(r.moisturePct, 80 - 15 + 9), `moisture ${r.moisturePct}`);
});

test('why reports the soil, container and mulch factors used', () => {
  const s = clone(base);
  s.soilType = 'clay';
  const r = load().predict(s, { ...plant, container: true, mulch: true }, NOW);
  assert.strictEqual(r.why.soilType, 'clay');
  assert.strictEqual(r.why.container, true);
  assert.strictEqual(r.why.mulch, true);
  const d = load().predict(clone(base), plant, NOW);
  assert.strictEqual(d.why.soilType, 'loam');
  assert.strictEqual(d.why.container, false);
  assert.strictEqual(d.why.mulch, false);
});
