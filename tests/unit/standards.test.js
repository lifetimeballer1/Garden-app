// Standards audit guards: inline-handler argument escaping, announced
// feedback, keyboard-operable tasks, label association, tap-target floor,
// reduced-motion scrolling, and the service-worker cache bump.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('index.html');

/* Pull the real esc/jsArg definitions out of index.html and evaluate them,
 * so the test exercises the shipped code, not a copy. */
function loadJsArg() {
  const escLine = (html.match(/const esc=[^\n]*/) || [])[0];
  const argLine = (html.match(/const jsArg=[^\n]*/) || [])[0];
  assert.ok(escLine && argLine, 'esc and jsArg must be defined in index.html');
  return new Function(escLine + '\n' + argLine + '\nreturn jsArg;')();
}

/* What the browser does with an attribute value before running the handler:
 * character references are decoded, then the result is parsed as JS. */
function decodeAttr(s) {
  return s.replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

test('jsArg round-trips hostile ids through an inline handler without breakout', () => {
  const jsArg = loadJsArg();
  const hostile = [
    "');alert(1);//",
    '");alert(1);//',
    "a'b\"c<d>&e",
    '</script><script>alert(1)</script>',
    'back\\slash\');alert(1)',
    'line\nbreak\');alert(1)',
    'tomato', '', null, undefined, 42
  ];
  for (const value of hostile) {
    const attr = 'fn(' + jsArg(value) + ')';
    assert.ok(!attr.includes('"'), 'no raw double quote may end the attribute: ' + attr);
    const handler = decodeAttr(attr);
    let received = null;
    new Function('fn', handler)(v => { received = v; });
    assert.equal(received, String(value ?? ''), 'handler must receive the exact id');
  }
});

test('no user/imported id is interpolated into an inline handler with esc() alone', () => {
  for (const file of ['index.html', 'garden-enhancements.js', 'garden-v5.js', 'plant-picker.js']) {
    const src = read(file);
    assert.ok(!/onclick="[^"]*\\''\s*\+\s*esc\(/.test(src), file + ': esc() in a quoted handler argument');
    assert.ok(!/onclick="[^"]*&quot;'\s*\+\s*esc\(/.test(src), file + ': esc() in a &quot; handler argument');
    assert.ok(!/onclick="[^"]*\$\{esc\(/.test(src), file + ': esc() in a template handler argument');
  }
  assert.ok(!read('garden-v5.js').includes("gv5Pile(\\''+p.id"), 'pile ids must go through jsArg');
  assert.ok(!html.includes("plantSave('${id"), 'plant id must go through jsArg');
});

test('toast feedback is announced and tasks are keyboard-operable', () => {
  assert.ok(html.includes('id="toast" role="status" aria-live="polite"'),
    'toast must be a live region');
  assert.ok(html.includes('<button type="button" class="check" aria-pressed='),
    'task check must be a real button with pressed state');
  assert.ok(html.includes("heading.focus({preventScroll:true})"),
    'tab changes must move focus to the new screen heading');
});

test('form labels are associated with their controls', () => {
  for (const file of ['index.html', 'garden-enhancements.js', 'garden-v4.js', 'garden-soil.js', 'garden-v5.js']) {
    const src = read(file);
    const bare = [...src.matchAll(/<label>([^<]*)<\/label><(input|select|textarea) id="([^"]+)"/g)];
    assert.deepEqual(bare.map(m => m[3]), [], file + ' has unassociated labels');
  }
});

test('tap targets meet the 44px floor and reduced motion covers JS scrolling', () => {
  assert.ok(html.includes('.pill{min-height:44px}'));
  assert.ok(html.includes('.week-detail .btn,.next-sowing .btn,.frost-banner.stale .btn{min-height:44px}'));
  assert.ok(html.includes('.task .check{width:44px;height:44px'));
  assert.ok(!read('garden-v5.js').includes('min-width:38px'), 'weekly check must not be 38px');
  assert.ok(html.includes("behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'"),
    'sheet focus scrolling must honour reduced motion');
});

test('service worker cache was bumped for the changed shell', () => {
  assert.ok(read('sw.js').includes("const CACHE = 'garden-ai-v87';")); // v86 standards + forms merge
});
