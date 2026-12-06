# Companion Matching + Auto-Arrange Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make keep-apart companion warnings actually fire (kind-normalized matching incl. custom plants), show neighbour info in the plot drawer, and upgrade "Plant what I want" to a count-based best-setup auto-arrange — renderer/planner only, PR into main.

**Architecture:** All changes in `garden-plot.js`: helpers in `pairIssue` (kind normalization), drawer line in `selectCell`, and `arrangePlan` replacing cell-block `wantPlan` inside the existing want panel/ghost-preview flow. SW bump to `garden-ai-v60`.

**Tech Stack:** Vanilla JS SVG/DOM, seed-kit `GV6` API (`flat`, `comp`), Playwright e2e, Node builtin unit tests.

**Spec:** `docs/superpowers/specs/2026-12-05-companion-autoarrange-design.md`

## Global Constraints

- No new companion pairs/data: seed-kit `COMP` table is the authority; matching is normalized to kinds.
- No changes to spacing numbers, `conflicts()` precedence (space before keep), `<36″` radius, warning text format, data shapes, or handlers (except want-panel count semantics in Task 3).
- Existing placed plants are never moved by auto-arrange; unplaceable plants are reported missing, never force-placed.
- Deterministic placement (no randomness/Date.now in scoring).
- Every visual/planner change ships with `sw.js` bump to `garden-ai-v60` (Task 4).
- Keep DOM ids/classes (`#gvp-want-*`, `#gvp-svg`, `.gvp-mark`, stats tiles) stable for existing specs.

---

### Task 1: Kind-normalized companion matching in `pairIssue`

**Files:**
- Modify: `garden-plot.js` — helpers near `pairIssue` (~line 174), `pairIssue` comp branch
- Test: new `tests/e2e/companion-autoarrange.spec.js` (companion cases; auto-arrange case added in Task 4)

**Interfaces:**
- Produces (internal): `kindOfPlant(p)`, `labelKind(label)`, `avoidKinds(entry)`, `compByKind(kind)`.
- `kindOfPlant(p)`: `cropKind(varietyOf(p))` if kit variety resolves and kind non-empty, else `cropKind({n:p.name})`.
- `labelKind(label)`: longest `KIND_HINTS` substring match on lowercased label → its kind, else `''` (reuse `cropKind({c:label})` — it already does longest-hint on `c||n`).
- `compByKind(kind)`: first `kit().flat` variety with `cropKind(v)===kind` → `kit().comp(v)`, else null.
- `pairIssue`: replace label comparison with `avoidKinds(ca).indexOf(kb)>=0 || avoidKinds(cb).indexOf(ka)>=0` where `ka/kb=kindOfPlant`, `ca/cb=compByKind`. Return shape/text/`dist<36` unchanged.

- [ ] **Step 1:** Write failing e2e regressions in `tests/e2e/companion-autoarrange.spec.js` (seed via localStorage like `plot-alignment.spec.js`: soil bed 4×8 `l:8,w:4`, garden plants with `plotBed`/`plotBedId`):
  - Tomato (`plotKey` a kit tomato variety, cell [0,0], slot 0) + Kale (kit kale variety, cell [2,0], slot 9 → dist 33) → conflicts tile ≠ 0 and report/DOM contains `Keep apart`. (Today: `'Cabbage family'` ≠ `'Kale'` → no flag.)
  - Custom plant `{name:'Tomatoes', emoji:'🍅', plotCell:[0,0], plotSlot:0}` (no plotKey) + kit cabbage (cell [2,0], slot 9) → flags keep-apart.
  - Control: tomato + basil 33″ apart → no keep-apart conflict (basil is good beside tomato).
- [ ] **Step 2:** Run new spec in temp-copy Edge setup — first two FAIL, control passes.
- [ ] **Step 3:** Implement helpers + branch rewrite exactly per Interfaces. No other `pairIssue` changes.
- [ ] **Step 4:** Re-run new spec (all pass) + `tests/e2e/plot-sheet.spec.js` + `node tests/smoke-checks.js` + `node --test tests/unit/watering.test.js`.
- [ ] **Step 5:** Commit — `fix: kind-normalized companion matching in plot checker`

### Task 2: Drawer neighbour line

**Files:**
- Modify: `garden-plot.js` — `selectCell` planted-cell panel

**Interfaces:**
- Consumes: Task 1 `kindOfPlant`/`compByKind`.
- Produces: in the tapped-plant panel, per plant: `<p class="small">Good beside: <good[0..2]>. Keep apart: <avoid[0..2]>.</p>` when `compByKind(kindOfPlant(p))` non-null; omitted otherwise. `esc()` all strings.

