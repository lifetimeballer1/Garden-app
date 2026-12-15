// tests/unit/sun.test.js
// The sun/shade engine extracted from garden-plot.js into garden-sun.js.
// Golden numbers were captured from the in-plot implementation before the
// extraction, so these tests pin behaviour-preserving equivalence, not just
// plausibility. The plot module keeps host state (saved latitude, shade
// date, positions, heights, canopy radius) and passes it in.
const test = require('node:test');
const assert = require('node:assert/strict');
const Sun = require('../../garden-sun.js');

const near = (a, b) => Math.abs(a - b) < 1e-12;

test('northOf: four edges, junk and missing bed default to top', () => {
  assert.deepEqual(Sun.northOf({ north: 'top' }), { edge: 'top', vec: { x: 0, y: -1 }, east: { x: 1, y: 0 } });
  assert.deepEqual(Sun.northOf({ north: 'bottom' }), { edge: 'bottom', vec: { x: 0, y: 1 }, east: { x: -1, y: 0 } });
  /* east.x is -0 for left/right (-vec.y), exactly as the in-plot original produced. */
  assert.deepEqual(Sun.northOf({ north: 'left' }), { edge: 'left', vec: { x: -1, y: 0 }, east: { x: -0, y: -1 } });
  assert.deepEqual(Sun.northOf({ north: 'right' }), { edge: 'right', vec: { x: 1, y: 0 }, east: { x: -0, y: 1 } });
  assert.equal(Sun.northOf({ north: 'junk' }).edge, 'top');
  assert.equal(Sun.northOf(null).edge, 'top');
});

test('dayOfYear: real dates only, leap years counted', () => {
  assert.equal(Sun.dayOfYear('2026-01-01'), 1);
  assert.equal(Sun.dayOfYear('2026-12-31'), 365);
  assert.equal(Sun.dayOfYear('2024-12-31'), 366);
  assert.equal(Sun.dayOfYear('2026-02-30'), null);
  assert.equal(Sun.dayOfYear('junk'), null);
  assert.equal(Sun.dayOfYear(''), null);
});

test('stageFactorOf: the plot table, unchanged', () => {
  assert.equal(Sun.stageFactorOf({ stage: 'Planned' }), .6);
  assert.equal(Sun.stageFactorOf({ stage: 'Seedling' }), .25);
  assert.equal(Sun.stageFactorOf({ stage: 'Transplant' }), .4);
  assert.equal(Sun.stageFactorOf({ stage: 'Flowering' }), 1);
  assert.equal(Sun.stageFactorOf({ stage: 'Fruit set' }), 1);
  assert.equal(Sun.stageFactorOf({ stage: 'Harvest' }), .9);
  assert.equal(Sun.stageFactorOf({ stage: 'Growing' }), .65);
  assert.equal(Sun.stageFactorOf({ stage: '' }), .8);
  assert.equal(Sun.stageFactorOf(null), .8);
});

test('sunAt golden values from the pre-extraction plot engine', () => {
  const noon = Sun.sunAt('2026-06-21', 34.83, 0);
  assert.ok(near(noon.vec.x, 0) && near(noon.vec.y, 1), 'noon shadow points north');
  assert.ok(near(noon.lenFactor, 0.2014695155360033));
  assert.ok(near(noon.alt, 78.60913176168529));
  const morning = Sun.sunAt('2026-06-21', 34.83, -30);
  assert.ok(near(morning.vec.x, -0.9635892388432789));
  assert.ok(near(morning.vec.y, 0.2673869458022035));
  assert.ok(near(morning.lenFactor, 0.5413618251575645));
});

test('sunVectors: 10:00 west of north, 15:00 east, winter longer than summer', () => {
  const summer = Sun.sunVectors('2026-06-21', 34.83);
  const winter = Sun.sunVectors('2026-12-21', 34.83);
  assert.ok(summer[0].vec.x < 0 && summer[1].vec.x > 0);
  assert.ok(near(winter[0].lenFactor, 2.129748836430447));
  assert.ok(winter[0].lenFactor > summer[0].lenFactor);
  assert.ok(winter[1].lenFactor > summer[1].lenFactor);
});

test('sunAt: bad date is a zero shadow, night reports altitude with no shadow', () => {
  assert.deepEqual(Sun.sunAt('2026-02-30', 34.83, 0), { vec: { x: 0, y: 0 }, lenFactor: 0, alt: 0 });
  const night = Sun.sunAt('2026-12-21', 34.83, 120);
  assert.equal(night.lenFactor, 0);
  assert.ok(near(night.alt, -37.13894474799285));
});

