# Watering Accuracy Bundle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Feed the watering engine real soil types and container/mulch exposure — soil-store bed matching in `wateringPredict`, plus Container/Mulch fields in the plant form — PR into main.

**Architecture:** `soilTypeFor(p)` + cached soil-store read in `index.html`; effective-container resolution producing a shallow-cloned plant for `predict`; two selects (`#pcn`, `#pmu`) in `plantModal`/`plantSave`. Engine RELEASE untouched. SW → `garden-ai-v64` in final task.

**Tech Stack:** Vanilla JS, existing `GardenWatering.predict` stateLike (`soilType` already supported), Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-07-watering-accuracy-design.md`

## Global Constraints

- Engine (`garden-watering.js`) untouched. Fallback gate (no valid tap && no valid water → null) unchanged.
- Bed match order: `plotBedId` → `plotBed` name → single-bed fallback → loam. Soil text mapping: clay&&!sand→clay; sand&&!loam→sand; else loam.
- `p.container`: `undefined`=inherit bed kind, `true`/`false` explicit. `p.mulch`: `true` only meaningful; absent/false neutral.
- Form ids `#pcn`/`#pmu` (never `#pm` — moisture). Save: container `''`→delete field, `ground`→false, `container`→true; mulch `yes`→true else delete.
- SW bump `v63 → v64` in Task 3 only.

---

### Task 1: Soil-type + container-inherit wiring in `wateringPredict`

**Files:**
- Modify: `index.html` — `soilTypeFor(p)` (cached parse of `garden-ai-soil-v1`), bed-match helper, effective-container clone in `wateringPredict`, pass `soilType`
- Test: `tests/e2e/watering-accuracy.spec.js` (new: soil + inherit cases)

**Interfaces:**
- Produces: `soilTypeFor(p)` → `'sand'|'clay'|'loam'`; internal `soilBedsCached()` keyed by raw localStorage string.
- `wateringPredict(p)`: after existing gate, `const bed = matchBed(p); const eff = {...p, container: p.container !== undefined ? p.container : !!(bed && bed.kind === 'Container')}; predict({..., soilType: soilTypeFor(p, bed)}, eff, Date.now())` (exact helper signatures implementer's choice, behavior per spec §3–4).

- [ ] **Step 1:** Failing e2e first: seed two soil beds (Clay / Sandy), one plant each (same watering history 2d ago, no taps, in respective beds via plotBedId) → predicted moisture (Why? detail surface — find it in renderWater/plantProfile; if moisturePct not in DOM, evaluate `wateringPredict` result via page.evaluate on the known plant object) clay > sand. Container-inherit: plant in Container-kind bed (no container field) predicts drier than identical In-ground-bed plant.
- [ ] **Step 2:** Implement per Interfaces.
- [ ] **Step 3:** Green: new spec + today-reliability/watering-related specs + smoke + unit (`node --test tests/unit/watering.test.js`).
- [ ] **Step 4:** Commit — `feat: feed soil type and bed container kind into watering predictions`

### Task 2: Container/Mulch plant form fields

**Files:**
- Modify: `index.html` — `plantModal` selects `#pcn`/`#pmu`, `plantSave` assignments
- Test: extend `tests/e2e/watering-accuracy.spec.js`

**Interfaces:**
- Consumes: Task 1 effective-container resolution (explicit plant values win).
- Form: *Growing in* select options `''` Bed default / `ground` In ground / `container` Container, selected by `p.container` (true→container, false→ground, undefined→''). *Mulch* select `''` No / `yes` Yes, selected iff `p.mulch===true` (existing truthy non-true values normalize to No on save — note in report).
- Save: container `''`→`delete p.container`; `ground`→`p.container=false`; `container`→`true`. Mulch: `yes`→`p.mulch=true` else `delete p.mulch`.

- [ ] **Step 1:** Failing e2e: open edit modal for a plant → set Growing in=Container, Mulch=Yes → Save → stored plant `container:true, mulch:true` → reopen modal → selects show choices → prediction for that plant wetter than container-only twin (mulch effect) and explicit *In ground* overrides Container bed (predicts like in-ground bed twin).
- [ ] **Step 2:** Implement form + save per Interfaces (place selects in existing grid layout, labels exactly `Growing in` / `Mulch`).
- [ ] **Step 3:** Green: new spec + garden/workflow specs + smoke + unit.
- [ ] **Step 4:** Commit — `feat: container and mulch fields on the plant form`

### Task 3: SW v64 + full verification + PR

**Files:**
- Modify: `sw.js` (`garden-ai-v63` → `garden-ai-v64`)

- [ ] **Step 1:** Bump; grep tracked JS for `garden-ai-v63` remnants (none expected).
- [ ] **Step 2:** Full suites: unit, smoke, Playwright full (temp-copy Edge, hash-verified). Port-caused failures → STOP/BLOCKED.
- [ ] **Step 3:** Green → commit `chore: bump SW cache to v64 for watering accuracy bundle`, push, `gh pr create --base main`: body = problem (engine factors never fed), changes (soil mapping table, inherit rules, form fields), fallbacks unchanged, test evidence counts, local-vs-CI caveat. Do NOT merge.
- [ ] **Step 4:** Append evidence + PR URL to sdd report; return status/PR URL only.

## Self-Review

**Spec coverage:** §3 soilTypeFor/mapping/matching → T1; §4 effective container → T1 (inherit) + T2 (explicit); §5 form fields/save → T2; §6 SW/tests → T2/T3. §7 out-of-scope respected (engine untouched).

**Consistency:** single `soilTypeFor` used by predict only; bed-match logic mirrors plot `placed()` id-then-name convention. Clone-for-predict keeps stored plant unmutated by resolution.

**Risks:** Why? moisture surface may not expose moisturePct in DOM (T1 Step 1 picks evaluate-based assertion if so — still behavioral via real predict path); soil-cache invalidation keyed by raw string handles bed edits within session.
