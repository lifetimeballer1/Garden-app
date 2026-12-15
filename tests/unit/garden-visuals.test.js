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
  { k: 'chard-rainbow', n: 'Rainbow Blend Chard', c: 'Swiss Chard', e: '🥬', sp: 8, dtm: [50, 60] },
  { k: 'let-greentowers', n: 'Green Towers Romaine', c: 'Romaine', e: '🥬', sp: 11, dtm: [60, 70] },
  { k: 'pep-jalapeno', n: 'Jalapeño Pepper', c: 'Pepper', e: '🌶', sp: 15, dtm: [70, 80] },
  { k: 'cuc-marketmore', n: 'Marketmore Cucumber', c: 'Cucumber', e: '🥒', sp: 18, dtm: [55, 65] },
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

test('glyph kinds are per crop, separating crops that share one emoji', () => {
  const { GV7 } = load([]);
  const kind = (name, key) => GV7.glyphKindOf({ name, plotKey: key });
  assert.equal(kind('Lacinato Kale', 'kale-lacinato'), 'kale');
  assert.equal(kind('Pirat Lettuce', 'let-pirat'), 'lettuce');
  assert.equal(kind('Rainbow Blend Chard', 'chard-rainbow'), 'chard');
  assert.equal(kind('Green Towers Romaine', 'let-greentowers'), 'romaine');
  assert.equal(kind('Scarlet Nantes Carrot', 'car-scarletnantes'), 'carrot');
  assert.equal(kind('Cherry Belle Radish', 'rad-cherrybelle'), 'radish');
  assert.equal(kind('Brandywine Pink Tomato', 'tom-brandywine'), 'tomato');
  assert.equal(kind('Jalapeño Pepper', 'pep-jalapeno'), 'chili');
  assert.equal(kind('Marketmore Cucumber', 'cuc-marketmore'), 'cucumber');
  assert.equal(kind('Golden Bantam Corn', 'cor-goldenbantam'), 'corn');
  assert.equal(kind('Genovese Basil', 'bas-genovese'), 'basil');
  assert.equal(kind('Mystery Crop', ''), 'sprout', 'unknown crops get the sprout fallback');
});

test('lettuce, chard and kale draw three different vegetables', () => {
  const { GV7 } = load([
    plant('k1', 'Lacinato Kale', 'kale-lacinato', [0, 0], 0, 15),
    plant('l1', 'Pirat Lettuce', 'let-pirat', [1, 0], 0, 10),
    plant('ch1', 'Rainbow Blend Chard', 'chard-rainbow', [2, 0], 0, 8),
    plant('t1', 'Brandywine Pink Tomato', 'tom-brandywine', [3, 0], 0, 30),
  ]);
  const out = GV7.svg(bed);
  const glyphs = out.match(/<g class="gvp-glyph"[^>]*>.*?<\/g>/g) || [];
  assert.equal(glyphs.length, 4);
  assert.equal(new Set(glyphs.map(g => g.replace(/translate\([^)]*\)/, ''))).size, 4,
    'each crop glyph is distinct artwork, not one leaf recoloured');
  assert.ok(out.includes('fill="#d63a2e"'), 'tomato is a red fruit');
  assert.ok(out.includes('stroke="#c93a4a"') && out.includes('stroke="#e8a13a"'),
    'chard carries coloured stems');
  assert.ok(out.includes('fill="#527f8a"'), 'kale is blue-green and frilly');
  assert.ok(out.includes('fill="#d9f0b8"'), 'lettuce has a pale head');
});

test('growing kale keeps its blue-green colour, never solid white', () => {
  const { GV7 } = load([plant('k1', 'Lacinato Kale', 'kale-lacinato', [0, 0], 0, 15)]);
  const out = GV7.svg(bed);
  assert.ok(out.includes('class="gvp-mark " data-pid="k1"'), 'kale mark renders');
  assert.ok(/data-pid="k1"[^>]*fill="#4a7580"/.test(out), 'mark disc is kale blue-green');
  assert.ok(!out.includes('stroke="rgba(255,252,244,.9)"'), 'no white rim washing out the crop');
  const canopy = out.slice(out.indexOf('id="gvp-canopy"'), out.indexOf('id="gvp-softshadow"'));
  assert.ok(canopy.includes('stop-opacity=".16"') && !canopy.includes('stop-opacity=".42"'),
    'canopy highlight stays subtle');
});

test('soil, timber frame, ground, compass and name plate are drawn', () => {
  const { GV7, css } = load([]);
  const out = GV7.svg(bed);
  for (const hook of ['gvp-soiltex', 'gvp-furrow', 'gvp-sun', 'gvp-grain', 'gvp-ground',
    'gvp-bedshadow', 'gvp-seam', 'gvp-post', 'gvp-postring', 'gvp-compass', 'gvp-plate']) {
    assert.ok(out.includes(hook), 'missing visual hook ' + hook);
  }
  assert.ok(out.includes('style="stop-color:var(--map-soil-top,#a37f56)"'),
    'soil keeps the shared theme token via style with a fallback (var() is invalid in a presentation attribute)');
  assert.ok(out.includes('class="gvp-furtrough"') && out.includes('class="gvp-furcrest"'),
    'furrows have explicit trough and crest lines in every theme');
  assert.ok(css.includes('[data-theme="night"] .gvp-furtrough'), 'night furrows stay visible on dark soil');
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
