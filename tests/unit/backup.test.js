// tests/unit/backup.test.js
const test = require('node:test');
const assert = require('node:assert');
const B = require('../../garden-backup.js');

test('summarize counts per store; missing sections are null, not zero', () => {
  const s = B.summarize({
    version: 5,
    exported: '2026-12-01T00:00:00.000Z',
    garden: { plants: [1, 2], journal: [1], rain: [], water: [1, 2, 3], soilChecks: [] },
    enhancements: { harvest: [1], pests: [], seeds: [1, 2] }
  });
  assert.strictEqual(s.exported, '2026-12-01T00:00:00.000Z');
  assert.deepStrictEqual(s.garden, { plants: 2, journal: 1, rain: 0, watering: 3, soilChecks: 0 });
  assert.strictEqual(s.enhancements.harvest, 1);
  assert.strictEqual(s.soil, null);
  assert.strictEqual(B.totalRecords(s), 2 + 1 + 3 + 1 + 2);
  assert.strictEqual(B.summarize(null).garden, null);
});

test('harvestCsv sorts by date and escapes cells', () => {
  const out = B.harvestCsv([
    { date: '2026-08-02', crop: 'Tomato', bed: 'North', amount: 2.5, unit: 'lb', notes: 'said "great", twice' },
    { date: '2026-07-01', a: 'Beans', b: '1 lb', c: '=formula attempt' },
    null
  ]);
  const lines = out.trim().split('\r\n');
  assert.strictEqual(lines[0], 'date,crop,bed,amount,unit,notes');
  assert.ok(lines[1].startsWith('2026-07-01,Beans'));
  assert.ok(lines[1].includes("'=formula attempt"));
  assert.ok(lines[2].includes('"said ""great"", twice"'));
});

test('journalCsv uses ts dates and escapes newlines', () => {
  const out = B.journalCsv([
    { ts: Date.UTC(2026, 5, 1, 12), title: 'First beans', text: 'line one\nline two' }
  ]);
  assert.ok(out.startsWith('date,title,note\r\n2026-06-01,First beans,"line one\nline two"'));
});

test('shouldNudge: only with records, stale or missing backup, not recently dismissed', () => {
  const now = Date.UTC(2026, 11, 10);
  const day = 86400000;
  assert.strictEqual(B.shouldNudge({ recordCount: 0, lastBackupAt: null, now }), false);
  assert.strictEqual(B.shouldNudge({ recordCount: 3, lastBackupAt: null, now }), true);
  assert.strictEqual(B.shouldNudge({ recordCount: 3, lastBackupAt: now - 10 * day, now }), false);
  assert.strictEqual(B.shouldNudge({ recordCount: 3, lastBackupAt: now - 120 * day, now }), true);
  assert.strictEqual(B.shouldNudge({ recordCount: 3, lastBackupAt: null, dismissedAt: now - 5 * day, now }), false);
  assert.strictEqual(B.shouldNudge({ recordCount: 3, lastBackupAt: null, dismissedAt: now - 40 * day, now }), true);
  assert.strictEqual(B.ageDays(null, now), null);
  assert.strictEqual(B.ageDays(now - 3 * day, now), 3);
});
