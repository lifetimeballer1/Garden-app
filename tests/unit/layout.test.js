// tests/unit/layout.test.js
// Node builtin node:test. The auto-layout engine is pure, so it loads with
// require; the catalog is the real seed kit, loaded in a vm sandbox the way
// smoke-checks loads modules, so spacing/companion data under test is the
// data the app ships.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const L = require('../../garden-layout.js');

const kitWindow = { addEventListener() {} };
vm.runInNewContext(
  fs.readFileSync(path.resolve(__dirname, '../../garden-seedkit.js'), 'utf8'),
  { window: kitWindow, console }
);
const kit = kitWindow.GV6;
assert.ok(kit && kit.flat.length === 40, 'seed kit catalog loads for layout tests');

const bed = (id, extra) => Object.assign({ id, name: 'Bed ' + id.slice(1), l: 8, w: 4 }, extra);
const gen = (beds, seeds, options) => L.generate({
  catalog: kit.flat, compFor: kit.comp, rowFor: kit.rowOf, beds, seeds, options
});
const summary = (r, k) => r.summaries.find(s => s.k === k);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/* Every pair in a bed respects mature spacing, and antagonist pairs (per
 * the kit's own avoid lists, kind-normalised by the engine) stay 36"+ apart. */
function assertRulesHold(r) {
  const byBed = {};
  r.placements.forEach(p => { (byBed[p.bedId] = byBed[p.bedId] || []).push(p); });
  Object.values(byBed).forEach(plants => {
    for (let i = 0; i < plants.length; i++) {
      for (let j = i + 1; j < plants.length; j++) {
        const a = plants[i], b = plants[j], d = dist(a, b);
        assert.ok(d >= Math.max(a.spacingIn, b.spacingIn) - 1e-9,
          `${a.name} and ${b.name} are ${d.toFixed(1)}" apart, need ${Math.max(a.spacingIn, b.spacingIn)}"`);
      }
    }
  });
}

/* Antagonist check derived independently from the kit's avoid lists. */
function assertNoAntagonists(r) {
  const avoidOf = {};
  kit.flat.forEach(v => {
    const comp = kit.comp(v);
    avoidOf[v.k] = new Set((comp ? comp.avoid : []).map(label => L.kindOf({ name: label })));
  });
  const byBed = {};
  r.placements.forEach(p => { (byBed[p.bedId] = byBed[p.bedId] || []).push(p); });
  Object.values(byBed).forEach(plants => {
    for (let i = 0; i < plants.length; i++) {
      for (let j = i + 1; j < plants.length; j++) {
        const a = plants[i], b = plants[j];
        const apart = (avoidOf[a.k] && avoidOf[a.k].has(b.kind)) ||
          (avoidOf[b.k] && avoidOf[b.k].has(a.kind));
        if (apart) assert.ok(dist(a, b) >= 36,
          `antagonists ${a.name} / ${b.name} only ${dist(a, b).toFixed(1)}" apart`);
      }
    }
  });
}

test('spacing is respected for a mixed pack in one bed', () => {
  const r = gen([bed('b1')], [
    { k: 'tom-brandywine', plants: 3 },
    { k: 'pep-calwonder', plants: 4 },
    { k: 'let-gourmet', plants: 6 },
    { k: 'car-scarletnantes', plants: 12 },
    { k: 'bas-genovese', plants: 4 }
  ]);
  assert.ok(r.placements.length > 0);
  assertRulesHold(r);
  r.placements.forEach(p => {
    assert.ok(p.x > 0 && p.x < 48 && p.y > 0 && p.y < 96, 'centre inside the bed');
    assert.deepEqual(p.plotCell, [Math.floor(p.x / 12), Math.floor(p.y / 12)]);
    assert.equal(p.plotSlot, (Math.floor(p.y) % 12) * 12 + (Math.floor(p.x) % 12),
      'slot matches the garden-plot.js point-in-cell encoding');
  });
});

