# Virtual Garden Planner (Overview, Season, Indoor Starts) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a whole-garden overview, a season timeline scrubber, and a read-only indoor-start panel to the existing single-bed planner (`garden-plot.js`), usable before the earliest indoor-start dates in the user's plan.

**Architecture:** Extend the existing `__gv7` IIFE in `garden-plot.js` in place (Approach A). Overview, timeline stages, and indoor groups are pure derivations from existing soil beds + plant records + `GV6.plan(v)` dates; the MVP persists nothing new. Phase 2 (picker search, paint-fill, undo, blocked cells, copy-plan) and Phase 3 (overlays, print) from the spec get separate plans after this MVP lands.

**Tech Stack:** Plain JavaScript (no deps), SVG rendering as today, Playwright e2e (`tests/e2e/`, `@playwright/test` 1.56.1), static smoke checks (`node tests/smoke-checks.js`), service worker `sw.js`.

**Spec:** `docs/superpowers/specs/2026-12-06-virtual-garden-planner-design.md`

> **Re-baseline note (2026-12-06, added at execution setup):** this plan was written against the older local clone (`1fde72e`, SW v56). Execution base is `origin/main` `c280923` (virtual-bed phases A/B merged: undo, drag, zoom, sun/shade, north edge, harvest overlay; SW cache **v63**; `garden-plot.js` ~1900 lines). Line numbers below are stale — anchor by **function/symbol name**, not line number. Task 7 bumps v63→v64 and does **not** edit `tests/smoke-checks.js` (its cache assertion reads `sw.js` dynamically, requiring ≥v58). Upstream smoke also forbids `window.render` wrapping and `setTimeout(inject` in module files — none of the tasks add either. Verified at setup: no whole-garden overview, season scrubber, or indoor panel exists upstream, so the MVP scope stands.

## Global Constraints

- Planner only: changes land in `garden-plot.js`, `tests/e2e/virtual-garden.spec.js` (new), `tests/smoke-checks.js` (SW cache assertion only), `sw.js` (cache bump), and `README.md` (manual-check list). No Soil/Water/Today/seed-kit/backup-format changes.
- No new localStorage keys. MVP adds **no new persisted fields at all** — all new views derive from beds + plant records + `GV6.plan()`.
- Placements stay on plant records (`plotBedId/plotCell/plotSlot/plotKey/plotSpacing`); bed resolution by stable `bed.id` with legacy name fallback unchanged.
- All work inside the existing IIFE `__gv7` in `garden-plot.js`, following its conventions: defensive `S()`/`kit()`/`beds()` reads, `modal()/saveH()/rer()/toast()` seams, `gv7*` globals for inline handlers, CSS appended in the existing `css()` injection.
- New views are read-only: viewing overview/season/indoor panel creates, completes, and schedules nothing.
- Stage precedence (spec F2): variety-derived `GV6.plan()` dates win when a variety resolves; the plant record's `plantedDate`/`harvestDate` are only the fallback for unresolved varieties.
- Dates are local-calendar only (construct `new Date(y, m-1, d)` from ISO parts; never `toISOString().slice(0,10)` for date-only logic).
- Date labels in UI say these are zone-based planning estimates; missing/unknown data produces no flag and no invented values.
- Touch targets ≥40 px; overview bed tiles and bed switcher are native `<button>`/`<select>`; timeline is a labeled native range input with the current date also shown as text.
- Every task ends green on: `node --check garden-plot.js` and `node tests/smoke-checks.js`. Full Playwright suite runs in Task 7.
- Do not touch the pre-existing uncommitted `index.html` Today changes in the working tree. Implementation starts only after Task 1's sync/branch decision is recorded by the user.

---

### Task 1: Branch/sync decision + baseline test spec for the existing planner

**Files:**
- Create: `tests/e2e/virtual-garden.spec.js`
- Modify: none (decision recorded in the branch/working-tree state only)

**Interfaces:**
- Consumes: existing `garden-workflows.spec.js` seeding pattern (seed `garden-ai-v6` via `page.evaluate`, then `page.reload()`).
- Produces: `tests/e2e/virtual-garden.spec.js` with a `seedGarden(page)` helper and one baseline test ("existing single-bed plot opens and persists a seeded placement") that later tasks extend. Later tasks add tests to this same file.

- [ ] **Step 1: Record the sync decision, then create the working branch**

Resolve with the user how to handle the uncommitted `index.html` change (Today card: removal of `frostWatchCard()` call + focus card) and the behind-origin `main`. Record the decision in the implementation session notes, then:

