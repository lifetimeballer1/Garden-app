// tests/unit/seasons.test.js
// Season archive + rotation memory: snapshot building from fixture stores,
// family resolution incl. custom-crop unknown, the rotation predicate,
// verdict lookup, the wrap-up prompt, and backup round-trip with seasons
// present and absent (old backups still import).
const test = require('node:test');
const assert = require('node:assert/strict');
const GS = require('../../garden-seasons.js');
const B = require('../../garden-backup.js');

/* A miniature seed kit with the same shape as GV6: flat entries plus a
 * family(id) lookup, so resolution goes through the kit, not the entries. */
const FLAT = [
  { k: 'tom-brandywine', n: 'Brandywine Pink Tomato', c: 'Tomato', fam: 'nightshade' },
  { k: 'pep-jalapeno', n: 'Jalapeño Pepper', c: 'Pepper', fam: 'nightshade' },
  { k: 'kale-lacinato', n: 'Lacinato Kale', c: 'Kale', fam: 'brassica' },
  { k: 'let-pirat', n: 'Pirat Lettuce', c: 'Butterhead Lettuce', fam: 'leafy' },
  { k: 'aru-garden', n: 'Arugula', c: 'Arugula', fam: 'brassica' }
];
const KIT = {
  flat: FLAT,
  family(id) { const x = FLAT.find(f => f.k === id); return x ? x.fam : ''; }
};

const BEDS = [
  { id: 'bed-1', name: 'Bed 1' },
  { id: 'bed-2', name: 'Bed 2' }
];
const PLANTS = [
  { id: 'v6-tom-brandywine-abc', name: 'Brandywine Pink Tomato', stage: 'Finished', plantedDate: '2026-05-01', plotBedId: 'bed-2', plotBed: 'Bed 2' },
  { id: 'plot-1', name: 'Lacinato Kale', stage: 'Growing', plantedDate: '2026-04-10', plotBedId: 'bed-1', plotBed: 'Bed 1', plotKey: 'kale-lacinato' },
  { id: 'custom-1', name: "Grandma's mystery squash", stage: 'Finished', plantedDate: '2026-05-20', plotBed: 'Bed 1' },
  { id: 'plan-1', name: 'Jalapeño Pepper', stage: 'Planned', plantedDate: '2027-05-01', plotBedId: 'bed-2', plotBed: 'Bed 2', plotKey: 'pep-jalapeno' },
  { id: 'loose-1', name: 'Pirat Lettuce', stage: 'Finished', plantedDate: '2026-03-15' }
];
const HARVEST = [
  { crop: 'Brandywine Pink Tomato', bed: 'Bed 2', amount: 4, unit: 'lb', date: '2026-08-01' },
  { crop: 'Brandywine Pink Tomato', bed: 'Bed 2', amount: 2.5, unit: 'lb', date: '2026-07-20' },
  { crop: 'Brandywine Pink Tomato', bed: 'Bed 2', amount: 6, unit: 'count', date: '2026-08-15' },
  { crop: 'Lacinato Kale', bed: 'Whole garden', amount: 3, unit: 'baskets', date: '2026-06-01' },
  { crop: 'Arugula', bed: 'Bed 1', amount: 1, unit: 'lb', date: '2026-05-01' },
  { crop: 'Brandywine Pink Tomato', bed: 'Bed 2', amount: 9, unit: 'lb', date: '2025-08-01' }
];

function snapshot(verdicts) {
  return GS.buildSnapshot({
    year: 2026, wrappedAt: '2026-12-13',
    plants: PLANTS, beds: BEDS, harvest: HARVEST,
    verdicts: verdicts || { 'Brandywine Pink Tomato': 'great', 'Lacinato Kale': 'ok', Bogus: 'meh' },
    kit: KIT
  });
}

test('family resolution goes through the kit and custom crops stay unknown', () => {
  assert.equal(GS.resolveFamily({ plotKey: 'tom-brandywine', name: 'anything' }, KIT), 'nightshade');
  assert.equal(GS.resolveFamily({ id: 'v6-tom-brandywine-abc', name: 'renamed' }, KIT), 'nightshade');
  assert.equal(GS.resolveFamily({ name: 'Brandywine Pink Tomato' }, KIT), 'nightshade');
  assert.equal(GS.resolveFamily({ name: 'brandywine pink tomato' }, KIT), 'nightshade', 'case-insensitive');
  assert.equal(GS.resolveFamily({ name: 'Tomato' }, KIT), 'nightshade', 'common crop in one family');
  assert.equal(GS.resolveFamily({ name: "Grandma's mystery squash" }, KIT), '', 'custom crop: honest unknown');
  assert.equal(GS.resolveFamily({ name: 'Squash' }, KIT), '', 'no substring guessing');
  assert.equal(GS.resolveFamily({ name: 'Brandywine Pink Tomato' }, null), '', 'no kit, no guess');
});

