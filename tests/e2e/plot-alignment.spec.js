const { test, expect } = require('@playwright/test');

const soil = {
  beds: [{ id: 'bed-plot-test', name: 'Plot test bed', kind: 'Raised bed', l: 8, w: 4, soil: 'Sandy loam', notes: '' }],
  tests: [], inputs: [], compost: [], manure: [], seasonChecks: {}
};
function plant(id, cell, slot) {
  return { id, name: 'Tomato', emoji: '🍅', stage: 'Growing', moisture: 50, depth: 12, interval: 3, plotBed: 'Plot test bed', plotCell: cell, plotSlot: slot };
}
const garden = {
  settings: {}, rain: [], water: [], journal: [], done: {}, weather: null, lastWeather: 0,
  plants: [
    plant('one', [1, 2], 0),
    plant('two-a', [3, 1], 0), plant('two-b', [3, 1], 30),
    plant('three-a', [0, 3], 0), plant('three-b', [0, 3], 24), plant('three-c', [0, 3], 48)
  ]
};

test.use({ viewport: { width: 390, height: 844 } });

test('plants are centred in their cells by count, not on slot corners', async ({ page }) => {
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

  const marks = await page.evaluate(() => Array.from(document.querySelectorAll('#gvp-svg .gvp-mark'))
    .map(c => ({ cx: +c.getAttribute('cx'), cy: +c.getAttribute('cy'), r: +c.getAttribute('r') })));
  const has = (x, y) => marks.some(m => Math.abs(m.cx - x) < 0.01 && Math.abs(m.cy - y) < 0.01);
  expect(has(18, 30)).toBe(true);    // 1 plant: centre of cell (1,2)
  expect(has(39.4, 18)).toBe(true);  // 2 plants: left third of cell (3,1)
  expect(has(44.6, 18)).toBe(true);  // 2 plants: right third
  expect(has(6, 39.4)).toBe(true);   // 3 plants: top-centre of cell (0,3)
  expect(has(3.2, 44.6)).toBe(true); // bottom-left
  expect(has(8.8, 44.6)).toBe(true); // bottom-right
});
