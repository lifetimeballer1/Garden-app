const { test, expect } = require('@playwright/test');

const soil = {
  beds: [{ id: 'bed-plot-test', name: 'Plot test bed', kind: 'Raised bed', l: 8, w: 4, soil: 'Sandy loam', notes: '' }],
  tests: [], inputs: [], compost: [], manure: [], seasonChecks: {}
};
function plant(id, name, emoji, plotKey, cell, slot, spacing) {
  const p = { id, name, emoji, stage: 'Growing', moisture: 50, depth: 12, interval: 3, plotBed: 'Plot test bed', plotBedId: 'bed-plot-test', plotCell: cell, plotSlot: slot, plotSlotV: 2 };
  if (plotKey) p.plotKey = plotKey;
  if (spacing) p.plotSpacing = spacing;
  return p;
}
function garden(plants) {
  return { settings: {}, rain: [], water: [], journal: [], done: {}, weather: null, lastWeather: 0, plants };
}
async function openBed(page, plants) {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(data => {
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(data.soil));
    localStorage.setItem('garden-ai-v6', JSON.stringify(data.garden));
  }, { soil, garden: garden(plants) });
  await page.reload();
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.locator('#gv7-entry').getByRole('button', { name: 'Plan a bed' }).click();
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('#gvp-canvas')).toBeVisible();
}

/* Picks a variety by its visible name and returns the option value.
 * (Same helper pattern as plot-sheet.spec.js.) */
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

/* Adds the picked variety to the want panel via its button. */
async function addWant(page, namePattern) {
  await pickVariety(page, namePattern);
  await page.getByRole('button', { name: 'Add the picked variety' }).click();
}

/* Clicks a want-row stepper button ('One fewer plant' / 'One more plant'). */
async function stepWant(page, namePattern, label, times) {
  const btn = page.locator('.gvp-wantrow').filter({ hasText: namePattern })
    .getByRole('button', { name: label, exact: true });
  for (let i = 0; i < times; i++) await btn.click();
}

/* Screen point of a cell centre, mapped through the SVG so the ruler margin
 * does not shift the tap. Fails when the pinned picker would cover the cell.
 * (Same helper pattern as plot-sheet.spec.js.) */
async function cellPoint(page, c, r) {
  await page.locator('#gvp-canvas').scrollIntoViewIfNeeded();
  const point = await page.evaluate(({ c, r }) => {
    const svg = document.getElementById('gvp-svg');
    const p = svg.createSVGPoint();
    p.x = c * 12 + 6;
    p.y = r * 12 + 6;
    const screen = p.matrixTransform(svg.getScreenCTM());
    return { x: screen.x, y: screen.y };
  }, { c, r });
  const barBottom = await page.evaluate(() => document.querySelector('.gvp-plantbar').getBoundingClientRect().bottom);
  expect(point.y, 'the tapped cell should sit below the pinned picker').toBeGreaterThan(barBottom + 4);
  return point;
}

test.use({ viewport: { width: 390, height: 844 } });

test('pepper and bean 33 inches apart are flagged keep apart', async ({ page }) => {
  // Pepper avoids "Beans" (plural label) while the bean variety's c is "Bush Bean",
  // and bean's avoid list has no "Pepper", so the old label comparison misses both ways.
  // dist 33 >= pepper spacing 18 (no space conflict) and < 36 (keep-apart window).
  await openBed(page, [
    plant('pep', 'Cal Wonder Bell Pepper', '🫑', 'pep-calwonder', [0, 0], 0, 18),
    plant('bean', 'Bush Blue Lake 274 Bean', '🫘', 'bean-bluelake', [2, 0], 9, 3)
  ]);
  await expect(page.locator('#gvp-stats .gvp-stat.bad b')).not.toHaveText('0');
  await expect(page.locator('#gvp-report li.keep')).toContainText('Keep apart');
});

test('tomato and kale 33 inches apart are flagged keep apart', async ({ page }) => {
  // Tomato slot 0 in cell [0,0] sits at (0.5, 0.5); kale slot 9 in [2,0] at (33.5, 0.5): dist 33.
  // 33 >= tomato spacing 30, so this is not a space conflict; 33 < 36 is the keep-apart window.
  await openBed(page, [
    plant('tom', 'Brandywine Pink Tomato', '🍅', 'tom-brandywine', [0, 0], 0, 30),
    plant('kale', 'Lacinato Kale', '🥬', 'kale-lacinato', [2, 0], 9, 15)
  ]);
  await expect(page.locator('#gvp-stats .gvp-stat.bad b')).not.toHaveText('0');
  await expect(page.locator('#gvp-report li.keep')).toContainText('Keep apart');
});

test('custom Tomatoes beside kit cabbage are flagged keep apart', async ({ page }) => {
  await openBed(page, [
    plant('custom-tom', 'Tomatoes', '🍅', null, [0, 0], 0),
    plant('cab', 'Golden Acre Cabbage', '🥬', 'cab-goldenacre', [2, 0], 9, 15)
  ]);
  await expect(page.locator('#gvp-stats .gvp-stat.bad b')).not.toHaveText('0');
  await expect(page.locator('#gvp-report li.keep')).toContainText('Keep apart');
});

