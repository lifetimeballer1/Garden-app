const { test, expect } = require('@playwright/test');

/* Tomorrow, so the cold night is always upcoming: the frost banner must
 * never present a night that has already passed. */
const isoDay = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const cachedWeather = {
  current: { temp: 51, code: 2 },
  daily: { time: [isoDay(1)], code: [2], hi: [55], lo: [31], rain: [0.9], prob: [80], et0: [0.1] },
  hourly: {}
};

/* The starter crops are summer crops, so the no-history tests run on a July date. In December the
 * to-do list (correctly) asks whether those frost-tender crops are still growing instead of
 * giving them soil checks; garden-todo.spec.js covers that. */
const JULY = new Date('2026-07-14T09:00:00-05:00');
const summerWeather = {
  current: { temp: 88, code: 1 },
  daily: { time: ['2026-07-14'], code: [1], hi: [88], lo: [68], rain: [0.9], prob: [80], et0: [0.1] },
  hourly: {}
};

/* A fresh install starts with an empty garden (the five starter crops are no
 * longer seeded), so the tests that talk about summer crops seed them here. The
 * notes differ from the old demo records on purpose: load() removes a stored crop
 * that is still byte-identical to the demo seed, and these are test crops. */
const starterCrops = [
  { id: 'tomato', name: 'Tomatoes', emoji: '🍅', depth: 18, interval: 2, sun: 'Full sun', stage: 'Growing', moisture: 62, notes: 'Seeded by today-reliability.spec.js' },
  { id: 'pepper', name: 'Peppers', emoji: '🫑', depth: 12, interval: 3, sun: 'Full sun', stage: 'Growing', moisture: 58, notes: 'Seeded by today-reliability.spec.js' },
  { id: 'cucumber', name: 'Cucumbers', emoji: '🥒', depth: 12, interval: 2, sun: 'Full sun', stage: 'Growing', moisture: 55, notes: 'Seeded by today-reliability.spec.js' },
  { id: 'watermelon', name: 'Watermelons', emoji: '🍉', depth: 18, interval: 3, sun: 'Full sun', stage: 'Growing', moisture: 50, notes: 'Seeded by today-reliability.spec.js' },
  { id: 'strawberry', name: 'Strawberries', emoji: '🍓', depth: 8, interval: 2, sun: 'Full sun', stage: 'Growing', moisture: 60, notes: 'Seeded by today-reliability.spec.js' }
];

test('Today sections and Garden Advisor are stable with fresh cached weather', async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await expect(page.locator('#garden-advisor-details')).toBeVisible();
  const sections = () => page.locator('#today').evaluate(el => Array.from(el.children).map(x => x.id).filter(id => ['do-first','also-week','crop-strip-block','next-sowing','tasklist','garden-advisor-details','quick-actions'].includes(id)));
  const first = await sections();
  await page.evaluate(weather => {
    window.S.weather = weather;
    window.S.lastWeather = Date.now();
    window.save();
  }, cachedWeather);
  await page.reload();
  await expect(page.locator('#garden-advisor-details')).toBeVisible();
  const reopened = await sections();
  expect(reopened).toEqual(first);
  await page.evaluate(() => window.toggleTask('soil'));
  const completed = await sections();
  expect(completed).toEqual(first);
  await expect(page.locator('#garden-advisor-details')).toBeVisible();
});

test('missing watering history asks for a soil check and never invents a Water task', async ({ page }) => {
  await page.clock.setFixedTime(JULY);
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(([weather, crops]) => {
    window.S.water = [];
    window.S.plants = crops;
    window.S.weather = weather;
    window.S.lastWeather = Date.now();
    window.save();
  }, [summerWeather, starterCrops]);
  await page.reload();
  await expect(page.locator('#today')).toContainText('No watering is logged for Tomatoes');
  await page.locator('#tasklist > summary').click();
  await expect(page.locator('#tasklist')).toContainText('Check soil for 5 crops');
  await expect(page.locator('#tasklist')).toContainText('Tomatoes');
  await expect(page.locator('#tasklist')).not.toContainText('Water Tomatoes');
  await page.locator('.nav button[data-tab="water"]').click();
  await expect(page.locator('#water')).toContainText('No watering history is recorded');
  await expect(page.locator('#water')).toContainText('Check soil at root depth');
  await expect(page.locator('#water .water-item').first()).toContainText('Check soil');
});

