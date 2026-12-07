const { test, expect } = require('@playwright/test');

const DAY = 86400000;

/* No DOM surface exposes the engine's predicted moisturePct: renderWater shows
 * recorded moisture + a plantScore-based reason, plantProfile shows recorded
 * moisture + plantScore, and wateringStatus only surfaces the engine action as
 * text. So these tests assert on wateringPredict(...).moisturePct evaluated in
 * the page against the seeded plant objects. */

function bed(id, name, kind, soil) {
  return { id, name, kind, soil, l: 8, w: 4, area: 32, notes: '' };
}

function plant(id, name, plotBed, plotBedId, extra) {
  const p = { id, name, emoji: '🌱', stage: 'Growing', sun: 'Full sun', moisture: 50, depth: 12, interval: 3, plotBed, plotBedId };
  return Object.assign(p, extra || {});
}

async function seed(page, beds, plants) {
  const twoDaysAgo = Date.now() - 2 * DAY;
  const garden = {
    settings: {},
    rain: [],
    water: plants.map(p => ({ id: p.id, ts: twoDaysAgo })),
    journal: [],
    soilChecks: [],
    done: {},
    weather: {
      current: { temp: 70, code: 0 },
      daily: { time: ['2026-12-07'], code: [0], hi: [75], lo: [50], rain: [0], prob: [0], et0: [0.1] },
      hourly: {}
    },
    lastWeather: Date.now(),
    plants
  };
  const soil = { beds, tests: [], inputs: [], compost: [], manure: [], seasonChecks: {} };
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(data => {
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(data.soil));
    localStorage.setItem('garden-ai-v6', JSON.stringify(data.garden));
  }, { soil, garden });
  await page.reload();
}

async function predictedMoisture(page, ids) {
  return page.evaluate(list => list.map(id => {
    const p = window.S.plants.find(x => x.id === id);
    if (!p) return { id, moisturePct: null, hasContainer: null };
    const r = window.wateringPredict(p);
    return { id, moisturePct: r ? r.moisturePct : null, hasContainer: 'container' in p };
  }), ids);
}

test('clay soil predicts wetter than sand soil for identical plants watered 2 days ago', async ({ page }) => {
  await seed(page,
    [
      bed('bed-clay', 'Clay bed', 'In-ground', 'Clay'),
      bed('bed-sand', 'Sandy bed', 'In-ground', 'Sandy')
    ],
    [
      plant('clay-plant', 'Clay Tomato', 'Clay bed', 'bed-clay'),
      plant('sand-plant', 'Sandy Tomato', 'Sandy bed', 'bed-sand')
    ]);

  const [clay, sand] = await predictedMoisture(page, ['clay-plant', 'sand-plant']);
  expect(clay.moisturePct, 'clay plant should produce a prediction').not.toBeNull();
  expect(sand.moisturePct, 'sand plant should produce a prediction').not.toBeNull();
  expect(clay.moisturePct).toBeGreaterThan(sand.moisturePct);
});

test('plant in a Container-kind bed inherits container drying; explicit ground choice overrides it', async ({ page }) => {
  await seed(page,
    [
      bed('bed-container', 'Pot bed', 'Container', 'Loam'),
      bed('bed-ground', 'Ground bed', 'In-ground', 'Loam')
    ],
    [
      plant('pot-plant', 'Pot Tomato', 'Pot bed', 'bed-container'),
      plant('ground-plant', 'Ground Tomato', 'Ground bed', 'bed-ground'),
      plant('override-plant', 'Override Tomato', 'Pot bed', 'bed-container', { container: false })
    ]);

  const [pot, ground, override] = await predictedMoisture(page, ['pot-plant', 'ground-plant', 'override-plant']);
  expect(pot.moisturePct, 'container-bed plant should produce a prediction').not.toBeNull();
  expect(ground.moisturePct, 'in-ground-bed plant should produce a prediction').not.toBeNull();
  expect(pot.moisturePct).toBeLessThan(ground.moisturePct);
  /* Explicit false wins over the Container bed kind, matching the ground plant. */
  expect(override.moisturePct).toBeCloseTo(ground.moisturePct, 6);
  /* Inheritance is resolved on a clone: the stored plant gains no container field. */
  expect(pot.hasContainer).toBe(false);
});

