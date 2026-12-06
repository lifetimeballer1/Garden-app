const { test, expect } = require('@playwright/test');

const BED = { id: 'bed-1', name: 'North Bed', kind: 'Raised bed', l: 8, w: 4, area: 32 };
const TOMATO = {
  id: 'plot-tom-1', name: 'Brandywine Pink Tomato', emoji: '🍅', depth: 18, interval: 3,
  sun: 'Full sun', stage: 'Planned', moisture: 55,
  plantedDate: '2027-04-07', harvestDate: '2027-06-24',
  plotBedId: 'bed-1', plotBed: 'North Bed', plotCell: [0, 0], plotSlot: 0, plotSlotV: 2,
  plotKey: 'tom-brandywine', plotSpacing: 30, notes: 'test fixture'
};
const PEPPER = { ...TOMATO, id: 'plot-pep-1', name: 'Cal Wonder Bell Pepper', emoji: '🫑', plotKey: 'pep-calwonder', plotSpacing: 18, plotCell: [1, 0] };

async function seedGarden(page, plants) {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate((data) => {
    localStorage.setItem('garden-ai-v6', JSON.stringify(data.garden));
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(data.soil));
  }, {
    garden: { settings: { city: 'Rogersville', zone: '7b/8a' }, plants, rain: [], water: [], journal: [], done: {}, weather: null, lastWeather: 0 },
    soil: { beds: [BED], tests: [], inputs: [], compost: [], manure: [], seasonChecks: {} }
  });
  await page.reload();
}

test.beforeEach(async ({ page }) => { await seedGarden(page, [TOMATO, PEPPER]); });

test('existing single-bed plot opens with both seeded placements', async ({ page }) => {
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.getByRole('button', { name: 'Plan a bed' }).click();
  await page.getByRole('button', { name: 'Open', exact: true }).first().click();
  await expect(page.getByRole('dialog')).toContainText('Plot · North Bed');
  await expect(page.locator('#gvp-svg')).toBeVisible();
  await page.reload();
  await page.locator('.nav button[data-tab="garden"]').click();
  await expect.poll(() => page.evaluate(() => window.S.plants.filter(p => p.plotBedId === 'bed-1').length)).toBe(2);
});

test('stageOn follows seed-kit dates for a planned tomato', async ({ page }) => {
  const stages = await page.evaluate(() => {
    const v = window.GV6.flat.find(x => x.k === 'tom-brandywine');
    const pl = window.GV6.plan(v);
    const p = window.S.plants[0];
    const at = (d) => window.gv7StageOn(p, d);
    const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const beforeIn = new Date(pl.sowIn.getTime() - 864e5);
    const inWin = new Date(pl.sowIn.getTime() + 864e5);
    const harvest = new Date(pl.h0.getTime() + 864e5);
    const after = new Date(pl.hEnd.getTime() + 864e5);
    return { before: at(beforeIn), indoors: at(inWin), growing: at(pl.out), harvest: at(harvest), done: at(after), sowNull: pl.sowIn === null };
  });
  expect(stages).toMatchObject({ before: 'not-yet', indoors: 'indoors', growing: 'growing', harvest: 'harvest', done: 'done' });
});

test('indoorGroups separates indoor starts from direct sow', async ({ page }) => {
  const groups = await page.evaluate(() => window.gv7IndoorGroups(window.S.plants));
  const allNames = groups.indoors.flatMap(g => g.items.map(i => i.name));
  expect(allNames).toContain('Brandywine Pink Tomato');
  expect(allNames).toContain('Cal Wonder Bell Pepper');
  expect(groups.direct.flatMap(g => g.items.map(i => i.name))).not.toContain('Brandywine Pink Tomato');
  expect(groups.indoors[0].items[0].count).toBe(1);
});

test('whole-garden overview shows the bed and opens its plot', async ({ page }) => {
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.getByRole('button', { name: 'View whole garden' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('North Bed');
  await expect(dialog).toContainText('2 planned');
  await page.getByRole('button', { name: /North Bed/ }).click();
  await expect(dialog).toContainText('Plot · North Bed');
  await expect(page.locator('#gvp-svg')).toBeVisible();
});

test('overview with no sized beds offers to add one', async ({ page }) => {
  await seedGarden(page, []);
  await page.evaluate(() => localStorage.setItem('garden-ai-soil-v1', JSON.stringify({ beds: [], tests: [], inputs: [], compost: [], manure: [], seasonChecks: {} })));
  await page.reload();
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.getByRole('button', { name: 'View whole garden' }).click();
  await expect(page.getByRole('dialog')).toContainText('No garden bed has a length and width yet');
});

test('season scrubber moves a planned tomato through its stages', async ({ page }) => {
  const marks = await page.evaluate(() => {
    const pl = window.GV6.plan(window.GV6.flat.find(x => x.k === 'tom-brandywine'));
    const jan1 = new Date(pl.year, 0, 1);
    const dayOf = (d) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - jan1) / 864e5);
    return { indoors: dayOf(pl.sowIn) + 3, harvest: dayOf(pl.h0) + 3 };
  });
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.getByRole('button', { name: 'Plan a bed' }).click();
  await page.getByRole('button', { name: 'Open', exact: true }).first().click();
  const scrub = (day) => page.locator('#gvp-season').evaluate((el, v) => {
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, String(day));
  await scrub(marks.indoors);
  await expect(page.locator('.gvp-mark-stage-indoors')).toHaveCount(2);
  await expect(page.getByRole('dialog')).toContainText('to start indoors');
  await scrub(marks.harvest);
  await expect(page.locator('.gvp-mark-stage-harvest')).toHaveCount(2);
});

test('indoor panel groups planned tomato and pepper by start week', async ({ page }) => {
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.getByRole('button', { name: 'View whole garden' }).click();
  const panel = page.locator('.gvp-indoor');
  await expect(panel).toContainText('Start indoors');
  await expect(panel).toContainText('Brandywine Pink Tomato');
  await expect(panel).toContainText('Cal Wonder Bell Pepper');
  await expect(panel).toContainText('North Bed');
});

test('plot sheet shows the compact indoor panel for its bed', async ({ page }) => {
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.getByRole('button', { name: 'Plan a bed' }).click();
  await page.getByRole('button', { name: 'Open', exact: true }).first().click();
  await expect(page.locator('.gvp-indoor-compact')).toContainText('Brandywine Pink Tomato');
});

test('bed switcher moves between beds without closing the sheet', async ({ page }) => {
  await page.evaluate((bed2) => {
    var soil = JSON.parse(localStorage.getItem('garden-ai-soil-v1'));
    soil.beds.push(bed2);
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(soil));
  }, { id: 'bed-2', name: 'South Bed', kind: 'In-ground', l: 10, w: 3, area: 30 });
  await page.reload();
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.getByRole('button', { name: 'Plan a bed' }).click();
  await page.getByRole('button', { name: 'Open', exact: true }).first().click();
  await expect(page.getByRole('dialog')).toContainText('Plot · North Bed');
  await page.locator('#gvp-bedswitch').selectOption('1');
  await expect(page.getByRole('dialog')).toContainText('Plot · South Bed');
  await expect(page.locator('#gvp-svg')).toBeVisible();
});

test('plot sheet shows a season summary line before any scrubbing', async ({ page }) => {
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.getByRole('button', { name: 'Plan a bed' }).click();
  await page.getByRole('button', { name: 'Open', exact: true }).first().click();
  await expect(page.locator('#gvp-seasonline')).toContainText(/On /);
});
