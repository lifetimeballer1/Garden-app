const { test, expect } = require('@playwright/test');

const soil = {
  beds: [{ id: 'bed-plot-test', name: 'Plot test bed', kind: 'Raised bed', l: 8, w: 4, soil: 'Sandy loam', notes: '' }],
  tests: [], inputs: [], compost: [], manure: [], seasonChecks: {}
};
function garden(plants) {
  return { settings: {}, rain: [], water: [], journal: [], done: {}, weather: null, lastWeather: 0, plants };
}
function plant(id, name, emoji, plotKey, cell, slot, spacing) {
  const p = { id, name, emoji, stage: 'Growing', moisture: 50, depth: 12, interval: 3, plotBed: 'Plot test bed', plotBedId: 'bed-plot-test', plotCell: cell, plotSlot: slot, plotSlotV: 2 };
  if (plotKey) p.plotKey = plotKey;
  if (spacing) p.plotSpacing = spacing;
  return p;
}
async function seed(page, plants) {
  await page.route('**/api.open-meteo.com/**', route => route.abort());
  await page.goto('/');
  await page.evaluate(data => {
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(data.soil));
    localStorage.setItem('garden-ai-v6', JSON.stringify(data.garden));
  }, { soil, garden: garden(plants) });
  await page.reload();
}
async function openBed(page) {
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.locator('#gv7-entry').getByRole('button', { name: 'Plan a bed' }).click();
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('#gvp-canvas')).toBeVisible();
}

/* Same helper patterns as plot-sheet.spec.js / companion-autoarrange.spec.js. */
async function pickVariety(page, namePattern) {
  const value = await page.locator('#gvp-variety').evaluate((select, source) => {
    const re = new RegExp(source, 'i');
    const option = Array.from(select.options).find(o => re.test(o.textContent));
    return option ? option.value : '';
  }, namePattern.source);
  expect(value, 'the kit should offer a ' + namePattern + ' variety').not.toBe('');
  await page.locator('#gvp-variety').selectOption(value);
  return value;
}
async function addWant(page, namePattern) {
  await pickVariety(page, namePattern);
  await page.getByRole('button', { name: 'Add the picked variety' }).click();
}
async function stepWant(page, namePattern, label, times) {
  const btn = page.locator('.gvp-wantrow').filter({ hasText: namePattern })
    .getByRole('button', { name: label, exact: true });
  for (let i = 0; i < times; i++) await btn.click();
}

/* Screen point of a cell centre via the SVG CTM (same helper as plot-sheet.spec.js). */
async function cellPoint(page, c, r) {
  await page.locator('#gvp-canvas').scrollIntoViewIfNeeded();
  const point = await page.evaluate(({ c, r }) => {
    const svg = document.getElementById('gvp-svg');
    const p = svg.createSVGPoint();
    p.x = c * 12 + 6;
    p.y = r * 12 + 6;
    const screen = p.matrixTransform(svg.getScreenCTM());
    return { x: screen.x, y: screen.y };
  }, { c, r });
  const barBottom = await page.evaluate(() => document.querySelector('.gvp-plantbar').getBoundingClientRect().bottom);
  expect(point.y, 'the tapped cell should sit below the pinned picker').toBeGreaterThan(barBottom + 4);
  return point;
}

/* CDP mouse long-press drag: down on the source point, hold past the 250ms
 * lift threshold, move to the target point, release. */
async function dragFromTo(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.waitForTimeout(350);
  await page.mouse.move(to.x, to.y);
  await page.mouse.up();
}

/* Records the CDP mouse pointerId so synthetic pointer events below can be
 * addressed to the in-flight drag (the handlers ignore other pointerIds). */