```bash
git -C "$env:TEMP\garden-app" fetch origin
git -C "$env:TEMP\garden-app" status --short   # expect only the decided-upon index.html state
git -C "$env:TEMP\garden-app" switch -c feature/virtual-garden-planner
node --check garden-plot.js
node tests/smoke-checks.js
```

Expected: smoke output ends `Garden AI static checks passed.` If `index.html` still shows as modified at this point, stop — the branch must not be cut from a tree whose `index.html` fate is undecided.

- [ ] **Step 2: Write the baseline e2e spec (seeded placement, no new features)**

```js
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
  await page.getByRole('button', { name: 'Open' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('Plot · North Bed');
  await expect(page.locator('#gvp-svg')).toBeVisible();
  await page.reload();
  await page.locator('.nav button[data-tab="garden"]').click();
  await expect.poll(() => page.evaluate(() => window.S.plants.filter(p => p.plotBedId === 'bed-1').length)).toBe(2);
});
```

- [ ] **Step 3: Run the baseline**

Run: `npx playwright test tests/e2e/virtual-garden.spec.js`
Expected: PASS (1 test). If browsers are missing: `npx playwright install chromium`, then re-run.

- [ ] **Step 4: Commit**

```bash
git add tests/e2e/virtual-garden.spec.js
git commit -m "test: baseline coverage for existing virtual garden planner"
```

---

### Task 2: Season-stage and indoor-group derivation helpers

**Files:**
- Modify: `garden-plot.js` (helpers after `rowGap()` ~line 84; globals beside the `gv7*` exports ~line 943)
- Test: `tests/e2e/virtual-garden.spec.js` (extend)

**Interfaces:**
- Consumes: existing `varietyOf(p)`, `kit()` (`window.GV6` with `.plan(v)` → `{year, sowIn, out, h0, h1, hEnd}` Dates, `sowIn` may be `null`), `iso(date)` (~line 25).
- Produces (used by Tasks 3–5, exact names/signatures):
  - `parseDay(isoStr)` → local-midnight `Date` or `null`
  - `stageOn(p, date)` → one of `'not-yet' | 'indoors' | 'growing' | 'harvest' | 'done' | 'unknown'`
  - `indoorGroups(plants)` → `{ indoors: [{ dateISO, items: [{ name, bed, count }] }], direct: [{ dateISO, items: [{ name, bed, count }] }] }`, both sorted ascending by `dateISO`; identical name+bed records aggregate into one item's `count`; items in first-seen order
  - `window.gv7StageOn = stageOn`, `window.gv7IndoorGroups = indoorGroups` (test seams)

- [ ] **Step 1: Write the failing tests**

Append to `tests/e2e/virtual-garden.spec.js`:

```js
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
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx playwright test tests/e2e/virtual-garden.spec.js`
Expected: FAIL — `window.gv7StageOn is not a function`.

- [ ] **Step 3: Implement the helpers in `garden-plot.js` (after `rowGap()`, ~line 84)**

```js
/* Local-calendar day handling for season derivations: build from parts. */
function parseDay(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
function dayOnly(d) { return d ? new Date(d.getFullYear(), d.getMonth(), d.getDate()) : null; }
/* Stage of one plant on a date, per spec F2 precedence: variety plan wins,
 * the record's own planted/harvest dates are the fallback. */
function stageOn(p, date) {
  var d = dayOnly(date instanceof Date ? date : parseDay(date));
  if (!p || !d) return 'unknown';
  var k = kit(), v = varietyOf(p);
  if (k && v && typeof k.plan === 'function') {
    var pl = k.plan(v);
    if (pl.sowIn && d < dayOnly(pl.sowIn)) return 'not-yet';
    if (pl.sowIn && d < dayOnly(pl.out)) return 'indoors';
    if (d < dayOnly(pl.h0)) return 'growing';
    if (d <= dayOnly(pl.hEnd)) return 'harvest';
    return 'done';
  }
  var planted = parseDay(p.plantedDate), harvest = parseDay(p.harvestDate);
  if (!planted && !harvest) return 'unknown';
  if (planted && d < planted) return 'not-yet';
  if (harvest && d > harvest) return 'done';
  return 'growing';
}
/* Planned (and growing-with-a-sowIn) varieties grouped by indoor-start week;
 * direct-sow-only varieties grouped by outdoor date. Read-only derivation. */
function indoorGroups(plants) {
  var k = kit(), indoors = {}, direct = {}, out = { indoors: [], direct: [] };
  if (!k || typeof k.plan !== 'function') return out;
  (plants || []).forEach(function (p) {
    if (!p || !p.name) return;
    var v = varietyOf(p);
    if (!v) return;
    var planned = /^planned$/i.test(String(p.stage || '').trim());
    var pl = k.plan(v);
    if (!planned && !pl.sowIn) return;
    var item = { name: p.name, bed: p.plotBed || 'Not in a bed', count: 1 };
    var bucket = null;
    if (pl.sowIn) {
      var gi = iso(dayOnly(pl.sowIn));
      bucket = (indoors[gi] = indoors[gi] || { dateISO: gi, items: [] });
    } else {
      var gd = iso(dayOnly(pl.out));
      bucket = (direct[gd] = direct[gd] || { dateISO: gd, items: [] });
    }
    var existing = null;
    bucket.items.forEach(function (x) { if (x.name === item.name && x.bed === item.bed) existing = x; });
    if (existing) existing.count++; else bucket.items.push(item);
  });
  out.indoors = Object.keys(indoors).sort().map(function (x) { return indoors[x]; });
  out.direct = Object.keys(direct).sort().map(function (x) { return direct[x]; });
  return out;
}
```

