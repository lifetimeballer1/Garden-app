// Micro-interactions guards: every shipped transition/animation duration
// stays within the 300ms budget, reduced motion collapses them, and the
// feedback hooks (sheet exit, toast pulse, task pop, planting pop) exist.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('index.html');
const plot = read('garden-plot.js');

function durationsMs(src) {
  const out = [];
  for (const m of src.matchAll(/(?:transition|animation)(?:-duration)?\s*:[^;}"']+/g)) {
    for (const d of m[0].matchAll(/(\d*\.?\d+)(ms|s)\b/g)) {
      out.push(d[2] === 's' ? Number(d[1]) * 1000 : Number(d[1]));
    }
  }
  return out;
}

test('no transition or animation exceeds the 300ms budget', () => {
  for (const [name, src] of [['index.html', html], ['garden-plot.js', plot]]) {
    const over = durationsMs(src).filter(ms => ms > 300);
    assert.deepEqual(over, [], name + ' has motion over 300ms: ' + over.join(','));
    assert.ok(durationsMs(src).length > 0, name + ' should declare some motion');
  }
  assert.ok(!html.includes('transition:width .4s'), 'progress bar must not animate width for 400ms');
  assert.ok(html.includes('--motion-slow:260ms'), 'motion budget token missing');
});

test('reduced motion collapses animation and transition durations', () => {
  assert.ok(html.includes('@media(prefers-reduced-motion:reduce)'));
  assert.ok(html.includes('animation-duration:.01ms!important;transition-duration:.01ms!important'),
    'global reduced-motion collapse missing');
  assert.ok(plot.includes('@media (prefers-reduced-motion: reduce){.gvp-just-planted'),
    'planting pop must honour reduced motion');
  assert.ok(html.includes("window.matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return}"),
    'sheet exit must be instant under reduced motion');
});

test('layout-animating transitions are gone', () => {
  assert.ok(!html.includes('transition:left'), 'switch knob must move by transform, not left');
  assert.ok(html.includes('.feature-switch input:checked + .feature-switch-track::after{transform:translate(20px,-50%)'));
  assert.ok(!html.includes('.top{transition:padding'), 'header must not animate padding on scroll');
  assert.ok(html.includes('transition:opacity 200ms'), 'toast must name its properties, not transition:all');
});

test('feedback hooks: sheet exit, toast pulse, task pop, planting pop', () => {
  assert.ok(html.includes('.modal.closing .sheet{animation:sheetOut 160ms'));
  assert.ok(html.includes("el.classList.add('pulse')"), 'replacement toast must pulse');
  assert.ok(html.includes("row.classList.add('just-done')"), 'completed task must pop');
  assert.ok(html.includes('data-task-id='), 'task rows need ids for post-render feedback');
  assert.ok(plot.includes('popPlanted([rec.id])'), 'planting a cell must pop the new mark');
  assert.ok(plot.includes('.gvp-just-planted{transform-box:fill-box'));
  assert.ok(html.includes("window.scrollTo({top:0,behavior:'auto'})"),
    'tab switches scroll instantly instead of swooping');
});
