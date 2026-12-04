const { test, expect } = require('@playwright/test');

const emptySoil = {
  beds: [], tests: [], inputs: [], compost: [], manure: [], seasonChecks: {}
};

test.beforeEach(async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(data => localStorage.setItem('garden-ai-soil-v1', JSON.stringify(data)), emptySoil);
  await page.reload();
  await page.locator('.nav button[data-tab="soil"]').click();
});

test('bed profiles save, persist and calculate their area', async ({ page }) => {
  await page.getByRole('button', { name: /Bed profiles/ }).click();
  await page.getByRole('button', { name: /Add bed/ }).click();
  await page.locator('#gsb-name').fill('North vegetable bed');
  await page.locator('#gsb-l').fill('8');
  await page.locator('#gsb-w').fill('4');
  await page.locator('#gsb-soil').fill('Sandy loam');
  await page.getByRole('button', { name: 'Save bed' }).click();

  await expect(page.getByRole('dialog')).toContainText('North vegetable bed');
  await expect.poll(() => page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('garden-ai-soil-v1'));
    return data.beds[0] && data.beds[0].area;
  })).toBe(32);
  await page.reload();
  await page.locator('.nav button[data-tab="soil"]').click();
  await expect(page.locator('#soil')).toContainText('North vegetable bed');
});

test('compost batch creation and temperature updates persist', async ({ page }) => {
  await page.getByRole('button', { name: /Compost manager/ }).click();
  await page.getByRole('button', { name: /New batch/ }).click();
  await page.locator('#gsc-name').fill('Winter wood-chip compost');
  await page.locator('#gsc-materials').fill('Wood chips, cow manure and leaves');
  await page.locator('#gsc-moist').fill('Slightly damp');
  await page.getByRole('button', { name: 'Create batch' }).click();
  await expect(page.getByRole('dialog')).toContainText('Winter wood-chip compost');

  await page.getByRole('button', { name: 'Update' }).click();
  await page.locator('#gcu-temp').fill('132');
  await page.locator('#gcu-moist').fill('Moist, not dripping');
  await page.locator('#gcu-notes').fill('Checked the center of the pile');
  await page.getByRole('button', { name: 'Save update' }).click();

  await expect(page.getByRole('dialog')).toContainText('132');
  await page.reload();
  await page.locator('.nav button[data-tab="soil"]').click();
  await page.getByRole('button', { name: /Compost manager/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Winter wood-chip compost');
  await expect(page.getByRole('dialog')).toContainText('132');
});

test('raw manure input is added to the manure safety tracker', async ({ page }) => {
  await page.getByRole('button', { name: /Organic input log/ }).click();
  await page.getByRole('button', { name: /Log an input/ }).click();
  await page.locator('#gsi-type').selectOption('Raw manure');
  await page.locator('#gsi-name').fill('Aged but untreated cow manure');
  await page.locator('#gsi-amount').fill('2');
  await page.locator('#gsi-unit').selectOption('cu ft');
  await page.locator('#gsi-bed').selectOption('Whole garden');
  await page.locator('#gsi-npk').fill('');
  await page.getByRole('button', { name: 'Save input' }).click();

  const records = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-soil-v1')));
  expect(records.inputs).toHaveLength(1);
  expect(records.manure).toHaveLength(1);
  expect(records.manure[0].contact).toBe('Soil-contact crop');
  expect(records.manure[0].notes).toContain('120-day interval');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: /Manure safety tracker/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Aged but untreated cow manure');
  await expect(page.getByRole('dialog')).toContainText('days remain');
});

test('soil workspace provides useful observation-first guidance without a soil test', async ({ page }) => {
  await expect(page.locator('#soil')).toContainText('Lab reports are optional');
  await expect(page.locator('#soil')).toContainText('Use observations, crop history and saved inputs');
  const data = await page.evaluate(() => window.GardenContext.read());
  expect(data.soil.tests).toEqual([]);
  expect(data.sources.soil.status).toBe('valid-empty');
  expect(await page.locator('#soil').getByText(/No lab report is saved/).count()).toBe(1);
});


test('Soil starts with three jobs and keeps manure warnings visible', async ({ page }) => {
  const first = page.locator('#soil > *').first();
  await expect(first).toContainText('What to do now');
  await expect(page.locator('#soil .gs-season-task:visible')).toHaveCount(3);
  await expect(page.locator('#soil .gs-note').filter({ hasText: 'Manure safety' })).toBeVisible();
  await expect(page.locator('#soil details.gs-guidance').first()).not.toHaveAttribute('open', '');
  await expect(page.locator('#soil')).toContainText('Lab reports are optional');
});
