const { test, expect } = require('@playwright/test');

test.use({ timezoneId: 'America/Chicago', viewport: { width: 390, height: 844 } });

const settings = { city: 'Rogersville, Alabama', lat: 34.8265, lon: -87.2861, zone: '7b/8a' };
/* Dates are written in the garden's time zone, not the machine running the test (CI runs in UTC). */
const chicago = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
const iso = d => chicago.format(d);
const DAY = 864e5;
const B1 = { id: 'b1', name: 'Bed 1', l: 8, w: 4, north: 'top' };
const B2 = { id: 'b2', name: 'Bed 2', l: 4, w: 4, north: 'top' };
const soil = beds => ({ beds, tests: [], inputs: [], compost: [], manure: [], seasonChecks: {} });
const plant = o => Object.assign({ depth: 12, interval: 3, sun: 'Full sun', stage: 'Growing', moisture: 55, emoji: '🌱', notes: '' }, o);
const inBed = (b, c = 0, r = 0) => ({ plotBedId: b.id, plotBed: b.name, plotCell: [c, r], plotSlot: 0, plotSlotV: 2 });

/* Fresh forecast for the frozen clock: rows start today, lows and highs given per day. */
function forecast(now, { lo, hi, startOffset = 0, ageHours = 0 }) {
  const n = lo.length, time = [];
  for (let i = 0; i < n; i++) time.push(iso(new Date(now + (i + startOffset) * DAY)));
  return {
    lastWeather: now - ageHours * 3600000,
    weather: { current: { temp: 60, code: 1 }, daily: { time, code: Array(n).fill(1), hi: hi || Array(n).fill(70), lo, rain: Array(n).fill(0), prob: Array(n).fill(0), et0: Array(n).fill(0.1) }, hourly: {} }
  };
}

async function open(page, when, garden, beds) {
  const now = new Date(when).getTime();
  await page.clock.setFixedTime(new Date(now));
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  const state = Object.assign({ settings, rain: [], water: [], journal: [], soilChecks: [], done: {} }, garden(now));
  await page.addInitScript(([g, s]) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('garden-ai-v6', g);
      if (s) localStorage.setItem('garden-ai-soil-v1', s);
      sessionStorage.setItem('seeded', '1');
    }
  }, [JSON.stringify(state), beds ? JSON.stringify(soil(beds)) : null]);
  await page.goto('/');
  await expect(page.locator('#do-first')).toBeVisible();
}

test('December: summer crops still marked Growing get a status question, not soil checks or pest scouting', async ({ page }) => {
  await open(page, '2026-12-07T09:00:00-06:00', now => ({
    plants: [plant({ id: 'tomato', name: 'Tomatoes', emoji: '🍅' }), plant({ id: 'pepper', name: 'Peppers' }), plant({ id: 'cucumber', name: 'Cucumbers' })],
    ...forecast(now, { lo: [28, 30, 35, 40, 40, 40] })
  }));
  await expect(page.locator('#do-first')).toContainText('Which crops are still growing?');
  await expect(page.locator('#do-first')).toContainText('average first frost here was Oct 25');
  await page.locator('#tasklist > summary').click();
  await expect(page.locator('#tasklist')).not.toContainText('Check soil');
  await expect(page.locator('#tasklist')).not.toContainText('Inspect undersides');
  await expect(page.locator('#tasklist')).not.toContainText('Harvest anything ready');
  await expect(page.locator('#tasklist')).not.toContainText('Protect');
  /* The secondary button goes where the task is, and the app does not change any crop's stage itself. */
  await page.locator('#do-first .btn', { hasText: 'Open crops' }).click();
  await expect(page.locator('#garden')).toHaveClass(/active/);
  const stages = await page.evaluate(() => window.S.plants.map(p => p.stage));
  expect(stages).toEqual(['Growing', 'Growing', 'Growing']);
});

