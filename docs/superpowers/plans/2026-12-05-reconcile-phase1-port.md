# Reconcile Phase 1 onto live main — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port Phase 1's two genuinely missing intelligence pieces — the morning Dry/Good/Wet soil-tap ritual and watering engine v2 — onto live `origin/main` (a42265c), keeping its architecture, day/night design, storage (`garden-ai-v6` + soil/enhancements stores), plot-sheet bed planner, backup/partial-restore contracts, and Playwright suite. Land via PR.

**Architecture:** New pure classic-script module `garden-watering.js` (engine v2 adapted to live plant shape). `soilChecks` joins main state `S` (defaults + sanitize). Today gains a soil-check block; `tasks()` and `wateringStatus()` consult the engine when it can predict, falling back to the existing `plantScore` path untouched. SW cache bumped to `garden-ai-v57` with the new file precached.

**Tech Stack:** Vanilla JS/CSS, existing Open-Meteo weather shape (`S.weather.daily.{et0,rain,prob,hi}`), Node builtin tests for the pure engine, existing Playwright suite for regression.

**Spec:** `docs/superpowers/specs/2026-12-05-garden-app-redesign-design.md` (branch `garden-redesign`) **as amended by owner decisions 2026-12-05:** intelligence-only port; live visual design kept; storage/schema/bed/backup systems of live main kept; Phase 2 solver not ported (live `garden-plot.js` already does spacing/neighbour conflicts).

## Global Constraints