- [ ] **Step 1:** Locate where `selectCell` builds per-plant info HTML; append the line after the spacing/info line for each plant shown.
- [ ] **Step 2:** Extend `companion-autoarrange.spec.js`: tap the tomato cell (use plot-sheet spec's cell-point helper pattern) → panel contains `Good beside:` and `Basil`.
- [ ] **Step 3:** Run new spec + plot-sheet spec + smoke. Commit — `feat: show good/keep-apart neighbours in plot drawer`

### Task 3: Count-based best-setup auto-arrange

**Files:**
- Modify: `garden-plot.js` — `wantPlan` → `arrangePlan`, `wantRowHtml`, `syncWant`, `wantPanel` copy, `gv7AddWant` default counts, `gv7WantStep` (±1 plant), `gv7WantGrid` (area only), remove `rebalance`/`fitAllocs` calls (delete functions if unreferenced after grep)
- Modify: `tests/e2e/plot-sheet.spec.js` — plan-drawer expectations from cells to plant counts (only where asserted)

**Interfaces:**
- Want item shape: `{k: varietyKey, n: plants}` (replaces `cells`). Default `n` on add: `sp>=24 ? 4 : sp>=12 ? 6 : 12`, min 1.
- `arrangePlan(bed, area)` → `{R, C, take:[{p,v}], crops:[{v,total,placed,missing}|null], total}` where `take[].p` is the candidate record (same shape as today: `{name,plotKey,emoji,plotCell,plotSlot,plotSpacing}`).
- Algorithm (spec §5): obstacles=`placed(bed)`; instances sorted by `sp` desc, then height desc (`hw>=3 ? hw*12 : hw`), then want-add order; per instance scan cells row-major within area × `gridSlots(v)`, hard-reject via existing `pairIssue` vs obstacles+placed, score = `+50`/good-kind within 24″ centre distance (kinds via Task 1 helpers; good labels normalized with `labelKind`), `+2`/same kind within 24″, tall (`h>=36`) `+(R-1-r)*min(10,h/6)`, low (`h<=12`) `+r*2`, border `+5` for squash/cucumber/melon/wintersquash kinds; ties → first scanned. Centre distance via existing `posOf` on candidates/placed.
- `syncWant`: ghost = `arrangePlan.take` plants; `ghostTint` from take cells (unique per crop color); line text: `"<placed> of <total> plants fit · <missing> couldn't fit"` variants; button label `Auto-fill <placed> plants`.
- `wantRowHtml`: `<b>placed/total plants</b>` + `missing N` when >0 (no span text).

- [ ] **Step 1:** Rewrite planning per Interfaces; update add/step/grid handlers and panel copy; delete dead cell-allocation code paths found by grep (`rebalance`, `fitAllocs`, `spanText` if unreferenced).
- [ ] **Step 2:** Update/add e2e in `companion-autoarrange.spec.js`: empty 4×8 bed → add Tomato ×2 + Cabbage ×2 via panel UI → Auto-fill → stored plants: 2 tomatoes, 2 cabbage, zero `conflicts()` (tile 0), every tomato row < every cabbage row. Overflow case: request more tomatoes than fit (e.g. ×40 in 4×8) → missing reported in panel text, placed set conflict-free.
- [ ] **Step 3:** Run new spec + plot-sheet spec (fix its cell-count assertions to new semantics) + smoke + unit.
- [ ] **Step 4:** Commit — `feat: count-based best-setup auto-arrange for the plot`

### Task 4: SW bump + full verification + PR

**Files:**
- Modify: `sw.js` (`garden-ai-v59` → `garden-ai-v60`)

- [ ] **Step 1:** Bump cache. (Smoke/e2e derive the name from sw.js — verify no hardcoded v59 remains: `grep -rn "garden-ai-v59" --include="*.js" .` excluding node_modules.)
- [ ] **Step 2:** Full suites: unit, smoke, Playwright full run (temp-copy Edge; hash-verify). Port-caused failures → STOP/BLOCKED with evidence (fix rounds with original implementers).
- [ ] **Step 3:** Green → commit `chore: bump SW cache to v60 for companion/auto-arrange`, push branch, `gh pr create --base main`: body = problem (labels never matched; cells-not-counts blocks), changes (kind matching, drawer line, arrangePlan), not-ported note (soil/container deferred), intentional spec-expectation changes, test evidence counts, local-Edge vs CI caveat.
- [ ] **Step 4:** Report PR URL + evidence; append to sdd report.

## Self-Review

**Spec coverage:** §3 matching → T1; §4 drawer → T2; §5 arrange (inputs/order/scoring/overflow/preview) → T3; §6 SW → T4; §7 tests → T1/T2/T3 specs + T4 full run. Out-of-scope §8 respected (no soil/container/data changes).

**Consistency:** `pairIssue` remains single conflict authority for warnings + placement (T1 helpers reused in T3 scoring). DOM ids preserved; want-item shape change is internal to garden-plot.js (`want` array is module-local state, not persisted — verify: `want` is `var want=[]` in-memory, panel rebuilt per open).

**Risks:** plot-sheet spec assertions on old cell semantics (T3 Step 3 owns updating them, called out in PR); substring kind over-match (bounded by longest-hint + closed label set); kale/tomato fixture distances (slot math verified in T1 Step 2 red run — if dist accidentally <30 space-conflict fires first, adjust slot to land in [30,36) and note it).