test('tomato and basil 33 inches apart have no keep-apart conflict', async ({ page }) => {
  await openBed(page, [
    plant('tom', 'Brandywine Pink Tomato', '🍅', 'tom-brandywine', [0, 0], 0, 30),
    plant('basil', 'Genovese Basil', '🌿', 'bas-genovese', [2, 0], 9, 8)
  ]);
  await expect(page.locator('#gvp-report')).not.toContainText('Keep apart');
  await expect(page.locator('#gvp-report li.keep')).toHaveCount(0);
});

test('auto-arrange places two tomatoes north of two cabbage with no conflicts', async ({ page }) => {
  await openBed(page, []);
  await page.locator('#gvp-plan-btn').click();
  await expect(page.locator('#gvp-plan-drawer')).toBeVisible();

  /* Tomato spacing 30" defaults to 4 plants; step down to 2. */
  await addWant(page, /tomato/i);
  await expect(page.locator('.gvp-wantrow').filter({ hasText: /tomato/i })).toContainText('4 plants');
  await stepWant(page, /tomato/i, 'One fewer plant', 2);

  /* Cabbage spacing 15" defaults to 6 plants; step down to 2. */
  await addWant(page, /cabbage/i);
  await stepWant(page, /cabbage/i, 'One fewer plant', 4);

  await expect(page.locator('#gvp-want-line')).toContainText('4 of 4 plants fit');
  await expect(page.locator('#gvp-want-btn')).toHaveText('Auto-fill 4 plants');
  await expect(page.locator('#gvp-svg .gvp-ghost')).toHaveCount(4);

  await page.locator('#gvp-want-btn').click();

  const plants = await page.evaluate(() => window.S.plants);
  expect(plants).toHaveLength(4);
  const tomatoes = plants.filter(p => String(p.plotKey).startsWith('tom-'));
  const cabbage = plants.filter(p => String(p.plotKey).startsWith('cab-'));
  expect(tomatoes).toHaveLength(2);
  expect(cabbage).toHaveLength(2);
  const maxTomatoRow = Math.max(...tomatoes.map(p => p.plotCell[1]));
  const minCabbageRow = Math.min(...cabbage.map(p => p.plotCell[1]));
  expect(maxTomatoRow, 'every tomato row should be north of every cabbage row').toBeLessThan(minCabbageRow);

  const tiles = await page.evaluate(() => Array.from(document.querySelectorAll('#gvp-stats .gvp-stat'))
    .map(el => el.querySelector('b').textContent.replace(/\s+/g, '')));
  expect(tiles[3], 'conflicts tile').toBe('0');
});

test('auto-arrange reports plants that cannot fit and places a conflict-free set', async ({ page }) => {
  await openBed(page, []);
  await page.locator('#gvp-plan-btn').click();
  await expect(page.locator('#gvp-plan-drawer')).toBeVisible();

  /* Tomato defaults to 4 plants; step up to 40, far more than fit a 4x8 bed. */
  await addWant(page, /tomato/i);
  await stepWant(page, /tomato/i, 'One more plant', 36);

  await expect(page.locator('.gvp-wantrow').filter({ hasText: /tomato/i })).toContainText('40 plants');
  await expect(page.locator('#gvp-want-line')).toContainText('of 40 plants fit');
  await expect(page.locator('#gvp-want-line')).toContainText("couldn't fit");
  const lineText = await page.locator('#gvp-want-line').textContent();
  const placedCount = Number((lineText.match(/^(\d+) of 40/) || [])[1]);
  expect(placedCount, 'some but not all tomatoes should fit').toBeGreaterThan(0);
  expect(placedCount).toBeLessThan(40);
  await expect(page.locator('.gvp-wantrow').filter({ hasText: /tomato/i }))
    .toContainText('missing ' + (40 - placedCount));
  await expect(page.locator('#gvp-want-btn')).toHaveText('Auto-fill ' + placedCount + ' plants');

  await page.locator('#gvp-want-btn').click();

  const plants = await page.evaluate(() => window.S.plants);
  expect(plants).toHaveLength(placedCount);
  expect(plants.every(p => String(p.plotKey).startsWith('tom-'))).toBe(true);
  const tiles = await page.evaluate(() => Array.from(document.querySelectorAll('#gvp-stats .gvp-stat'))
    .map(el => el.querySelector('b').textContent.replace(/\s+/g, '')));
  expect(tiles[3], 'conflicts tile').toBe('0');
});

test('tapping the tomato cell shows good beside neighbours in the panel', async ({ page }) => {
  await openBed(page, [
    plant('tom', 'Brandywine Pink Tomato', '🍅', 'tom-brandywine', [1, 1], 0, 30)
  ]);
  const point = await cellPoint(page, 1, 1);
  await page.mouse.click(point.x, point.y);
  await expect(page.locator('#gvp-sel')).toContainText('Good beside:');
  await expect(page.locator('#gvp-sel')).toContainText('Basil');
});
