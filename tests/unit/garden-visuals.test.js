// tests/unit/garden-visuals.test.js
// Guards the garden-view visual hooks: drawn kind glyphs (not emoji),
// textured soil/wood, ground, compass, name plate and the empty-bed card.
// garden-plot.js is a browser IIFE, so it loads in a vm with minimal
// window/document stubs and renders through the exported GV7.svg.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const flat = [
  { k: 'tom-brandywine', n: 'Brandywine Pink Tomato', c: 'Tomato', e: '🍅', sp: 30, dtm: [78, 90] },
  { k: 'kale-lacinato', n: 'Lacinato Kale', c: 'Kale', e: '🥬', sp: 18, dtm: [55, 65] },
  { k: 'let-pirat', n: 'Pirat Lettuce', c: 'Butterhead Lettuce', e: '🥬', sp: 8, dtm: [45, 55] },
  { k: 'car-scarletnantes', n: 'Scarlet Nantes Carrot', c: 'Carrot', e: '🥕', sp: 2, dtm: [65, 75] },
  { k: 'rad-cherrybelle', n: 'Cherry Belle Radish', c: 'Radish', e: '🥕', sp: 2, dtm: [25, 30] },
  { k: 'cor-goldenbantam', n: 'Golden Bantam Corn', c: 'Sweet Corn', e: '🌽', sp: 12, dtm: [75, 85] },
  { k: 'bas-genovese', n: 'Genovese Basil', c: 'Basil', e: '🌿', sp: 12, dtm: [60, 70] },
];
function load(plants) {
  const styleEl = { id: '', textContent: '' };
  const sandbox = {
    console,
    localStorage: { getItem: () => null, setItem: () => {} },
    document: {
      getElementById: () => null,
      createElement: () => styleEl,
      head: { appendChild: () => {} },
      querySelectorAll: () => [],
    },
  };
  sandbox.window = sandbox;
  sandbox.window.S = { plants, settings: {} };
  sandbox.window.GV6 = { flat, groups: [], comp: () => null, rowOf: v => v.sp };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'garden-plot.js'), 'utf8'), sandbox);
  return { GV7: sandbox.window.GV7, css: styleEl.textContent };
}
const bed = { id: 'b1', name: 'Sunny Bed', kind: 'Raised bed', l: 8, w: 4 };
const plant = (id, name, key, cell, slot, sp, stage) => ({
  id, name, emoji: '🌱', stage: stage || 'Growing', plotBed: 'Sunny Bed',
  plotBedId: 'b1', plotCell: cell, plotSlot: slot || 0, plotSlotV: 2,
  plotKey: key, plotSpacing: sp,
});

test('planted bed draws kind glyphs, canopy, shadow and no emoji text', () => {
  const { GV7 } = load([
    plant('t1', 'Brandywine Pink Tomato', 'tom-brandywine', [0, 0], 0, 30),
    plant('k1', 'Lacinato Kale', 'kale-lacinato', [2, 1], 0, 18),
    plant('c1', 'Golden Bantam Corn', 'cor-goldenbantam', [1, 3], 0, 12),
  ]);
  const out = GV7.svg(bed);
  assert.equal((out.match(/class="gvp-glyph"/g) || []).length, 3);
  assert.ok(!out.includes('gvp-emoji'), 'bed marks must not depend on emoji');
  assert.ok(!/[🍅🥬🌽🌱]/u.test(out), 'no crop emoji in the bed SVG');
  assert.equal((out.match(/class="gvp-mark /g) || []).length, 3);
  assert.equal((out.match(/class="gvp-lobe"/g) || []).length, 18, 'six canopy lobes per mark');
  assert.equal((out.match(/class="gvp-canopy"/g) || []).length, 3);
  assert.equal((out.match(/class="gvp-markshadow"/g) || []).length, 3);
  /* Mark geometry is unchanged: single plant centred in its cell. */
  assert.ok(out.includes('data-pid="t1" data-cell="0,0" cx="6" cy="6"'));
});

test('glyph kinds separate crops that share one emoji', () => {
  const { GV7 } = load([]);
  const kind = (name, key) => GV7.glyphKindOf({ name, plotKey: key });
  assert.equal(kind('Lacinato Kale', 'kale-lacinato'), 'leafy');
  assert.equal(kind('Pirat Lettuce', 'let-pirat'), 'leafy');
  assert.equal(kind('Scarlet Nantes Carrot', 'car-scarletnantes'), 'root');
  assert.equal(kind('Cherry Belle Radish', 'rad-cherrybelle'), 'root');
  assert.equal(kind('Brandywine Pink Tomato', 'tom-brandywine'), 'fruit');
  assert.equal(kind('Golden Bantam Corn', 'cor-goldenbantam'), 'corn');
  assert.equal(kind('Genovese Basil', 'bas-genovese'), 'herb');
  assert.equal(kind('Mystery Crop', ''), 'sprout', 'unknown crops get the sprout fallback');
});

test('soil, timber frame, ground, compass and name plate are drawn', () => {
  const { GV7, css } = load([]);
  const out = GV7.svg(bed);
  for (const hook of ['gvp-soiltex', 'gvp-furrow', 'gvp-sun', 'gvp-grain', 'gvp-ground',
    'gvp-bedshadow', 'gvp-seam', 'gvp-post', 'gvp-postring', 'gvp-compass', 'gvp-plate']) {
    assert.ok(out.includes(hook), 'missing visual hook ' + hook);
  }
  assert.ok(out.includes('stop-color="var(--map-soil-top)"'), 'soil keeps the shared theme token');
  assert.ok(out.includes('>Sunny Bed</text>'), 'name plate carries the bed name');
  assert.ok(css.includes('[data-theme="night"] .gvp-canvas'), 'night palette is scoped to the canvas');
  assert.ok(css.includes('.gvp-glyph'), 'glyph styles ship with the plot module');
});

test('empty bed shows planting guides and a two-line seed-packet card', () => {
  const { GV7 } = load([]);
  const out = GV7.svg(bed);
  assert.equal((out.match(/class="gvp-guide"/g) || []).length, 32, 'one guide per cell in a 4x8 bed');
  assert.ok(out.includes('class="gvp-emptyhint"'));
  assert.ok(out.includes('Tap a cell to plant'));
  assert.ok(out.includes('class="gvp-emptysub"'), 'picked variety sits on its own line');
});

test('dense cells keep dots and a count badge instead of glyphs', () => {
  const carrots = [0, 2, 4, 24, 26, 28].map((slot, i) =>
    plant('c' + i, 'Scarlet Nantes Carrot', 'car-scarletnantes', [3, 2], slot, 2));
  const { GV7 } = load(carrots);
  const out = GV7.svg(bed);
  assert.ok(out.includes('class="gvp-countbg"'));
  assert.ok(out.includes('>6</text>'));
  assert.ok(!out.includes('class="gvp-glyph"'), 'dense cells drop glyphs');
});

test('planned marks stay hollow and faded next to growing ones', () => {
  const { GV7 } = load([
    plant('g1', 'Brandywine Pink Tomato', 'tom-brandywine', [0, 0], 0, 30),
    plant('p1', 'Brandywine Pink Tomato', 'tom-brandywine', [3, 7], 0, 30, 'Planned'),
  ]);
  const out = GV7.svg(bed);
  assert.ok(out.includes('stroke-dasharray="1.6 1.1"'), 'planned rim is dashed');
  assert.ok(out.includes('· planned · needs 30 in</title>'));
});
