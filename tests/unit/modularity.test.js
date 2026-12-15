// tests/unit/modularity.test.js
// Module-boundary guards (see docs/MODULARITY.md). These pin the contracts
// that keep the no-build, script-tag architecture honest as files grow:
// pure engines stay pure and Node-loadable, load order in index.html
// respects dependencies, and every shipped script is precached offline.
// They deliberately do not cap file sizes: a size ceiling in CI would
// block legitimate feature work in other slices; size is a review trigger
// documented in docs/MODULARITY.md instead.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('index.html');
const sw = read('sw.js');

/* Engines with no DOM/storage/host-state access. Each must load in Node
 * (UMD module.exports) so its rules are unit-testable without a browser.
 * garden-todo.js is excluded on purpose: its factory also wires the host
 * tasks() override when window exists (documented in docs/MODULARITY.md). */
const PURE_ENGINES = [
  'garden-features.js',
  'garden-location.js',
  'garden-backup.js',
  'garden-calendar.js',
  'garden-seasons.js',
  'garden-watering.js',
  'garden-bed-verdict.js',
  'garden-sun.js'
];

test('pure engines touch no DOM or storage and load in Node', () => {
  for (const file of PURE_ENGINES) {
    const source = read(file);
    assert.ok(!/\bdocument\s*\./.test(source), file + ' must not touch the DOM');
    assert.ok(!/\blocalStorage\b/.test(source), file + ' must not touch storage');
    const api = require(path.join(root, file));
    assert.ok(api && typeof api === 'object' && Object.keys(api).length > 0,
      file + ' must export its API for Node tests');
  }
});

test('the sun engine lives in garden-sun.js, not duplicated in the plot', () => {
  const plot = read('garden-plot.js');
  assert.ok(!plot.includes('23.44'), 'declination maths must not creep back into garden-plot.js');
  assert.ok(plot.includes('window.GardenSun.shadeZones'), 'plot must delegate shade zones to the engine');
  assert.ok(plot.includes('window.GardenSun.sunAt'), 'plot must delegate sun position to the engine');
  assert.ok(read('garden-sun.js').includes('23.44'), 'garden-sun.js owns the declination maths');
});

const scriptTags = [...html.matchAll(/<script\b([^>]*)>/gi)].map(m => m[1]);
const scriptSrcs = scriptTags
  .map(attrs => (attrs.match(/\bsrc=["']([^"']+)["']/) || [])[1])
  .filter(Boolean)
  .map(src => src.replace(/^\.\//, ''));

test('every script index.html loads exists and is precached by the service worker', () => {
  assert.ok(scriptSrcs.length >= 18, 'expected the full module set, got ' + scriptSrcs.length);
  for (const src of scriptSrcs) {
    assert.ok(fs.existsSync(path.join(root, src)), 'missing script file: ' + src);
    assert.ok(sw.includes("'./" + src + "'"), src + ' must be in the sw.js precache shell');
  }
});

test('load order: pure engines before the inline host, sun before plot', () => {
  const inlineAt = html.indexOf('<script>\nconst KEY=');
  assert.ok(inlineAt > 0, 'inline host script not found');
  for (const file of ['garden-features.js', 'garden-location.js', 'garden-backup.js',
    'garden-calendar.js', 'garden-seasons.js', 'garden-watering.js', 'garden-sun.js']) {
    const at = html.indexOf('./' + file);
    assert.ok(at > 0 && at < inlineAt, file + ' must load before the inline host script');
  }
  assert.ok(html.indexOf('./garden-sun.js') < html.indexOf('./garden-plot.js'),
    'garden-plot.js reads window.GardenSun at load, so garden-sun.js must come first');
  assert.ok(html.indexOf('./garden-seedkit.js') < html.indexOf('./garden-plot.js'),
    'garden-plot.js reads the seed kit (window.GV6), so garden-seedkit.js must come first');
});