test('snapshot groups crops by bed, pre-fills harvest, and keeps names frozen', () => {
  const snap = snapshot();
  assert.equal(snap.year, 2026);
  assert.equal(snap.wrappedAt, '2026-12-13');
  assert.deepEqual(snap.beds.map(b => b.bedName), ['Bed 1', 'Bed 2', 'Whole garden']);

  const bed2 = snap.beds.find(b => b.bedName === 'Bed 2');
  assert.equal(bed2.bedId, 'bed-2');
  assert.equal(bed2.crops.length, 1, 'the planned 2027 pepper is next season, not this archive');
  const tomato = bed2.crops[0];
  assert.equal(tomato.variety, 'Brandywine Pink Tomato');
  assert.equal(tomato.family, 'nightshade');
  assert.equal(tomato.planted, '2026-05-01');
  assert.equal(tomato.firstHarvest, '2026-07-20', 'earliest harvest in the wrap year');
  assert.deepEqual(tomato.harvestTotals, [{ amount: 6, unit: 'count' }, { amount: 6.5, unit: 'lb' }],
    'units kept separate, last year excluded');
  assert.equal(tomato.harvestTotal, null, 'no single total across units');
  assert.equal(tomato.harvestUnit, '');
  assert.equal(tomato.verdict, 'great');

  const bed1 = snap.beds.find(b => b.bedName === 'Bed 1');
  const kale = bed1.crops.find(c => c.variety === 'Lacinato Kale');
  assert.equal(kale.family, 'brassica');
  assert.equal(kale.harvestTotal, 3, 'whole-garden harvest attributed to its only bed');
  assert.equal(kale.harvestUnit, 'baskets');
  assert.equal(kale.verdict, 'ok');
  const custom = bed1.crops.find(c => c.name === "Grandma's mystery squash");
  assert.equal(custom.family, '', 'custom crop family is unknown, not guessed');
  assert.equal(custom.verdict, '', 'verdicts are skippable');
  const arugula = bed1.crops.find(c => c.variety === 'Arugula');
  assert.ok(arugula, 'a crop known only from the harvest log still appears');
  assert.equal(arugula.family, 'brassica');

  assert.deepEqual(snap.verdicts, { 'Brandywine Pink Tomato': 'great', 'Lacinato Kale': 'ok' },
    'invalid verdict words are dropped');
  assert.equal(PLANTS.length, 5, 'building a snapshot deletes nothing');
});

test('upsert replaces a re-wrapped year and never mutates the input', () => {
  const first = GS.upsertSeason([], snapshot());
  const again = GS.upsertSeason(first, snapshot({ 'Brandywine Pink Tomato': 'skip' }));
  assert.equal(again.length, 1, 're-wrapping 2026 updates it');
  assert.equal(again[0].verdicts['Brandywine Pink Tomato'], 'skip');
  assert.equal(first[0].verdicts['Brandywine Pink Tomato'], 'great', 'input untouched');
  const two = GS.upsertSeason(again, { year: 2025, wrappedAt: '2025-12-01', beds: [], verdicts: {} });
  assert.deepEqual(two.map(s => s.year), [2025, 2026], 'sorted by year');
  assert.equal(GS.latestSeason(two).year, 2026);
  assert.equal(GS.latestSeason(two, 2026).year, 2025, 'planning 2026 looks before it');
});

test('rotation warning fires only for a known family in the same bed last season', () => {
  const seasons = [snapshot()];
  const warn = GS.rotationWarning(seasons, { bedId: 'bed-2', bedName: 'Bed 2', family: 'nightshade', year: 2027 });
  assert.ok(warn);
  assert.equal(warn.year, 2026);
  assert.deepEqual(warn.crops, ['Brandywine Pink Tomato']);
  assert.match(warn.message, /Nightshades grew in Bed 2 in 2026/);
  assert.match(warn.message, /Another bed\?/);

  assert.equal(GS.rotationWarning(seasons, { bedId: 'bed-1', bedName: 'Bed 1', family: 'nightshade', year: 2027 }), null,
    'a different bed is the whole point of rotating');
  assert.equal(GS.rotationWarning(seasons, { bedId: 'bed-2', bedName: 'Bed 2', family: '', year: 2027 }), null,
    'unknown family never warns');
  assert.equal(GS.rotationWarning(seasons, { bedId: 'bed-9', bedName: 'Bed 2', family: 'nightshade', year: 2027 }), null,
    'a recreated bed with a new id is not the archived bed');
  assert.ok(GS.rotationWarning(seasons, { bedName: 'bed 2', family: 'nightshade', year: 2027 }),
    'name-only match still works for older records');
  assert.equal(GS.rotationWarning([], { bedId: 'bed-2', family: 'nightshade', year: 2027 }), null);
  assert.equal(GS.rotationWarning(seasons, { bedId: 'bed-2', family: 'nightshade', year: 2026 }), null,
    'the archived year itself is not "last season"');

  assert.deepEqual(GS.rotationBeds(seasons, 'brassica', 2027).map(b => b.bedName), ['Bed 1']);
  assert.deepEqual(GS.rotationBeds(seasons, '', 2027), []);
});

