const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const path = require('node:path');

const garden = {
  settings: { city: 'Rogersville', zone: '7b/8a', piles: [{ id: 'pile-roundtrip', name: 'Winter compost' }] },
  plants: [{ id: 'tomato-roundtrip', name: 'Tomato', crop: 'Tomato' }],
  rain: [], water: [], journal: [], done: {}, weather: null, lastWeather: 0
};
const enhancements = {
  fertilizer: [], amendments: [], pests: [], harvest: [], seeds: [], reminders: [],
  photos: [], journal: [], plantsMeta: {}
};
const soil = {
  beds: [{ id: 'bed-roundtrip', name: 'North bed' }], tests: [], inputs: [],
  compost: [{ id: 'soil-compost-roundtrip' }], manure: [], seasonChecks: {}
};

test.beforeEach(async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
});

test('garden records persist after reload', async ({ page }) => {
  await page.evaluate(data => localStorage.setItem('garden-ai-v6', JSON.stringify(data)), garden);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.S && window.S.plants?.[0]?.id)).toBe('tomato-roundtrip');
  await page.evaluate(() => {
    window.S.plants[0].name = 'Saved tomato';
    window.save();
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.S && window.S.plants?.[0]?.name)).toBe('Saved tomato');
});

test('full backup export includes garden, enhancements and soil stores', async ({ page }, testInfo) => {
  await page.evaluate(data => {
    localStorage.setItem('garden-ai-v6', JSON.stringify(data.garden));
    localStorage.setItem('garden-ai-enhancements-v1', JSON.stringify(data.enhancements));
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(data.soil));
  }, { garden, enhancements, soil });
  await page.reload();
  const downloadPromise = page.waitForEvent('download');
  await page.evaluate(() => window.gxExport());
  const download = await downloadPromise;
  const target = path.join(testInfo.outputDir, download.suggestedFilename());
  await download.saveAs(target);
  const payload = JSON.parse(await fs.readFile(target, 'utf8'));
  expect(payload.version).toBe(5);
  expect(payload.garden.plants[0].id).toBe('tomato-roundtrip');
  expect(payload.enhancements.harvest).toEqual([]);
  expect(payload.soil.beds[0].id).toBe('bed-roundtrip');
  expect(payload.soil.compost[0].id).toBe('soil-compost-roundtrip');
});

test('full backup import restores all stores and reloads the app', async ({ page }) => {
  const replacementGarden = {
    ...garden,
    plants: [{ id: 'restored-tomato', name: 'Restored tomato' }]
  };
  const payload = { version: 5, exported: new Date().toISOString(), garden: replacementGarden, enhancements, soil };
  await page.evaluate(() => {
    localStorage.setItem('garden-ai-v6', JSON.stringify({ settings: {}, plants: [], rain: [], water: [], journal: [], done: {}, weather: null, lastWeather: 0 }));
    localStorage.setItem('garden-ai-enhancements-v1', JSON.stringify({ fertilizer: [], amendments: [], pests: [], harvest: [], seeds: [], reminders: [], photos: [], journal: [], plantsMeta: {} }));
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify({ beds: [], tests: [], inputs: [], compost: [], manure: [], seasonChecks: {} }));
  });
  const chooserPromise = page.waitForEvent('filechooser');
  await page.evaluate(() => window.gxImport());
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: 'garden-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(payload))
  });
  // Sheet header copies the h3 text, so query the heading role to stay unambiguous.
  await expect(page.getByRole('heading', { name: 'Restore this backup?' })).toBeVisible();
  await expect(page.getByText('0 now \u2192 1 in backup').first()).toBeVisible();
  await page.getByRole('button', { name: 'Restore backup' }).click();
  await page.waitForLoadState('load');
  await expect.poll(() => page.evaluate(() => window.S && window.S.plants?.[0]?.id)).toBe('restored-tomato');
  const stores = await page.evaluate(() => ({
    enhancement: JSON.parse(localStorage.getItem('garden-ai-enhancements-v1') || 'null'),
    soil: JSON.parse(localStorage.getItem('garden-ai-soil-v1') || 'null')
  }));
  expect(stores.enhancement).not.toBeNull();
  expect(stores.soil.beds[0].id).toBe('bed-roundtrip');
  expect(stores.soil.compost[0].id).toBe('soil-compost-roundtrip');
});


test('malformed backup is rejected without changing saved garden data', async ({ page }) => {
  const savedGarden = {
    ...garden,
    plants: [{ id: 'keep-this-plant', name: 'Keep this plant' }]
  };
  const savedEnhancements = { ...enhancements, harvest: [{ id: 'keep-harvest' }] };
  const savedSoil = { ...soil, beds: [{ id: 'keep-this-bed', name: 'Keep this bed' }] };
  await page.evaluate(data => {
    localStorage.setItem('garden-ai-v6', JSON.stringify(data.garden));
    localStorage.setItem('garden-ai-enhancements-v1', JSON.stringify(data.enhancements));
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(data.soil));
  }, { garden: savedGarden, enhancements: savedEnhancements, soil: savedSoil });
  await page.reload();

  const invalidPayload = {
    version: 5,
    garden: { ...garden, plants: [{ id: 'must-not-import', name: 'Invalid import' }] },
    enhancements,
    soil: { beds: 'not-an-array', tests: [], inputs: [], compost: [], manure: [], seasonChecks: {} }
  };
  const chooserPromise = page.waitForEvent('filechooser');
  await page.evaluate(() => window.gxImport());
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: 'malformed-garden-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(invalidPayload))
  });

  await expect(page.getByText(/Invalid soil data/i)).toBeVisible();
  const stores = await page.evaluate(() => ({
    garden: JSON.parse(localStorage.getItem('garden-ai-v6') || 'null'),
    enhancements: JSON.parse(localStorage.getItem('garden-ai-enhancements-v1') || 'null'),
    soil: JSON.parse(localStorage.getItem('garden-ai-soil-v1') || 'null')
  }));
  expect(stores.garden.plants[0].id).toBe('keep-this-plant');
  expect(stores.enhancements.harvest[0].id).toBe('keep-harvest');
  expect(stores.soil.beds[0].id).toBe('keep-this-bed');
  await expect.poll(() => page.evaluate(() => window.S && window.S.plants?.[0]?.id)).toBe('keep-this-plant');
});


