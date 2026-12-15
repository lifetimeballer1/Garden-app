'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../../garden-generator.js');
const L = require('../../garden-layout.js');

const beds = [
  { id: 'bed-a', name: 'Bed A', l: 8, w: 4, north: 'top' },
  { id: 'bed-b', name: 'Bed B', l: 8, w: 4, north: 'top' }
];
const plants = [
  { id: 'p1', name: 'Tomato', stage: 'Growing', plotBedId: 'bed-a', plotBed: 'Bed A', plotCell: [0, 0], plotSlot: 0 },
  { id: 'p2', name: 'Lettuce', stage: 'Planned', plotBedId: 'bed-a', plotBed: 'Bed A', plotCell: [1, 0], plotSlot: 0 },
  { id: 'p3', name: 'Kale', stage: 'Planned', plotBedId: 'bed-b', plotBed: 'Bed B', plotCell: [0, 0], plotSlot: 0 },
  { id: 'p4', name: 'Unplotted', stage: 'Planned' }
];
function draft(over) {
  return Object.assign({
    mode: 'beds', bedIds: { 'bed-a': true }, sizeName: 'Garden',
    sizeW: '', sizeL: '', existingMode: 'keep',
    seeds: [{ source: 'manual', name: 'Mystery Greens', qtyText: '', want: '4', spacing: '6' }]
  }, over || {});
}

test('inventory rows carry the free-text quantity through untouched', () => {
  const rows = G.inventoryRows({ seeds: [
    { name: 'Cherokee Purple', qty: '2 packets' },
    { name: '  ', qty: '50 seeds' },
    null,
    { name: 'Scarlet Nantes', qty: '' }
  ] });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].qtyText, '2 packets');
  assert.equal(G.seedEntry(rows[0]).qty, '2 packets');
  assert.equal('qty' in G.seedEntry(rows[1]), false);
});

test('seedEntry: blank want stays blank (suggested), typed spacing passes as-is', () => {
  const e = G.seedEntry({ name: 'X', qtyText: '', want: '', spacing: '18' });
  assert.equal('want' in e, false);
  assert.equal(e.sp, 18);
  assert.equal(G.seedEntry({ name: 'X', want: '3.9', spacing: '' }).want, 3);
});

test('keep mode (default) removes nothing and plans around existing plants', () => {
  const d = draft();
  assert.deepEqual(G.removalsFor(d, beds, plants), []);
  const input = G.buildInput(d, beds, plants);
  assert.equal(input.beds.length, 1);
  assert.deepEqual(input.beds[0].existing.map(p => p.id), ['p1', 'p2']);
});

test('replace modes name exactly what would be removed, chosen beds only', () => {
  assert.deepEqual(
    G.removalsFor(draft({ existingMode: 'replacePlanned' }), G.chosenBeds(draft(), beds), plants).map(p => p.id),
    ['p2']);
  assert.deepEqual(
    G.removalsFor(draft({ existingMode: 'replaceAll' }), G.chosenBeds(draft(), beds), plants).map(p => p.id),
    ['p1', 'p2']);
  /* Preview excludes what a replace would remove, so preview == apply. */
  const input = G.buildInput(draft({ existingMode: 'replacePlanned' }), beds, plants);
  assert.deepEqual(input.beds[0].existing.map(p => p.id), ['p1']);
  /* Size mode never removes: it creates a new bed. */
  assert.deepEqual(G.removalsFor(draft({ mode: 'size', existingMode: 'replaceAll' }), beds, plants), []);
});

