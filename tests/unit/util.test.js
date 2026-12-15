// Shared helpers (garden-util.js): the one esc/jsArg/date implementation
// every UI module aliases. Guards against the copy-paste drifting back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const util = require(path.join(root, 'garden-util.js'));

test('esc escapes all five HTML-significant characters and nullish values', () => {
  assert.equal(util.esc(`a&b<c>d"e'f`), 'a&amp;b&lt;c&gt;d&quot;e&#39;f');
  assert.equal(util.esc(null), '');
  assert.equal(util.esc(undefined), '');
  assert.equal(util.esc(0), '0');
  assert.equal(util.esc('plain tomato'), 'plain tomato');
});

test('jsArg JSON-encodes then escapes, so ids cannot break out of a handler', () => {
  assert.equal(util.jsArg('tomato'), '&quot;tomato&quot;');
  assert.equal(util.jsArg(null), '&quot;&quot;');
  assert.ok(!util.jsArg(`');alert(1);//`).includes("'"));
  assert.ok(!util.jsArg('a"b').includes('"'));
});

test('isObj/arr guards match the copies they replaced', () => {
  assert.equal(util.isObj({}), true);
  assert.equal(util.isObj([]), false);
  assert.equal(util.isObj(null), false);
  assert.equal(util.isObj('x'), false);
  const list = [1, 2];
  assert.equal(util.arr(list), list);
  assert.deepEqual(util.arr('nope'), []);
  assert.deepEqual(util.arr(null), []);
});

test('isoDate/todayStr format the local calendar date, zero-padded', () => {
  assert.equal(util.isoDate(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(util.isoDate(new Date(2026, 11, 31, 0, 1)), '2026-12-31');
  assert.match(util.todayStr(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(util.todayStr(), util.isoDate(new Date()));
});

test('esc is defined once, in garden-util.js; UI modules alias it', () => {
  const uiModules = [
    'garden-enhancements.js', 'garden-v4.js', 'garden-v5.js',
    'garden-seedkit.js', 'garden-plot.js', 'plant-picker.js',
    'garden-soil.js', 'garden-season-archive.js'
  ];
  for (const file of uiModules) {
    const src = read(file);
    assert.ok(!/function esc\s*\(/.test(src), file + ' must not redefine esc');
    assert.ok(src.includes('window.GardenUtil.esc'), file + ' must alias GardenUtil.esc');
  }
  assert.ok(!/function esc\s*\(|const esc\s*=\s*x\s*=>/.test(read('index.html')),
    'index.html must not redefine esc');
  assert.ok(read('index.html').includes('const esc=window.GardenUtil.esc;'));
});

test('garden-util loads before the host script and is precached', () => {
  const html = read('index.html');
  const utilAt = html.indexOf('./garden-util.js');
  assert.ok(utilAt > -1, 'index.html must load garden-util.js');
  assert.ok(utilAt < html.indexOf('./garden-features.js'),
    'garden-util.js must load before the other modules');
  assert.ok(utilAt < html.indexOf('const KEY='),
    'garden-util.js must load before the inline host script');
  assert.ok(read('sw.js').includes("'./garden-util.js'"),
    'offline shell must precache garden-util.js');
});

test('v3 rescue loader only fires for shells missing the toolkit', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("if (!text.includes('garden-enhancements.js'))"),
    'sw.js must guard injection on the toolkit, not the v3 tag');
  const shim = read('garden-enhancements-v3.js');
  assert.ok(shim.includes("load('./garden-util.js'"),
    'rescue loader must load shared helpers before the toolkit');
  assert.ok(shim.indexOf("load('./garden-util.js'") > -1 &&
    shim.indexOf("load('./garden-util.js'") < shim.lastIndexOf("load('./garden-enhancements.js')"),
    'helpers must load before the toolkit in the rescue path');
});
