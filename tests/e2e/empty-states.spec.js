const { test, expect } = require('@playwright/test');

/* Empty / error / loading states: missing data stays unknown, never a
 * positive reading (0%, 0.00in, 50% moisture, 0/100 health). */

test.beforeEach(async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
});

test('fresh install: every screen has an honest empty state, health is unknown not zero', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#today')).toContainText('Nothing in the ground yet');
  await expect(page.locator('#today')).not.toContainText('Loading your garden');

  await page.locator('.nav button[data-tab="garden"]').click();
  await expect(page.locator('#garden')).toContainText('No crops in the ground yet');

  await page.locator('.nav button[data-tab="water"]').click();
  await expect(page.locator('#water')).toContainText('No growing crops to water');

  await page.locator('.nav button[data-tab="more"]').click();
  await expect(page.locator('#gx-health-card')).toContainText('Not enough recorded yet');
  await expect(page.locator('#gx-health-card')).not.toContainText('0/100');

  await page.evaluate(() => window.goTab('journal'));
  await expect(page.locator('#journal')).toContainText('No notes yet');

  await page.evaluate(() => window.goTab('weather'));
  await expect(page.locator('#weather')).toContainText(/Forecast unavailable|No live forecast cached yet/);
  await expect(page.locator('#weather')).not.toContainText('0%');
});

test('a crop with no recorded moisture shows unknown, never an invented percentage', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    window.S.plants = [{ id: 'mystery', name: 'Mystery crop', emoji: '🌱', depth: 12, interval: 3, sun: 'Full sun', stage: 'Growing', moisture: null, notes: 'empty-states spec' }];
    window.S.water = [];
    window.save();
  });
  await page.reload();
  await page.locator('.nav button[data-tab="garden"]').click();
  await expect(page.locator('#garden')).toContainText('Mystery crop');
  await expect(page.locator('#garden')).toContainText('—');
  await expect(page.locator('#garden')).not.toContainText('50%');
  await page.locator('#garden button', { hasText: 'View profile' }).click();
  await expect(page.locator('#sheet')).toContainText('Recorded moisture');
  await expect(page.locator('#sheet')).toContainText('Not recorded');
  await expect(page.locator('#sheet')).not.toContainText('Good');
});

test('missing forecast values render as unknown, not 0% / 0.00 / NaN', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    window.S.weather = {
      current: { temp: null, code: null },
      daily: { time: ['2026-12-15'], code: [null], hi: [null], lo: [null], rain: [null], prob: [null], et0: [null] },
      hourly: {}
    };
    window.S.lastWeather = Date.now();
    window.save();
    window.render();
    window.goTab('weather');
  });
  const weather = page.locator('#weather');
  await expect(weather).toContainText('current temperature not recorded');
  await expect(weather).toContainText('—');
  await expect(weather).not.toContainText('0%');
  await expect(weather).not.toContainText('NaN');
});

test('unreadable saved garden data is surfaced, not shown as an empty garden', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('garden-ai-v6', '{broken-json'));
  await page.reload();
  await expect(page.locator('#today')).toContainText('Saved garden data could not be read');
  await expect(page.locator('#today')).toContainText('does not prove your records are gone');
});