async function recordPointerId(page) {
  await page.evaluate(() => {
    window.__dragPid = null;
    document.getElementById('gvp-canvas').addEventListener('pointerdown', e => { window.__dragPid = e.pointerId; }, { once: true });
  });
}
async function dispatchPointer(page, type, x, y) {
  const pid = await page.evaluate(() => window.__dragPid);
  await page.evaluate(({ type, pid, x, y }) => {
    const mark = document.querySelector('.gvp-mark[data-pid="tom"]');
    mark.dispatchEvent(new PointerEvent(type, { pointerId: pid, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }, { type, pid, x, y });
}

/* The four tile numbers, with the cells tile flattened to "used/total". */
async function tileValues(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('#gvp-stats .gvp-stat'))
    .map(el => el.querySelector('b').textContent.replace(/\s+/g, '')));
}

test.use({ viewport: { width: 390, height: 844 } });

test('a left north edge puts arranged tomatoes west of cabbage', async ({ page }) => {
  await seed(page, []);

  /* Set the bed's north edge to its left edge through the bed form. */
  await page.locator('.nav button[data-tab="soil"]').click();
  await page.getByRole('button', { name: /Bed profiles/ }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.locator('#gsb-north')).toBeVisible();
  await expect(page.locator('#gsb-north option')).toHaveText(['Top', 'Left', 'Right', 'Bottom']);
  await page.locator('#gsb-north').selectOption('left');
  await page.getByRole('button', { name: 'Save bed' }).click();
  await expect.poll(() => page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('garden-ai-soil-v1'));
    return data.beds[0] && data.beds[0].north;
  })).toBe('left');

  /* Reload and reopen the bed: the saved north edge drives the placer. */
  await page.reload();
  await openBed(page);
  await page.locator('#gvp-plan-btn').click();
  await expect(page.locator('#gvp-plan-drawer')).toBeVisible();

  /* Tomato spacing 30" defaults to 4 plants; step down to 2. */
  await addWant(page, /tomato/i);
  await stepWant(page, /tomato/i, 'One fewer plant', 2);

  /* Cabbage spacing 15" defaults to 6 plants; step down to 2. */
  await addWant(page, /cabbage/i);
  await stepWant(page, /cabbage/i, 'One fewer plant', 4);

  await expect(page.locator('#gvp-want-line')).toContainText('4 of 4 plants fit');
  await page.locator('#gvp-want-btn').click();

  const plants = await page.evaluate(() => window.S.plants);
  expect(plants).toHaveLength(4);
  const tomatoes = plants.filter(p => String(p.plotKey).startsWith('tom-'));
  const cabbage = plants.filter(p => String(p.plotKey).startsWith('cab-'));
  expect(tomatoes).toHaveLength(2);
  expect(cabbage).toHaveLength(2);
  const maxTomatoCol = Math.max(...tomatoes.map(p => p.plotCell[0]));
  const minCabbageCol = Math.min(...cabbage.map(p => p.plotCell[0]));
  expect(maxTomatoCol, 'every tomato column should be west (north) of every cabbage column').toBeLessThan(minCabbageCol);
});

