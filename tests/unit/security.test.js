// Security slice guards: CSP scope, hostile imported-backup keys/strings,
// CSV formula injection, ICS line injection, and handler-argument encoding.
// User/imported strings are untrusted input, even though they usually come
// from the gardener's own backup file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('index.html');
const Backup = require('../../garden-backup.js');
const Calendar = require('../../garden-calendar.js');

test('CSP limits the app to its own files plus Open-Meteo', () => {
  const m = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  assert.ok(m, 'index.html must carry a CSP meta');
  const csp = m[1];
  assert.ok(csp.includes("default-src 'self'"));
  assert.ok(csp.includes("object-src 'none'"));
  assert.ok(csp.includes("base-uri 'self'"));
  assert.ok(csp.includes('connect-src'));
  assert.ok(csp.includes('https://api.open-meteo.com'));
  assert.ok(csp.includes('https://geocoding-api.open-meteo.com'));
  // No wildcard or scheme-wide source that would reopen exfiltration.
  assert.ok(!/(^|[;\s])\*(?=[;\s]|$)/.test(csp), 'no wildcard source: ' + csp);
  assert.ok(!csp.includes('unsafe-eval'), 'eval must stay blocked');
  // The policy must come before the inline stylesheet it governs.
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<style>'));
});

test('network calls go only to Open-Meteo, with encoded/numeric parameters', () => {
  const files = fs.readdirSync(root).filter(f => f.endsWith('.js') && f !== 'playwright.config.js');
  const urls = [];
  for (const f of files.concat('index.html')) {
    for (const match of read(f).matchAll(/https?:\/\/[A-Za-z0-9.-]+/g)) urls.push(match[0]);
  }
  assert.deepEqual([...new Set(urls)].sort(), [
    'https://api.open-meteo.com',
    'https://geocoding-api.open-meteo.com'
  ]);
  assert.ok(read('garden-location.js').includes('encodeURIComponent'),
    'geocoding query must be URL-encoded');
  assert.ok(!/eval\(|new Function/.test(files.map(read).join('\n') + html),
    'no eval of user data anywhere in the shell');
});

test('deepMerge refuses __proto__/constructor keys from a hostile backup', () => {
  const start = html.indexOf('function deepMerge(a,b)');
  const end = html.indexOf('return o}', start);
  assert.ok(start >= 0 && end > start, 'deepMerge must be defined in index.html');
  const deepMerge = new Function(html.slice(start, end + 'return o}'.length) + '\nreturn deepMerge;')();
  const defaults = { settings: { city: 'Rogersville, Alabama', features: { compost: true } }, plants: [] };
  const hostile = JSON.parse('{"settings":{"city":"<img src=x onerror=alert(1)>",' +
    '"__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted":"yes"}}},' +
    '"__proto__":{"polluted":"yes"},"plants":[{"id":"\\u0027);alert(1);//","name":"<script>alert(1)</script>"}]}');
  const merged = deepMerge(defaults, hostile);
  assert.equal({}.polluted, undefined, 'Object.prototype must not be polluted');
  assert.equal(merged.settings.city, '<img src=x onerror=alert(1)>',
    'hostile strings are data; escaping at render is what neutralises them');
  assert.equal(merged.settings.features.compost, true, 'defaults still merge');
  assert.ok(!Object.prototype.hasOwnProperty.call(merged, '__proto__'));
  assert.ok(!Object.prototype.hasOwnProperty.call(merged.settings, 'constructor'));
  assert.equal(merged.plants[0].name, '<script>alert(1)</script>');
});

test('csvCell guards formula cells, including leading-whitespace bypasses', () => {
  for (const hostile of ['=2+2', '+2+2', '-2+2', '@SUM(A1:A9)', ' =2+2', '\t=2+2',
    '  @SUM(A1)', '|calc', '%0A=2+2', '=HYPERLINK("https://example.invalid","x")']) {
    const cell = Backup.csvCell(hostile);
    const unquoted = cell.startsWith('"') ? cell.slice(1, -1).replace(/""/g, '"') : cell;
    assert.ok(unquoted.startsWith("'"), 'formula cell must be apostrophe-guarded: ' + JSON.stringify(hostile));
  }
  // Plain numbers and ordinary text are data, not formulas.
  assert.equal(Backup.csvCell(-2.5), '-2.5');
  assert.equal(Backup.csvCell('+3'), '+3');
  assert.equal(Backup.csvCell('Tomatoes'), 'Tomatoes');
  assert.equal(Backup.csvCell('said "great", twice'), '"said ""great"", twice"');
});

test('ICS export cannot be line-injected through a uid or summary', () => {
  const ics = Calendar.buildIcs([{
    uid: 'x\r\nBEGIN:VEVENT\r\nSUMMARY:injected',
    date: '2026-04-01',
    summary: 'Sow\r\nBEGIN:VEVENT',
    description: 'a;b,c\\d\ne'
  }], { now: Date.UTC(2026, 0, 1) });
  const lines = ics.split('\r\n');
  assert.equal(lines.filter(l => l === 'BEGIN:VEVENT').length, 1);
  assert.ok(!lines.some(l => l === 'SUMMARY:injected'));
  assert.ok(ics.includes('SUMMARY:Sow\\nBEGIN:VEVENT'));
});

test('no inline handler interpolates a bare quoted string argument', () => {
  // Internal constants (kind, verdict, feature id, ...) go through jsArg too,
  // so a future caller passing imported data cannot break out of the handler.
  const shell = ['index.html', 'garden-enhancements.js', 'garden-v5.js',
    'garden-plot.js', 'garden-soil.js', 'garden-season-archive.js', 'plant-picker.js'];
  for (const file of shell) {
    const src = read(file);
    assert.ok(!/on(?:click|change)="[^"]*\\''\s*\+/.test(src),
      file + ': quoted handler argument must use jsArg, not raw interpolation');
  }
  assert.ok(!html.includes('${p.emoji}'), 'plant emoji must be escaped in mini()');
  assert.ok(read('garden-enhancements.js').includes('f.size > 10 * 1024 * 1024'),
    'oversized backup files are refused before reading');
});

test('no secrets in the shell', () => {
  const shell = fs.readdirSync(root).filter(f => /\.(js|html|json)$/.test(f));
  for (const f of shell) {
    const src = read(f);
    assert.ok(!/ghp_[A-Za-z0-9]{20,}|github_pat_|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY/.test(src),
      f + ' must not contain a credential');
  }
});
