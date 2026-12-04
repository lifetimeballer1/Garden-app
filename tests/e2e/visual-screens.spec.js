const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const path = require('node:path');

test('all screens fit mobile widths in both themes and produce comparison screenshots', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(); d.setDate(d.getDate() + i); return d.toISOString().slice(0, 10);
    });
    localStorage.setItem('garden-ai-v6', JSON.stringify({
      settings: { city: 'Rogersville, Alabama', zone: '7b/8a', lat: 34.8, lon: -87.3, theme: 'auto' },
      plants: [
        { id: 'visual-tomato', name: 'Tomatoes', emoji: '🍅', depth: 18, interval: 3, stage: 'Growing', moisture: 62 },
        { id: 'visual-pepper', name: 'Peppers', emoji: '🫑', depth: 12, interval: 4, stage: 'Growing', moisture: 58 },
        { id: 'visual-cucumber', name: 'Cucumbers', emoji: '🥒', depth: 12, interval: 3, stage: 'Growing', moisture: 55 },
        { id: 'visual-watermelon', name: 'Watermelon', emoji: '🍉', depth: 18, interval: 4, stage: 'Growing', moisture: 50 },
        { id: 'visual-strawberry', name: 'Strawberries', emoji: '🍓', depth: 8, interval: 4, stage: 'Growing', moisture: 60 }
      ],
      rain: [], water: [], journal: [], done: {},
      weather: {
        current: { temp: 51, code: 2, soil0: 0.22, soil1: 0.24, soil2: 0.3 },
        daily: { time: days, lo: [31, 35, 37, 39, 40, 38, 37], hi: [45, 47, 50, 52, 54, 53, 51], prob: [10, 20, 15, 10, 5, 10, 15], rain: [0, 0, 0, 0, 0, 0, 0], code: [2, 2, 1, 0, 0, 2, 1], et0: [0.1, 0.1, 0.12, 0.15, 0.16, 0.14, 0.1] }
      },
      lastWeather: Date.now()
    }));
  });
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const output = path.join(process.cwd(), 'test-results', 'visual');
  await fs.mkdir(output, { recursive: true });
  const screens = ['today', 'garden', 'soil', 'water', 'weather', 'journal', 'more'];
  for (const theme of ['daylight', 'night']) {
    await page.evaluate(value => window.themeSave(value), theme);
    for (const width of [375, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const screen of screens) {
        await page.evaluate(id => window.goTab(id), screen);
        await expect(page.locator('#' + screen)).toHaveClass(/active/);
        const dimensions = await page.evaluate(() => ({
          client: document.documentElement.clientWidth,
          scroll: document.documentElement.scrollWidth
        }));
        expect(dimensions.scroll, theme + ' ' + width + 'px ' + screen + ' horizontal overflow').toBeLessThanOrEqual(dimensions.client);
        if (width === 390) {
          await page.screenshot({ path: path.join(output, 'after-' + theme + '-' + screen + '.png'), fullPage: false });
        }
      }
    }
  }
  expect(errors).toEqual([]);
});


test('capture main branch baseline screens at 390 by 844', async ({ browser }) => {
  test.skip(!process.env.CI, 'The main-branch baseline server is started by the CI workflow.');
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(); d.setDate(d.getDate() + i); return d.toISOString().slice(0, 10);
    });
    localStorage.setItem('garden-ai-v6', JSON.stringify({
      settings: { city: 'Rogersville, Alabama', zone: '7b/8a', lat: 34.8, lon: -87.3 },
      plants: [
        { id: 'baseline-tomato', name: 'Tomatoes', emoji: '🍅', depth: 18, interval: 3, stage: 'Growing', moisture: 62 },
        { id: 'baseline-pepper', name: 'Peppers', emoji: '🫑', depth: 12, interval: 4, stage: 'Growing', moisture: 58 },
        { id: 'baseline-cucumber', name: 'Cucumbers', emoji: '🥒', depth: 12, interval: 3, stage: 'Growing', moisture: 55 },
        { id: 'baseline-watermelon', name: 'Watermelon', emoji: '🍉', depth: 18, interval: 4, stage: 'Growing', moisture: 50 },
        { id: 'baseline-strawberry', name: 'Strawberries', emoji: '🍓', depth: 8, interval: 4, stage: 'Growing', moisture: 60 }
      ],
      rain: [], water: [], journal: [], done: {},
      weather: { current: { temp: 51, code: 2, soil0: 0.22, soil1: 0.24, soil2: 0.3 }, daily: { time: days, lo: [31,35,37,39,40,38,37], hi: [45,47,50,52,54,53,51], prob: [10,20,15,10,5,10,15], rain: [0,0,0,0,0,0,0], code: [2,2,1,0,0,2,1], et0: [0.1,0.1,0.12,0.15,0.16,0.14,0.1] } },
      lastWeather: Date.now()
    }));
  });
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('http://127.0.0.1:4174/');
  const output = path.join(process.cwd(), 'test-results', 'visual');
  await fs.mkdir(output, { recursive: true });
  for (const screen of ['today', 'garden', 'soil', 'water', 'weather', 'journal', 'more']) {
    await page.evaluate(id => window.goTab(id), screen);
    await expect(page.locator('#' + screen)).toHaveClass(/active/);
    await page.screenshot({ path: path.join(output, 'before-main-' + screen + '.png'), fullPage: true });
  }
  await context.close();
});
