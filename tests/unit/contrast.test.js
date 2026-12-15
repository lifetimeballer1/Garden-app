// Colour/contrast swarm guards: computed WCAG contrast for every text
// token on every surface token, in both themes, straight from the shipped
// custom properties in index.html — plus the non-colour-only signals.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('index.html');

function tokens(selector) {
  const block = html.match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{([^}]*)\\}'));
  assert.ok(block, selector + ' token block must exist');
  const out = {};
  for (const [, name, value] of block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[name] = value.trim();
  return out;
}
const light = tokens(':root');
const night = { ...light, ...tokens('[data-theme="night"]') };

function rgb(value) {
  const v = value.trim().toLowerCase();
  const hex = v.match(/^#([0-9a-f]{6})$/);
  if (hex) return [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16));
  const short = v.match(/^#([0-9a-f]{3})$/);
  if (short) return [...short[1]].map(c => parseInt(c + c, 16));
  throw new Error('contrast guard only handles hex tokens, got: ' + value);
}
function luminance([r, g, b]) {
  const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function ratio(theme, fg, bg) {
  const [hi, lo] = [luminance(rgb(theme[fg])), luminance(rgb(theme[bg]))].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = ['--text', '--text-soft', '--muted', '--green', '--green2', '--green-deep',
  '--gold', '--blue', '--orange', '--red', '--soil', '--red-soft', '--orange-soft'];
const SURFACES = ['--bg', '--panel', '--panel2', '--panel-raise', '--panel-sunk',
  '--tag-bg', '--nav-active', '--btn-face', '--btn-face-hover',
  '--hero-1', '--hero-2', '--hero-3', '--top-bg', '--nav-bg'];

for (const [name, theme] of [['daylight', light], ['night', night]]) {
  test(name + ': every text token clears 4.5:1 on every surface token', () => {
    const failures = [];
    for (const fg of TEXT) for (const bg of SURFACES) {
      const r = ratio(theme, fg, bg);
      if (r < 4.5) failures.push(fg + ' on ' + bg + ' = ' + r.toFixed(2));
    }
    assert.deepEqual(failures, []);
  });

  test(name + ': paired foreground/background tokens clear 4.5:1', () => {
    const pairs = [
      ['--primary-contrast', '--btn-primary-1'],
      ['--primary-contrast', '--btn-primary-1-hover'],
      ['--primary-contrast', '--green-deep'],
      ['--primary-contrast', '--gold'], // ::selection
      ['--toast-ink', '--text'],
      ['--frost-text', '--frost-bg'],
      ['--red-soft', '--btn-danger-bg'],
      ['--muted', '--panel-sunk'], // ::placeholder on a field
      ['--muted', '--panel2'] // disabled button label
    ];
    for (const [fg, bg] of pairs) {
      assert.ok(ratio(theme, fg, bg) >= 4.5,
        fg + ' on ' + bg + ' = ' + ratio(theme, fg, bg).toFixed(2));
    }
  });

  test(name + ': control boundaries and focus clear 3:1 non-text contrast', () => {
    // --line-check borders fields, checkboxes, the switch and week checks.
    for (const bg of ['--bg', '--panel', '--panel2', '--panel-sunk']) {
      assert.ok(ratio(theme, '--line-check', bg) >= 3,
        '--line-check on ' + bg + ' = ' + ratio(theme, '--line-check', bg).toFixed(2));
    }
    // Focus outline is 2px solid var(--gold).
    for (const bg of ['--bg', '--panel', '--panel2']) {
      assert.ok(ratio(theme, '--gold', bg) >= 3,
        'focus gold on ' + bg + ' = ' + ratio(theme, '--gold', bg).toFixed(2));
    }
  });
}

test('no state is dimmed below readable contrast with opacity', () => {
  assert.ok(html.includes('::placeholder{color:var(--muted);opacity:1}'),
    'placeholder must not use the UA grey');
  assert.ok(html.includes('::selection{background:var(--gold);color:var(--primary-contrast)}'));
  assert.ok(html.includes('.task.done{opacity:1}'), 'done tasks stay readable');
  assert.ok(html.includes('.task.done .name{color:var(--muted)}'));
  assert.ok(html.includes('button:disabled,.btn:disabled,.gxbtn:disabled{opacity:1;'),
    'disabled labels (Added / In garden) stay readable');
  assert.ok(html.includes('.field input,.field select,.field textarea{border-color:var(--line-check)}'),
    'field boundaries must clear 3:1');
  assert.ok(!read('garden-soil.js').includes('opacity:.65'), 'soil done rows must not dim');
  assert.ok(!read('garden-v5.js').includes('opacity:.65'), 'weekly done rows must not dim');
  assert.ok(read('garden-soil.js').includes('border:1px solid var(--line-check)'),
    'soil check boundary must clear 3:1');
});

test('colour is never the only signal for status, watering or verdicts', () => {
  // Weather dot is decorative; the words beside it carry the state.
  assert.ok(html.includes('<i class="dot" id="dot" aria-hidden="true"></i><span id="status">'));
  // Crop/watering status chips render their word, and bad is its own hue.
  assert.ok(html.includes("crop-status '+(noHistory?'warn':m[1])"),
    'watering status chip renders its word');
  assert.ok(html.includes('.crop-status.bad{color:var(--red-soft);border-color:var(--red-line)}'));
  // Bed verdict lines render label + sentence, not just a coloured dot.
  const soil = read('garden-soil.js');
  assert.ok(soil.includes("esc(l.label)+'</b> '+esc(l.text)"), 'verdict label and text render');
  assert.ok(soil.includes('gs-chip">\'+esc(v.headline)'));
  // Current nav section and pressed states are programmatic, not just tinted.
  assert.ok(html.includes("x.setAttribute('aria-current','page')"));
  assert.ok(html.includes('aria-pressed="${done}"'), 'task done state is programmatic');
  assert.ok(read('plant-picker.js').includes('aria-pressed="'), 'category pill state is programmatic');
  // Forced-colours users still get boundaries and a filled done check.
  assert.ok(html.includes('@media(forced-colors:active)'));
  assert.ok(html.includes('@media(prefers-contrast:more)'));
});
