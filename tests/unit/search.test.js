// Search/filter standard: instant, forgiving (case/partial/diacritics,
// word order, plurals, synonyms, kind/family), honest no-results, counts
// and a clear control on every searchable list.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

/* Load the real picker against a tiny catalogue so entries()/haystack and
 * searchMatches are the shipped code, not a copy. */
function loadPicker() {
  const window = {
    addEventListener() {},
    S: { plants: [] },
    GV4: { DB: [
      ['tom-chocolate', 'Chocolate Cherry Tomato', '🍅', 18, 30, 'Full sun', 6, 6.8, 6, 70, 7, 2, 1.5, ''],
      ['pep-jalapeno', 'Jalapeño Pepper', '🌶', 12, 15, 'Full sun', 6, 6.8, 10, 70, 8, 2, 1, ''],
      ['egg-rosabianca', 'Rosa Bianca Eggplant', '🍆', 12, 21, 'Full sun', 6, 6.8, 10, 75, 8, 2, 1.5, ''],
      ['chard-rainbow', 'Rainbow Blend Chard', '🥬', 8, 8, 'Part sun', 6, 7, 5, 50, 4, -2, 1, ''],
      ['oni-tokyolong', 'Tokyo Long White Bunching Onion', '🧅', 6, 2, 'Full sun', 6, 7, 9, 65, 99, -4, 1, '']
    ] },
    GV6: { flat: [
      { k: 'tom-chocolate', c: 'Tomato', fam: 'nightshade' },
      { k: 'pep-jalapeno', c: 'Pepper', fam: 'nightshade' },
      { k: 'egg-rosabianca', c: 'Eggplant', fam: 'nightshade' },
      { k: 'chard-rainbow', c: 'Swiss Chard', fam: 'leafy' },
      { k: 'oni-tokyolong', c: 'Bunching Onion', fam: 'root' }
    ] }
  };
  vm.runInNewContext(read('plant-picker.js'), { window, document: { getElementById: () => null }, console });
  return window.PlantPicker;
}

test('picker search is case/partial/diacritic forgiving and word-order free', () => {
  const picker = loadPicker();
  const byName = q => [...picker.entries()].filter(e => picker.searchMatches(e.hay, q)).map(e => e.name);
  assert.deepEqual(byName('TOM'), ['Chocolate Cherry Tomato']);
  assert.deepEqual(byName('tomato cherry'), ['Chocolate Cherry Tomato']);
  assert.deepEqual(byName('jalapeno'), ['Jalapeño Pepper']);
  assert.deepEqual(byName('jalapeño'), ['Jalapeño Pepper']);
  assert.deepEqual(byName('  cherry   tomato  '), ['Chocolate Cherry Tomato']);
  assert.deepEqual(byName(''), [...picker.entries()].map(e => e.name));
});

test('picker search stems plurals and expands synonyms/kind/family', () => {
  const picker = loadPicker();
  const byName = q => [...picker.entries()].filter(e => picker.searchMatches(e.hay, q)).map(e => e.name);
  assert.deepEqual(byName('tomatoes'), ['Chocolate Cherry Tomato']);
  assert.deepEqual(byName('peppers'), ['Jalapeño Pepper']);
  assert.deepEqual(byName('aubergine'), ['Rosa Bianca Eggplant']);
  assert.deepEqual(byName('swiss'), ['Rainbow Blend Chard'], 'kind/common name is searchable');
  assert.deepEqual(byName('nightshade'), ['Chocolate Cherry Tomato', 'Jalapeño Pepper', 'Rosa Bianca Eggplant'],
    'seed-kit family is searchable');
  assert.deepEqual(byName('green onion'), ['Tokyo Long White Bunching Onion']);
  assert.deepEqual(byName('scallions'), ['Tokyo Long White Bunching Onion']);
  assert.deepEqual(byName('greens'), ['Rainbow Blend Chard'], 'category alias is searchable');
  assert.deepEqual(byName('part sun'), ['Rainbow Blend Chard']);
  assert.deepEqual(byName('zzqx'), [], 'no match stays no match');
});

test('every searchable list has a count, a clear control and honest no-results', () => {
  const picker = read('plant-picker.js');
  assert.ok(picker.includes('role="status">Showing '), 'picker announces its result count');
  assert.ok(picker.includes('id="pp-clear"'), 'picker has a clear button');
  assert.ok(picker.includes('No plants match'), 'picker no-results state');
  assert.ok(picker.includes('data-pp-clear'), 'picker no-results offers clearing');

  const html = read('index.html');
  assert.ok(html.includes('id="journal-q"'), 'journal is searchable');
  assert.ok(html.includes('id="journal-count"'), 'journal shows a result count');
  assert.ok(html.includes('No notes match'), 'journal no-results distinguishes no-match from no-notes');
  assert.ok(html.includes('No notes yet'), 'journal empty state is preserved');

  const gx = read('garden-enhancements.js');
  assert.ok(gx.includes("searchFieldHtml('gx-record-q'"), 'record logs are searchable');
  assert.ok(gx.includes("searchFieldHtml('gx-seed-q'"), 'seed inventory is searchable');
  assert.ok(gx.includes('saved '), 'record no-results says records are still saved');
  assert.ok(gx.includes('No records yet'), 'record empty state is preserved');
  assert.ok(gx.includes('No seeds tracked'), 'seed empty state is preserved');
});
