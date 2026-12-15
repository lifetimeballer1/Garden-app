const { test, expect } = require('@playwright/test');

/* Generator UX: seeds + garden size -> preview -> accept -> customise,
 * with unknown varieties left out honestly and existing plants kept by
 * default. */

const soil = {
  beds: [{ id: 'bed-gen', name: 'Gen bed', kind: 'Raised bed', l: 8, w: 4, north: 'top', soil: '', notes: '' }],
  tests: [], inputs: [], compost: [], manure: [], seasonChecks: {}
};
const existing = {
  id: 'keep-me', name: 'Existing Tomato', emoji: '🍅', stage: 'Growing',
  moisture: 50, depth: 12, interval: 3,
  plotBed: 'Gen bed', plotBedId: 'bed-gen', plotCell: [0, 0], plotSlot: 0, plotSlotV: 2
};

async function openGenerator(page, { withBed = true, inventory = [] } = {}) {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(data => {
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(data.soil));
    localStorage.setItem('garden-ai-v6', JSON.stringify(data.garden));
    localStorage.setItem('garden-ai-enhancements-v1', JSON.stringify(data.enh));
  }, {
    soil: withBed ? soil : { beds: [], tests: [], inputs: [], compost: [], manure: [], seasonChecks: {} },
    garden: { settings: {}, rain: [], water: [], journal: [], done: {}, plants: withBed ? [existing] : [] },
    enh: { fertilizer: [], amendments: [], pests: [], harvest: [], seeds: inventory, reminders: [], photos: [], journal: [], plantsMeta: {} }
  });
  await page.reload();
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.locator('#ggen-entry').getByRole('button', { name: 'Generate a layout' }).click();
  await expect(page.getByRole('heading', { name: 'Generate my garden' })).toBeVisible();
}

test('inventory + manual unknown seed: preview explains left-out, apply keeps existing', async ({ page }) => {
  await openGenerator(page, { inventory: [{ name: 'Pirat Lettuce', qty: '1 packet', year: '2026', notes: '' }] });
  await page.getByRole('button', { name: /Add all 1 seed from my inventory/ }).click();
  await page.locator('#ggen-manual-name').fill('Zebra Melon X9');
  await page.locator('#ggen-manual-want').fill('2');
  await page.getByRole('button', { name: 'Add typed variety' }).click();
  await page.getByRole('button', { name: 'Generate layout' }).click();

  await expect(page.getByRole('heading', { name: 'Your generated layout' })).toBeVisible();
  await expect(page.locator('.ggen-canvas svg')).toBeVisible();
  await expect(page.getByText(/Left out, and why/)).toBeVisible();
  await expect(page.getByText(/Zebra Melon X9/)).toBeVisible();
  await expect(page.getByText(/spacing .* unknown|unknown.*left out/i).first()).toBeVisible();

  await page.getByRole('button', { name: /Accept — add \d+ plants? to my beds/ }).click();
  await expect(page.getByRole('heading', { name: 'Layout applied' })).toBeVisible();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')));
  expect(saved.plants.some(p => p.id === 'keep-me'), 'existing plant is kept').toBe(true);
  const added = saved.plants.filter(p => p.id.startsWith('gen-'));
  expect(added.length).toBeGreaterThan(0);
  expect(added.every(p => p.stage === 'Planned' && p.plotBedId === 'bed-gen')).toBe(true);
  expect(saved.plants.some(p => p.name === 'Zebra Melon X9')).toBe(false);

  /* Customise afterwards in the existing bed editor. */
  await page.getByRole('button', { name: 'Customise Gen bed' }).click();
  await expect(page.locator('#gvp-canvas')).toBeVisible();
});

test('one garden size creates the bed on accept, undo removes both', async ({ page }) => {
  await openGenerator(page, { withBed: false });
  await page.getByRole('button', { name: 'Add the whole 40-variety kit' }).click();
  await page.locator('#ggen-size-name').fill('Back garden');
  await page.locator('#ggen-size-w').fill('8');
  await page.locator('#ggen-size-l').fill('16');
  /* onchange handlers commit the size fields */
  await page.locator('#ggen-size-l').blur();
  await page.getByRole('button', { name: 'Generate layout' }).click();
  await expect(page.getByRole('heading', { name: 'Your generated layout' })).toBeVisible();
  await page.getByRole('button', { name: /Accept — add \d+ plants? to my beds/ }).click();
  await expect(page.getByRole('heading', { name: 'Layout applied' })).toBeVisible();
  await expect(page.getByText(/saved "Back garden" as a new bed/)).toBeVisible();

  let state = await page.evaluate(() => ({
    soil: JSON.parse(localStorage.getItem('garden-ai-soil-v1')),
    garden: JSON.parse(localStorage.getItem('garden-ai-v6'))
  }));
  expect(state.soil.beds.map(b => b.name)).toContain('Back garden');
  expect(state.garden.plants.length).toBeGreaterThan(10);

  await page.getByRole('button', { name: 'Undo this apply' }).click();
  state = await page.evaluate(() => ({
    soil: JSON.parse(localStorage.getItem('garden-ai-soil-v1')),
    garden: JSON.parse(localStorage.getItem('garden-ai-v6'))
  }));
  expect(state.soil.beds.map(b => b.name)).not.toContain('Back garden');
  expect(state.garden.plants).toHaveLength(0);
});

test('replace-all asks a specific confirmation before removing anything', async ({ page }) => {
  await openGenerator(page, { inventory: [{ name: 'Pirat Lettuce', qty: '1 packet' }] });
  await page.getByRole('button', { name: /Add all 1 seed/ }).click();
  await page.getByLabel(/Replace everything plotted/).check();
  await page.getByRole('button', { name: 'Generate layout' }).click();
  await page.getByRole('button', { name: /Accept — add/ }).click();
  await expect(page.getByText(/Confirm replacement/)).toBeVisible();
  await expect(page.getByText(/remove 1 existing plant record/)).toBeVisible();
  /* Nothing removed yet. */
  let saved = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')));
  expect(saved.plants.some(p => p.id === 'keep-me')).toBe(true);
  await page.getByRole('button', { name: 'Keep my plants instead' }).click();
  await expect(page.getByRole('heading', { name: 'Your generated layout' })).toBeVisible();
  saved = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')));
  expect(saved.plants.some(p => p.id === 'keep-me')).toBe(true);
});
