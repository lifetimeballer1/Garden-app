const { test, expect } = require('@playwright/test');

test('service worker caches the app shell and serves Today after going offline', async ({ page, context }) => {
  await page.goto('/');

  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    const cache = await caches.open('garden-ai-v56');
    const requests = await cache.keys();
    return {
      cachePresent: names.includes('garden-ai-v56'),
      paths: requests.map(request => new URL(request.url).pathname)
    };
  });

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
