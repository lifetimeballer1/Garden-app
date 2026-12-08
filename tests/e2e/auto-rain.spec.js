const { test, expect } = require('@playwright/test');

// The SW fetch handler re-fetches api.open-meteo.com itself once it claims
// the page, bypassing page.route interception (and racing the past-days
// fetch). Block SW here so both weather fetches stay mockable; SW
// behaviour itself is covered by pwa-offline.spec.js.
test.use({ serviceWorkers: 'block' });

function dateStr(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function makeDates() {
  return { today: dateStr(0), yesterday: dateStr(1), manual: dateStr(2), zero: dateStr(3) };
}

function mainPayload(dates) {
  return {
    current: {
      time: dates.today + 'T12:00:00',
      temperature_2m: 55,
      weather_code: 2,
      soil_moisture_0_to_1cm: 0.2,
      soil_moisture_3_to_9cm: 0.25,
      soil_moisture_9_to_27cm: 0.3
    },
    daily: {
      time: [dates.today],
      weather_code: [2],
      temperature_2m_max: [60],
      temperature_2m_min: [40],
      rain_sum: [0.1],
      precipitation_probability_max: [20],
      et0_fao_evapotranspiration: [0.1]
    },
    hourly: { time: [], precipitation: [], rain: [], et0_fao_evapotranspiration: [] }
  };
}

function pastPayload(dates) {
  return {
    daily: {
      time: [dates.zero, dates.manual, dates.yesterday, dates.today],
      rain_sum: [0, 9.99, 1.2, 5.0]
    }
  };
}

async function setupRoutes(page, dates, options = {}) {
  const seen = { main: [], past: [] };
  await page.route('**/api.open-meteo.com/**', async route => {
    const url = route.request().url();
    if (url.includes('past_days=14')) {
      seen.past.push(url);
      if (options.failPast) return route.abort();
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(pastPayload(dates)) });
    }
    seen.main.push(url);
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(mainPayload(dates)) });
  });
  return seen;
}

async function seedManualAndRefresh(page, dates) {
  // Seed + forced refresh in one page task. A reload here can race the
  // initial in-flight weather() and lose its sync (fresh lastWeather gate),
  // so refresh in-page instead; if the initial weather() is still busy,
  // its own sync will merge the seeded rain when it lands.
  await page.evaluate(async manual => {
    window.S.rain = [{ date: manual, amount: 0.77 }];
    window.S.weather = null;
    window.S.lastWeather = 0;
    window.save();
    await weather(true);
  }, dates.manual);
}

async function waitForAutoYesterday(page, dates) {
  await page.waitForFunction(date => Array.isArray(window.S.rain) && window.S.rain.some(x => x.date === date && x.auto === true && x.amount === 1.2), dates.yesterday, { timeout: 10000 });
}

test('past rain sync upserts auto entries, manual wins, zero and today excluded', async ({ page }) => {
  const dates = makeDates();
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(String(err)));
  const seen = await setupRoutes(page, dates);
  await page.goto('/');
  await seedManualAndRefresh(page, dates);
  await waitForAutoYesterday(page, dates);

  const rain = await page.evaluate(() => window.S.rain);
  expect(rain.filter(x => x.date === dates.yesterday)).toEqual([{ date: dates.yesterday, amount: 1.2, auto: true }]);
  expect(rain.filter(x => x.date === dates.manual)).toEqual([{ date: dates.manual, amount: 0.77 }]);
  expect(rain.some(x => x.date === dates.zero)).toBe(false);
  expect(rain.some(x => x.date === dates.today)).toBe(false);
  expect(rain).toHaveLength(2);
  expect(pageErrors).toEqual([]);

  expect(seen.past.length).toBeGreaterThan(0);
  expect(seen.past[0]).toContain('daily=rain_sum&past_days=14&forecast_days=1&precipitation_unit=inch&timezone=auto');
  expect(seen.main.length).toBeGreaterThan(0);
  expect(seen.main.every(url => !url.includes('past_days'))).toBe(true);

  await page.evaluate(() => window.rainHistory());
  const sheetText = await page.locator('#sheet').innerText();
  expect(sheetText).toContain(dates.yesterday);
  const autoRow = page.locator('#sheet .tableline', { hasText: dates.yesterday });
  await expect(autoRow.locator('.tag')).toHaveText('auto');
  const manualRow = page.locator('#sheet .tableline', { hasText: dates.manual });
  await expect(manualRow.locator('.tag')).toHaveCount(0);
});

test('manual rain log over an auto date leaves a single manual entry', async ({ page }) => {
  const dates = makeDates();
  await setupRoutes(page, dates);
  await page.goto('/');
  await seedManualAndRefresh(page, dates);
  await waitForAutoYesterday(page, dates);

  await page.locator('.nav button[data-tab="water"]').click();
  await page.locator('#water button', { hasText: 'Log rain' }).first().click();
  await page.fill('#rd', dates.yesterday);
  await page.fill('#ra', '0.55');
  await page.locator('#sheet button.primary', { hasText: 'Save' }).click();

  const entries = await page.evaluate(date => window.S.rain.filter(x => x.date === date), dates.yesterday);
  expect(entries).toEqual([{ date: dates.yesterday, amount: 0.55 }]);
});

test('past-days route failure leaves weather ok, rain unchanged, no page errors', async ({ page }) => {
  const dates = makeDates();
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(String(err)));
  await setupRoutes(page, dates, { failPast: true });
  await page.goto('/');
  await seedManualAndRefresh(page, dates);

  await page.waitForFunction(() => !!window.S.weather && !!window.S.lastWeather, null, { timeout: 10000 });
  const state = await page.evaluate(() => ({ rain: window.S.rain, today: window.S.weather.daily.time[0] }));
  expect(state.today).toBe(dates.today);
  expect(state.rain).toEqual([{ date: dates.manual, amount: 0.77 }]);
  expect(pageErrors).toEqual([]);
});
