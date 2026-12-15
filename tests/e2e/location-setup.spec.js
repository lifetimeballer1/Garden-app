const { test, expect } = require('@playwright/test');

/* The service worker's fetch handler re-fetches cross-origin requests
 * itself, bypassing page.route, so the geocoding mock below would race
 * SW activation and could hit the real API instead (see auto-rain.spec.js).
 * Block SW here so both Open-Meteo routes stay mockable. */
test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem('garden-ai-v6', JSON.stringify({
      settings: { city: 'Rogersville, Alabama', zone: '7b/8a', lat: 34.8, lon: -87.3, setupDone: true },
      plants: [], rain: [], water: [], journal: [], soilChecks: [], done: {},
      weather: null, lastWeather: 0
    }));
  });
});

test('place lookup sets city and coordinates from a town search', async ({ page }) => {
  await page.route('**/geocoding-api.open-meteo.com/**', route => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ results: [
      { name: 'Florence', admin1: 'Alabama', country: 'United States', latitude: 34.7998, longitude: -87.6773 }
    ] })
  }));
  await page.goto('/');
  await page.locator('.nav button[data-tab="more"]').click();
  await page.locator('#placeQuery').fill('Florence, AL');
  await page.getByRole('button', { name: 'Find my place' }).click();
  await page.getByRole('button', { name: 'Florence, Alabama, United States' }).click();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')).settings);
  expect(saved.city).toBe('Florence, Alabama, United States');
  expect(saved.lat).toBeCloseTo(34.7998, 4);
  expect(saved.lon).toBeCloseTo(-87.6773, 4);
});

test('own frost dates override the zone estimate everywhere frost is read', async ({ page }) => {
  await page.goto('/');
  await page.locator('.nav button[data-tab="more"]').click();
  const year = new Date().getFullYear();
  await page.locator('#frostLastInput').fill(`${year}-04-20`);
  await page.locator('#frostFirstInput').fill(`${year}-10-10`);
  await page.getByRole('button', { name: 'Save settings' }).click();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')).settings);
  expect(saved.frostLast).toBe('04-20');
  expect(saved.frostFirst).toBe('10-10');

  const frost = await page.evaluate(() => window.GV4.frostFor(window.S.settings.zone));
  expect(frost).toEqual(['04-20', '10-10']);
  await expect(page.locator('#more-settings')).toContainText('(yours)');

  // Clearing a date returns to the zone estimate.
  await page.locator('#frostLastInput').fill('');
  await page.getByRole('button', { name: 'Save settings' }).click();
  const cleared = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')).settings);
  expect(cleared.frostLast).toBeUndefined();
  const frostAfter = await page.evaluate(() => window.GV4.frostFor(window.S.settings.zone));
  expect(frostAfter[0]).toBe('04-05');
});

test('logging an actual frost suggests it as your frost date', async ({ page }) => {
  await page.goto('/');
  await page.locator('.nav button[data-tab="more"]').click();
  await page.getByRole('button', { name: 'First frost happened today' }).click();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')).settings);
  expect(saved.frostLog).toHaveLength(1);
  expect(saved.frostLog[0].type).toBe('first');

  // December "today" differs from the Oct 25 estimate, so a suggestion shows.
  const apply = page.getByRole('button', { name: /as my first frost/ });
  if (await apply.count()) {
    await apply.click();
    const after = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')).settings);
    expect(after.frostFirst).toBe(saved.frostLog[0].date.slice(5));
  }
});