test('cancelling reset preserves every garden data store', async ({ page }) => {
  await page.evaluate(data => {
    localStorage.setItem('garden-ai-v6', JSON.stringify(data.garden));
    localStorage.setItem('garden-ai-enhancements-v1', JSON.stringify(data.enhancements));
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(data.soil));
  }, { garden, enhancements, soil });
  await page.reload();
  await page.locator('.nav button[data-tab="more"]').click();
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Reset local data' }).click();

  const saved = await page.evaluate(() => ({
    garden: JSON.parse(localStorage.getItem('garden-ai-v6') || 'null'),
    enhancements: JSON.parse(localStorage.getItem('garden-ai-enhancements-v1') || 'null'),
    soil: JSON.parse(localStorage.getItem('garden-ai-soil-v1') || 'null')
  }));
  expect(saved.garden.plants[0].id).toBe('tomato-roundtrip');
  expect(saved.enhancements).not.toBeNull();
  expect(saved.soil.beds[0].id).toBe('bed-roundtrip');
});

test('confirmed reset clears primary, soil and enhancement stores', async ({ page }) => {
  await page.evaluate(data => {
    localStorage.setItem('garden-ai-v6', JSON.stringify(data.garden));
    localStorage.setItem('garden-ai-enhancements-v1', JSON.stringify(data.enhancements));
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(data.soil));
  }, { garden, enhancements, soil });
  await page.reload();
  await page.locator('.nav button[data-tab="more"]').click();
  /* Reset still asks with confirm() (only backup import moved to a preview
   * sheet), and Playwright auto-dismisses dialogs with no listener, which
   * would cancel the reset this test means to confirm. */
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Reset local data' }).click();

  await expect.poll(() => page.evaluate(() => ({
    garden: JSON.parse(localStorage.getItem('garden-ai-v6') || 'null'),
    enhancements: JSON.parse(localStorage.getItem('garden-ai-enhancements-v1') || 'null'),
    soil: localStorage.getItem('garden-ai-soil-v1')
  }))).toMatchObject({
    garden: { plants: expect.any(Array) },
    enhancements: { harvest: [] },
    soil: null
  });
  const reset = await page.evaluate(() => ({
    garden: JSON.parse(localStorage.getItem('garden-ai-v6') || 'null'),
    enhancements: JSON.parse(localStorage.getItem('garden-ai-enhancements-v1') || 'null')
  }));
  expect(reset.garden.plants.some(plant => plant.id === 'tomato-roundtrip')).toBe(false);
  expect(reset.enhancements.harvest).toEqual([]);
});


test('legacy garden-only backup restores without changing its saved records', async ({ page }) => {
  const legacy = {
    garden: {
      settings: { city: 'Rogersville', zone: '7b/8a' },
      plants: [{ id: 'legacy-tomato', name: 'Legacy tomato' }],
      rain: [], water: [], journal: [], done: {}
    }
  };
  const chooserPromise = page.waitForEvent('filechooser');
  await page.evaluate(() => window.gxImport());
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: 'garden-v2-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(legacy))
  });
  await page.getByRole('button', { name: 'Restore backup' }).click();
  await page.waitForLoadState('load');
  await expect.poll(() => page.evaluate(() => window.S && window.S.plants?.[0]?.id)).toBe('legacy-tomato');
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6') || 'null'));
  expect(restored.settings.city).toBe('Rogersville');
  expect(restored.plants[0].name).toBe('Legacy tomato');
});

test('legacy toolkit alias and older enhancement fields are normalized on import', async ({ page }) => {
  const legacy = {
    version: 3,
    toolkit: {
      fertilizer: [{ id: 'legacy-feed', name: 'Old fertilizer record' }],
      soil: [{ id: 'legacy-amendment', name: 'Old soil amendment' }],
      stages: { 'legacy-plant': 'Growing' }
    }
  };
  const chooserPromise = page.waitForEvent('filechooser');
  await page.evaluate(() => window.gxImport());
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: 'garden-v3-toolkit-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(legacy))
  });
  await page.getByRole('button', { name: 'Restore backup' }).click();
  await page.waitForLoadState('load');
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-enhancements-v1') || 'null'));
  expect(restored).not.toBeNull();
  expect(restored.fertilizer[0].id).toBe('legacy-feed');
  expect(restored.amendments[0].id).toBe('legacy-amendment');
  expect(restored.plantsMeta['legacy-plant']).toBe('Growing');
});
