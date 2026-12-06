const { test, expect } = require('@playwright/test');

const soil = {
  beds: [{ id: 'bed-plot-test', name: 'Plot test bed', kind: 'Raised bed', l: 8, w: 4, soil: 'Sandy loam', notes: '' }],
  tests: [], inputs: [], compost: [], manure: [], seasonChecks: {}
};
function garden(plants) {
  return { settings: {}, rain: [], water: [], journal: [], done: {}, weather: null, lastWeather: 0, plants };
}
function plant(id, name, emoji, plotKey, cell, slot, spacing) {
  const p = { id, name, emoji, stage: 'Growing', moisture: 50, depth: 12, interval: 3, plotBed: 'Plot test bed', plotBedId: 'bed-plot-test', plotCell: cell, plotSlot: slot, plotSlotV: 2 };
  if (plotKey) p.plotKey = plotKey;
  if (spacing) p.plotSpacing = spacing;
  return p;
}
async function seed(page, plants) {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(data => {
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(data.soil));
    localStorage.setItem('garden-ai-v6', JSON.stringify(data.garden));
  }, { soil, garden: garden(plants) });
  await page.reload();
}
async function openBed(page) {
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.locator('#gv7-entry').getByRole('button', { name: 'Plan a bed' }).click();
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('#gvp-canvas')).toBeVisible();
}

/* Same helper patterns as plot-sheet.spec.js / companion-autoarrange.spec.js. */
async function pickVariety(page, namePattern) {
  const value = await page.locator('#gvp-variety').evaluate((select, source) => {
    const re = new RegExp(source, 'i');
    const option = Array.from(select.options).find(o => re.test(o.textContent));
    return option ? option.value : '';
  }, namePattern.source);
  expect(value, 'the kit should offer a ' + namePattern + ' variety').not.toBe('');
  await page.locator('#gvp-variety').selectOption(value);
  return value;
}
async function addWant(page, namePattern) {
  await pickVariety(page, namePattern);
  await page.getByRole('button', { name: 'Add the picked variety' }).click();
}
async function stepWant(page, namePattern, label, times) {
  const btn = page.locator('.gvp-wantrow').filter({ hasText: namePattern })
    .getByRole('button', { name: label, exact: true });
  for (let i = 0; i < times; i++) await btn.click();
}

test.use({ viewport: { width: 390, height: 844 } });

test('a left north edge puts arranged tomatoes west of cabbage', async ({ page }) => {
  await seed(page, []);

  /* Set the bed's north edge to its left edge through the bed form. */
  await page.locator('.nav button[data-tab="soil"]').click();
  await page.getByRole('button', { name: /Bed profiles/ }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.locator('#gsb-north')).toBeVisible();
  await expect(page.locator('#gsb-north option')).toHaveText(['Top', 'Left', 'Right', 'Bottom']);
  await page.locator('#gsb-north').selectOption('left');
  await page.getByRole('button', { name: 'Save bed' }).click();
  await expect.poll(() => page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('garden-ai-soil-v1'));
    return data.beds[0] && data.beds[0].north;
  })).toBe('left');

  /* Reload and reopen the bed: the saved north edge drives the placer. */
  await page.reload();
  await openBed(page);
  await page.locator('#gvp-plan-btn').click();
  await expect(page.locator('#gvp-plan-drawer')).toBeVisible();

  /* Tomato spacing 30" defaults to 4 plants; step down to 2. */
  await addWant(page, /tomato/i);
  await stepWant(page, /tomato/i, 'One fewer plant', 2);

  /* Cabbage spacing 15" defaults to 6 plants; step down to 2. */
  await addWant(page, /cabbage/i);
  await stepWant(page, /cabbage/i, 'One fewer plant', 4);

  await expect(page.locator('#gvp-want-line')).toContainText('4 of 4 plants fit');
  await page.locator('#gvp-want-btn').click();

  const plants = await page.evaluate(() => window.S.plants);
  expect(plants).toHaveLength(4);
  const tomatoes = plants.filter(p => String(p.plotKey).startsWith('tom-'));
  const cabbage = plants.filter(p => String(p.plotKey).startsWith('cab-'));
  expect(tomatoes).toHaveLength(2);
  expect(cabbage).toHaveLength(2);
  const maxTomatoCol = Math.max(...tomatoes.map(p => p.plotCell[0]));
  const minCabbageCol = Math.min(...cabbage.map(p => p.plotCell[0]));
  expect(maxTomatoCol, 'every tomato column should be west (north) of every cabbage column').toBeLessThan(minCabbageCol);
});

test('spacing overlay draws a dashed ring of the needed spacing at the plant centre', async ({ page }) => {
  await seed(page, [
    plant('tom', 'Brandywine Pink Tomato', '🍅', 'tom-brandywine', [1, 1], 0, 30)
  ]);
  await openBed(page);

  /* All four overlay buttons are present; Off starts selected. */
  for (const mode of ['off', 'spacing', 'shade', 'harvest']) {
    await expect(page.locator('#gvp-overlay-' + mode)).toBeVisible();
  }
  await expect(page.locator('#gvp-overlay-off')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#gvp-svg .gvp-ring-spacing')).toHaveCount(0);

  await page.locator('#gvp-overlay-spacing').click();

  await expect(page.locator('#gvp-overlay-spacing')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#gvp-overlay-off')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#gvp-overlay-legend')).toHaveText('Dashed circle = spacing the plant needs.');

  const rings = page.locator('#gvp-svg .gvp-ring-spacing');
  await expect(rings).toHaveCount(1);
  const ring = await rings.first().evaluate(el => ({
    cx: +el.getAttribute('cx'), cy: +el.getAttribute('cy'), r: +el.getAttribute('r')
  }));
  expect(Math.abs(ring.r - 15)).toBeLessThan(0.6);   // tomato spacing 30" -> r 15
  expect(ring.cx).toBeCloseTo(18, 1);                 // display centre of cell (1,1)
  expect(ring.cy).toBeCloseTo(18, 1);

  /* The ring sits under the plant disc in the SVG. */
  const ringBeforeDisc = await rings.first().evaluate(el => {
    const disc = el.closest('svg').querySelector('.gvp-mark');
    return !!(disc && (el.compareDocumentPosition(disc) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  expect(ringBeforeDisc).toBe(true);
});