test('July with beds: each task names its bed and the first action follows the heat', async ({ page }) => {
  await open(page, '2026-07-14T09:00:00-05:00', now => ({
    plants: [
      plant({ id: 't1', name: 'Brandywine Pink Tomato', depth: 18, interval: 2, plotKey: 'tom-brandywine', plantedDate: iso(new Date(now - 70 * DAY)), harvestDate: iso(new Date(now + 4 * DAY)), ...inBed(B2) }),
      plant({ id: 'cu', name: 'Marketmore Cucumber', plotKey: 'cuc-marketmore', plantedDate: iso(new Date(now - 50 * DAY)), harvestDate: iso(new Date(now - 2 * DAY)), ...inBed(B1) }),
      plant({ id: 'zu', name: 'Cocozelle Zucchini', plotKey: 'zuc-cocozelle', plantedDate: iso(new Date(now - 50 * DAY)), harvestDate: iso(new Date(now - 5 * DAY)), ...inBed(B1, 2, 0) }),
      plant({ id: 'ka', name: 'Lacinato Kale', stage: 'Planned', plotKey: 'kale-lacinato', plantedDate: iso(new Date(now + 55 * DAY)), harvestDate: iso(new Date(now + 110 * DAY)), ...inBed(B2, 1, 1) })
    ],
    water: [{ id: 't1', ts: now - DAY }, { id: 'cu', ts: now - 3 * DAY }, { id: 'zu', ts: now - 3 * DAY }],
    ...forecast(now, { lo: Array(10).fill(72), hi: Array(10).fill(94) })
  }), [B1, B2]);
  await expect(page.locator('#do-first')).toContainText('Hot day: 94°F expected');
  await page.locator('#tasklist > summary').click();
  const harvest = page.locator('#tasklist .task', { hasText: 'Harvest Marketmore Cucumber and Cocozelle Zucchini' });
  await expect(harvest).toHaveCount(1);
  await expect(harvest.locator('.where')).toHaveText('Bed 1');
  /* The planned kale is not growing yet and gets no care task today. */
  await expect(page.locator('#tasklist')).not.toContainText('Lacinato Kale');
  const width = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  expect(width.scroll).toBeLessThanOrEqual(width.client);
});

test('frost forecast for tonight puts protection first, with the crop and the bed', async ({ page }) => {
  await open(page, '2026-10-20T19:00:00-05:00', now => ({
    plants: [plant({ id: 'pp', name: 'Peppers', emoji: '🫑', ...inBed(B1) }), plant({ id: 'kk', name: 'Lacinato Kale', ...inBed(B2) })],
    water: [{ id: 'pp', ts: now - DAY }, { id: 'kk', ts: now - DAY }],
    ...forecast(now, { lo: [52, 33, 45, 48, 50] })
  }), [B1, B2]);
  await expect(page.locator('#do-first .focus-title')).toHaveText('Protect Peppers from frost tonight');
  await expect(page.locator('#do-first .where')).toHaveText('Bed 1');
  await expect(page.locator('#do-first')).toContainText('Forecast low of 33°F early Wed, Oct 21');
  await expect(page.locator('#do-first')).not.toContainText('Lacinato Kale'); /* 33°F is above what hardy kale tolerates */
  await page.locator('#do-first .btn', { hasText: 'Open forecast' }).click();
  await expect(page.locator('#weather')).toHaveClass(/active/);
});

test('a forecast saved 30 hours ago does not turn yesterday’s frost into a task', async ({ page }) => {
  await open(page, '2026-10-20T09:00:00-05:00', now => ({
    plants: [plant({ id: 'pp', name: 'Peppers', ...inBed(B1) })],
    water: [{ id: 'pp', ts: now - DAY }],
    ...forecast(now, { lo: [27, 50, 50, 50], startOffset: -1, ageHours: 30 })
  }), [B1]);
  await page.locator('#tasklist > summary').click();
  /* The month's soil job may mention protecting unused soil, so this checks the
   * frost task itself rather than the word. */
  await expect(page.locator('#tasklist')).not.toContainText('Protect Peppers');
  await expect(page.locator('#do-first')).not.toContainText('Protect');
});

test('mark done and undo still work on a location-aware task', async ({ page }) => {
  await open(page, '2026-07-14T09:00:00-05:00', now => ({
    plants: [plant({ id: 'cu', name: 'Marketmore Cucumber', plotKey: 'cuc-marketmore', plantedDate: iso(new Date(now - 50 * DAY)), harvestDate: iso(new Date(now - 2 * DAY)), ...inBed(B1) })],
    water: [{ id: 'cu', ts: now - DAY }],
    ...forecast(now, { lo: Array(5).fill(70), hi: Array(5).fill(84) })
  }), [B1]);
  await expect(page.locator('#do-first .focus-title')).toHaveText('Harvest Marketmore Cucumber');
  await page.locator('#do-first .btn.primary').click();
  await expect(page.locator('#do-first .focus-title')).not.toHaveText('Harvest Marketmore Cucumber');
  await page.locator('#do-first .btn', { hasText: 'Undo' }).click();
  await expect(page.locator('#do-first .focus-title')).toHaveText('Harvest Marketmore Cucumber');
});