test('spacing overlay draws a dashed ring of the needed spacing at the plant centre', async ({ page }) => {
  await seed(page, [
    plant('tom', 'Brandywine Pink Tomato', '🍅', 'tom-brandywine', [1, 1], 0, 30)
  ]);
  await openBed(page);

  /* All four overlay buttons are present; Off starts selected. */
  for (const mode of ['off', 'spacing', 'shade', 'harvest']) {
    await expect(page.locator('#gvp-overlay-' + mode)).toBeVisible();
  }
  await expect(page.locator('#gvp-overlay-off')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#gvp-svg .gvp-ring-spacing')).toHaveCount(0);

  await page.locator('#gvp-overlay-spacing').click();

  await expect(page.locator('#gvp-overlay-spacing')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#gvp-overlay-off')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#gvp-overlay-legend')).toHaveText('Dashed circle = spacing the plant needs.');

  const rings = page.locator('#gvp-svg .gvp-ring-spacing');
  await expect(rings).toHaveCount(1);
  const ring = await rings.first().evaluate(el => ({
    cx: +el.getAttribute('cx'), cy: +el.getAttribute('cy'), r: +el.getAttribute('r')
  }));
  expect(Math.abs(ring.r - 15)).toBeLessThan(0.6);   // tomato spacing 30" -> r 15
  expect(ring.cx).toBeCloseTo(18, 1);                 // display centre of cell (1,1)
  expect(ring.cy).toBeCloseTo(18, 1);

  /* The ring sits under the plant disc in the SVG. */
  const ringBeforeDisc = await rings.first().evaluate(el => {
    const disc = el.closest('svg').querySelector('.gvp-mark');
    return !!(disc && (el.compareDocumentPosition(disc) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  expect(ringBeforeDisc).toBe(true);
});

/* Shade geometry: shadows fall toward the north edge (top = north here), so the
 * casters sit south of their victims. The tomato at cell (2,3) casts its 10:00
 * shadow west-north-west onto the lettuce a diagonal away at (0,2) and across
 * the pepper directly west at (1,3). */
async function setShadeDate(page, isoDate) {
  await page.locator('#gvp-shade-date').fill(isoDate);
  await page.locator('#gvp-shade-date').evaluate(el => el.dispatchEvent(new Event('change', { bubbles: true })));
}
async function shadeExtentHeight(page) {
  return page.locator('#gvp-svg .gvp-shade').evaluateAll(els => {
    let top = Infinity, bottom = -Infinity;
    els.forEach(el => {
      const b = el.getBBox();
      top = Math.min(top, b.y);
      bottom = Math.max(bottom, b.y + b.height);
    });
    return bottom - top;
  });
}

test('shade overlay covers plants north of a tall tomato and warns for the pepper in its shadow', async ({ page }) => {
  await seed(page, [
    plant('tom', 'Brandywine Pink Tomato', '🍅', 'tom-brandywine', [2, 3], 0, 30),
    plant('let', 'Gourmet Mix Lettuce', '🥬', 'let-gourmet', [0, 2], 0, 8),
    plant('pep', 'Cal Wonder Bell Pepper', '🫑', 'pep-calwonder', [1, 3], 0, 18)
  ]);
  await openBed(page);

  /* Off mode: no shade, and the date input stays hidden until Shade is chosen. */
  await expect(page.locator('#gvp-svg .gvp-shade')).toHaveCount(0);
  await expect(page.locator('#gvp-shade-date')).toBeHidden();

  await page.locator('#gvp-overlay-shade').click();
  await expect(page.locator('#gvp-shade-date')).toBeVisible();
  await expect(page.locator('#gvp-overlay-legend')).toHaveText('Dark area = shade from taller plants (10:00 darkest, 15:00 lighter).');

  await setShadeDate(page, '2026-06-21');
  const shades = page.locator('#gvp-svg .gvp-shade');
  await expect(shades.first()).toBeVisible();
  expect(await shades.count()).toBeGreaterThan(0);

  /* The lettuce display centre (cell (0,2) -> 6,30) lies inside a shade polygon or its translated disc. */
  const lettuceCovered = await page.locator('#gvp-svg').evaluate(svg => {
    const pt = { x: 6, y: 30 };
    const polys = Array.from(svg.querySelectorAll('polygon.gvp-shade'));
    const inPoly = (pts, p) => {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
        if ((yi > p.y) !== (yj > p.y) && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
    if (polys.some(poly => inPoly(poly.getAttribute('points').trim().split(/\s+/).map(s => {
      const [x, y] = s.split(',').map(Number);
      return { x, y };
    }), pt))) return true;
    return Array.from(svg.querySelectorAll('circle.gvp-shade')).some(c => {
      const dx = pt.x - +c.getAttribute('cx'), dy = pt.y - +c.getAttribute('cy');
      return Math.sqrt(dx * dx + dy * dy) <= +c.getAttribute('r');
    });
  });
  expect(lettuceCovered, 'the lettuce centre should be covered by the tomato shade').toBe(true);

  /* Shade is drawn under the plant discs. */
  const shadeBeforeDisc = await shades.first().evaluate(el => {
    const disc = el.closest('svg').querySelector('.gvp-mark');
    return !!(disc && (el.compareDocumentPosition(disc) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  expect(shadeBeforeDisc).toBe(true);

  /* The sun-loving pepper west-north-west of the tomato is mostly shaded in summer. */
  await expect(page.locator('#gvp-report')).toContainText('Shade:');
  await expect(page.locator('#gvp-report')).toContainText('Cal Wonder Bell Pepper');

  const summerHeight = await shadeExtentHeight(page);
  await setShadeDate(page, '2026-12-21');
  const winterHeight = await shadeExtentHeight(page);
  expect(winterHeight, 'winter shade should reach further than summer shade').toBeGreaterThan(summerHeight);
});

test('sun vectors point north at midday and winter shadows are longer than summer ones', async ({ page }) => {
  await seed(page, []);
  const props = await page.evaluate(() => {
    const G = window.GV7;
    const basis = G.northOf({ north: 'top' });
    const toPlot = v => ({
      x: v.x * basis.east.x + v.y * basis.vec.x,
      y: v.x * basis.east.y + v.y * basis.vec.y
    });
    const summer = G.sunVectors('2026-06-21', 34.83).map(s => ({ plot: toPlot(s.vec), lenFactor: s.lenFactor }));
    const winter = G.sunVectors('2026-12-21', 34.83).map(s => ({ plot: toPlot(s.vec), lenFactor: s.lenFactor }));
    const noon = toPlot(G.sunAt('2026-06-21', 34.83, 0).vec);
    return { summer, winter, noon };
  });
  /* Noon shadow points due north (toward the top edge); 10:00 is west of north, 15:00 east of north. */
  expect(Math.abs(props.noon.x)).toBeLessThan(0.05);
  expect(props.noon.y).toBeCloseTo(-1, 1);
  expect(props.summer[0].plot.y).toBeLessThan(0);
  expect(props.summer[0].plot.x).toBeLessThan(0);
  expect(props.summer[1].plot.y).toBeLessThan(0);
  expect(props.summer[1].plot.x).toBeGreaterThan(0);
  expect(props.winter[0].lenFactor).toBeGreaterThan(props.summer[0].lenFactor);
  expect(props.winter[1].lenFactor).toBeGreaterThan(props.summer[1].lenFactor);
});

test('harvest overlay rings ready, soon and growing plants, leaving planned and undated plants bare', async ({ page }) => {
  const day = delta => {
    const d = new Date();
    d.setDate(d.getDate() + delta);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const tom = (id, cell) => plant(id, 'Brandywine Pink Tomato', '🍅', 'tom-brandywine', cell, 0, 30);
  /* Brandywine dtm [78,90] -> mid 84 days. */
  const ready = tom('ready', [0, 0]); ready.plantedDate = day(-90);
  const soon = tom('soon', [1, 0]); soon.plantedDate = day(-10); soon.harvestDate = day(3);
  const growing = tom('growing', [2, 0]); growing.plantedDate = day(-10);
  const planned = tom('planned', [3, 0]); planned.stage = 'Planned'; planned.plantedDate = day(-90);
  const undated = tom('undated', [0, 1]);
  const fallback = tom('fallback', [1, 1]); fallback.harvestDate = 'not-a-date'; fallback.plantedDate = day(-90);
  const invalidOnly = tom('invalid', [2, 1]); invalidOnly.harvestDate = '2026-02-30';
  const custom = plant('custom', 'Mystery Herb', '🌱', null, [3, 1], 0); custom.plantedDate = day(-90);
  await seed(page, [ready, soon, growing, planned, undated, fallback, invalidOnly, custom]);
  await openBed(page);

  await expect(page.locator('#gvp-svg .gvp-hready')).toHaveCount(0);

  await page.locator('#gvp-overlay-harvest').click();
  await expect(page.locator('#gvp-overlay-harvest')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#gvp-overlay-legend')).toHaveText('Gold ring = ready · green dash = within a week · faint = growing');

  await expect(page.locator('#gvp-svg .gvp-hready')).toHaveCount(2);
  await expect(page.locator('#gvp-svg .gvp-hsoon')).toHaveCount(1);
  await expect(page.locator('#gvp-svg .gvp-hgrow')).toHaveCount(1);

  /* Rings sit at each plant's display centre (cell centre, tomato rad 5.6 + 0.9 = 6.5);
   * the planned, undated, invalid-only and no-variety plants have none. */
  const rings = await page.locator('#gvp-svg').evaluate(svg => Array.from(
    svg.querySelectorAll('.gvp-hready,.gvp-hsoon,.gvp-hgrow')).map(el => ({
      cls: el.getAttribute('class'), cx: +el.getAttribute('cx'), cy: +el.getAttribute('cy'), r: +el.getAttribute('r')
    })));
  expect(rings).toEqual([
    { cls: 'gvp-hready', cx: 6, cy: 6, r: 6.5 },
    { cls: 'gvp-hsoon', cx: 18, cy: 6, r: 6.5 },
    { cls: 'gvp-hgrow', cx: 30, cy: 6, r: 6.5 },
    { cls: 'gvp-hready', cx: 18, cy: 18, r: 6.5 }
  ]);

  /* The ring sits under the plant disc in the SVG. */
  const ringBeforeDisc = await page.locator('#gvp-svg .gvp-hready').first().evaluate(el => {
    const disc = el.closest('svg').querySelector('.gvp-mark');
    return !!(disc && (el.compareDocumentPosition(disc) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  expect(ringBeforeDisc).toBe(true);

  /* Bucket boundaries against a fixed today: planted 2026-01-01 + dtm mid 84 = 2026-03-26. */
  const buckets = await page.evaluate(() => {
    const B = window.GV7.harvestBucket;
    const tomP = { plotKey: 'tom-brandywine', stage: 'Growing', plantedDate: '2026-01-01' };
    window.GV6.flat.push({ k: 'fake-scalar', n: 'Fake Scalar', dtm: 84 });
    window.GV6.flat.push({ k: 'fake-nodtm', n: 'Fake NoDtm' });
    return {
      past: B(tomP, '2026-03-27'), onTarget: B(tomP, '2026-03-26'),
      oneOut: B(tomP, '2026-03-25'), sevenOut: B(tomP, '2026-03-19'), eightOut: B(tomP, '2026-03-18'),
      harvestWins: B({ plotKey: 'tom-brandywine', stage: 'Growing', plantedDate: '2026-01-01', harvestDate: '2026-04-02' }, '2026-03-26'),
      invalidFallsBack: B({ plotKey: 'tom-brandywine', stage: 'Growing', plantedDate: '2026-01-01', harvestDate: '2026-02-30' }, '2026-03-26'),
      planned: B({ plotKey: 'tom-brandywine', stage: 'Planned', plantedDate: '2026-01-01', harvestDate: '2026-01-01' }, '2026-03-26'),
      noDates: B({ plotKey: 'tom-brandywine', stage: 'Growing' }, '2026-03-26'),
      invalidPlanted: B({ plotKey: 'tom-brandywine', stage: 'Growing', plantedDate: 'junk' }, '2026-03-26'),
      noVariety: B({ name: 'Mystery Herb', stage: 'Growing', plantedDate: '2026-01-01' }, '2026-03-26'),
      scalarDtm: B({ plotKey: 'fake-scalar', stage: 'Growing', plantedDate: '2026-01-01' }, '2026-03-26'),
      missingDtm: B({ plotKey: 'fake-nodtm', stage: 'Growing', plantedDate: '2026-01-01' }, '2026-03-26')
    };
  });
  expect(buckets).toEqual({
    past: 'ready', onTarget: 'ready', oneOut: 'soon', sevenOut: 'soon', eightOut: 'growing',
    harvestWins: 'soon', invalidFallsBack: 'ready', planned: 'planned', noDates: 'unknown',
    invalidPlanted: 'unknown', noVariety: 'unknown', scalarDtm: 'ready', missingDtm: 'unknown'
  });
});

test('long-press drag moves a tomato from cell (0,0) to cell (2,1)', async ({ page }) => {
  await seed(page, [
    plant('tom', 'Brandywine Pink Tomato', '🍅', 'tom-brandywine', [0, 0], 0, 30)
  ]);
  await openBed(page);

  const from = await cellPoint(page, 0, 0);
  const to = await cellPoint(page, 2, 1);
  await dragFromTo(page, from, to);

  const moved = await page.evaluate(() => window.S.plants[0]);
  expect(moved.plotCell).toEqual([2, 1]);
  await expect(page.locator('#gvp-svg .gvp-mark[data-pid="tom"]')).toHaveAttribute('data-cell', '2,1');
  await expect(page.locator('.gvp-dragghost')).toHaveCount(0);
});

test('dropping a dragged tomato into a cell with no free slot leaves it unmoved and toasts', async ({ page }) => {
  /* Tomato spacing is 30", so capFor gives a tomato exactly one grid slot per
   * 12" cell (slot 0). A tomato already standing at slot 0 of the target cell
   * sits 0" from the only candidate point, so pairIssue rejects that slot
   * (0 < 30) and no free slot remains — a deterministic one-plant blocker,
   * no packed cell needed. */
  await seed(page, [
    plant('tom', 'Brandywine Pink Tomato', '🍅', 'tom-brandywine', [0, 0], 0, 30),
    plant('blocker', 'Brandywine Pink Tomato', '🍅', 'tom-brandywine', [2, 1], 0, 30)
  ]);
  await openBed(page);

  const from = await cellPoint(page, 0, 0);
  const to = await cellPoint(page, 2, 1);
  await dragFromTo(page, from, to);

  const plants = await page.evaluate(() => window.S.plants);
  expect(plants.find(p => p.id === 'tom').plotCell).toEqual([0, 0]);
  await expect(page.locator('#toast')).toContainText('No room for Brandywine Pink Tomato in that cell');
  await expect(page.locator('.gvp-dragghost')).toHaveCount(0);
});

test('a lifted drag drops in the pointerup cell, not the last pointermove cell', async ({ page }) => {
  await seed(page, [
    plant('tom', 'Brandywine Pink Tomato', '🍅', 'tom-brandywine', [0, 0], 0, 30)
  ]);
  await openBed(page);
  await recordPointerId(page);

  const from = await cellPoint(page, 0, 0);
  const mid = await cellPoint(page, 1, 0);
  const to = await cellPoint(page, 2, 1);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.waitForTimeout(350);
  /* Last real move hovers cell (1,0); the up arrives at (2,1) with no
   * intervening move (coalesced), so the drop must follow the up coords. */
  await page.mouse.move(mid.x, mid.y);
  await dispatchPointer(page, 'pointerup', to.x, to.y);
  await page.mouse.move(to.x, to.y);
  await page.mouse.up();

  const plants = await page.evaluate(() => window.S.plants);
  expect(plants).toHaveLength(1);
  expect(plants[0].plotCell).toEqual([2, 1]);
});

test('pointercancel mid-drag leaves the plant unmoved and the following tap still selects it', async ({ page }) => {
  await seed(page, [
    plant('tom', 'Brandywine Pink Tomato', '🍅', 'tom-brandywine', [0, 0], 0, 30)
  ]);
  await openBed(page);
  await recordPointerId(page);

  const from = await cellPoint(page, 0, 0);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.waitForTimeout(350);
  await expect(page.locator('.gvp-dragghost')).toHaveCount(1);

  await dispatchPointer(page, 'pointercancel', from.x, from.y);
  await expect(page.locator('.gvp-dragghost')).toHaveCount(0);

  /* Releasing the still-down CDP pointer fires the click for this down/up
   * pair immediately — inside any 400ms suppression window. A cancel must
   * not suppress it: the tap selects the tomato's cell. */
  await page.mouse.up();
  await expect(page.locator('#gvp-sel')).toContainText('Brandywine Pink Tomato');
  const plants = await page.evaluate(() => window.S.plants);
  expect(plants).toHaveLength(1);
  expect(plants[0].plotCell).toEqual([0, 0]);
});

test('undo removes a tap-placed plant and restores the empty-bed stats', async ({ page }) => {
  await seed(page, []);
  await openBed(page);

  const undo = page.locator('#gvp-undo-btn');
  await expect(undo).toBeDisabled();

  await pickVariety(page, /tomato/i);
  const point = await cellPoint(page, 1, 1);
  await page.mouse.click(point.x, point.y);

  expect(await page.evaluate(() => window.S.plants.length)).toBe(1);
  expect(await tileValues(page)).toEqual(['0', '1', '1/32', '0']);
  await expect(undo).toBeEnabled();

  await undo.click();

  expect(await page.evaluate(() => window.S.plants.length)).toBe(0);
  expect(await tileValues(page)).toEqual(['0', '0', '0/32', '0']);
  await expect(undo).toBeDisabled();
});

test('undo restores a removed plant in its original cell', async ({ page }) => {
  await seed(page, [
    plant('tom', 'Brandywine Pink Tomato', '🍅', 'tom-brandywine', [1, 1], 0, 30)
  ]);
  await openBed(page);
  await expect(page.locator('#gvp-undo-btn')).toBeDisabled();
  page.on('dialog', dialog => dialog.accept());

  const point = await cellPoint(page, 1, 1);
  await page.mouse.click(point.x, point.y);
  await expect(page.locator('#gvp-sel')).toContainText('Brandywine Pink Tomato');
  await page.locator('#gvp-sel').getByRole('button', { name: 'Remove one' }).click();

  expect(await page.evaluate(() => window.S.plants.length)).toBe(0);
  await expect(page.locator('#gvp-undo-btn')).toBeEnabled();

  await page.locator('#gvp-undo-btn').click();

  const restored = await page.evaluate(() => window.S.plants);
  expect(restored).toHaveLength(1);
  expect(restored[0]).toMatchObject({ id: 'tom', plotCell: [1, 1] });
  await expect(page.locator('#gvp-undo-btn')).toBeDisabled();
});

/* ---- Pinch zoom / pan / buttons (Phase B Task 3) ------------------------- */

async function viewBoxWidth(page) {
  return page.locator('#gvp-svg').evaluate(el => parseFloat(el.getAttribute('viewBox').split(/\s+/)[2]));
}

test('zoom buttons shrink the viewBox and Reset and Zoom out restore the fit view', async ({ page }) => {
  await seed(page, []);
  await openBed(page);

  const fitW = await viewBoxWidth(page);
  expect(fitW).toBeGreaterThan(0);

  await page.locator('#gvp-zoom-in').click();
  await page.locator('#gvp-zoom-in').click();
  expect(await viewBoxWidth(page), 'two Zoom in clicks should shrink the viewBox below the fit width').toBeLessThan(fitW);
  expect(await viewBoxWidth(page), 'each Zoom in step is ×1.25, so two steps give fitW/1.25²').toBeCloseTo(fitW / 1.5625, 4);

  await page.locator('#gvp-zoom-reset').click();
  expect(await viewBoxWidth(page), 'Reset should restore the exact fit width').toBeCloseTo(fitW, 6);

  await page.locator('#gvp-zoom-in').click();
  expect(await viewBoxWidth(page)).toBeLessThan(fitW);
  await page.locator('#gvp-zoom-out').click();
  expect(await viewBoxWidth(page), 'Zoom out from one step in should restore the fit width').toBeCloseTo(fitW, 6);
});

test('tap under zoom opens the selected cell for the tapped plant', async ({ page }) => {
  await seed(page, [
    plant('tom', 'Brandywine Pink Tomato', '🍅', 'tom-brandywine', [1, 3], 0, 30)
  ]);
  await openBed(page);

  const fitW = await viewBoxWidth(page);
  await page.locator('#gvp-zoom-in').click();
  await page.locator('#gvp-zoom-in').click();
  expect(await viewBoxWidth(page)).toBeLessThan(fitW);

  /* Cell (1,3) stays inside the twice-zoomed view (which is centred on the
   * bed), and the CTM helper maps its centre through the zoomed viewBox. */
  const point = await cellPoint(page, 1, 3);
  await page.mouse.click(point.x, point.y);
  await expect(page.locator('#gvp-sel')).toContainText('Brandywine Pink Tomato');
});

test('a two-pointer pinch zooms the plot in', async ({ page }) => {
  await seed(page, []);
  await openBed(page);

  const fitW = await viewBoxWidth(page);
  await page.evaluate(() => {
    const svg = document.getElementById('gvp-svg');
    const rect = svg.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    const fire = (type, id, x, y) => svg.dispatchEvent(new PointerEvent(type, {
      pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true
    }));
    fire('pointerdown', 101, cx - 40, cy);
    fire('pointerdown', 102, cx + 40, cy);
    fire('pointermove', 101, cx - 90, cy);
    fire('pointermove', 102, cx + 90, cy);
    fire('pointerup', 101, cx - 90, cy);
    fire('pointerup', 102, cx + 90, cy);
  });
  expect(await viewBoxWidth(page), 'pinching outward should shrink the viewBox width').toBeLessThan(fitW);
});



test('the plan drawer sits above the bed so its preview stays in view', async ({ page }) => {
  await seed(page, []);
  await openBed(page);
  await page.locator('#gvp-plan-btn').click();
  await addWant(page, /carrot/i);

  const tops = await page.evaluate(() => {
    const top = selector => document.querySelector(selector).getBoundingClientRect().top;
    return { bar: top('.gvp-plantbar'), drawer: top('#gvp-plan-drawer'), stats: top('#gvp-stats'), canvas: top('#gvp-canvas') };
  });
  expect(tops.bar).toBeLessThan(tops.drawer);
  expect(tops.drawer, 'the planner should sit above the stat tiles').toBeLessThan(tops.stats);
  expect(tops.stats).toBeLessThan(tops.canvas);
});

test('planned marks are hollow and the checks area says nothing is saved', async ({ page }) => {
  await seed(page, []);
  await openBed(page);
  await page.locator('#gvp-plan-btn').click();
  await addWant(page, /carrot/i);

  /* A ghost is a plan, hollow like the legend says: a dashed outline in the
   * crop colour (carrot orange) over a faded fill in the crop's leaf colour,
   * never the solid canopy a planted mark gets. */
  const ghost = await page.locator('#gvp-svg .gvp-ghost').first().evaluate(el => ({
    dash: getComputedStyle(el).strokeDasharray,
    fillOpacity: parseFloat(getComputedStyle(el).fillOpacity),
    stroke: el.getAttribute('stroke'), fill: el.getAttribute('fill')
  }));
  expect(ghost.stroke).toBeTruthy();
  expect(ghost.fill).toBeTruthy();
  expect(ghost.fill).not.toBe(ghost.stroke);
  expect(ghost.fillOpacity).toBeGreaterThan(0);
  expect(ghost.fillOpacity).toBeLessThan(1);
  expect(ghost.dash).toBeTruthy();
  expect(ghost.dash).not.toBe('none');

  await expect(page.locator('#gvp-report')).toContainText('Preview:');
  await expect(page.locator('#gvp-report')).toContainText('Nothing is saved until you press Auto-fill');
  await expect(page.locator('#gvp-report')).toContainText('Checks');

  /* Closing the planner drops the preview line but keeps the checks text. */
  await page.locator('#gvp-plan-btn').click();
  await expect(page.locator('#gvp-report')).not.toContainText('Preview:');
  await expect(page.locator('#gvp-report')).toContainText('Checks');
});

test('every bed control meets the 44px touch floor at 375px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await seed(page, []);
  await openBed(page);
  await page.locator('#gvp-plan-btn').click();
  await addWant(page, /carrot/i);

  const small = await page.evaluate(() => {
    const ids = ['#gvp-overlay-off', '#gvp-overlay-spacing', '#gvp-overlay-shade', '#gvp-overlay-harvest',
      '#gvp-zoom-in', '#gvp-zoom-out', '#gvp-zoom-reset', '#gvp-plan-btn', '#gvp-undo-btn',
      '.gvp-wantrow .gxbtn', '.gvp-plantbar select'];
    const out = [];
    ids.forEach(id => {
      const els = Array.from(document.querySelectorAll(id));
      els.forEach(el => {
        const box = el.getBoundingClientRect();
        if (box.width && box.height && (box.height < 43.5 || box.width < 43.5)) {
          out.push({ id: id, w: Math.round(box.width), h: Math.round(box.height) });
        }
      });
    });
    return out;
  });
  expect(small, 'controls below the 44px touch floor').toEqual([]);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});



test('a bed that fits on a phone is shown whole, so the far rows are on screen', async ({ page }) => {
  await seed(page, []);
  await openBed(page);

  const fit = await page.evaluate(() => {
    const svg = document.getElementById('gvp-svg');
    const box = svg.getBoundingClientRect();
    return { h: Math.round(box.height), vh: window.innerHeight, cls: svg.getAttribute('class') || '' };
  });
  expect(fit.cls, 'a 4x8 bed should get the one-screen cap').toContain('gvp-svgsmall');
  expect(fit.h, 'the whole bed should fit within one screen height').toBeLessThanOrEqual(Math.round(fit.vh * 0.6));

  /* The pinned sheet header carries the bed name rather than empty space. */
  await expect(page.locator('.sheet-head .sheet-title')).toHaveText('Plot · Plot test bed');

  /* The last row is reachable without hunting: its cell centre is on screen. */
  const lastRow = await cellPoint(page, 1, 7);
  expect(lastRow.y).toBeGreaterThan(0);
  expect(lastRow.y).toBeLessThan(fit.vh);
});



test('an empty bed names the next tap, and Auto-fill invalidates the cached preview', async ({ page }) => {
  await seed(page, []);
  await openBed(page);
  await expect(page.locator('#gvp-svg .gvp-emptyhint')).toHaveText(/Tap a cell to plant/);

  await page.locator('#gvp-plan-btn').click();
  await addWant(page, /carrot/i);
  /* One cell holds six carrots at 2-inch spacing. */
  await page.evaluate(() => {
    const rows = document.getElementById('gvp-want-rows');
    rows.value = '1';
    rows.dispatchEvent(new Event('change'));
    const cols = document.getElementById('gvp-want-cols');
    cols.value = '1';
    cols.dispatchEvent(new Event('change'));
  });
  await expect(page.locator('#gvp-svg .gvp-ghost')).toHaveCount(6);
  await page.locator('#gvp-want-btn').click();
  await expect(page.locator('#gvp-svg .gvp-ghost')).toHaveCount(0);
  await expect(page.locator('#gvp-svg .gvp-emptyhint')).toHaveCount(0);

  /* The written plants must invalidate the plan the preview was built from:
   * the same one cell now has no room for six more carrots. */
  await page.locator('#gvp-plan-btn').click();
  await addWant(page, /carrot/i);
  await page.evaluate(() => {
    const rows = document.getElementById('gvp-want-rows');
    rows.value = '1';
    rows.dispatchEvent(new Event('change'));
    const cols = document.getElementById('gvp-want-cols');
    cols.value = '1';
    cols.dispatchEvent(new Event('change'));
  });
  await expect(page.locator('#gvp-svg .gvp-ghost')).toHaveCount(0);
  await expect(page.locator('#gvp-want-line')).toContainText("couldn't fit");
});



test('the open cell card marks its cell on the bed and Close clears it', async ({ page }) => {
  await seed(page, []);
  await openBed(page);
  await pickVariety(page, /tomato/i);
  const point = await cellPoint(page, 2, 1);
  await page.mouse.click(point.x, point.y);      /* plant */
  await page.mouse.click(point.x, point.y);      /* then open the cell card */

  const marked = await page.locator('#gvp-svg .gvp-selcell').evaluate(el => ({
    x: +el.getAttribute('x'), y: +el.getAttribute('y')
  }));
  expect(marked.x).toBeCloseTo(2 * 12 + 0.4, 2);
  expect(marked.y).toBeCloseTo(1 * 12 + 0.4, 2);

  await page.locator('#gvp-sel').getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('#gvp-svg .gvp-selcell')).toHaveCount(0);
  await expect(page.locator('#gvp-sel')).toBeEmpty();
});