test('sunAt latitude fallback: caller, then fallback, then the host default', () => {
  const golden = Sun.sunAt('2026-06-21', 34.83, 0);
  assert.deepEqual(Sun.sunAt('2026-06-21', 999, 0, 34.83), golden);
  assert.deepEqual(Sun.sunAt('2026-06-21', NaN, 0), golden, 'no fallback uses DEFAULT_LAT');
  assert.equal(Sun.DEFAULT_LAT, 34.83);
  assert.notDeepEqual(Sun.sunAt('2026-06-21', 0, 0), golden, 'a real 0 latitude is honoured, not defaulted');
});

/* The exact pre-extraction scenario: corn (96in kind height x .65 growing)
 * south of a pepper in a north-top bed, winter date. Positions/heights are
 * what the plot wrappers supply: posOf centres, kindHeight x stageFactor,
 * shadeDiscRadius capped at 5.6. */
const corn = { id: 'corn1', name: 'Sweet Corn', stage: 'Growing' };
const pepper = { id: 'pep1', name: 'Bell Pepper', stage: 'Growing' };
const bed = { name: 'Bed A', north: 'top' };
const host = {
  bed, date: '2026-12-21', lat: 34.83,
  posFn: p => (p === corn ? { x: 12.5, y: 24.5 } : { x: 12.5, y: 12.5 }),
  heightOf: p => (p === corn ? 96 : 30) * Sun.stageFactorOf(p),
  radiusOf: () => 5.6,
  kindOf: p => (p === corn ? 'corn' : 'pepper')
};

test('shadeZones golden geometry from the pre-extraction plot engine', () => {
  const zones = Sun.shadeZones(bed, [corn, pepper], host);
  assert.equal(zones.length, 4, 'two plants x two evaluations');
  assert.deepEqual(zones.map(z => [z.op, z.src, z.id]),
    [[.32, 0, 'corn1'], [.22, 0, 'corn1'], [.32, 1, 'pep1'], [.22, 1, 'pep1']]);
  assert.ok(near(zones[0].cx, -54.85056184335501) && near(zones[0].cy, -90.06585727868898));
  assert.ok(near(zones[1].cx, 79.85056184335501) && near(zones[1].cy, -90.06585727868898));
  assert.ok(near(zones[2].cx, -8.547050576048438) && near(zones[2].cy, -23.3018303995903));
  assert.ok(zones.every(z => z.r === 5.6 && z.points.length === 4));
});

test('shadeZones: missing inputs cast nothing instead of a guessed shadow', () => {
  assert.deepEqual(Sun.shadeZones(bed, [], host), []);
  assert.deepEqual(Sun.shadeZones(bed, [corn], { ...host, date: 'junk' }), []);
  assert.deepEqual(Sun.shadeZones(bed, [corn], { ...host, heightOf: () => 0 }), []);
  assert.deepEqual(Sun.shadeZones(bed, [corn], { ...host, posFn: () => null }), []);
  assert.deepEqual(Sun.shadeZones(bed, [null], host), []);
});

test('shadeWarningsFor golden result: pepper mostly shaded by the corn', () => {
  const warnings = Sun.shadeWarningsFor([corn, pepper], host);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].plant, pepper);
  assert.equal(warnings[0].hits, 3);
  assert.equal(warnings[0].total, 5);
  assert.equal(warnings[0].date, '2026-12-21');
  assert.deepEqual(Sun.shadeWarningsFor([pepper], host), [], 'one plant cannot shade-warn');
  assert.deepEqual(Sun.shadeWarningsFor([], host), []);
});

test('pointInShadeZone: disc, quad hull, and outside', () => {
  const [zone] = Sun.shadeZones(bed, [corn], host);
  assert.equal(Sun.pointInShadeZone({ x: zone.cx, y: zone.cy }, zone), true, 'translated disc centre');
  assert.equal(Sun.pointInShadeZone({ x: 12.5, y: 24.5 }, zone), true, 'plant centre is on the hull');
  assert.equal(Sun.pointInShadeZone({ x: 500, y: 500 }, zone), false);
  assert.equal(Sun.pointInShadeZone(null, zone), false);
  assert.equal(Sun.pointInShadeZone({ x: 0, y: 0 }, null), false);
});