test('antagonists are never adjacent, and separate beds are preferred', () => {
  // Corn and tomato are on each other's keep-apart lists.
  const one = gen([bed('b1')], [
    { k: 'tom-brandywine', plants: 2 },
    { k: 'cor-goldenbantam', plants: 8 }
  ]);
  assertRulesHold(one);
  const tomatoes = one.placements.filter(p => p.kind === 'tomato');
  const corn = one.placements.filter(p => p.kind === 'corn');
  assert.ok(tomatoes.length && corn.length);
  tomatoes.forEach(t => corn.forEach(c =>
    assert.ok(dist(t, c) >= 36, `tomato/corn ${dist(t, c).toFixed(1)}" apart`)));

  const two = gen([bed('b1'), bed('b2')], [
    { k: 'tom-brandywine', plants: 2 },
    { k: 'cor-goldenbantam', plants: 8 }
  ]);
  const tomatoBeds = new Set(two.placements.filter(p => p.kind === 'tomato').map(p => p.bedId));
  const cornBeds = new Set(two.placements.filter(p => p.kind === 'corn').map(p => p.bedId));
  assert.ok([...cornBeds].every(id => !tomatoBeds.has(id)),
    'with a spare bed, corn and tomatoes end up in different beds');
});

test('companions are preferred: basil clusters with tomato', () => {
  const r = gen([bed('b1')], [
    { k: 'tom-brandywine', plants: 2 },
    { k: 'bas-genovese', plants: 4 }
  ]);
  const tomatoes = r.placements.filter(p => p.kind === 'tomato');
  const basil = r.placements.filter(p => p.kind === 'basil');
  assert.equal(basil.length, 4);
  basil.forEach(b => {
    const nearest = Math.min(...tomatoes.map(t => dist(b, t)));
    assert.ok(nearest <= 30 + 12, `basil ${nearest.toFixed(1)}" from nearest tomato`);
  });
  assert.ok(r.notes.some(n => /Good neighbours/.test(n) && /Basil/.test(n)));
});

test('does not fit is honest: left out with a reason, never crammed', () => {
  const r = gen([bed('b1')], [{ k: 'tom-brandywine', plants: 20 }]);
  const s = summary(r, 'tom-brandywine');
  assert.ok(s.placed > 0 && s.placed < 20, `placed ${s.placed} of 20`);
  assert.equal(s.placed + s.leftOut, 20);
  const left = r.leftOut.find(l => l.k === 'tom-brandywine');
  assert.equal(left.reason, 'no-room');
  assert.match(left.detail, /30″ spacing/);
  assert.match(left.detail, /left out rather than crammed/);
  assertRulesHold(r);
});

test('a crop too big for every bed is left out as too big', () => {
  const r = gen([{ id: 'b1', name: 'Tiny', l: 2, w: 1 }],
    [{ k: 'wat-moonstars', plants: 1 }]);
  assert.equal(r.placements.length, 0);
  assert.equal(r.leftOut[0].reason, 'too-big-for-bed');
  assert.match(r.leftOut[0].detail, /30″ of room/);
});

test('quantities are honoured: want, on-hand cap, packet unknowns', () => {
  const want = gen([bed('b1'), bed('b2')], [{ k: 'let-gourmet', plants: 3 }]);
  assert.equal(summary(want, 'let-gourmet').placed, 3);

  const capped = gen([bed('b1')], [{ k: 'let-gourmet', plants: 6, have: 2 }]);
  assert.equal(summary(capped, 'let-gourmet').placed, 2);
  const seedLeft = capped.leftOut.find(l => l.reason === 'not-enough-seed');
  assert.equal(seedLeft.count, 4);
  assert.match(seedLeft.detail, /Only 2 seeds/);

  const packets = gen([bed('b1'), bed('b2')], [{ k: 'bas-genovese', packets: 1 }]);
  const ps = summary(packets, 'bas-genovese');
  assert.equal(ps.suggested, true);
  assert.equal(ps.quantityUnknown, true);
  assert.ok(ps.placed > 0 && ps.placed <= ps.target);
  assert.ok(packets.warnings.some(w => /seeds per packet is unknown/.test(w)));

  const counted = gen([bed('b1')], [{ k: 'bas-genovese', packets: 2, seedsPerPacket: 3 }]);
  assert.equal(summary(counted, 'bas-genovese').have, 6);
  assert.ok(summary(counted, 'bas-genovese').placed <= 6);

  // Seed-inventory free text is read for what it says.
  const inventory = gen([bed('b1'), bed('b2')], [
    { name: 'Genovese Basil', qty: '2 packets' },
    { name: 'Gourmet Mix Lettuce', qty: '5 seeds' }
  ]);
  assert.equal(summary(inventory, 'bas-genovese').packets, 2);
  assert.equal(summary(inventory, 'let-gourmet').have, 5);
  assert.ok(summary(inventory, 'let-gourmet').placed <= 5);
});