test('validation is plain-words and never guesses an unknown variety', () => {
  assert.ok(G.validateDraft(draft({ seeds: [] }), beds).some(e => /at least one seed/.test(e)));
  assert.ok(G.validateDraft(draft({ bedIds: {} }), beds).some(e => /at least one bed/.test(e)));
  assert.ok(G.validateDraft(draft({ mode: 'size', sizeW: '', sizeL: '8' }), beds)
    .some(e => /width and length/.test(e)));
  assert.ok(G.validateDraft(draft({ mode: 'size', sizeName: 'Bed A', sizeW: '4', sizeL: '8' }), beds)
    .some(e => /already have a bed/.test(e)));
  assert.ok(G.validateDraft(draft({ seeds: [{ name: 'X', want: 'many', spacing: '' }] }), beds)
    .some(e => /plants wanted must be a number/.test(e)));
  /* Unknown variety with no spacing is valid input: engine leaves it out. */
  const d = draft({ seeds: [{ source: 'manual', name: 'Zebra Melon X9', qtyText: '', want: '2', spacing: '' }] });
  assert.deepEqual(G.validateDraft(d, beds), []);
  const result = L.generate(G.buildInput(d, beds, plants));
  assert.equal(result.totals.placed, 0);
  assert.equal(result.leftOut[0].reason, 'unknown-spacing');
});

test('whole flow: inventory + manual seeds into chosen beds, left-out explained', () => {
  const catalog = [
    { k: 'tom-x', n: 'Cherokee Purple', c: 'Tomato', e: '🍅', sp: 24, fam: 'nightshade', dtm: [70, 80] },
    { k: 'let-x', n: 'Butterhead', c: 'Lettuce', e: '🥬', sp: 8, fam: 'aster', dtm: [45, 55] }
  ];
  const d = draft({
    bedIds: { 'bed-a': true, 'bed-b': true },
    seeds: G.inventoryRows({ seeds: [{ name: 'Cherokee Purple', qty: '1 packet' }] })
      .concat([{ source: 'kit', k: 'let-x', name: 'Butterhead', qtyText: '', want: '6', spacing: '' }])
      .concat([{ source: 'manual', name: 'Unknown Herb', qtyText: '', want: '3', spacing: '' }])
  });
  const input = G.buildInput(d, beds, []);
  input.catalog = catalog;
  const result = L.generate(input);
  assert.ok(result.placements.length > 0);
  assert.ok(result.leftOut.some(l => l.name === 'Unknown Herb' && l.reason === 'unknown-spacing'));
  const tomato = result.summaries.find(s => s.name === 'Cherokee Purple');
  assert.equal(tomato.quantityUnknown, true, 'packet count never becomes a seed count');
  assert.equal(tomato.suggested, true);
});

test('placementRecord mirrors the bed-editor record shape; custom gets no invented dates', () => {
  const placement = {
    k: 'tom-x', plotKey: 'tom-x', name: 'Cherokee Purple', emoji: '🍅',
    bedId: 'bed-a', bedName: 'Bed A', plotCell: [1, 2], plotSlot: 13,
    plotSpacing: 24, spacingIn: 24
  };
  const variety = { k: 'tom-x', n: 'Cherokee Purple', e: '🍅', d: 18, w: 1.5, sun: 'Full sun', g: 7, dtm: [70, 80], harv: 'Pick ripe.' };
  const plan = { out: new Date(2026, 4, 1), h0: new Date(2026, 6, 20) };
  const rec = G.placementRecord(placement, variety, plan, 'x-0');
  assert.equal(rec.stage, 'Planned');
  assert.equal(rec.plotBedId, 'bed-a');
  assert.deepEqual(rec.plotCell, [1, 2]);
  assert.equal(rec.plotSlotV, 2);
  assert.equal(rec.plantedDate, '2026-05-01');
  assert.match(rec.notes, /starting point/);

  const custom = G.placementRecord(
    Object.assign({}, placement, { k: null, plotKey: null, name: 'Mystery Greens' }),
    null, null, 'x-1');
  assert.equal(custom.plantedDate, '');
  assert.equal(custom.harvestDate, '');
  assert.equal('plotKey' in custom, false);
});

test('applyToPlants drops only confirmed ids and preserves everything else', () => {
  const records = [{ id: 'gen-1', name: 'New' }];
  const out = G.applyToPlants(plants, records, ['p2']);
  assert.deepEqual(out.map(p => p.id), ['p1', 'p3', 'p4', 'gen-1']);
  assert.equal(plants.length, 4, 'input array is not mutated');
  assert.deepEqual(G.applyToPlants(plants, records, []).map(p => p.id),
    ['p1', 'p2', 'p3', 'p4', 'gen-1']);
});
