'use strict';
// Typography guard: UI text must not drop below 12px at the default
// root size, and the scale must be rem-based so it honours the
// reader's browser text-size setting. Earlier px rules in index.html
// are superseded by the typography block at the end of the stylesheet,
// so this test checks that block covers every selector that used to
// sit below 12px. SVG bed-map labels in garden-plot.js are viewBox
// units (scaled with the map), not CSS px, and are exempt.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..', '..');
const read = (n) => fs.readFileSync(path.join(root, n), 'utf8');
const html = read('index.html');
const block = html.slice(html.indexOf('/* Typography swarm'));

test('exactly one h1, and it is the brand', () => {
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.match(html, /<h1 class="brand">Garden <span>AI<\/span><\/h1>/);
});

test('rem type scale with a 12px-equivalent label floor', () => {
  assert.match(block, /--fs-label:\.75rem/);
  assert.match(block, /html\{font-size:100%;-webkit-text-size-adjust:100%;text-size-adjust:100%\}/);
  assert.match(block, /body\{font-size:var\(--fs-lead\);line-height:1\.5\}/);
  // No sub-12px size may be (re)introduced inside the typography block.
  for (const m of block.matchAll(/font-size:([0-9.]+)(px|rem)/g)) {
    const px = m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1]);
    assert.ok(px >= 12, `font-size ${m[0]} is below the 12px floor`);
  }
});

test('every formerly-tiny selector is raised to the label floor', () => {
  const raised = [
    '.sub', '.eyebrow', '.label', '.section', '.field label',
    '.focus-eyebrow', '.season-ribbon', '.stat-row .stat .label',
    '.tag', '.where', '.crop-status', '.crop-count',
    '.crop-facts span', '.crop-signal', '.crop-tile b', '.day b',
    '.day small', '.task-why>summary', '.status', '.nav button',
    '.stat-row .stat .small',
  ];
  for (const sel of raised) {
    assert.ok(block.includes(sel), sel + ' missing from typography block');
  }
  assert.match(block, /font-size:var\(--fs-label\)/);
});

test('inputs stay at 1rem so iOS does not zoom on focus', () => {
  assert.match(block, /input,select,textarea\{font-size:1rem\}/);
});

test('injected garden/soil label styles use the rem floor too', () => {
  assert.match(read('garden-plot.js'), /\.gvp-stat span\{display:block;font-size:\.75rem/);
  assert.match(read('garden-plot.js'), /\.gvp-stat b small\{[^}]*font-size:\.75rem/);
  assert.match(read('garden-soil.js'), /\.gs-chip\{[^}]*font-size:\.75rem/);
});