Add beside the other exports (~line 943, after `window.gv7Plot = openPlot;`):

```js
window.gv7StageOn = stageOn;
window.gv7IndoorGroups = indoorGroups;
```

Note the direct-sow branch: a growing lettuce (no `sowIn`) is excluded by the `!planned && !pl.sowIn` guard — only planned direct-sow crops are listed, per spec F3.

- [ ] **Step 4: Run green + static checks**

Run: `npx playwright test tests/e2e/virtual-garden.spec.js && node --check garden-plot.js && node tests/smoke-checks.js`
Expected: PASS (3 tests) + `Garden AI static checks passed.`

- [ ] **Step 5: Commit**

```bash
git add garden-plot.js tests/e2e/virtual-garden.spec.js
git commit -m "feat(planner): season stage and indoor-start derivations"
```

---

### Task 3: Whole-garden overview sheet (F1)

**Files:**
- Modify: `garden-plot.js` — `overviewStats(bed)` + `overviewHtml()` + `gv7Overview()` (new, placed after `bedList()` ~line 779), `entryCard()` (~line 826, add second button), `css()` (append overview styles), exports beside `window.gv7Beds` (~line 941)
- Test: `tests/e2e/virtual-garden.spec.js` (extend)

**Interfaces:**
- Consumes: `beds()`, `placed(bed)`, `conflicts(bed)`, `dims(bed)`, `openPlot(bed)` (all existing), `modal(h)`, `esc(s)`.
- Produces:
  - `overviewStats(bed)` → `{ growing, planned, cellsUsed, cellsTotal, conflicts }`
  - `window.gv7Overview()` — opens the overview sheet; each tile button calls the existing global `gv7Bed(index)` so Task 6's bed switcher and the overview share one opening path.

- [ ] **Step 1: Write the failing test**

Append:

```js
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
```

- [ ] **Step 2: Run to verify failure**

Run: `npx playwright test tests/e2e/virtual-garden.spec.js -g overview`
Expected: FAIL — button "View whole garden" not found.

- [ ] **Step 3: Implement in `garden-plot.js`**

In `entryCard()` (~line 826), add the overview button next to "Plan a bed":

```js
'<button class="gxbtn primary" onclick="gv7Beds()">Plan a bed</button>' +
'<button class="gxbtn" onclick="gv7Overview()">View whole garden</button>' +
```

After `bedList()` ends (~line 779), add:

