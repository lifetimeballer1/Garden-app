const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });

const garden = {
  settings: { city: 'Rogersville', zone: '7b/8a', features: { compost: true, seedKit: true, journal: true }, setupDone: true },
  plants: [], rain: [], water: [], done: {}, weather: null, lastWeather: 0,
  journal: [
    { ts: 1735689600000, title: 'Jalapeño harvest', text: 'Picked a basket of peppers.' },
    { ts: 1735603200000, title: 'Bed check', text: 'Mulch holding moisture.' }
  ]
};

test.beforeEach(async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(data => localStorage.setItem('garden-ai-v6', JSON.stringify(data)), garden);
  await page.reload();
});

test('plant picker search is forgiving, counted, clearable and honest', async ({ page }) => {
  await page.evaluate(() => window.PlantPicker.open());
  const search = page.locator('#pp-q');
  await expect(page.locator('.pp-count')).toContainText(/Showing \d+ of \d+ plants/);

  await search.fill('jalapeno');
  await expect(page.locator('.pp-list')).toContainText('Jalapeño Pepper');
  await expect(page.locator('.pp-count')).toContainText('for “jalapeno”');

  await search.fill('tomatoes');
  await expect(page.locator('.pp-list')).toContainText('Tomato');

  await search.fill('aubergine');
  await expect(page.locator('.pp-list')).toContainText('Eggplant');

  await search.fill('zzqx');
  await expect(page.locator('.pp-list')).toContainText('No plants match “zzqx”');
  await expect(page.locator('.pp-count')).toContainText('Showing 0 of');
  await page.locator('[data-pp-clear]').click();
  await expect(search).toHaveValue('');
  await expect(page.locator('.pp-count')).not.toContainText('Showing 0 of');

  await search.fill('basil');
  await expect(page.locator('#pp-clear')).toBeVisible();
  await page.locator('#pp-clear').click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
});

test('journal search filters instantly with count, clear and no-match state', async ({ page }) => {
  await page.evaluate(() => window.goTab('journal'));
  await expect(page.locator('#journal-count')).toContainText('Showing 2 of 2 notes');

  await page.locator('#journal-q').fill('jalapeno peppers');
  await expect(page.locator('#journal-list')).toContainText('Jalapeño harvest');
  await expect(page.locator('#journal-list')).not.toContainText('Bed check');
  await expect(page.locator('#journal-count')).toContainText('Showing 1 of 2 notes');

  await page.locator('#journal-q').fill('zzqx');
  await expect(page.locator('#journal-list')).toContainText('No notes match “zzqx”');
  await expect(page.locator('#journal-list')).toContainText('still here');
  await page.locator('#journal-list').getByRole('button', { name: 'Clear search' }).click();
  await expect(page.locator('#journal-q')).toHaveValue('');
  await expect(page.locator('#journal-list')).toContainText('Bed check');
});
