const { test, expect } = require('@playwright/test');

const garden = {
  settings: { city: 'Rogersville', zone: '7b/8a', setupDone: true },
  plants: [{ id: 'tomato-1', name: 'Tomato', emoji: '🍅', depth: 18, interval: 2, sun: 'Full sun', stage: 'Growing', moisture: 60 }],
  rain: [], water: [], journal: [], soilChecks: [], done: {}, weather: null, lastWeather: 0
};
const enhancements = {
  fertilizer: [], amendments: [], pests: [], harvest: [], seeds: [], reminders: [],
  photos: [], journal: [], seasons: [], plantsMeta: {}
};
const soil = { beds: [], tests: [], inputs: [], compost: [], manure: [], seasonChecks: {} };

test.beforeEach(async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(data => {
    localStorage.setItem('garden-ai-v6', JSON.stringify(data.garden));
    localStorage.setItem('garden-ai-enhancements-v1', JSON.stringify(data.enhancements));
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(data.soil));
  }, { garden, enhancements, soil });
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.S && window.S.plants.length)).toBe(1);
});

test('an input logged from the v4 guide survives the next enhancements save', async ({ page }) => {
  // INPUTS[0] is the fish + manure compost preset -> amendments.
  await page.evaluate(() => window.gv4LogInput(0));
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('garden-ai-enhancements-v1')).amendments.length)).toBe(1);
  // Any later enhancements save used to overwrite the direct localStorage
  // write with the stale in-memory copy, silently deleting the log.
  await page.evaluate(() => window.gxQuickHarvest({ crop: 'Tomato', amount: 2, unit: 'lb' }));
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('garden-ai-enhancements-v1')));
  expect(stored.amendments).toHaveLength(1);
  expect(stored.amendments[0].name).toContain('Fish');
  expect(stored.harvest).toHaveLength(1);
});

test('a second tab\'s saves are adopted, not overwritten by stale copies', async ({ page, context }) => {
  const other = await context.newPage();
  await other.route('**/api.open-meteo.com/**', route => route.abort());
  await other.goto('/');
  await expect.poll(() => other.evaluate(() => window.S && window.S.plants.length)).toBe(1);

  await other.evaluate(() => {
    window.S.plants.push({ id: 'kale-1', name: 'Kale', stage: 'Growing', moisture: 55, depth: 10, interval: 3 });
    window.save();
    const soilNow = JSON.parse(localStorage.getItem('garden-ai-soil-v1'));
    soilNow.beds.push({ id: 'bed-other-tab', name: 'Other tab bed', kind: 'Raised bed', l: 8, w: 4, area: 32 });
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(soilNow));
    const enhNow = JSON.parse(localStorage.getItem('garden-ai-enhancements-v1'));
    enhNow.harvest.push({ id: 'h-other', ts: Date.now(), date: '2026-08-01', crop: 'Kale', a: 'Kale', amount: 1, unit: 'lb', bed: 'Whole garden' });
    localStorage.setItem('garden-ai-enhancements-v1', JSON.stringify(enhNow));
  });

  // This tab adopts all three stores without a reload...
  await expect.poll(() => page.evaluate(() => window.S.plants.map(p => p.name).join(',')))
    .toBe('Tomato,Kale');
  await expect.poll(() => page.evaluate(() => window.gsBedNames().join(',')))
    .toBe('Other tab bed');
  await expect.poll(() => page.evaluate(() => {
    const last = window.gxLastHarvest('Kale');
    return last ? last.amount : null;
  })).toBe(1);

  // ...and its next saves keep the other tab's records.
  await page.evaluate(() => {
    window.save();
    window.gxQuickHarvest({ crop: 'Tomato', amount: 1, unit: 'lb' });
  });
  const storedGarden = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')));
  expect(storedGarden.plants.map(p => p.name)).toEqual(['Tomato', 'Kale']);
  const storedEnh = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('garden-ai-enhancements-v1')));
  expect(storedEnh.harvest.map(h => h.crop).sort()).toEqual(['Kale', 'Tomato']);
  await other.close();
});

test('saving a bed refreshes the soil screen behind the sheet', async ({ page }) => {
  await page.locator('.nav button[data-tab="soil"]').click();
  await page.getByRole('button', { name: /Bed profiles/ }).click();
  await page.getByRole('button', { name: /Add bed/ }).click();
  await page.locator('#gsb-name').fill('Fresh bed');
  await page.locator('#gsb-l').fill('8');
  await page.locator('#gsb-w').fill('4');
  await page.getByRole('button', { name: 'Save bed' }).click();
  await expect(page.getByRole('dialog')).toContainText('Fresh bed');
  // No reload, sheet still open: the workspace behind it already shows it.
  await expect(page.locator('#soil')).toContainText('Fresh bed');
});
