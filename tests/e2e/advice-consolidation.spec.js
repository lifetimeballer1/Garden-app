const { test, expect } = require('@playwright/test');

/* One advice surface: Today's ranked list, the evidence behind each task, one
 * tap to log it, and one glance per bed in Soil. */
test.use({ timezoneId: 'America/Chicago', viewport: { width: 390, height: 844 } });

const chicago = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
const TODAY = chicago.format(new Date('2026-07-14T09:00:00-05:00'));
const BED = { id: 'b1', name: 'North vegetable bed', kind: 'Raised bed', l: 8, w: 4, area: 32, north: 'top' };
const TOMATO = {
  id: 'tomato', name: 'Brandywine Pink Tomato', emoji: '🍅', depth: 18, interval: 3,
  sun: 'Full sun', stage: 'Growing', moisture: 55, notes: ''
};
const settings = { city: 'Rogersville, Alabama', lat: 34.8265, lon: -87.2861, zone: '7b/8a', theme: 'daylight' };
const garden = plants => ({
  settings, plants, rain: [], water: [], journal: [], soilChecks: [], done: {}, weather: null, lastWeather: 0
});
const soil = extra => Object.assign({ beds: [BED], tests: [], inputs: [], compost: [], manure: [], seasonChecks: {} }, extra);

/* The forecast is unavailable, so only logged records may drive advice. */
async function open(page, gardenState, soilState) {
  await page.clock.setFixedTime(new Date('2026-07-14T09:00:00-05:00'));
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.addInitScript(([g, s]) => {
    localStorage.setItem('garden-ai-v6', g);
    localStorage.setItem('garden-ai-soil-v1', s);
  }, [JSON.stringify(gardenState), JSON.stringify(soilState)]);
  await page.goto('/');
}

test('Soil shows one glance per bed and labels what it cannot know', async ({ page }) => {
  await open(page, garden([]), soil({
    tests: [{ id: 't1', date: TODAY, bed: 'North vegetable bed', pRating: 'Very high', ph: 6.4 }],
    compost: [{ id: 'c1', name: 'Backyard pile', status: 'Finished', started: TODAY }]
  }));
  await page.locator('.nav button[data-tab="soil"]').click();
  await expect(page.locator('#soil')).toContainText('Bed verdicts');
  await expect(page.locator('#soil')).toContainText('North vegetable bed');
  await expect(page.locator('#soil')).toContainText('Worth a look before you work this bed');
  await expect(page.locator('#soil')).toContainText('Do not stack manure, compost or phosphorus');
  await expect(page.locator('#soil')).toContainText('No mulch or cover record for this bed');
  await expect(page.locator('#soil')).toContainText('Missing data is not dry soil');
  /* The month's plan still opens the workspace; the verdict follows it. */
  await expect(page.locator('#soil > *').first()).toContainText('What to do now');
});

test('the Advisor is the evidence on a task, not a second list', async ({ page }) => {
  await open(page, garden([TOMATO]), soil({
    tests: [{ id: 't1', date: TODAY, bed: 'North vegetable bed', pRating: 'Very high' }]
  }));
  await page.locator('#tasklist > summary').click();
  const task = page.locator('#tasklist .task', { hasText: 'Soil job this month' });
  await expect(task).toHaveCount(1);
  await expect(page.locator('#garden-advisor')).not.toContainText('Other things to review');
  await task.locator('details.task-why > summary').click();
  await expect(task).toContainText('Saved laboratory phosphorus rating');
  await expect(task).toContainText('Very high');
});

test('one tap records a soil check and the task stops asking', async ({ page }) => {
  await open(page, garden([TOMATO]), soil());
  await page.locator('#tasklist > summary').click();
  const row = page.locator('#tasklist .task', { hasText: 'Check soil for Brandywine Pink Tomato' });
  await expect(row).toHaveCount(1);
  await row.getByRole('button', { name: 'Checked: fine' }).click();
  await expect.poll(() => page.evaluate(() =>
    (JSON.parse(localStorage.getItem('garden-ai-v6')).soilChecks || []).map(c => c.level)
  )).toEqual(['good']);
  await expect(page.locator('#tasklist')).not.toContainText('Check soil for');
});
