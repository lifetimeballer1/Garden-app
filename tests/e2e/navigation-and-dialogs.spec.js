const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
});

test('application starts without uncaught browser errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.reload();
  await expect(page.locator('#today')).toHaveClass(/active/);
  await expect(page.locator('.nav button[data-tab="today"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#today')).not.toBeEmpty();
  expect(errors).toEqual([]);
});

test('all primary navigation sections switch and expose the active section', async ({ page }) => {
  for (const tab of ['garden', 'soil', 'water', 'more', 'today']) {
    await page.locator(`.nav button[data-tab="${tab}"]`).click();
    await expect(page.locator(`#${tab}`)).toHaveClass(/active/);
    await expect(page.locator(`.nav button[data-tab="${tab}"]`)).toHaveAttribute('aria-current', 'page');
  }
});

test('secondary pages return to More', async ({ page }) => {
  for (const tab of ['weather', 'journal']) {
    await page.evaluate(id => window.goTab(id), tab);
    await expect(page.locator(`#${tab}`)).toHaveClass(/active/);
    await page.getByRole('button', { name: 'Back to More tools' }).click();
    await expect(page.locator('#more')).toHaveClass(/active/);
  }
});

test('dialog closes with its close button and restores focus', async ({ page }) => {
  await page.getByRole('button', { name: 'Garden', exact: true }).focus();
  await page.evaluate(() => window.openSheet('<h3>Browser QA dialog</h3><button type="button">Inside</button>'));
  const dialog = page.getByRole('dialog', { name: 'Browser QA dialog' });
  await expect(dialog).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Garden', exact: true })).toBeFocused();
});

test('dialog closes with Escape and backdrop click', async ({ page }) => {
  await page.evaluate(() => window.openSheet('<h3>Escape QA</h3><button type="button">Inside</button>'));
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).not.toHaveClass(/open/);

  await page.evaluate(() => window.openSheet('<h3>Backdrop QA</h3><button type="button">Inside</button>'));
  await page.locator('#modal').click({ position: { x: 4, y: 4 } });
  await expect(page.locator('#modal')).not.toHaveClass(/open/);
});

test('dialog traps keyboard focus', async ({ page }) => {
  await page.evaluate(() => window.openSheet('<h3>Focus QA</h3><button id="first">First</button><button id="last">Last</button>'));
  await page.locator('#last').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Close dialog' })).toBeFocused();
  await page.getByRole('button', { name: 'Close dialog' }).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#last')).toBeFocused();
});

test('mobile viewport keeps navigation usable and dialog within the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.nav button[data-tab="garden"]').click();
  await expect(page.locator('#garden')).toHaveClass(/active/);
  await page.evaluate(() => window.openSheet('<h3>Mobile QA</h3><div style="height:1200px">Scrollable content</div><button type="button">Done</button>'));
  const sheet = page.locator('#sheet');
  await expect(sheet).toBeVisible();
  const box = await sheet.boundingBox();
  expect(box).not.toBeNull();
  expect(box.width).toBeLessThanOrEqual(390);
  expect(box.height).toBeLessThanOrEqual(845);
});


test('More tools are grouped without duplicate library, seed kit, compost or soil entries', async ({ page }) => {
  await page.locator('.nav button[data-tab="more"]').click();
  await expect(page.locator('#more-plan')).toBeVisible();
  await expect(page.locator('#more-records')).toBeVisible();
  await expect(page.locator('#more-learn')).toBeVisible();
  await expect(page.locator('#more-settings')).toBeVisible();
  await expect(page.locator('#more-plan #gv6')).toBeVisible();
  await expect(page.locator('#more-plan #gv5-c')).toBeVisible();
  await expect(page.locator('#more-records #gx-command')).toBeVisible();
  await expect(page.locator('#more-records #gx-health-card')).toBeVisible();
  await expect(page.locator('#more-learn #gv4')).toBeVisible();
  await expect(page.locator('#more-plan button', { hasText: 'Soil workspace' })).toHaveCount(1);
  await expect(page.locator('#more-learn button', { hasText: 'Plant library' })).toHaveCount(1);
  await expect(page.locator('#more-reset')).toBeVisible();
});


test('Weather leads with frost nights and keeps the forecast row horizontally contained', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(); d.setDate(d.getDate() + i); return d.toISOString().slice(0, 10);
    });
    window.S.weather = { current: { temp: 51, code: 2, soil0: null, soil1: null, soil2: null }, daily: { time: days, lo: [31, 35, 37, 39, 40, 38, 37], hi: [45, 47, 50, 52, 54, 53, 51], prob: [10, 20, 15, 10, 5, 10, 15], rain: [0, 0, 0, 0, 0, 0, 0], code: [2, 2, 1, 0, 0, 2, 1], et0: [0.1, 0.1, 0.12, 0.15, 0.16, 0.14, 0.1] } };
    window.S.lastWeather = Date.now(); window.save(); window.render(); window.goTab('weather');
  });
  await expect(page.locator('#weather-frost-banner')).toBeVisible();
  const first = await page.locator('#weather').evaluate(el => el.firstElementChild.id);
  expect(first).toBe('weather-frost-banner');
  await expect(page.locator('#weather .forecast')).toBeVisible();
  const dimensions = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth, rowClient: document.querySelector('#weather .forecast').clientWidth, rowScroll: document.querySelector('#weather .forecast').scrollWidth }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client);
  expect(dimensions.rowScroll).toBeGreaterThan(dimensions.rowClient);
});