- Keep live design tokens/day-night themes; new UI uses existing CSS vars/classes, ≥44px targets, no new palette.
- Storage stays `garden-ai-v6` (+ `garden-ai-soil-v1`, `garden-ai-enhancements-v1`); no schema-key migration. `soilChecks` is additive inside `S` (full backups include it automatically via `JSON.stringify(S)`).
- Never break `plantScore` fallback: plants with no tap/watering history keep today's exact status/task behavior.
- Engine constants (from Phase 1, frozen): tap map dry=25/good=55/wet=80; fresh <36h; `applyDay` loss `et0*60*stageNeed*soilFactor*exposure`, gain `rainIn*18`, clamp 0–100; soil `{sand:1.3, loam:1, clay:0.75}`; exposure container 1.6 / mulch 0.8 / shade 0.75; rain downgrade expected ≥0.5″ at ≥60% within 24h unless fresh-Dry at flowering/fruit-set; tap anchor decays per elapsed day.
- Live plant shape adaptations: anchor fallback is `p.moisture` (sanitize guarantees a number); stage multipliers keyed on normalized stage text (`Growing`≡vegetative); shade exposure from `p.sun==='Shade'`; container/mulch factors read `p.container`/`p.mulch` if present else 1 (live plants don't model them yet); soil factor defaults loam=1 (garden-soil beds not read in v1 of the port).
- Every precached-file change ships with an `sw.js` byte change (cache rename).
- Keep Playwright selectors/labels stable: statuses remain `Water due` / `Check soil` / moisture text; task tags `WATER`/`CHECK` unchanged.

---

### Task 1: `garden-watering.js` pure engine (live-shape adapted)

**Files:**
- Create: `garden-watering.js`
- Test: `tests/unit/watering.test.js` (Node builtin `node:test`, loads the module via `vm` like Phase 1's loader — copy the pattern, no deps)

**Interfaces:**
- Produces: `window.GardenWatering = { applyDay(moisture,{et0,stageNeed,soilFactor,exposure,rainIn}), stageAdj(stage), stageNeedOf(stage), predict(stateLike, plant, now) }`
- `stateLike`: `{ soilChecks:[{plantId,ts,level}], water:[{id,ts}], weather, forecastFresh:boolean }` — wiring passes `forecastFresh()`; when false, ET₀/rain forecast inputs are 0 (logged rain still not used in decay, per frozen Phase 1 semantics).
- `predict` → `{ moisturePct, action:'WATER'|'CHECK'|'SKIP', why:{tapLevel,tapAgeHrs,rain24In,rain24Prob,threshold,et0} }`; threshold = 45 + stageAdj (generic base — live plants carry no preset threshold; crop-specific thresholds are a later tuning item, noted in report).
- Anchors in order: freshest tap (mapped, decayed per full elapsed day) → last watering `80` decayed per day → `plant.moisture` → 50. `stageAdj`: seedling +5, transplant 0, growing/vegetative −5, flowering +5, fruitset +8, harvest 0, finished −25, unknown/planned 0 — but planned plants (`stage==='Planned'`) → predict returns SKIP with moisturePct=null (callers already exclude planned; belt-and-braces).

- [ ] **Step 1:** Write failing tests adapted from Phase 1 scenarios to live shapes: fresh Dry→WATER; fresh Wet→SKIP; fresh Dry + heavy rain veg/growing→CHECK; flowering exemption→WATER; stale Wet (4d, ET₀ .25)→decayed not 80; container factor via `p.container:true`; shade via `p.sun:'Shade'`; no-tap/no-water→`p.moisture` anchor (moisture 20→WATER band, 80→SKIP band for threshold 45); planned→SKIP/null; forecastFresh=false zeros forecast.
- [ ] **Step 2:** Run `node --test tests/unit/watering.test.js` — FAIL (file missing).
- [ ] **Step 3:** Implement module with Task 1 classic-script UMD wrapper (browser global + `module.exports`).
- [ ] **Step 4:** Run tests — PASS. Also `node --check garden-watering.js`.
- [ ] **Step 5:** Commit — `feat: watering engine v2 adapted to live plant shape`

### Task 2: Soil-tap storage + Today UI

**Files:**
- Modify: `index.html` — `defaults` object (add `soilChecks:[]`), `sanitizeState` array list (add `'soilChecks'`), new `soilTap(id, level)` global, `renderToday()` soil-check block, small CSS block using existing vars
- Test: existing Playwright today/workflow specs must stay green; add no new e2e unless smoke pattern suggests (unit coverage is Task 1)

**Interfaces:**
- Produces: `soilTap(plantId, level)` — pushes `{plantId, ts:Date.now(), level}`, prunes checks older than 30 days, `save()` + `render()`.
- Today block: `<section id="soil-check-block">` placed after the focus card, before crop strip. One row per `growingPlants()` crop: name, last-tap chip if <24h (`Dry · 2h ago` style, `aria-label` on buttons `Mark <name> soil dry/good/wet`), three buttons Dry/Good/Wet min-height 44px. Heading copy: "Soil check — tap what the root zone feels like". Section skipped entirely when no growing plants.

- [ ] **Step 1:** Add `soilChecks` to defaults + sanitize list; verify a pre-existing saved v6 state loads with `soilChecks:[]` (deepMerge handles it — confirm by reading load path).
- [ ] **Step 2:** Implement `soilTap` + Today block + CSS (existing tokens only).
- [ ] **Step 3:** Verify headless (Edge/CDP or Playwright): tap Dry on a crop → chip shows Dry, persists across reload, zero console errors; planned crops excluded.
- [ ] **Step 4:** Commit — `feat: morning soil-tap check on Today`

### Task 3: Wire engine into wateringStatus + tasks()

**Files:**
- Modify: `index.html` — add `<script src="./garden-watering.js"></script>` with the other module scripts (before inline main script executes calls), rework `wateringStatus(p)` and the per-plant branch of `tasks()` to consult `GardenWatering.predict` when available, `sw.js` (cache `garden-ai-v57`, precache `./garden-watering.js`)

**Interfaces:**
- Consumes: `GardenWatering.predict({soilChecks:S.soilChecks||[], water:S.water, weather:S.weather, forecastFresh:forecastFresh()}, p, Date.now())`
- `wateringStatus(p)`: planned → existing behavior; engine available → WATER→`['Water due','warn']`, CHECK→`['Check soil','warn']`, SKIP→`moistureText(p)`; engine unavailable/throws → current logic unchanged verbatim.
- `tasks()` per-plant branch: engine action WATER → existing WATER task shape (note includes `daysSinceWater` text when available, else generic check-soil wording), CHECK → existing CHECK task, SKIP → no task; engine unavailable → existing `plantScore` branch unchanged. The generic first task (`id:'soil'`) stays.
- `plantScore`/`mini()` display score untouched this port (fallback + Garden-tab display); if Playwright asserts on changed Today task text, keep wording from the existing templates.

- [ ] **Step 1:** Load module + wire both call sites behind `window.GardenWatering` guards with try/catch fallback to current code.
- [ ] **Step 2:** Bump SW cache to `garden-ai-v57`, add precache entry.
- [ ] **Step 3:** Verify: unit tests still pass; headless check — fresh Dry tap → Today shows WATER task for that crop and Water tab status `Water due`; remove taps (clear storage) → statuses identical to pre-port behavior.
- [ ] **Step 4:** Commit — `feat: consult watering engine v2 in status and Today tasks`

### Task 4: Full verification + PR

**Files:**
- Modify: `README.md` only if behavior documentation needs it (short paragraph: soil-tap check + engine, in the existing AI/soil sections' style — check first, skip if README already covers equivalents)

- [ ] **Step 1:** `node --test tests/unit/watering.test.js` green; `node tests/smoke-checks.js` (per CI invocation in `.github/workflows/garden-quality.yml` — follow that file) green.
- [ ] **Step 2:** Playwright: `npm ci` then `npx playwright test` (or `npm run test:e2e`); if browser download is unavailable in this environment, report exactly what ran and what didn't — do not claim green unrun suites. Fix only port-caused failures via fix rounds.
- [ ] **Step 3:** Push `reconcile-phase1`; open PR to `main` with `gh pr create` (fallback: print the compare URL + suggested title/body if `gh` is unavailable/unauthenticated). PR body: gap-analysis summary, what was NOT ported and why (schema/visual/bed/backup), test evidence, known limitations (generic threshold 45, soil factor loam-default, container/mulch fields not yet modeled on live plants).
- [ ] **Step 4:** Report PR URL + evidence to owner.

## Self-Review

**Spec coverage:** Owner decisions (intelligence-only, live design, PR) → Tasks 1–4 scope. §3.1 morning tap → Task 2 (+ engine §6 → Task 1, wiring Task 3). §3.3/§3.4/§3.5/§3.6 existing live features → untouched except status/tasks wiring (Task 3). §4 visual → kept live (constraint). §5 schema → kept live `garden-ai-v6` + additive `soilChecks` (constraint). §7 bed planner → already live in `garden-plot.js`, not ported. §8 backup/restore → kept live contracts; `soilChecks` rides full-state backup. §10 testing → unit (Task 1) + live smoke/Playwright (Task 4).

**Rulings carried from Phase 1 ledger:** tap decay per day; fresh<36h gates priority rules; rain `max(prob)`; container fixed 1.6 (here: read `p.container` if present); generic threshold 45 replaces preset thresholds (live-shape adaptation, recorded).

**Risks:** Playwright fixture expectations on status/task text (mitigated: labels/templates preserved, fallback path verbatim); partial-restore dropping `soilChecks` on old backups (acceptable: tap history re-creatable, documented); `sanitizeState` default moisture=50 making the `p.moisture` anchor always present (acceptable: matches old score's moisture term).
