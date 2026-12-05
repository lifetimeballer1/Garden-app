const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

test('service worker caches the app shell and serves Today after going offline', async ({ page, context }) => {
  await page.goto('/');

  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

  const swSource = fs.readFileSync(path.join(__dirname, '..', '..', 'sw.js'), 'utf8');
  const cacheMatch = swSource.match(/const CACHE\s*=\s*'([^']+)'/);
  if (!cacheMatch) throw new Error('sw.js must declare a CACHE constant');
  const cacheName = cacheMatch[1];

  const cached = await page.evaluate(async (expectedCache) => {
    const names = await caches.keys();
    const cache = await caches.open(expectedCache);
    const requests = await cache.keys();
    return {
      cachePresent: names.includes(expectedCache),
      paths: requests.map(request => new URL(request.url).pathname)
    };
  }, cacheName);

  expect(cached.cachePresent).toBe(true);
  expect(cached.paths.some(path => path.endsWith('/index.html') || path === '/')).toBe(true);
  expect(cached.paths.some(path => path.endsWith('/garden-context.js'))).toBe(true);
  expect(cached.paths.some(path => path.endsWith('/garden-intelligence.js'))).toBe(true);

  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });

  await expect(page.locator('#today')).toHaveClass(/active/);
  await expect(page.locator('.brand')).toContainText('Garden');
  await expect(page.locator('.nav button[data-tab="today"]')).toHaveAttribute('aria-current', 'page');
});
