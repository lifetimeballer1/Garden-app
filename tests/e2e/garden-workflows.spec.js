const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });

const garden = {
  settings: { city: 'Rogersville', zone: '7b/8a' },
  plants: [{ id: 'workflow-tomato', name: 'Workflow tomato', emoji: '🍅', depth: 18, interval: 3, sun: 'Full sun', stage: 'Growing', moisture: 40, notes: '' }],
  rain: [], water: [], journal: [], done: {}, weather: null, lastWeather: 0
};

test.beforeEach(async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(data => localStorage.setItem('garden-ai-v6', JSON.stringify(data)), garden);
  await page.reload();
});

test('plant profile logs watering and preserves the record after reload', async ({ page }) => {
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.getByRole('button', { name: 'View profile' }).click();
  await expect(page.getByRole('dialog', { name: 'Workflow tomato' })).toBeVisible();
  await page.getByRole('button', { name: 'Log watering' }).click();

  await expect.poll(() => page.evaluate(() => window.S.water.length)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.S.plants[0].moisture)).toBe(40);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.S.water.length)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.S.plants[0].moisture)).toBe(40);
});

test('plant profile says a crop has no watering history without null, then shows the log', async ({ page }) => {
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.getByRole('button', { name: 'View profile' }).click();
  const profile = page.getByRole('dialog', { name: 'Workflow tomato' });
  await expect(profile).toBeVisible();
  const before = await profile.innerText();
  expect(before).toMatch(/no watering history|not watered|never watered|—/i);
  expect(before).not.toMatch(/\bnull\b|\bundefined\b|NaN/);

  await page.getByRole('button', { name: 'Log watering' }).click();
  await expect.poll(() => page.evaluate(() => window.S.water.length)).toBe(1);
  await page.evaluate(() => {
    try { if (typeof window.gardenModalClose === 'function') window.gardenModalClose(); } catch (e) { /* the sheet may already be closed */ }
    window.plantProfile('workflow-tomato');
  });
  await expect(profile).toBeVisible();
  const after = await profile.innerText();
  expect(after).not.toMatch(/\bnull\b|\bundefined\b|NaN/);
  expect(after).not.toMatch(/no watering history/i);
});


test('rain log saves from the Water section', async ({ page }) => {
  await page.locator('.nav button[data-tab="water"]').click();
  await page.getByRole('button', { name: /Log rain/ }).click();
  await expect(page.getByRole('dialog', { name: 'Log rain' })).toBeVisible();
  await page.locator('#ra').fill('0.65');
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await expect.poll(() => page.evaluate(() => window.S.rain.length)).toBe(1);
  const record = await page.evaluate(() => window.S.rain[0]);
  expect(record.amount).toBe(0.65);
  expect(record.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.S.rain[0]?.amount)).toBe(0.65);
});

test('rain log keeps one reading per date and refuses an amount out of range', async ({ page }) => {
  await page.locator('.nav button[data-tab="water"]').click();
  await page.getByRole('button', { name: /Log rain/ }).click();
  await page.locator('#rd').fill('2026-12-07');
  await page.locator('#ra').fill('0.5');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.S.rain.length)).toBe(1);

  await page.getByRole('button', { name: /Log rain/ }).click();
  await page.locator('#rd').fill('2026-12-07');
  await page.locator('#ra').fill('1.25');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.S.rain.length)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.S.rain[0].amount)).toBe(1.25);

  await page.getByRole('button', { name: /Log rain/ }).click();
  await page.locator('#rd').fill('2026-12-07');
  await page.locator('#ra').fill('25');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.S.rain.length)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.S.rain[0].amount)).toBe(1.25);
});


test('field journal creates and persists an observation', async ({ page }) => {
  await page.locator('.nav button[data-tab="more"]').click();
  await page.getByRole('button', { name: /Field journal/ }).click();
  await page.getByRole('button', { name: 'New note', exact: true }).first().click();
  await page.locator('#jt').fill('Winter bed check');
  await page.locator('#jx').fill('Wood-chip mulch is breaking down; beds remain covered.');
  await page.getByRole('button', { name: 'Save note' }).click();

  await expect.poll(() => page.evaluate(() => window.S.journal.length)).toBe(1);
  await expect(page.locator('#journal')).toContainText('Winter bed check');
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.S.journal[0]?.text)).toContain('Wood-chip mulch');
});


