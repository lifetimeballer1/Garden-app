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

/* Stored-plant centre math mirrors posOf in garden-plot.js (slot point). */
function storedPos(p) {
  const slot = p.plotSlot || 0;
  return { x: p.plotCell[0] * 12 + (slot % 12) + 0.5, y: p.plotCell[1] * 12 + Math.floor(slot / 12) + 0.5 };
}
function storedDist(a, b) {
  const pa = storedPos(a), pb = storedPos(b);
  return Math.sqrt((pa.x - pb.x) ** 2 + (pa.y - pb.y) ** 2);
}
function minDistBetween(listA, listB) {
  let best = Infinity;
  listA.forEach(a => listB.forEach(b => { best = Math.min(best, storedDist(a, b)); }));
  return best;
}
async function conflictsTile(page) {
  const tiles = await page.evaluate(() => Array.from(document.querySelectorAll('#gvp-stats .gvp-stat'))
    .map(el => el.querySelector('b').textContent.replace(/\s+/g, '')));
  return tiles[3];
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

test('auto-arrange clusters corn, beans and squash within 36 inches', async ({ page }) => {
  /* Seed tightened after the red runs: on a fully empty bed the old scorer
   * clusters the trio by chance (north bonus + good-companion 50s stack in
   * the NW corner). Pre-planted lettuces at (2,0), (0,2) and (2,1) block
   * the corner cells the old scorer uses; the root-depth difference from
   * corn is what the new scoring rewards when corn lands beside them. */
  await openBed(page, [
    plant('seed-let', 'Pirat Lettuce', '🥬', 'let-pirat', [2, 0], 0, 10),
    plant('seed-let2', 'Gourmet Mix Lettuce', '🥬', 'let-gourmet', [0, 2], 0, 8),
    plant('seed-let3', 'Pirat Lettuce', '🥬', 'let-pirat', [2, 1], 0, 10)
  ]);
  await page.locator('#gvp-plan-btn').click();
  await expect(page.locator('#gvp-plan-drawer')).toBeVisible();

  /* Corn defaults to 12 plants (10" spacing); step down to 1. */
  await addWant(page, /corn/i);
  await stepWant(page, /corn/i, 'One fewer plant', 11);

  /* Bush bean defaults to 12 plants (3" spacing); step down to 4. */
  await addWant(page, /bean/i);
  await stepWant(page, /bean/i, 'One fewer plant', 8);

  /* Zucchini defaults to 4 plants (24" spacing); step down to 1. */
  await addWant(page, /zucchini/i);
  await stepWant(page, /zucchini/i, 'One fewer plant', 3);

  await expect(page.locator('#gvp-want-line')).toContainText('6 of 6 plants fit');
  await page.locator('#gvp-want-btn').click();

  const plants = await page.evaluate(() => window.S.plants.filter(p => !['seed-let', 'seed-let2', 'seed-let3'].includes(p.id)));
  expect(plants).toHaveLength(6);
  const corn = plants.filter(p => String(p.plotKey).startsWith('cor-'));
  const beans = plants.filter(p => String(p.plotKey).startsWith('bean-'));
  const squash = plants.filter(p => String(p.plotKey).startsWith('zuc-'));
  expect(corn).toHaveLength(1);
  expect(beans).toHaveLength(4);
  expect(squash).toHaveLength(1);
  expect(minDistBetween(corn, beans), 'corn-bean within 36"').toBeLessThanOrEqual(36);
  expect(minDistBetween(beans, squash), 'bean-squash within 36"').toBeLessThanOrEqual(36);
  expect(storedDist(corn[0], squash[0]), 'corn-squash within 36"').toBeLessThanOrEqual(36);
  expect(await conflictsTile(page), 'conflicts tile').toBe('0');
});

test('auto-arrange puts squash within 24 inches of cucumber as a trap crop', async ({ page }) => {
  /* Seed tightened after the red runs: on a fully empty bed the old scorer's
   * north bonus lands a cucumber beside a zucchini by chance. A pre-planted
   * zucchini at (3,0) is a same-kind lure for the old scorer's first
   * zucchini and blocks its north row; the trap bonus must still pull a
   * cucumber beside a placed squash. */
  await openBed(page, [
    plant('seed-zuc', 'Cocozelle Zucchini', '🥒', 'zuc-cocozelle', [3, 0], 0, 24)
  ]);
  await page.locator('#gvp-plan-btn').click();
  await expect(page.locator('#gvp-plan-drawer')).toBeVisible();

  /* Cucumber defaults to 6 plants (18" spacing); step down to 2. */
  await addWant(page, /cucumber/i);
  await stepWant(page, /cucumber/i, 'One fewer plant', 4);

  /* Zucchini defaults to 4 plants (24" spacing); step down to 2. */
  await addWant(page, /zucchini/i);
  await stepWant(page, /zucchini/i, 'One fewer plant', 2);

  await expect(page.locator('#gvp-want-line')).toContainText('4 of 4 plants fit');
  await page.locator('#gvp-want-btn').click();

  const plants = await page.evaluate(() => window.S.plants.filter(p => p.id !== 'seed-zuc'));
  expect(plants).toHaveLength(4);
  const cucumbers = plants.filter(p => String(p.plotKey).startsWith('cuc-'));
  const squash = plants.filter(p => String(p.plotKey).startsWith('zuc-'));
  expect(cucumbers).toHaveLength(2);
  expect(squash).toHaveLength(2);
  expect(minDistBetween(squash, cucumbers), 'a squash within 24" of a cucumber').toBeLessThanOrEqual(24);
  expect(await conflictsTile(page), 'conflicts tile').toBe('0');
});

test('auto-arrange beds carrots within 24 inches of tomatoes for root depth', async ({ page }) => {
  /* Seed tightened after the red run: with only tomatoes and carrots the old
   * good-companion +50 already beds a carrot beside a tomato. A pre-planted
   * lettuce at (3,7) — also a "good beside" carrot, in the high-south-bonus
   * corner — out-scores the tomato cell under the old weights, so only the
   * root-depth bonus can pull a carrot back to the tomatoes. */
  await openBed(page, [
    plant('seed-let', 'Gourmet Mix Lettuce', '🥬', 'let-gourmet', [3, 7], 0, 8)
  ]);
  await page.locator('#gvp-plan-btn').click();
  await expect(page.locator('#gvp-plan-drawer')).toBeVisible();

  /* San Marzano is the 24"-spacing tomato: with a 30" tomato every plant
   * within 24" would be a spacing conflict, so zero conflicts could not hold. */
  await addWant(page, /san marzano/i);
  await stepWant(page, /san marzano/i, 'One fewer plant', 2);

  /* Carrot defaults to 12 plants (2" spacing); step down to 8. */
  await addWant(page, /carrot/i);
  await stepWant(page, /carrot/i, 'One fewer plant', 4);

  await expect(page.locator('#gvp-want-line')).toContainText('10 of 10 plants fit');
  await page.locator('#gvp-want-btn').click();

  const plants = await page.evaluate(() => window.S.plants.filter(p => p.id !== 'seed-let'));
  expect(plants).toHaveLength(10);
  const tomatoes = plants.filter(p => String(p.plotKey).startsWith('tom-'));
  const carrots = plants.filter(p => String(p.plotKey).startsWith('car-'));
  expect(tomatoes).toHaveLength(2);
  expect(carrots).toHaveLength(8);
  expect(minDistBetween(carrots, tomatoes), 'a carrot within 24" of a tomato').toBeLessThanOrEqual(24);
  expect(await conflictsTile(page), 'conflicts tile').toBe('0');
});

test('auto-arrange suggests a quick fill beside a lone tomato on the preview', async ({ page }) => {
  await openBed(page, []);
  await page.locator('#gvp-plan-btn').click();
  await expect(page.locator('#gvp-plan-drawer')).toBeVisible();

  /* Tomato defaults to 4 plants; step down to 1. Check the hint on the
   * preview line BEFORE Auto-fill writes anything. */
  await addWant(page, /tomato/i);
  await stepWant(page, /tomato/i, 'One fewer plant', 3);

  await expect(page.locator('#gvp-want-line')).toContainText('1 of 1 plants fit');
  await expect(page.locator('#gvp-want-line'))
    .toContainText('Quick fill beside the slow crops: radish or lettuce can finish before they need the room.');
});
