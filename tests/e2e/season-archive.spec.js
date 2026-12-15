const { test, expect } = require('@playwright/test');

/* Season memory: wrap-up writes a snapshot without deleting plants,
 * verdicts surface in the picker, the plot planner warns (never blocks),
 * and the switch / basics preset hide it all while keeping archives. */

const now = new Date();
const wrapYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
const lastYear = now.getFullYear() - 1;

function stores({ features, seasons } = {}) {
  return {
    garden: {
      settings: {
        city: 'Rogersville, Alabama', zone: '7b/8a', lat: 34.8, lon: -87.3, setupDone: true,
        ...(features ? { features } : {})
      },
      plants: [
        {
          id: 'v6-tom-brandywine-test', name: 'Brandywine Pink Tomato', emoji: '🍅',
          depth: 18, interval: 3, sun: 'Full sun', stage: 'Finished', moisture: 55,
          plantedDate: wrapYear + '-05-01', plotBedId: 'bed-2', plotBed: 'Bed 2'
        },
        {
          id: 'custom-1', name: "Grandma's mystery squash", emoji: '🎃',
          depth: 12, interval: 3, sun: 'Full sun', stage: 'Growing', moisture: 55,
          plantedDate: wrapYear + '-05-20', plotBedId: 'bed-1', plotBed: 'Bed 1'
        }
      ],
      rain: [], water: [], journal: [], done: {}, weather: null, lastWeather: 0
    },
    soil: {
      beds: [
        { id: 'bed-1', name: 'Bed 1', kind: 'Raised bed', l: 8, w: 4, area: 32 },
        { id: 'bed-2', name: 'Bed 2', kind: 'Raised bed', l: 8, w: 4, area: 32 }
      ],
      tests: [], inputs: [], compost: [], manure: [], seasonChecks: {}
    },
    enhancements: {
      fertilizer: [], amendments: [], pests: [], seeds: [], reminders: [], photos: [],
      journal: [], plantsMeta: {},
      harvest: [{
        id: 'h1', ts: Date.parse(wrapYear + '-08-01T12:00:00'), date: wrapYear + '-08-01',
        crop: 'Brandywine Pink Tomato', bed: 'Bed 2', amount: 6.5, unit: 'lb', notes: ''
      }],
      ...(seasons ? { seasons } : {})
    }
  };
}

const archivedLastYear = [{
  year: lastYear,
  wrappedAt: lastYear + '-12-13',
  beds: [{
    bedId: 'bed-2', bedName: 'Bed 2',
    crops: [{
      name: 'Brandywine Pink Tomato', variety: 'Brandywine Pink Tomato', family: 'nightshade',
      planted: lastYear + '-05-01', firstHarvest: lastYear + '-07-20',
      harvestTotal: 6.5, harvestUnit: 'lb',
      harvestTotals: [{ amount: 6.5, unit: 'lb' }], verdict: 'great'
    }]
  }],
  verdicts: { 'Brandywine Pink Tomato': 'great' }
}];

async function seed(page, data) {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(d => {
    localStorage.setItem('garden-ai-v6', JSON.stringify(d.garden));
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(d.soil));
    localStorage.setItem('garden-ai-enhancements-v1', JSON.stringify(d.enhancements));
  }, data);
  await page.reload();
}

test('wrap-up from More archives the season and deletes nothing', async ({ page }) => {
  await seed(page, stores());
  await page.locator('.nav button[data-tab="more"]').click();
  await expect(page.locator('#gsa-card')).toBeVisible();
  await page.locator('#gsa-card').getByRole('button', { name: 'Wrap up ' + wrapYear }).click();

  const sheet = page.locator('#sheet');
  await expect(sheet).toContainText('Wrap up the ' + wrapYear + ' season');
  await expect(sheet).toContainText('6.5 lb harvested');
  await expect(sheet).toContainText('family unknown');
  await sheet.getByRole('group', { name: 'Verdict for Brandywine Pink Tomato' })
    .getByRole('button', { name: 'great', exact: true }).click();
  await sheet.getByRole('button', { name: 'Save the ' + wrapYear + ' archive' }).click();

  await expect(sheet).toContainText('Season memory');
  await expect(sheet).toContainText('★ great in ' + wrapYear);
  const saved = await page.evaluate(() => ({
    garden: JSON.parse(localStorage.getItem('garden-ai-v6')),
    enhancements: JSON.parse(localStorage.getItem('garden-ai-enhancements-v1'))
  }));
  expect(saved.garden.plants).toHaveLength(2);
  expect(saved.enhancements.seasons).toHaveLength(1);
  expect(saved.enhancements.seasons[0].year).toBe(wrapYear);
  expect(saved.enhancements.seasons[0].verdicts).toEqual({ 'Brandywine Pink Tomato': 'great' });
  const bed2 = saved.enhancements.seasons[0].beds.find(b => b.bedName === 'Bed 2');
  expect(bed2.crops[0].family).toBe('nightshade');
  const bed1 = saved.enhancements.seasons[0].beds.find(b => b.bedName === 'Bed 1');
  expect(bed1.crops[0].family).toBe('');
});

test('verdicts surface in the picker and rotation warns in the plot planner', async ({ page }) => {
  await seed(page, stores({ seasons: archivedLastYear }));
  await page.evaluate(() => window.PlantPicker.open());
  await page.locator('#pp-q').fill('Brandywine');
  await expect(page.locator('#sheet')).toContainText('★ great in ' + lastYear);
  await page.locator('#sheet').getByRole('button', { name: 'Details' }).first().click();
  await expect(page.locator('#sheet')).toContainText('Nightshades grew in Bed 2 in ' + lastYear);
  await page.evaluate(() => window.gardenModalClose());

  await page.locator('.nav button[data-tab="garden"]').click();
  await page.locator('#gv7-entry').getByRole('button', { name: 'Plan a bed' }).click();
  await page.locator('#sheet .tableline', { hasText: 'Bed 2' })
    .getByRole('button', { name: 'Open' }).click();
  await expect(page.locator('#gvp-canvas')).toBeVisible();
  const value = await page.locator('#gvp-variety').evaluate(select => {
    const option = Array.from(select.options).find(o => /Jalapeño/.test(o.textContent));
    return option ? option.value : '';
  });
  expect(value).not.toBe('');
  await page.locator('#gvp-variety').selectOption(value);
  await expect(page.locator('#gvp-rotation')).toContainText(
    'Nightshades grew in Bed 2 in ' + lastYear);
  await expect(page.locator('#gvp-rotation')).toContainText('Another bed?');
});

test('basics preset and the switch hide season memory, archives kept', async ({ page }) => {
  await seed(page, stores({
    features: { compost: false, seedKit: true, journal: false, seasonMemory: false },
    seasons: archivedLastYear
  }));
  await expect(page.locator('#gsa-today-card')).toHaveCount(0);
  await page.locator('.nav button[data-tab="more"]').click();
  await expect(page.locator('#gsa-card')).toHaveCount(0);
  await expect(page.locator('#feature-settings #feature-seasonMemory')).not.toBeChecked();
  await expect(page.locator('#feature-settings #preset-basics-settings'))
    .toHaveAttribute('aria-pressed', 'true');

  await page.locator('#feature-settings #feature-seasonMemory').check();
  await expect(page.locator('#gsa-card')).toBeVisible();
  await expect(page.locator('#gsa-card')).toContainText('Last archived: ' + lastYear);
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('garden-ai-enhancements-v1')));
  expect(saved.seasons).toHaveLength(1);
});
