const { test, expect } = require('@playwright/test');

/* A 4 x 8 ft bed is 4 columns x 8 rows of 12-inch cells, so 32 cells. */
const soil = {
  beds: [{ id: 'bed-plot-test', name: 'Plot test bed', kind: 'Raised bed', l: 8, w: 4, soil: 'Sandy loam', notes: '' }],
  tests: [], inputs: [], compost: [], manure: [], seasonChecks: {}
};
const garden = {
  settings: {}, plants: [], rain: [], water: [], journal: [], done: {}, weather: null, lastWeather: 0
};

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(data => {
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(data.soil));
    localStorage.setItem('garden-ai-v6', JSON.stringify(data.garden));
  }, { soil, garden });
  await page.reload();
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.locator('#gv7-entry').getByRole('button', { name: 'Plan a bed' }).click();
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('#gvp-canvas')).toBeVisible();
});

/* Picks a variety by its visible name and returns the option value. */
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

/* The four tile numbers, with the cells tile flattened to "used/total". */
async function tileValues(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('#gvp-stats .gvp-stat'))
    .map(el => el.querySelector('b').textContent.replace(/\s+/g, '')));
}

/* Screen point of a cell centre, mapped through the SVG so the ruler margin
 * does not shift the tap. Fails when the pinned picker would cover the cell. */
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

test('the sheet puts the picker above the tiles and the bed, and counts growing and planned apart', async ({ page }) => {
  const tops = await page.evaluate(() => {
    const top = selector => document.querySelector(selector).getBoundingClientRect().top;
    return { bar: top('.gvp-plantbar'), stats: top('#gvp-stats'), canvas: top('#gvp-canvas') };
  });
  expect(tops.bar).toBeLessThan(tops.stats);
  expect(tops.stats).toBeLessThan(tops.canvas);

  await expect(page.locator('#gvp-stats .gvp-stat')).toHaveCount(4);
  const labels = await page.evaluate(() => Array.from(document.querySelectorAll('#gvp-stats .gvp-stat span')).map(s => s.textContent.trim()));
  expect(labels).toEqual(['growing', 'planned', 'cells', 'conflicts']);
  expect(await tileValues(page)).toEqual(['0', '0', '0/32', '0']);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('the picker pins under the sheet header while the bed scrolls', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('.sheet').scrollTop = 260; });
  const pinned = await page.evaluate(() => {
    const bar = document.querySelector('.gvp-plantbar').getBoundingClientRect();
    const hit = document.elementFromPoint(bar.left + 40, bar.top + bar.height / 2);
    return { top: Math.round(bar.top), tag: hit ? hit.tagName : '' };
  });
  expect(pinned.top).toBeGreaterThan(60);
  expect(pinned.top).toBeLessThan(80);
  expect(pinned.tag, 'the pinned picker should be tappable, not covered by the header').toBe('SELECT');
});

test('the plan drawer previews the planting and writes nothing until it is used', async ({ page }) => {
  const ghosts = page.locator('#gvp-svg .gvp-ghost');
  await page.locator('#gvp-plan-btn').click();
  await expect(page.locator('#gvp-plan-drawer')).toBeVisible();
  await expect(page.locator('#gvp-plan-btn')).toHaveText('Close plan');
  await expect(ghosts).toHaveCount(0);

  await pickVariety(page, /carrot/i);
  await page.getByRole('button', { name: 'Add the picked variety' }).click();
  /* Carrot spacing is under 12 inches, so it defaults to 12 plants, and all
   * 12 fit the whole bed (six per cell at 2-inch spacing in two cells). */
  const wholeBed = await ghosts.count();
  expect(wholeBed).toBe(12);
  await expect(page.locator('.gvp-wantrow')).toContainText('12/12 plants');
  await expect(page.locator('#gvp-want-line')).toContainText('12 of 12 plants fit');

  /* Restricting the area to one cell leaves room for only six of them. */
  await page.evaluate(() => {
    const rows = document.getElementById('gvp-want-rows');
    rows.value = '1';
    rows.dispatchEvent(new Event('change'));
    const cols = document.getElementById('gvp-want-cols');
    cols.value = '1';
    cols.dispatchEvent(new Event('change'));
  });
  const oneCell = await ghosts.count();
  expect(oneCell).toBe(6);
  expect(oneCell).toBeLessThan(wholeBed);
  await expect(page.locator('#gvp-want-line')).toContainText('6 of 12 plants fit');
  await expect(page.locator('#gvp-want-line')).toContainText("couldn't fit");
  await expect(page.locator('.gvp-wantrow')).toContainText('missing 6');

  await page.locator('#gvp-plan-btn').click();
  await expect(page.locator('#gvp-plan-drawer')).toBeHidden();
  await expect(page.locator('#gvp-plan-btn')).toHaveText('+ Plant');
  await expect(ghosts).toHaveCount(0);
  expect(await page.evaluate(() => window.S.plants.length), 'the preview should not be saved').toBe(0);
});

test('tapping a cell plants the visible variety and the tiles split plans from growing', async ({ page }) => {
  await pickVariety(page, /carrot/i);
  const point = await cellPoint(page, 1, 1);
  await page.mouse.click(point.x, point.y);

  await expect(page.locator('#toast')).toContainText('Carrot');
  expect(await tileValues(page)).toEqual(['0', '1', '1/32', '0']);
  expect(await page.evaluate(() => window.S.plants[0])).toMatchObject({
    stage: 'Planned', plotCell: [1, 1], plotBedId: 'bed-plot-test'
  });

  await page.mouse.click(point.x, point.y);
  await expect(page.locator('#gvp-sel')).toContainText('Carrot');
  /* The garden list behind the sheet also offers "Mark planted" for the same
   * record, so the card's own button is the one to press. */
  await page.locator('#gvp-sel').getByRole('button', { name: 'Mark planted' }).click();
  expect(await tileValues(page)).toEqual(['1', '0', '1/32', '0']);
  expect(await page.evaluate(() => window.S.plants[0].stage)).toBe('Growing');
});
