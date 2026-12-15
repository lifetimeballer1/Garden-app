const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
});

/* An existing garden saved before settings.units existed: the display
 * must stay US (°F frost banner) until the gardener chooses metric,
 * and choosing metric must not rewrite the saved weather or records. */
test('units default to US for old gardens and metric only changes display', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('garden-ai-v6')) return; // keep the gardener's later choices on reload
    const day = new Date();
    const iso = (offset) => {
      const d = new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset, 12);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
        '-' + String(d.getDate()).padStart(2, '0');
    };
    localStorage.setItem('garden-ai-v6', JSON.stringify({
      settings: {
        city: 'Rogersville, Alabama', zone: '7b/8a', lat: 34.8, lon: -87.3,
        setupDone: true,
        features: { compost: true, seedKit: true, journal: true, seasonMemory: true }
      },
      plants: [], rain: [{ date: iso(0), amount: 0.5 }], water: [], journal: [], done: {},
      weather: {
        current: { temp: 72, code: 0 },
        daily: {
          time: [iso(0), iso(1)], code: [0, 0], hi: [72, 70], lo: [30, 44],
          rain: [0.5, 0], prob: [10, 0], et0: [0.1, 0.1]
        },
        hourly: {}
      },
      lastWeather: Date.now()
    }));
  });
  await page.goto('/');

  // US default: frost banner in °F, exactly as before this setting existed.
  await expect(page.locator('#frost-banner')).toContainText('low 30°F');
  await expect(page.locator('#frost-banner')).toContainText('1 night at 36°F or below');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await page.locator('.nav button[data-tab="more"]').click();
  await expect(page.locator('#unitsInput')).toHaveValue('us');
  await page.locator('#unitsInput').selectOption('metric');
  await expect(page.locator('#unitsInput')).toHaveValue('metric');

  // Display converts; the saved forecast stays in canonical °F/inches.
  await page.locator('.nav button[data-tab="today"]').click();
  await expect(page.locator('#frost-banner')).toContainText('low -1°C');
  await expect(page.locator('#frost-banner')).toContainText('1 night at 2°C or below');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')));
  expect(saved.settings.units).toBe('metric');
  expect(saved.weather.daily.lo[0]).toBe(30);
  expect(saved.rain[0].amount).toBe(0.5);

  // The choice survives a reload, and flipping back restores US display.
  await page.reload();
  await expect(page.locator('#frost-banner')).toContainText('low -1°C');
  await page.locator('.nav button[data-tab="more"]').click();
  await page.locator('#unitsInput').selectOption('us');
  await page.locator('.nav button[data-tab="today"]').click();
  await expect(page.locator('#frost-banner')).toContainText('low 30°F');
});
