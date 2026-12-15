const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
});

test('a fresh install gets setup, and turning compost off there hides compost', async ({ page }) => {
  await page.goto('/');
  const setup = page.locator('#first-run-setup');
  await expect(setup).toBeVisible();
  await expect(setup.getByText('How much do you want to see?')).toBeVisible();
  await expect(setup.getByText('Free, no account, no ads.')).toBeVisible();

  await setup.locator('#feature-compost-setup').uncheck();
  await setup.getByRole('button', { name: 'Done' }).click();
  await expect(setup).toHaveCount(0);

  await page.locator('.nav button[data-tab="more"]').click();
  await expect(page.locator('#feature-settings #feature-compost')).not.toBeChecked();
  await expect(page.locator('#gv5-c')).toContainText('Winter plan');
  await expect(page.locator('#gv5-c')).not.toContainText('Compost piles');

  await page.locator('.nav button[data-tab="soil"]').click();
  await expect(page.locator('#soil')).not.toContainText('Compost manager');
  await expect(page.locator('#soil')).not.toContainText('Compost batches');

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')));
  expect(saved.settings.features.compost).toBe(false);
  expect(saved.settings.setupDone).toBe(true);

  await page.reload();
  await expect(page.locator('#first-run-setup')).toHaveCount(0);
});

test('existing gardens skip setup, keep compost records, and can turn compost back on', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('garden-ai-v6', JSON.stringify({
      settings: {
        city: 'Rogersville, Alabama', zone: '7b/8a', lat: 34.8, lon: -87.3,
        features: { compost: false, seedKit: true, journal: true },
        piles: [{ id: 'pile-1', name: 'Wood-chip pile', started: '2026-11-01', moisture: 50, turns: [] }]
      },
      plants: [], rain: [], water: [], journal: [], done: {}, weather: null, lastWeather: 0
    }));
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify({
      beds: [{ id: 'bed-1', name: 'Bed 1', kind: 'Raised bed', area: 32 }],
      tests: [], inputs: [],
      compost: [{ id: 'batch-1', name: 'Backyard compost', started: '2026-11-01', status: 'Active decomposition' }],
      manure: [], seasonChecks: {}
    }));
  });
  await page.goto('/');
  await expect(page.locator('#first-run-setup')).toHaveCount(0);

  await page.locator('.nav button[data-tab="soil"]').click();
  await expect(page.locator('#soil')).not.toContainText('Compost ready?');
  await expect(page.locator('#soil')).not.toContainText('Compost manager');

  await page.locator('.nav button[data-tab="more"]').click();
  await page.locator('#feature-settings #feature-compost').check();
  await expect(page.locator('#gv5-c')).toContainText('Compost piles');

  await page.locator('.nav button[data-tab="soil"]').click();
  await expect(page.locator('#soil')).toContainText('Compost manager');
  await expect(page.locator('#soil')).toContainText('Compost ready?');

  const saved = await page.evaluate(() => ({
    garden: JSON.parse(localStorage.getItem('garden-ai-v6')),
    soil: JSON.parse(localStorage.getItem('garden-ai-soil-v1'))
  }));
  expect(saved.garden.settings.piles).toHaveLength(1);
  expect(saved.soil.compost).toHaveLength(1);
});

test('seed-kit and journal switches hide only their entry points', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('garden-ai-v6', JSON.stringify({
      settings: { city: 'Rogersville, Alabama', zone: '7b/8a', lat: 34.8, lon: -87.3, setupDone: true },
      plants: [], rain: [], water: [], journal: [{ ts: 1, title: 'Note', text: 'Kept' }],
      done: {}, weather: null, lastWeather: 0
    }));
  });
  await page.goto('/');
  await page.locator('.nav button[data-tab="more"]').click();
  await expect(page.locator('#gv6')).toBeVisible();
  await expect(page.locator('[data-action="open-journal"]')).toBeVisible();

  await page.locator('#feature-settings #feature-seedKit').uncheck();
  await page.locator('#feature-settings #feature-journal').uncheck();
  await expect(page.locator('#gv6')).toHaveCount(0);
  await expect(page.locator('[data-action="open-journal"]')).toHaveCount(0);

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')));
  expect(saved.journal).toHaveLength(1);
  expect(saved.settings.features).toEqual({ compost: true, seedKit: false, journal: false, seasonMemory: true });
});

test('the basics preset hides compost and journal in one tap, keeping records', async ({ page }) => {
  await page.goto('/');
  const setup = page.locator('#first-run-setup');
  await expect(setup).toBeVisible();
  await expect(setup.locator('#preset-everything-setup')).toHaveAttribute('aria-pressed', 'true');

  await setup.locator('#preset-basics-setup').click();
  await expect(setup.locator('#preset-basics-setup')).toHaveAttribute('aria-pressed', 'true');
  await expect(setup.locator('#preset-basics-setup')).toBeFocused();
  await expect(setup.locator('#feature-compost-setup')).not.toBeChecked();
  await setup.getByRole('button', { name: 'Done' }).click();
  await expect(setup).toHaveCount(0);

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')));
  expect(saved.settings.features).toEqual({ compost: false, seedKit: true, journal: false, seasonMemory: false });

  await page.locator('.nav button[data-tab="more"]').click();
  await expect(page.locator('#feature-settings #preset-basics-settings')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#feature-settings #feature-seedKit')).toBeChecked();
  await expect(page.locator('#feature-settings #feature-journal')).not.toBeChecked();

  await page.locator('#feature-settings #preset-everything-settings').click();
  await expect(page.locator('#feature-settings #feature-compost')).toBeChecked();
  await expect(page.locator('#feature-settings #feature-journal')).toBeChecked();
});