test('harvest records save, summarize by unit and persist after reload', async ({ page }) => {
  await page.evaluate(() => window.gxCenter());
  await page.getByRole('button', { name: /Harvest/ }).click();
  await page.getByRole('button', { name: /Add record/ }).click();
  await page.locator('#gh-crop').fill('Roma tomatoes');
  await page.locator('#gh-bed').selectOption('Whole garden');
  await page.locator('#gh-amount').fill('3.5');
  await page.locator('#gh-unit').selectOption('lb');
  await page.locator('#gh-notes').fill('First ripe harvest');
  await page.getByRole('button', { name: 'Save harvest' }).click();

  await expect(page.getByRole('dialog')).toContainText('Roma tomatoes');
  await expect(page.getByRole('dialog')).toContainText('3.5 lb');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-enhancements-v1')));
  expect(saved.harvest).toHaveLength(1);
  expect(saved.harvest[0]).toMatchObject({ crop: 'Roma tomatoes', amount: 3.5, unit: 'lb', bed: 'Whole garden' });

  await page.reload();
  await page.evaluate(() => window.records('harvest', 'Harvest', '🧺'));
  await expect(page.getByRole('dialog')).toContainText('Roma tomatoes');
  await expect(page.getByRole('dialog')).toContainText('3.5 lb');
});


test('Water queue explains missing history and supports one-tap log with Undo', async ({ page }) => {
  await page.locator('.nav button[data-tab="water"]').click();
  await expect(page.locator('#water')).toContainText('No watering history is recorded');
  await expect(page.locator('#water')).toContainText('Check soil');
  await expect(page.locator('#water')).toContainText('Log rain');
  const before = await page.evaluate(() => window.S.plants[0].moisture);
  await page.getByRole('button', { name: 'Log watering' }).first().click();
  await expect.poll(() => page.evaluate(() => window.S.water.length)).toBe(1);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.S.plants[0].moisture)).toBe(before);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => page.evaluate(() => window.S.water.length)).toBe(0);
  await expect.poll(() => page.evaluate(() => window.S.plants[0].moisture)).toBe(before);
});


test('Garden leads with the visual planner and keeps crop cards compact', async ({ page }) => {
  await page.locator('.nav button[data-tab="garden"]').click();
  await expect(page.locator('#garden > #gv7-entry')).toBeVisible();
  await expect(page.locator('#garden .crop-card.compact')).toHaveCount(1);
  await expect(page.locator('#garden .crop-card.compact')).toContainText('Check soil');
  await expect(page.locator('#garden .crop-card.compact')).toContainText('40%');
  await expect(page.locator('#garden .crop-card.compact button')).toHaveCount(1);
  await expect(page.locator('#garden .gsgrid')).toHaveCount(0);
  await expect(page.locator('#garden .garden-timeline')).toHaveCount(0);
});



test('plant with no watering history shows an em dash, never null', async ({ page }) => {
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.getByRole('button', { name: 'View profile' }).click();
  const dialog = page.getByRole('dialog', { name: 'Workflow tomato' });
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toContainText('null');
  await expect(dialog).toContainText('—');
});

test('saving a day with an automatic rain reading replaces it, and manual readings are kept', async ({ page }) => {
  await page.evaluate(() => {
    const today = key();
    S.rain = [{ date: today, amount: 0.3, auto: true }, { date: '2026-11-01', amount: 0.9 }];
    save();
  });
  await page.locator('.nav button[data-tab="water"]').click();
  await page.getByRole('button', { name: /Log rain/ }).click();
  await page.locator('#ra').fill('0.5');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const rain = await page.evaluate(() => window.S.rain);
  expect(rain.filter(x => x.auto)).toHaveLength(0);
  expect(rain.find(x => x.date === '2026-11-01')).toMatchObject({ amount: 0.9 });
});

test('out-of-range rainfall explains the accepted range', async ({ page }) => {
  await page.locator('.nav button[data-tab="water"]').click();
  await page.getByRole('button', { name: /Log rain/ }).click();
  await page.locator('#ra').fill('25');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('between 0 and 20 inches');
});

test('More no longer shows the duplicate Soil-first card', async ({ page }) => {
  await page.locator('.nav button[data-tab="more"]').click();
  await expect(page.locator('#gs-entry')).toHaveCount(0);
  await expect(page.locator('#more')).not.toContainText('Soil-first organic growing');
});
