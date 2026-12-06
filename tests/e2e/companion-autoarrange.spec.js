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
