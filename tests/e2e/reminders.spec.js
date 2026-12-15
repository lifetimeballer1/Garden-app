const { test, expect } = require('@playwright/test');

/* In-app reminders only: opt-out switches in Settings, dismissible frost
 * and backup cards on Today, and a stale forecast that says so instead
 * of presenting an old low as tonight's weather. */

const isoDay = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const weatherWithLow = (offset, low) => ({
  current: { temp: 51, code: 2 },
  daily: { time: [isoDay(offset)], code: [2], hi: [55], lo: [low], rain: [0], prob: [10], et0: [0.1] },
  hourly: {}
});

test.beforeEach(async ({ page }) => {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
});

async function seedGarden(page) {
  await page.goto('/');
  await page.evaluate(() => {
    window.S.settings.setupDone = true;
    window.S.plants = [{ id: 'kale', name: 'Kale', emoji: '🥬', depth: 12, interval: 3, stage: 'Growing', moisture: 55, notes: 'Seeded by reminders.spec.js' }];
    window.S.weather = null;
    window.S.lastWeather = 0;
    delete window.S.settings.lastBackupAt;
    delete window.S.settings.backupNudgeDismissedAt;
    delete window.S.settings.frostBannerDismissedFor;
    delete window.S.settings.frostStaleDismissedAt;
    window.save();
  });
  await page.reload();
}

test('frost banner is dismissible for that night and the dismissal persists', async ({ page }) => {
  await seedGarden(page);
  await page.evaluate((weather) => { window.S.weather = weather; window.S.lastWeather = Date.now(); window.save(); window.render(); },
    weatherWithLow(1, 31));
  await expect(page.locator('#frost-banner')).toBeVisible();
  await expect(page.locator('#frost-banner')).toContainText('low 31°F');
  await page.locator('#frost-banner .frost-dismiss').click();
  await expect(page.locator('#frost-banner')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#frost-banner')).toHaveCount(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')));
  expect(saved.settings.frostBannerDismissedFor).toBe(isoDay(1));
  expect(saved.plants).toHaveLength(1);
});

test('a past cold night never banners, and a stale forecast says it is out of date', async ({ page }) => {
  await seedGarden(page);
  await page.evaluate((weather) => { window.S.weather = weather; window.S.lastWeather = Date.now(); window.save(); window.render(); },
    weatherWithLow(-12, 20));
  await expect(page.locator('#frost-banner')).toHaveCount(0);

  await page.evaluate((weather) => {
    window.S.weather = weather;
    window.S.lastWeather = Date.now() - 37 * 60 * 60 * 1000;
    window.save(); window.render();
  }, weatherWithLow(1, 31));
  await expect(page.locator('#frost-banner')).toContainText('Forecast out of date');
  await expect(page.locator('#frost-banner')).toContainText('Frost watch paused');
  await expect(page.locator('#frost-banner')).not.toContainText('low 31°F');
  await page.locator('#frost-banner .frost-dismiss').click();
  await expect(page.locator('#frost-banner')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#frost-banner')).toHaveCount(0);
});

test('backup reminder appears on Today, and Remind me later quiets it', async ({ page }) => {
  await seedGarden(page);
  const card = page.locator('#backup-reminder');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Your garden lives only on this device');
  await expect(card.getByRole('button', { name: 'Export backup' })).toBeVisible();
  await card.getByRole('button', { name: 'Remind me later' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#backup-reminder')).toHaveCount(0);
});

test('reminder switches quiet Today without deleting records', async ({ page }) => {
await seedGarden(page);
  await expect(page.locator('#soil-check-block')).toBeVisible();
  await expect(page.locator('#backup-reminder')).toBeVisible();

  await page.locator('.nav button[data-tab="more"]').click();
  await expect(page.locator('#reminder-settings')).toContainText('In-app only');
  await expect(page.locator('#reminder-settings')).toContainText('no push notification');
  await page.locator('#reminder-watering').uncheck();
  await page.locator('#reminder-backup').uncheck();
  await page.locator('#reminder-frost').uncheck();

  await page.locator('.nav button[data-tab="today"]').click();
  await expect(page.locator('#soil-check-block')).toHaveCount(0);
  await expect(page.locator('#backup-reminder')).toHaveCount(0);
  await page.locator('#tasklist > summary').click();
  await expect(page.locator('#tasklist')).not.toContainText('Water Kale');
  await expect(page.locator('#tasklist')).not.toContainText('Check soil for Kale');

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('garden-ai-v6')));
  expect(saved.settings.reminders).toEqual({ frost: false, watering: false, backup: false });
  expect(saved.plants).toHaveLength(1);

  /* The Water tab queue is a place, not a reminder: it still works. */
  await page.locator('.nav button[data-tab="water"]').click();
  await expect(page.locator('#water')).toContainText('Kale');
});
