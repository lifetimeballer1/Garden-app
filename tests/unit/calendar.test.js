// tests/unit/calendar.test.js
const test = require('node:test');
const assert = require('node:assert');
const C = require('../../garden-calendar.js');

const NOW = new Date(Date.UTC(2026, 11, 15, 12, 30, 5));

test('ics: all-day events with UID, DTSTAMP, next-day DTEND, CRLF endings', () => {
  const { events, undated } = C.plantsToEvents([
    { id: 'v6-tom-1', name: 'Cherokee Purple Tomato', stage: 'Planned', plotBed: 'North bed', plantedDate: '2027-04-19', harvestDate: '2027-07-10' },
    { id: 'p2', name: 'Kale', stage: 'Growing', plantedDate: '2026-03-01' },
    { id: 'p3', name: 'Mystery crop', stage: 'Growing' },
    { id: 'p4', name: 'Bad date', plantedDate: '2027-02-30', harvestDate: 'soon' },
    null, { name: '' }
  ], { today: '2026-12-15' });
  assert.strictEqual(undated, 2);
  assert.strictEqual(events.length, 3);
  const raw = C.buildIcs(events, { now: NOW });
  const ics = raw.replace(/\r\n /g, ''); // unfolded, for content checks
  assert.ok(raw.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(raw.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/(^|[^\r])\n/.test(raw), 'every line ends CRLF');
  for (const line of raw.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75);
  assert.ok(ics.includes('UID:garden-ai-v6-tom-1-sow-2027-04-19@garden-ai.local'));
  assert.ok(ics.includes('DTSTAMP:20261215T123005Z'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270419\r\nDTEND;VALUE=DATE:20270420'));
  assert.ok(ics.includes('SUMMARY:Sow / plant Cherokee Purple Tomato in North bed'));
  assert.ok(ics.includes('SUMMARY:Harvest window opens (estimate): Cherokee Purple Tomato in North bed'));
  assert.ok(ics.includes('Target first harvest from your garden plan (estimate)'));
  assert.ok(ics.includes('SUMMARY:Sown / planted: Kale'));
  assert.ok(ics.includes('Recorded sowing/planting date'));
});

test('ics: TEXT escaping and 75-octet folding never split a character', () => {
  assert.strictEqual(C.escapeText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
  const long = 'SUMMARY:' + 'Jalapeño, hot; very hot '.repeat(12);
  const folded = C.foldLine(long);
  for (const line of folded.split('\r\n')) {
    assert.ok(Buffer.byteLength(line, 'utf8') <= 75, 'line within 75 octets: ' + line);
  }
  assert.strictEqual(folded.replace(/\r\n /g, ''), long, 'unfolding restores the line');
  const ics = C.buildIcs([{ date: '2027-04-05', summary: 'Sow beans, peas; corn \\ rows\nsecond line' }], { now: NOW });
  assert.ok(ics.includes('SUMMARY:Sow beans\\, peas\\; corn \\\\ rows\\nsecond line'));
});

test('frost events: next occurrence, estimate vs your-own labelling', () => {
  const { events } = C.plantsToEvents([], {
    today: '2026-12-15',
    frost: { last: '04-05', first: '10-25', lastIsOverride: true, firstIsOverride: false }
  });
  assert.deepStrictEqual(events.map(e => e.date), ['2027-04-05', '2027-10-25']);
  assert.ok(events[0].summary.includes('(your date)'));
  assert.ok(events[1].summary.includes('(estimate)'));
  assert.strictEqual(C.nextMD('12-15', '2026-12-15'), '2026-12-15');
  assert.strictEqual(C.nextMD('13-40', '2026-12-15'), null);
  assert.strictEqual(C.isValidISODate('2024-02-29'), true);
  assert.strictEqual(C.isValidISODate('2026-02-29'), false);
  assert.strictEqual(C.addDaysISO('2026-12-31', 1), '2027-01-01');
});

test('seasonPlanRows sorts by soonest date, undated last and kept', () => {
  const rows = C.seasonPlanRows([
    { name: 'Undated', stage: 'Growing' },
    { name: 'Late', plantedDate: '2027-05-01' },
    { name: 'Early', harvestDate: '2027-03-01', plotBed: 'South' }
  ]);
  assert.deepStrictEqual(rows.map(r => r.name), ['Early', 'Late', 'Undated']);
  assert.strictEqual(rows[0].bed, 'South');
  assert.strictEqual(rows[2].sowDate, '');
});

test('seed linkage: owned surfaces quantity and packet age as recorded', () => {
  const s = C.seedStatusFor('Cherokee Purple Tomato', [
    { name: 'Cherokee Purple', qty: '1 packet', year: '2024' },
    { name: 'Kale', qty: 'half packet', year: '2026' }
  ], { nowYear: 2026 });
  assert.strictEqual(s.status, 'owned');
  assert.ok(s.label.includes('Cherokee Purple (1 packet · 2 years old (2024))'));
  const exact = C.seedStatusFor('Kale', [
    { name: 'Lacinato Kale', qty: 'lots', year: '2025' },
    { name: 'Kale', qty: 'a pinch', year: '2026' }
  ], { nowYear: 2026 });
  assert.strictEqual(exact.matches.length, 1, 'exact match wins over containment');
  assert.ok(exact.label.includes("this year's seed (2026)"));
});

test('seed linkage: unknown vs none-recorded vs out are distinct', () => {
  for (const seeds of [null, undefined, [], [{ name: '  ' }], 'nope']) {
    const s = C.seedStatusFor('Beans', seeds, { nowYear: 2026 });
    assert.strictEqual(s.status, 'unknown');
    assert.ok(s.label.includes('unknown whether you have Beans seeds'));
  }
  const none = C.seedStatusFor('Beans', [{ name: 'Kale', qty: '1 packet', year: '2026' }], { nowYear: 2026 });
  assert.strictEqual(none.status, 'none-recorded');
  assert.ok(none.label.includes('No Beans seeds in your inventory (1 variety recorded)'));
  const out = C.seedStatusFor('Beans', [{ name: 'Beans', qty: '0', year: '2023' }], { nowYear: 2026 });
  assert.strictEqual(out.status, 'out');
  assert.ok(out.label.includes('recorded') === false && out.label.includes('as out'));
  const restocked = C.seedStatusFor('Beans', [
    { name: 'Beans', qty: 'used up', year: '2022' },
    { name: 'Beans', qty: '2 packets', year: '2026' }
  ], { nowYear: 2026 });
  assert.strictEqual(restocked.status, 'owned');
});

test('seed linkage: diacritics fold, bogus years give no invented age', () => {
  const s = C.seedStatusFor('Jalapeno Pepper', [
    { name: 'Jalapeño Pepper', qty: '', year: 'unknown' }
  ], { nowYear: 2026 });
  assert.strictEqual(s.status, 'owned');
  assert.strictEqual(s.matches[0].ageYears, null);
  assert.ok(s.label.includes('packet year unknown'));
  assert.strictEqual(C.seedAgeYears('1800', 2026), null);
  assert.strictEqual(C.qtyIsOut('0 seeds'), true);
  assert.strictEqual(C.qtyIsOut('10 seeds'), false);
});