test('unknown and ambiguous varieties are labelled, never guessed', () => {
  const r = gen([bed('b1')], [
    { name: 'Mystery Herb', packets: 1 },
    { name: 'Tomato', packets: 1 },
    { k: 'no-such-variety', plants: 2 },
    { name: 'Custom Kale', sp: 15, plants: 2 }
  ]);
  const reasons = Object.fromEntries(r.leftOut.map(l => [l.name, l.reason]));
  assert.equal(reasons['Mystery Herb'], 'unknown-spacing');
  assert.equal(reasons['Tomato'], 'ambiguous-variety');
  assert.equal(reasons['no-such-variety'], 'unknown-spacing');
  assert.match(r.leftOut.find(l => l.name === 'Tomato').detail, /Brandywine/);
  // A custom variety with packet spacing places, companion data unknown.
  const custom = r.summaries.find(s => s.name === 'Custom Kale');
  assert.equal(custom.placed, 2);
  assert.equal(custom.companionData, 'unknown');
  assert.ok(r.warnings.some(w => /Custom Kale.*neighbour.*unknown/.test(w)));
  assertRulesHold(r);
});

test('the full 40-variety pack shares four beds with every variety placed', () => {
  const r = gen([bed('b1'), bed('b2'), bed('b3'), bed('b4')],
    kit.flat.map(v => ({ k: v.k, packets: 1 })));
  assert.equal(r.summaries.length, 40);
  assert.ok(r.summaries.every(s => s.placed >= 1),
    'no variety is starved out: ' +
    r.summaries.filter(s => !s.placed).map(s => s.name).join(', '));
  assert.ok(r.notes.some(n => /scaled to share 128 sq ft/.test(n)));
  assertRulesHold(r);
  assertNoAntagonists(r);
});

test('multi-bed allocation spreads, respects bed restriction and rotation', () => {
  const spread = gen([bed('b1'), bed('b2'), bed('b3')], [
    { k: 'tom-brandywine', plants: 6 },
    { k: 'zuc-cocozelle', plants: 4 },
    { k: 'let-gourmet', plants: 12 }
  ]);
  assert.ok(spread.beds.filter(b => b.placed > 0).length >= 2);
  assertRulesHold(spread);
  assertNoAntagonists(spread);

  const pinned = gen([bed('b1'), bed('b2')],
    [{ k: 'let-gourmet', plants: 4, bedId: 'b2' }]);
  assert.ok(pinned.placements.every(p => p.bedId === 'b2'));

  const rotation = gen(
    [bed('b1', { previousFamilies: ['nightshade'] }), bed('b2')],
    [{ k: 'tom-brandywine', plants: 2 }]);
  assert.ok(rotation.placements.every(p => p.bedId === 'b2'),
    'tomatoes avoid the bed that grew nightshades last season');
});

test('existing plants block space and keep-apart like new placements', () => {
  const r = gen([bed('b1', {
    existing: [{ k: 'tom-brandywine', name: 'Brandywine Pink Tomato', plotCell: [0, 0], plotSlot: 0 }]
  })], [{ k: 'cor-goldenbantam', plants: 4 }, { k: 'bas-genovese', plants: 2 }]);
  assert.equal(r.beds[0].existing, 1);
  r.placements.filter(p => p.kind === 'corn').forEach(c =>
    assert.ok(dist(c, { x: 0.5, y: 0.5 }) >= 36, 'corn keeps apart from the standing tomato'));
  r.placements.forEach(p =>
    assert.ok(dist(p, { x: 0.5, y: 0.5 }) >= Math.max(p.spacingIn, 30) - 1e-9));
});

test('interplanting flags fast crops beside slow ones, spacing intact', () => {
  const r = gen([bed('b1'), bed('b2')], [
    { k: 'tom-brandywine', plants: 4 },
    { k: 'rad-cherrybelle', plants: 12 },
    { k: 'let-gourmet', plants: 6 }
  ]);
  const inter = r.placements.filter(p => p.interplanted);
  assert.ok(inter.length > 0, 'some fast crop is interplanted');
  inter.forEach(p => assert.ok(p.interplantWith));
  assert.ok(r.notes.some(n => /Interplanted fast crops/.test(n)));
  assertRulesHold(r);

  const off = gen([bed('b1')], [
    { k: 'tom-brandywine', plants: 2 }, { k: 'rad-cherrybelle', plants: 6 }
  ], { interplant: false });
  assert.ok(off.placements.every(p => !p.interplanted));
});