```js
/* Whole-garden overview (spec F1): read-only tiles over existing beds. */
function overviewStats(bed) {
  var d = dims(bed), items = placed(bed);
  var planned = items.filter(function (p) { return /^planned$/i.test(String(p.stage || '').trim()); }).length;
  return {
    growing: items.length - planned,
    planned: planned,
    cellsUsed: cellsOf(bed).length,
    cellsTotal: d.cols * d.rows,
    conflicts: conflicts(bed).length
  };
}
function overviewHtml() {
  var bs = beds();
  if (!bs.length) {
    return '<h3>Whole garden</h3><p class="small">No garden bed has a length and width yet. Add one in the soil workspace, then come back to plan it.</p>' +
      '<div class="actions"><button class="gxbtn primary" onclick="gsBedForm()">Add a garden bed</button>' +
      '<button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';
  }
  var maxArea = Math.max.apply(null, bs.map(function (b) { return (+b.w || 1) * (+b.l || 1); }));
  var h = '<h3>Whole garden</h3><p class="small">Every sized bed, to scale. Tap a bed to open its plan.</p><div class="gvp-overview">';
  bs.forEach(function (b, i) {
    var st = overviewStats(b);
    var share = Math.round(28 + 44 * Math.sqrt(((+b.w || 1) * (+b.l || 1)) / maxArea));
    h += '<button type="button" class="gvp-tile" style="flex-basis:' + share + '%;aspect-ratio:' + (+b.w) + '/' + (+b.l) +
      '" onclick="gv7Bed(' + i + ')" aria-label="' + esc(b.name) + ', ' + st.planned + ' planned, ' + st.growing + ' growing, ' +
      st.conflicts + ' conflicts">' +
      '<b>' + esc(b.name) + '</b>' +
      '<span>' + (+b.w).toFixed(1) + ' × ' + (+b.l).toFixed(1) + ' ft</span>' +
      '<span>' + st.planned + ' planned · ' + st.growing + ' growing</span>' +
      '<span>' + st.cellsUsed + '/' + st.cellsTotal + ' cells' + (st.conflicts ? ' · ' + st.conflicts + ' conflict' + (st.conflicts === 1 ? '' : 's') : '') + '</span>' +
      '</button>';
  });
  h += '</div><div class="gvp-actions"><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';
  return h;
}
function overview() { modal(overviewHtml()); }
```

`aspect-ratio` uses the raw `w/l` numbers as a ratio (e.g. `4/8`) — valid CSS ratio syntax, no scaling needed. Minimum tile size comes from `flex-basis` ≥28%.

Exports and CSS — beside `window.gv7Beds = bedList;`:

```js
window.gv7Overview = overview;
```

Append to the string built in `css()` (before its closing `';`):

```js
'.gvp-overview{display:flex;flex-wrap:wrap;gap:9px;margin:12px 0}' +
'.gvp-tile{flex:1 1 28%;min-width:104px;min-height:64px;display:flex;flex-direction:column;justify-content:center;gap:2px;padding:10px;border:1px solid var(--line2);border-radius:12px;background:var(--panel-sunk);color:var(--text);cursor:pointer;text-align:left}' +
'.gvp-tile b{font-family:var(--font-display);font-size:15px}' +
'.gvp-tile span{font-size:11px;color:var(--muted)}' +
```

- [ ] **Step 4: Run green + static checks**

Run: `npx playwright test tests/e2e/virtual-garden.spec.js && node --check garden-plot.js && node tests/smoke-checks.js`
Expected: PASS (5 tests). Note: `seedGarden(page, [])` in the no-beds test re-seeds garden state but leaves the soil store from `beforeEach` intact, hence the explicit second `setItem` + reload in that test.

- [ ] **Step 5: Commit**

```bash
git add garden-plot.js tests/e2e/virtual-garden.spec.js
git commit -m "feat(planner): whole-garden overview sheet"
```

---

### Task 4: Season timeline in plot sheet and overview (F2)

**Files:**
- Modify: `garden-plot.js` — module state (~line 16), `svg(bed)` (~line 246, stage classes), `seasonSummary(bed, date)` + `timelineHtml()` (new, after `report()` ~line 336), `refresh(bed)` (~line 338), `openPlot(bed)` (~line 724, insert timeline + wire input), `css()` additions, exports (~line 941 area)
- Test: `tests/e2e/virtual-garden.spec.js` (extend)