test('malformed soil tap with no watering history keeps the no-history soil check and invents no Water task', async ({ page }) => {
  await page.clock.setFixedTime(JULY);
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(([weather, crops]) => {
    window.S.water = [];
    window.S.plants = crops;
    window.S.soilChecks = [{ plantId: 'tomato', ts: null, level: 'bogus' }];
    window.S.weather = weather;
    window.S.lastWeather = Date.now();
    window.save();
  }, [summerWeather, starterCrops]);
  await page.reload();
  await expect(page.locator('#today')).toContainText('No watering is logged for Tomatoes');
  await page.locator('#tasklist > summary').click();
  await expect(page.locator('#tasklist')).toContainText('Check soil for 5 crops');
  await expect(page.locator('#tasklist')).toContainText('Tomatoes');
  await expect(page.locator('#tasklist')).not.toContainText('Water Tomatoes');
});


test('theme choice persists and updates the browser theme color', async ({ page }) => {
  await page.goto('/');
  await page.locator('.nav button[data-tab="more"]').click();
  await page.locator('#themeInput').selectOption('night');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0E1411');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  await page.locator('.nav button[data-tab="more"]').click();
  await expect(page.locator('#themeInput')).toHaveValue('night');
  await page.evaluate(() => { window.S.settings.theme = 'auto'; window.save(); });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  for (const width of [375, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const theme of ['daylight', 'night']) {
      await page.evaluate(value => { window.S.settings.theme = value; window.save(); window.applyTheme && window.applyTheme(); }, theme);
      const dimensions = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
      expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client);
    }
  }
});


test('Today puts frost, one action and its primary button above the fold', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  /* A set-up garden: a fresh install shows the first-run setup card between
   * the frost banner and the first action, which is the onboarding layout,
   * not the returning-gardener fold this test measures. Saving the fresh
   * state as-is would persist setupDone:false and keep the card on reload. */
  await page.evaluate(weather => { window.S.settings.setupDone = true; window.S.weather = weather; window.S.lastWeather = Date.now(); window.save(); }, cachedWeather);
  await page.reload();
  await expect(page.locator('#first-run-setup')).toHaveCount(0);
  await expect(page.locator('#frost-banner')).toBeVisible();
  await expect(page.locator('#do-first')).toBeVisible();
  await expect(page.locator('#do-first .btn.primary')).toBeVisible();
  const primaryBottom = await page.locator('#do-first .btn.primary').evaluate(el => el.getBoundingClientRect().bottom);
  expect(primaryBottom).toBeLessThanOrEqual(760);
  await expect(page.locator('#also-week')).toBeVisible();
  await expect(page.locator('#crop-strip')).toBeVisible();
  await expect(page.locator('#next-sowing')).toBeVisible();
  await expect(page.locator('#garden-advisor-details')).toBeVisible();
});

test('Today crop strip excludes planned crops and scrolls without page overflow', async ({ page }) => {
  await page.goto('/');
  for (const count of [0, 1, 5, 30]) {
    await page.evaluate(n => {
      window.S.plants = Array.from({ length: n }, (_, i) => ({ id: 'crop-' + i, name: 'Crop ' + i, emoji: '🌱', depth: 12, interval: 3, stage: 'Growing', moisture: 55 }));
      if (n) window.S.plants.push({ id: 'planned-only', name: 'Planned crop', emoji: '🌱', stage: 'Planned', moisture: 50 });
      window.save(); window.render();
    }, count);
    await expect(page.locator('#crop-strip .crop-tile')).toHaveCount(count);
    await expect(page.locator('#crop-strip')).not.toContainText('Planned crop');
    const width = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    expect(width.scroll).toBeLessThanOrEqual(width.client);
  }
});


test('frost banner only appears at 36°F or below and stale forecasts are labeled', async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(weather => { window.S.weather = weather; window.S.lastWeather = Date.now(); window.save(); }, cachedWeather);
  await page.reload();
  await expect(page.locator('#frost-banner')).toBeVisible();
  await page.evaluate(() => { window.S.weather.daily.lo = [37]; window.save(); window.render(); });
  await expect(page.locator('#frost-banner')).toHaveCount(0);
  await page.evaluate(weather => { window.S.weather = weather; window.S.lastWeather = Date.now() - 37 * 60 * 60 * 1000; window.save(); window.render(); }, cachedWeather);
  await expect(page.locator('#frost-banner')).toContainText('Forecast out of date');
  await expect(page.locator('#frost-banner button')).toHaveText('Refresh');
});