test('clay sand soil predicts like loam for an identical plant watered 2 days ago', async ({ page }) => {
  await seed(page,
    [
      bed('bed-mixed', 'Mixed bed', 'In-ground', 'Clay sand'),
      bed('bed-loam', 'Loam bed', 'In-ground', 'Loam')
    ],
    [
      plant('mixed-plant', 'Mixed Tomato', 'Mixed bed', 'bed-mixed'),
      plant('loam-plant', 'Loam Tomato', 'Loam bed', 'bed-loam')
    ]);

  const [mixed, loam] = await predictedMoisture(page, ['mixed-plant', 'loam-plant']);
  expect(mixed.moisturePct, 'mixed-soil plant should produce a prediction').not.toBeNull();
  expect(loam.moisturePct, 'loam plant should produce a prediction').not.toBeNull();
  /* Clay+sand without 'loam' lands in the loam middle (spec §3/§8), not sand. */
  expect(mixed.moisturePct).toBeCloseTo(loam.moisturePct, 6);
});

test('plant form saves Growing in and Mulch choices; predictions reflect mulch and explicit ground', async ({ page }) => {
  await seed(page,
    [
      bed('bed-ground', 'Ground bed', 'In-ground', 'Loam'),
      bed('bed-pot', 'Pot bed', 'Container', 'Loam')
    ],
    [
      plant('form-plant', 'Form Tomato', 'Ground bed', 'bed-ground'),
      plant('container-twin', 'Container Tomato', 'Ground bed', 'bed-ground', { container: true }),
      plant('ground-twin', 'Ground Tomato', 'Ground bed', 'bed-ground'),
      plant('override-plant', 'Override Tomato', 'Pot bed', 'bed-pot')
    ]);

  await page.evaluate(id => window.plantModal(id), 'form-plant');
  await expect(page.locator('#pcn')).toBeVisible();
  await expect(page.locator('#pmu')).toBeVisible();
  await expect(page.locator('#sheet')).toContainText('Growing in');
  await expect(page.locator('#sheet')).toContainText('Mulch');
  await expect(page.locator('#pcn')).toHaveValue('');
  await expect(page.locator('#pmu')).toHaveValue('');
  await page.locator('#pcn').selectOption('container');
  await page.locator('#pmu').selectOption('yes');
  await page.getByRole('button', { name: 'Save plant' }).click();

  const storedForm = await page.evaluate(() => {
    const p = window.S.plants.find(x => x.id === 'form-plant');
    return { container: p.container, mulch: p.mulch };
  });
  expect(storedForm).toEqual({ container: true, mulch: true });

  await page.evaluate(id => window.plantModal(id), 'form-plant');
  await expect(page.locator('#pcn')).toHaveValue('container');
  await expect(page.locator('#pmu')).toHaveValue('yes');
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.evaluate(id => window.plantModal(id), 'override-plant');
  await expect(page.locator('#pcn')).toBeVisible();
  await page.locator('#pcn').selectOption('ground');
  await page.getByRole('button', { name: 'Save plant' }).click();

  const storedOverride = await page.evaluate(() => {
    const p = window.S.plants.find(x => x.id === 'override-plant');
    return p.container;
  });
  expect(storedOverride).toBe(false);

  await page.evaluate(id => window.plantModal(id), 'override-plant');
  await expect(page.locator('#pcn')).toHaveValue('ground');
  await page.getByRole('button', { name: 'Cancel' }).click();

  const [form, containerTwin, groundTwin, override] = await predictedMoisture(page,
    ['form-plant', 'container-twin', 'ground-twin', 'override-plant']);
  expect(form.moisturePct, 'form plant should produce a prediction').not.toBeNull();
  expect(containerTwin.moisturePct, 'container twin should produce a prediction').not.toBeNull();
  expect(groundTwin.moisturePct, 'ground twin should produce a prediction').not.toBeNull();
  expect(override.moisturePct, 'override plant should produce a prediction').not.toBeNull();
  /* Mulch (0.8x dry-down) makes the container plant wetter than its container-only twin. */
  expect(form.moisturePct).toBeGreaterThan(containerTwin.moisturePct);
  /* Explicit In ground via the form overrides the Container-kind bed. */
  expect(override.moisturePct).toBeCloseTo(groundTwin.moisturePct, 6);
});
