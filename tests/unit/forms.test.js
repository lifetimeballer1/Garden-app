// tests/unit/forms.test.js
// Forms standard: right keyboard/input type, inline errors beside the
// field (not a vanishing toast), sensible caps. Static checks over the
// shell sources; garden-plot.js is the visual/layout slice's file and
// its grid inputs already carry inputmode.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const SCOPED = ['index.html', 'garden-enhancements.js', 'garden-soil.js',
  'garden-v4.js', 'garden-v5.js', 'plant-picker.js'];

test('every literal number input asks for a numeric/decimal keyboard', () => {
  for (const file of SCOPED) {
    for (const tag of read(file).match(/<input[^>]*type="number"[^>]*/g) || []) {
      assert.match(tag, /inputmode="(numeric|decimal)"/, file + ': ' + tag.slice(0, 90));
    }
  }
});

test('soil field() helper derives inputmode from the step', () => {
  const src = read('garden-soil.js');
  const m = src.match(/function field\(label,id,type,value,extra\)\{[\s\S]*?\n\}/) ||
    src.match(/function field\(label,id,type,value,extra\)\{.*\}/);
  assert.ok(m, 'field() helper found');
  const esc = (x) => String(x == null ? '' : x);
  const obj = (x) => x && typeof x === 'object';
  const field = new Function('esc', 'obj', m[0] + ';return field;')(esc, obj);
  assert.match(field('pH', 'x-ph', 'number', '', { step: '0.1', min: '0', max: '14' }),
    /inputmode="decimal"/);
  assert.match(field('Temp', 'x-t', 'number', '', { step: '1' }), /inputmode="numeric"/);
  assert.match(field('Amount', 'x-a', 'number', '', { min: '0', step: 'any' }),
    /inputmode="decimal"/);
  assert.match(field('Lab', 'x-lab', 'text', ''), /autocomplete="off"/);
  assert.match(field('When', 'x-d', 'date', '2026-01-01'), /type="date"/);
});

test('inline error helper is announced, associated and clears on typing', () => {
  const html = read('index.html');
  assert.match(html, /function fieldError\(id,msg\)/);
  assert.match(html, /e\.className='field-error';e\.setAttribute\('role','alert'\)/);
  assert.match(html, /el\.setAttribute\('aria-invalid','true'\)/);
  assert.match(html, /el\.setAttribute\('aria-describedby',e\.id\)/);
  assert.match(html, /addEventListener\('input',\(\)=>clearFieldError\(id\),\{once:true\}\)/);
  assert.match(html, /window\.gardenFieldError=fieldError/);
  assert.match(html, /\.field-error\{color:var\(--red\)/);
});

test('required-field validation is inline, not toast-only', () => {
  const html = read('index.html');
  for (const call of ["fieldError('pn'", "fieldError('jx'", "fieldError('ra'",
    "fieldError('rd'", "fieldError('lat'", "fieldError('lon'", 'fieldError(inputId']) {
    assert.ok(html.includes(call), 'index.html wires ' + call);
  }
  const enh = read('garden-enhancements.js');
  for (const call of ["fieldErr('gh-crop'", "fieldErr('gh-amount'", "fieldErr('gh-date'",
    "fieldErr('gx1'", "fieldErr('sn'"]) {
    assert.ok(enh.includes(call), 'garden-enhancements.js wires ' + call);
  }
});

test('blank coordinates/rainfall are errors, never silently saved as 0', () => {
  const html = read('index.html');
  assert.match(html, /laRaw===''.*fieldError\('lat'/);
  assert.match(html, /loRaw===''.*fieldError\('lon'/);
  assert.match(html, /raw===''.*fieldError\('ra'/);
});

test('search and place fields get search keyboards and no autofill', () => {
  assert.match(read('plant-picker.js'), /id="pp-q" type="search" autocomplete="off"[^>]*enterkeyhint="search"/);
  const html = read('index.html');
  assert.equal((html.match(/enterkeyhint="search"/g) || []).length, 2,
    'setup + settings place queries');
});

test('seed quantity stays free text with an example; year is bounded', () => {
  const enh = read('garden-enhancements.js');
  assert.match(enh, /id="sq" maxlength="100"[^>]*placeholder="e\.g\. 2 packs/);
  assert.match(enh, /id="sy" type="number" inputmode="numeric" min="1990"/);
  assert.match(enh, /i\.accept = 'application\/json,\.json'/,
    'backup import still filters to JSON files');
});