**Interfaces:**
- Consumes: `stageOn(p, date)` (Task 2), `svg(bed)`, `refresh(bed)`, `parseDay`/`dayOnly` (Task 2), `dateLabel(d)` (existing, ~line 794).
- Produces:
  - `seasonSummary(bed, date)` → `{ notYet, indoors, growing, harvest, done, unknown }` counts over `placed(bed)`
  - `window.gv7SeasonDay(n)` — sets the module `seasonDate` to Jan 1 of the current season year + `n` days, then calls `refresh(currentBed)` if a plot sheet is open
  - Season year = `kit().plan(kit().flat[0]).year` when the kit exists, else the current calendar year (this is the seed kit's next-spring rollover rule, reused not reinvented)

- [ ] **Step 1: Write the failing test**

Append:

```js
test('season scrubber moves a planned tomato through its stages', async ({ page }) => {
  const marks = await page.evaluate(() => {
    const pl = window.GV6.plan(window.GV6.flat.find(x => x.k === 'tom-brandywine'));
    const jan1 = new Date(pl.year, 0, 1);
    const dayOf = (d) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - jan1) / 864e5);
    return { indoors: dayOf(pl.sowIn) + 3, harvest: dayOf(pl.h0) + 3 };
  });
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.getByRole('button', { name: 'Plan a bed' }).click();
  await page.getByRole('button', { name: 'Open' }).first().click();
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
```

State expected behavior: during the tomato *and* pepper indoor windows (both `sowIn` in Feb) both marks carry class `gvp-mark-stage-indoors`; `+3` days keeps the probe inside each crop's window even where pepper/tomato windows differ by a week — if the windows ever separate by >3 days this assertion is the thing to relax deliberately, not silently.

- [ ] **Step 2: Run to verify failure**

Run: `npx playwright test tests/e2e/virtual-garden.spec.js -g "season scrubber"`
Expected: FAIL — `#gvp-season` not found.

- [ ] **Step 3: Implement**

Module state — extend the var line (~line 16):

```js
var SOIL_KEY = 'garden-ai-soil-v1', CELL = 12, pick = 0, currentBed = null, fixPicks = {}, moving = null, selC = null, selR = null, seasonDate = null;
```

In `svg(bed)`, inside the `items.forEach` mark loop (~line 271), after `var planOnly = ...` add the stage computation:

```js
var stage = seasonDate ? stageOn(p, seasonDate) : '';
```

Then replace the existing circle-class fragment (currently reading `class="gvp-mark ' + state + '"`) so the statement becomes:

```js
out += '<circle class="gvp-mark ' + state + (stage ? ' gvp-mark-stage-' + stage : '') + '" cx="' + pos.x + '" cy="' + pos.y + '" r="' + rad.toFixed(2) +
  '" fill="' + col + '" fill-opacity="' + fillOp + '"' + planStroke + '><title>' + esc(p.name) + (planOnly ? ' · planned' : '') +
  ' · needs ' + spOf(p) + ' in</title></circle>';
if (stage === 'harvest') {
  out += '<circle class="gvp-harvestring" cx="' + pos.x + '" cy="' + pos.y + '" r="' + (rad + 0.9).toFixed(2) + '"><title>' + esc(p.name) + ' · harvesting</title></circle>';
}
```

Everything else in that `out +=` statement stays byte-identical — only the class attribute and the new ring block change.

New helpers after `report()` (~line 336):

```js
function seasonYearNow() {
  var k = kit();
  if (k && k.flat && k.flat[0] && typeof k.plan === 'function') return k.plan(k.flat[0]).year;
  return new Date().getFullYear();
}
function seasonSummary(bed, date) {
  var out = { 'not-yet': 0, indoors: 0, growing: 0, harvest: 0, done: 0, unknown: 0 };
  placed(bed).forEach(function (p) { out[stageOn(p, date)]++; });
  return out;
}
function seasonLine(bed, date) {
  var s = seasonSummary(bed, date), parts = [];
  if (s.indoors) parts.push(s.indoors + ' to start indoors');
  if (s.growing) parts.push(s.growing + ' planned/growing');
  if (s.harvest) parts.push(s.harvest + ' harvesting');
  return 'On ' + dateLabel(iso(dayOnly(date))) + (new Date().getFullYear() !== date.getFullYear() ? ' ' + date.getFullYear() : '') +
    ': ' + (parts.length ? parts.join(' · ') : 'nothing scheduled');
}
function timelineHtml(idPrefix) {
  var y = seasonYearNow();
  var cur = seasonDate || new Date();
  var dayIndex = Math.max(0, Math.min(364, Math.round((dayOnly(cur) - new Date(y, 0, 1)) / 864e5)));
  return '<div class="gvp-seasonbar"><label for="' + idPrefix + '-season">Season</label>' +
    '<input type="range" id="' + idPrefix + '-season" min="0" max="364" step="1" value="' + dayIndex + '" aria-describedby="' + idPrefix + '-seasonline">' +
    '<span id="' + idPrefix + '-seasonline" class="gvp-seasonline"></span></div>';
}
```

`gv7SeasonDay` is assigned with the other `window.gv7*` exports (~line 941), not in the helper block:

```js
window.gv7SeasonDay = function (n) {
  var base = new Date(seasonYearNow(), 0, 1);
  base.setDate(base.getDate() + (+n || 0));
  seasonDate = base;
  if (currentBed) refresh(currentBed);
};
```

In `refresh(bed)` (~line 338), after `syncWant(bed);` add:

```js
var sl = document.getElementById('gvp-seasonline');
if (sl) sl.textContent = seasonLine(bed, seasonDate || new Date());
```

In `openPlot(bed)` (~line 724): insert `timelineHtml('gvp')` immediately before the canvas div (`h += '<div class="gvp-canvas"...`), i.e. after the stats div; and after the existing canvas listener wiring (~line 758), wire the slider:

```js
var seasonInput = document.getElementById('gvp-season');
if (seasonInput) seasonInput.addEventListener('input', function () { gv7SeasonDay(+this.value); });
```

Note `openPlot` currently resets `want/ghost/...` but not `seasonDate` — deliberate: the scrubbed date persists across bed switches within a session, matching the F4 switcher added in Task 6.

In the overview (Task 3's `overviewHtml()`), insert `timelineHtml('gvo')` above the tiles and the same line element set, and add export-adjacent wiring is *not* sufficient because `refresh()` only updates `#gvp-seasonline`. For the overview, after `modal(overviewHtml())` in `overview()`, wire:

```js
function overview() {
  modal(overviewHtml());
  var inp = document.getElementById('gvo-season'), line = document.getElementById('gvo-seasonline');
  var draw = function () {
    var base = new Date(seasonYearNow(), 0, 1); base.setDate(base.getDate() + (+inp.value || 0));
    seasonDate = base;
    if (line) line.textContent = 'Season: ' + dateLabel(iso(dayOnly(base))) + ' ' + base.getFullYear() + ' — open a bed to see stage marks';
  };
  if (inp) { inp.addEventListener('input', draw); draw(); }
}
```

CSS additions in `css()`:

```js
'.gvp-seasonbar{display:flex;align-items:center;gap:9px;margin:10px 0 2px}' +
'.gvp-seasonbar label{font-size:11px;text-transform:uppercase;letter-spacing:.3px;color:var(--muted)}' +
'.gvp-seasonbar input[type=range]{flex:1 1 auto;min-height:40px}' +
'.gvp-seasonline{font-size:12px;color:var(--text-soft)}' +
'.gvp-mark-stage-not-yet{opacity:.25}' +
'.gvp-mark-stage-done{opacity:.35}' +
'.gvp-mark-stage-indoors{stroke-dasharray:1.2 .8}' +
'.gvp-harvestring{fill:none;stroke:#e3b968;stroke-width:.55;pointer-events:none}' +
```

- [ ] **Step 4: Run green + static checks**

Run: `npx playwright test tests/e2e/virtual-garden.spec.js && node --check garden-plot.js && node tests/smoke-checks.js`
Expected: PASS (6 tests). Regression check: with `seasonDate` unset (fresh load before any scrub), marks render exactly as before — covered by the Task 1 baseline test still passing.

- [ ] **Step 5: Commit**

```bash
git add garden-plot.js tests/e2e/virtual-garden.spec.js
git commit -m "feat(planner): season timeline scrubber with stage marks"
```

---

### Task 5: Indoor-start panel in overview and plot sheet (F3)

**Files:**
- Modify: `garden-plot.js` — `indoorPanelHtml(bedOrNull)` (new, after `overviewHtml()`), `overviewHtml()` (append panel), `openPlot(bed)` (append compact panel), `css()` additions
- Test: `tests/e2e/virtual-garden.spec.js` (extend)

**Interfaces:**
- Consumes: `indoorGroups(plants)` (Task 2), `placed(bed)` for the per-bed compact variant, `dateLabel(isoStr)`.
- Produces: `indoorPanelHtml(bedOrNull)` → HTML string; `bedOrNull === null` renders all plants, otherwise only `placed(bedOrNull)`. Due/past groups (dateISO < today ISO) get the suffix ` · due`.

- [ ] **Step 1: Write the failing tests**

Append:

```js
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
  await page.getByRole('button', { name: 'Open' }).first().click();
  await expect(page.locator('.gvp-indoor-compact')).toContainText('Brandywine Pink Tomato');
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx playwright test tests/e2e/virtual-garden.spec.js -g "indoor panel"`
Expected: FAIL — `.gvp-indoor` not found.

- [ ] **Step 3: Implement**

After `overviewHtml()` (~line 779 region), add:

```js
function indoorPanelHtml(bedOrNull) {
  var s = S();
  var plants = bedOrNull ? placed(bedOrNull) : ((s && s.plants) || []);
  var g = indoorGroups(plants);
  var today = iso(new Date());
  var h = '<div class="' + (bedOrNull ? 'gvp-indoor-compact' : 'gvp-indoor') + '"><b>Start indoors</b>' +
    '<p class="small">Zone-based estimates from your saved last frost — the packet and the weather still decide. Viewing this list schedules nothing.</p>';
  if (!g.indoors.length && !g.direct.length) {
    h += '<p class="small">No planned crops with sowing dates yet.</p></div>';
    return h;
  }
  g.indoors.forEach(function (grp) {
    h += '<div class="gvp-indoor-row"><span>' + esc(dateLabel(grp.dateISO)) + (grp.dateISO < today ? ' · due' : '') + '</span><span>' +
      grp.items.map(function (i) { return esc(i.name) + (i.count > 1 ? ' ×' + i.count : '') + ' (' + esc(i.bed) + ')'; }).join(', ') + '</span></div>';
  });
  if (g.direct.length) {
    h += '<b class="gvp-indoor-sub">Direct sow</b>';
    g.direct.forEach(function (grp) {
      h += '<div class="gvp-indoor-row"><span>' + esc(dateLabel(grp.dateISO)) + '</span><span>' +
        grp.items.map(function (i) { return esc(i.name) + (i.count > 1 ? ' ×' + i.count : '') + ' (' + esc(i.bed) + ')'; }).join(', ') + '</span></div>';
    });
  }
  return h + '</div>';
}
```

Counts come from Task 2's aggregation (`count` per item, rendered as `×N` only when >1). Add one assertion to the Task 2 `indoorGroups` test in this task: `expect(groups.indoors[0].items[0].count).toBe(1);` (today's fixture has one record per variety, so no count aggregation shows yet — the aggregation path itself is exercised by the helper logic in Task 2).

In `overviewHtml()`, append the panel before the closing actions div:

```js
h += indoorPanelHtml(null);
```

In `openPlot(bed)`, append the compact panel after `wantPanel(bed)` and before `<div id="gvp-report">`:

```js
h += indoorPanelHtml(bed);
```

CSS additions:

```js
'.gvp-indoor,.gvp-indoor-compact{margin:12px 0;padding:11px 12px;border:1px solid var(--line2);border-radius:12px;background:var(--panel-sunk)}' +
'.gvp-indoor-row{display:flex;gap:10px;padding:7px 0;border-top:1px solid var(--line);font-size:13px}' +
'.gvp-indoor-row span:first-child{flex:0 0 auto;color:var(--gold);font-weight:600}' +
'.gvp-indoor-sub{display:block;margin-top:10px}' +
```

- [ ] **Step 4: Run green + static checks**

Run: `npx playwright test tests/e2e/virtual-garden.spec.js && node --check garden-plot.js && node tests/smoke-checks.js`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add garden-plot.js tests/e2e/virtual-garden.spec.js
git commit -m "feat(planner): indoor-start panel grouped by week"
```

---

### Task 6: Bed switcher inside the plot sheet (F4)

**Files:**
- Modify: `garden-plot.js` — `openPlot(bed)` header (~line 730) + wiring after modal (~line 749), export `window.gv7BedSwitch`
- Test: `tests/e2e/virtual-garden.spec.js` (extend)

**Interfaces:**
- Consumes: `beds()`, `openPlot(bed)`, existing `claim()`/`migrateSlots()` calls inside `openPlot`.
- Produces: `window.gv7BedSwitch(i)` → opens `beds()[i]` via `openPlot` if it exists. The switcher is a `<select id="gvp-bedswitch">` (spec's "arrows-or-select" choice: select), present only when >1 sized bed exists. "Change bed" button keeps its current behavior (opens `bedList()`).

- [ ] **Step 1: Write the failing test**

Append (needs a second bed — extend the fixture locally in this test):

```js
test('bed switcher moves between beds without closing the sheet', async ({ page }) => {
  await page.evaluate((bed2) => {
    var soil = JSON.parse(localStorage.getItem('garden-ai-soil-v1'));
    soil.beds.push(bed2);
    localStorage.setItem('garden-ai-soil-v1', JSON.stringify(soil));
  }, { id: 'bed-2', name: 'South Bed', kind: 'In-ground', l: 10, w: 3, area: 30 });
  await page.reload();
  await page.locator('.nav button[data-tab="garden"]').click();
  await page.getByRole('button', { name: 'Plan a bed' }).click();
  await page.getByRole('button', { name: 'Open' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('Plot · North Bed');
  await page.locator('#gvp-bedswitch').selectOption('1');
  await expect(page.getByRole('dialog')).toContainText('Plot · South Bed');
  await expect(page.locator('#gvp-svg')).toBeVisible();
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx playwright test tests/e2e/virtual-garden.spec.js -g "bed switcher"`
Expected: FAIL — `#gvp-bedswitch` not found.

- [ ] **Step 3: Implement**

In `openPlot(bed)` (~line 730), after the `<h3>Plot · …` heading line, add the switcher when there is more than one bed:

```js
var allBeds = beds();
if (allBeds.length > 1) {
  h += '<label class="gvp-bedswitch"><span>Bed</span><select id="gvp-bedswitch" aria-label="Switch bed">' +
    allBeds.map(function (b, i) {
      return '<option value="' + i + '"' + (b.id === bed.id || (!bed.id && b.name === bed.name) ? ' selected' : '') + '>' + esc(b.name) + '</option>';
    }).join('') + '</select></label>';
}
```

After the existing variety-select wiring (~line 756), add:

```js
var bedSel = document.getElementById('gvp-bedswitch');
if (bedSel) bedSel.onchange = function () { gv7BedSwitch(+this.value); };
```

Export beside `window.gv7Bed` (~line 942):

```js
window.gv7BedSwitch = function (i) { var bs = beds(); if (bs[i]) openPlot(bs[i]); };
```

CSS addition:

```js
'.gvp-bedswitch{display:flex;align-items:center;gap:9px;margin:8px 0}' +
'.gvp-bedswitch select{flex:1 1 auto;min-height:42px;padding:9px 12px;background:var(--panel-sunk);color:var(--text);border:1px solid var(--line2);border-radius:12px}' +
```

- [ ] **Step 4: Run green + static checks**

Run: `npx playwright test tests/e2e/virtual-garden.spec.js && node --check garden-plot.js && node tests/smoke-checks.js`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add garden-plot.js tests/e2e/virtual-garden.spec.js
git commit -m "feat(planner): bed switcher inside plot sheet"
```

---

### Task 7: Release gates — SW bump, manual checklist, full suite

**Files:**
- Modify: `sw.js` (line 1 cache version), `README.md` (manual visual-garden checks)
- Test: full suite

**Interfaces:**
- Consumes: everything from Tasks 2–6.
- Produces: release-ready branch state; no new interfaces.

- [ ] **Step 1: Bump the service-worker cache**

`sw.js` line 1: `garden-ai-v63` → `garden-ai-v64` (per the re-baseline note above). Do **not** edit `tests/smoke-checks.js` — its cache assertion is dynamic (`>= 58`). `garden-plot.js` is already in the SW `SHELL` precache list — no entry added, since the MVP creates no new files.

- [ ] **Step 2: Add manual checks to `README.md`**

Append to the existing manual visual-garden checks (~line 197), matching their voice:

```markdown
Manual checks (whole garden / season): Garden → View whole garden → confirm both beds appear to scale with correct planned/growing counts; tap a bed and confirm its plot opens. In the plot sheet, drag the Season slider to a February date and confirm this year's tomato/pepper marks show as "start indoors" with the summary line naming the count; drag to July and confirm harvest rings appear; reload and confirm placements are unchanged. Confirm the Start indoors panel groups tomato and pepper in separate weeks ahead of the Apr 5 last frost, and that viewing it created no new plants or tasks. Switch beds with the Bed selector and confirm the sheet re-renders for the new bed.
```

- [ ] **Step 3: Run every gate**

```bash
node --check garden-plot.js
node tests/smoke-checks.js
npx playwright test
```

Expected: static checks pass; full Playwright suite passes (all pre-existing specs in `tests/e2e/` plus `virtual-garden.spec.js`).

- [ ] **Step 4: iPhone-viewport manual pass (recorded, not automated)**

Serve locally (`node tests/serve.js`), open at a phone viewport (or device): confirm sheet scrolling with sticky plant bar, slider drag with thumb, ≥40 px targets on tiles/switcher/buttons, safe-area insets, and offline reload after the v64 SW update. Record results in the PR description; do not claim device QA that was not performed.

- [ ] **Step 5: Commit and push for review**

```bash
git add sw.js README.md
git commit -m "chore(planner): bump SW cache to v64 and document manual checks"
git push -u origin feature/virtual-garden-planner
```

Open the PR to `main` only after Steps 3–4 are recorded green, per the repo workflow in `VIRTUAL_GARDEN_2.0_PLAN.md`.

---

## Spec coverage check

- F1 overview → Task 3 (+ Task 6 shares `gv7Bed`). F2 timeline/stages → Tasks 2, 4. F3 indoor panel → Tasks 2, 5. F4 bed switcher → Task 6.
- Data/compatibility (no new keys/fields, backup intact) → Global Constraints + Task 7 gates; backup-format code is untouched, and the seeded-persistence baseline (Task 1) plus full suite (Task 7) guard it.
- Accessibility/mobile → Global Constraints + Task 7 Step 4.
- Phase 2/3 → explicitly separate plans (see Architecture); not gaps in this plan.