test('verdict lookup finds the most recent judgement and labels it plainly', () => {
  const seasons = [
    { year: 2025, wrappedAt: '2025-12-01', beds: [], verdicts: { 'Brandywine Pink Tomato': 'ok' } },
    snapshot()
  ];
  assert.deepEqual(GS.verdictFor(seasons, 'brandywine pink tomato'),
    { verdict: 'great', year: 2026, variety: 'brandywine pink tomato' });
  assert.equal(GS.verdictLabel(GS.verdictFor(seasons, 'Brandywine Pink Tomato')), '★ great in 2026');
  assert.equal(GS.verdictLabel(GS.verdictFor(seasons, 'Lacinato Kale')), 'ok in 2026');
  assert.equal(GS.verdictFor(seasons, 'Pirat Lettuce'), null, 'never judged, no label');
  assert.equal(GS.verdictLabel(null), '');
  const skipped = GS.upsertSeason(seasons, snapshot({ 'Brandywine Pink Tomato': 'skip' }));
  assert.equal(GS.verdictLabel(GS.verdictFor(skipped, 'Brandywine Pink Tomato')), 'skipped after 2026');
});

test('wrap-up prompt: Nov–Jan only, never for basics, off, dismissed, or archived', () => {
  const base = { plants: PLANTS, harvest: HARVEST, seasons: [], featureOn: true, preset: 'everything' };
  assert.equal(GS.shouldPrompt({ ...base, now: new Date(2026, 11, 13) }), true, 'December');
  assert.equal(GS.shouldPrompt({ ...base, now: new Date(2026, 10, 2) }), true, 'November');
  assert.equal(GS.shouldPrompt({ ...base, now: new Date(2027, 0, 15) }), true, 'January wraps 2026');
  assert.equal(GS.shouldPrompt({ ...base, now: new Date(2026, 6, 15) }), false, 'not in July');
  assert.equal(GS.shouldPrompt({ ...base, now: new Date(2026, 11, 13), preset: 'basics' }), false);
  assert.equal(GS.shouldPrompt({ ...base, now: new Date(2026, 11, 13), featureOn: false }), false);
  assert.equal(GS.shouldPrompt({ ...base, now: new Date(2026, 11, 13), dismissedYear: 2026 }), false);
  assert.equal(GS.shouldPrompt({ ...base, now: new Date(2027, 0, 15), dismissedYear: 2026 }), false,
    'dismissing in December also quiets January');
  assert.equal(GS.shouldPrompt({ ...base, now: new Date(2026, 11, 13), seasons: [snapshot()] }), false,
    'already archived');
  assert.equal(GS.shouldPrompt({ ...base, now: new Date(2026, 11, 13), plants: [], harvest: [] }), false,
    'nothing to wrap up');
  assert.equal(GS.wrapYearFor(new Date(2027, 0, 15)), 2026);
  assert.equal(GS.wrapYearFor(new Date(2026, 11, 13)), 2026);
});

test('backup round-trip carries seasons, and old backups without them still import', () => {
  const withSeasons = {
    version: 5, exported: '2026-12-13T00:00:00.000Z',
    garden: { plants: PLANTS },
    enhancements: { harvest: HARVEST, seasons: [snapshot()] },
    soil: { beds: BEDS }
  };
  const revived = JSON.parse(JSON.stringify(withSeasons));
  assert.deepEqual(GS.normalizeSeasons(revived.enhancements.seasons), [snapshot()],
    'seasons survive a JSON backup round-trip unchanged');
  const summary = B.summarize(revived);
  assert.equal(summary.enhancements.seasons, 1, 'import preview counts archived seasons');

  const oldBackup = JSON.parse(JSON.stringify({
    version: 5, garden: { plants: [] },
    enhancements: { harvest: [], pests: [] }, soil: { beds: [] }
  }));
  assert.deepEqual(GS.normalizeSeasons(oldBackup.enhancements.seasons), [],
    'a backup from before seasons imports with an empty archive');
  assert.equal(B.summarize(oldBackup).enhancements.seasons, 0);
  assert.deepEqual(GS.normalizeSeasons('garbage'), []);
  assert.deepEqual(GS.normalizeSeasons([{ year: 'x' }, null, { year: 2026, beds: 'no' }]),
    [{ year: 2026, wrappedAt: '', beds: [], verdicts: {} }],
    'malformed entries are cleaned, not fatal');
});
