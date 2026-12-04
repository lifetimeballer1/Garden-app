const { test, expect } = require('@playwright/test');

const cachedWeather = {
  current: { temp: 51, code: 2 },
  daily: { time: ['2026-12-03'], code: [2], hi: [55], lo: [31], rain: [0.9], prob: [80], et0: [0.1] },
  hourly: {}
};

test('Today sections and Garden Advisor are stable with fresh cached weather', async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(weather => {
    const state = JSON.parse(localStorage.getItem('garden-ai-v6'));
    state.weather = weather;
    state.lastWeather = Date.now();
    localStorage.setItem('garden-ai-v6', JSON.stringify(state));
  }, cachedWeather);
  await page.reload();
  await expect(page.locator('#garden-advisor')).toBeVisible();
  const first = await page.locator('#today').evaluate(el => Array.from(el.children).map(x => x.id || x.className.split(' ')[0]));
  await page.evaluate(() => window.render());
  const reopened = await page.locator('#today').evaluate(el => Array.from(el.children).map(x => x.id || x.className.split(' ')[0]));
  expect(reopened).toEqual(first);
  await page.evaluate(() => window.toggleTask('soil'));
  const completed = await page.locator('#today').evaluate(el => Array.from(el.children).map(x => x.id || x.className.split(' ')[0]));
  expect(completed).toEqual(first);
  await expect(page.locator('#garden-advisor')).toBeVisible();
});

test('missing watering history asks for a soil check and never invents a Water task', async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(weather => {
    const state = JSON.parse(localStorage.getItem('garden-ai-v6'));
    state.water = [];
    state.weather = weather;
    state.lastWeather = Date.now();
    localStorage.setItem('garden-ai-v6', JSON.stringify(state));
  }, cachedWeather);
  await page.reload();
  await expect(page.locator('#today')).toContainText('check root-zone moisture before watering');
  await expect(page.locator('#tasklist')).toContainText('Check soil for Tomatoes');
  await expect(page.locator('#tasklist')).not.toContainText('Water Tomatoes');
  await page.locator('.nav button[data-tab="water"]').click();
  await expect(page.locator('#water')).toContainText('No watering history is logged');
  await expect(page.locator('#water')).toContainText('Check soil at root depth');
  await expect(page.locator('#water .score').first()).toContainText('—');
});
