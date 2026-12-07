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