test('whole-garden size works as a single bed', () => {
  const r = L.generate({
    catalog: kit.flat, compFor: kit.comp, rowFor: kit.rowOf,
    garden: { widthFt: 10, lengthFt: 20 },
    seeds: [{ k: 'tom-brandywine', plants: 4 }, { k: 'let-gourmet', plants: 6 }]
  });
  assert.equal(r.beds.length, 1);
  assert.equal(r.beds[0].name, 'Garden');
  assert.equal(r.totals.placed, 10);
  assertRulesHold(r);
});

test('fill mode adds labelled extras but never past a seed cap', () => {
  const r = gen([bed('b1')], [
    { k: 'let-gourmet', plants: 2, have: 5 },
    { k: 'rad-cherrybelle', plants: 2 }
  ], { fill: true });
  const lettuce = summary(r, 'let-gourmet');
  assert.equal(lettuce.placed, 5, 'filled up to the seeds on hand, no further');
  assert.equal(lettuce.extra, 3);
  assert.ok(r.placements.filter(p => p.extra).length > 0);
  assertRulesHold(r);
});

test('duplicate entries for one variety merge; varieties stay distinct', () => {
  const r = gen([bed('b1'), bed('b2')], [
    { k: 'tom-brandywine', plants: 2 },
    { k: 'tom-brandywine', plants: 1 },
    { k: 'tom-cherokee', plants: 2 }
  ]);
  assert.equal(r.summaries.length, 2);
  assert.equal(summary(r, 'tom-brandywine').target, 3);
  assert.ok(r.notes.some(n => /merged into one variety/.test(n)));
});

test('deterministic output and inputs are not mutated', () => {
  const input = {
    catalog: kit.flat, compFor: kit.comp, rowFor: kit.rowOf,
    beds: [bed('b1'), bed('b2')],
    seeds: [
      { k: 'tom-brandywine', packets: 1 },
      { k: 'bas-genovese', packets: 1 },
      { k: 'cor-goldenbantam', plants: 8 },
      { name: 'Mystery', packets: 1 }
    ]
  };
  const snapshot = JSON.stringify({ beds: input.beds, seeds: input.seeds });
  const a = L.generate(input);
  const b = L.generate(input);
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify({ beds: input.beds, seeds: input.seeds }), snapshot);
});

test('empty and tiny gardens fail honestly, not silently', () => {
  const noSeeds = gen([bed('b1')], []);
  assert.equal(noSeeds.placements.length, 0);
  assert.equal(noSeeds.leftOut.length, 0);

  const noGarden = gen([], [{ k: 'let-gourmet', plants: 3 }]);
  assert.equal(noGarden.placements.length, 0);
  assert.equal(noGarden.leftOut[0].reason, 'no-garden');

  const tiny = gen([{ id: 'b1', name: 'Pot', l: 1, w: 1 }],
    [{ k: 'rad-cherrybelle', plants: 4 }, { k: 'tom-brandywine', plants: 1 }]);
  assertRulesHold(tiny);
  assert.ok(tiny.leftOut.some(l => l.reason === 'too-big-for-bed'));

  const junk = L.generate({ beds: [null, { name: 'No size' }], seeds: [null, {}] });
  assert.equal(junk.placements.length, 0);
  assert.ok(junk.problems.length >= 2);
  assert.ok(junk.leftOut.length >= 1);

  const zero = gen([bed('b1')], [{ k: 'let-gourmet', plants: 0 }]);
  assert.equal(zero.leftOut[0].reason, 'no-quantity');
});

test('tall crops bias to the north edge', () => {
  const r = gen([bed('b1')], [
    { k: 'cor-goldenbantam', plants: 4 },
    { k: 'let-gourmet', plants: 4 }
  ]);
  const cornY = r.placements.filter(p => p.kind === 'corn').map(p => p.y);
  const lettuceY = r.placements.filter(p => p.kind === 'lettuce').map(p => p.y);
  assert.ok(Math.max(...cornY) < Math.min(...lettuceY),
    'corn (tall) sits north of lettuce (short) in a top-north bed');
});
