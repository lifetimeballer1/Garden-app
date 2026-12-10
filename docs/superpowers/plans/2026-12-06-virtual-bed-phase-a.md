# Virtual Bed Phase A Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Per-bed north edge driving placer + shade math, overlay modes (spacing/shade/harvest) on the plot, shade warnings in the report — renderer/planner only, PR into main.

**Architecture:** `garden-plot.js` (overlay state + svg branches + shade geometry + arrange scoring hooks), `garden-soil.js` (bed form `north` select). No data-shape changes beyond additive `bed.north`. SW → `garden-ai-v62`.

**Tech Stack:** Vanilla JS/SVG, seed-kit variety data (`sp`, `dtm`, `hw` unused for height — reuse PR #15 `KIND_HEIGHTS`), Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-06-virtual-bed-phase-a-design.md`

## Global Constraints

- `off` overlay mode renders pixel-identical to today (existing specs untouched-green).
- Shade geometry is documented approximation: declination δ=−23.44°·cos(360/365·(N+10)); evaluated 10:00 & 15:00 solar; NO aggregation changes to stats tile (pair conflicts only).
- Deterministic: shade/warning math pure functions of (bed, plants, date, lat).
- DOM ids/classes preserved; new classes only `.gvp-ring-spacing`, `.gvp-shade`, `.gvp-hready/.gvp-hsoon/.gvp-hgrow`, overlay buttons `#gvp-overlay-*`.
- SW bump `v61 → v62` in final task commit.

---

### Task 1: North edge (bed form + placer) + overlay framework + spacing rings

**Files:**
- Modify: `garden-soil.js` (`gsBedForm`/`gsSaveBed` — add north select, persist `b.north`), `garden-plot.js` (`northOf(bed)`, arrange scoring northness, overlay state/control, spacing branch in `svg()`)
- Test: `tests/e2e/virtual-bed.spec.js` (new file: north-edge + spacing cases)

**Interfaces:**
- Produces: `northOf(bed)` → `{edge:'top'|'bottom'|'left'|'right', vec:{x,y}, east:{x,y}}` (missing/invalid → top). `vec` = north direction in plot coords; `east = (-vec.y, vec.x)`.
- Arrange tall term generalized: `northDist(r,c,area,edge)` = top:`(R-1-r)`, bottom:`r`, left:`(C-1-c)`, right:`c`; tall bonus uses it, low-crop inverse uses `(maxDist - northDist)` equivalent — implement via helper, keep magnitudes identical for `top`.
- Overlay state: `var gvpOverlay='off'`, `window.gv7OverlayMode(m)` re-renders canvas; segmented buttons rendered in plot sheet header area with ids `gvp-overlay-off/spacing/shade/harvest`, `aria-pressed` synced. Shade/harvest branches are no-ops until Tasks 2–3 (buttons present).
- Spacing branch in `svg()`: when mode==='spacing' && !many: `<circle class="gvp-ring-spacing" cx cy r=spOf(p)/2 dashed cream>` under disc. Legend text element under canvas via existing small-line area updated by mode (implement `gv7OverlayLegend()` returning string per mode; spacing string verbatim: `Dashed circle = spacing the plant needs.`).

- [ ] **Step 1:** Failing e2e first: (a) bed form: set north=left on a bed, save, reload bed → arrange tomatoes north-west: seed via panel UI on a left-north bed (tomato ×2 + cabbage ×2 arrange) → every tomato column < every cabbage column. (b) Spacing: seed 1 tomato → toggle Spacing → ring element exists with r≈15 at display centre.
- [ ] **Step 2:** Implement north field end-to-end (form select options Top/Left/Right/Bottom with labels `North edge`), `northOf`, scoring generalization, overlay state/control + spacing branch + legends for all modes (shade/harvest legend strings land in their tasks; placeholder empty until then is NOT acceptable — put final legend strings for spacing now, others added by their tasks).
- [ ] **Step 3:** Green: new spec + plot-sheet + plot-alignment + companion specs, smoke, unit.
- [ ] **Step 4:** Commit — `feat: per-bed north edge and spacing-rings overlay`

### Task 2: Shade model, overlay, warnings, placer shade term

**Files:**
- Modify: `garden-plot.js` — shade pure helpers, Shade branch in `svg()`, date input in overlay row, `report()` shade section, `arrangePlan` obstacle-shadow penalty
- Test: extend `tests/e2e/virtual-bed.spec.js`

**Interfaces:**
- Produces: `sunVectors(dateStr, lat)` → per-eval `{vec:{x,y}(shadow dir, unit, absolute compass converted later), lenFactor}`×2 (10:00, 15:00) — implement as `shadeZones(bed, plants, dateStr)` returning `[{points:[{x,y}...], cx, cy, r, op}]` in plot inches (polygon hull + translated disc centre/radius), using spec §5 math + `northOf` basis. Stage height factors per spec.
- `svg()` shade branch: polygons `class="gvp-shade"` fill-opacity per zone (.32/.22), under discs. Date input `#gvp-shade-date` shown only in shade mode; `onchange` → `gvpShadeDate` var + re-render.
- `report(bed)`: append shade warnings (spec §5 sampling ≥50%, sun-lover kinds, 13:00-equivalent = union of the two zones) with text prefix `Shade: `. Stats tile unchanged.
- `arrangePlan` scoring: candidate centre inside any **obstacle** noon-equivalent zone (union of two evals for obstacle plants) and cand kind sun-lover → −25. Precompute obstacle zones once per plan.

- [ ] **Step 1:** Failing e2e: (a) summer date, tall tomato north row + lettuce south of it in shade mode → `.gvp-shade` elements exist and at least one lettuce sample point covered (assert via DOM: shade polygon points contain lettuce centre — evaluate in page with the app's own geometry helpers exposed? No: assert shade elements exist + report contains warning for a seeded sun-lover in shadow). (b) Warning case: pepper seeded directly south of tall tomato (within shadow length) → report text contains `Shade:` and pepper name. (c) Winter date shade elements' bounding extent north-south > summer's for same plant (property via getBBox of shade group).
- [ ] **Step 2:** Implement per Interfaces. Document approximation in code comment near shade math.
- [ ] **Step 3:** Green: new spec + all plot/companion/alignment specs + smoke + unit.
- [ ] **Step 4:** Commit — `feat: sun/shade model, shade overlay and warnings`

### Task 3: Harvest timing overlay

**Files:**
- Modify: `garden-plot.js` — bucket helper, harvest branch in `svg()`, legend string
- Test: extend `tests/e2e/virtual-bed.spec.js`

**Interfaces:**
- Produces: `harvestBucket(p, today)` → `'ready'|'soon'|'growing'|'unknown'|'planned'` per spec §6 (planned precedence; `harvestDate` valid `YYYY-MM-DD` else `plantedDate`+dtm-mid; dtm defensive read).
- `svg()` harvest branch: outer ring at `rad+0.9` with classes `.gvp-hready/.gvp-hsoon/.gvp-hgrow` (unknown/planned: none). Legend: `Gold ring = ready · green dash = within a week · faint = growing`.

- [ ] **Step 1:** Failing e2e: tomato planted 90d ago (dtm mid ~84) → ready ring class present in harvest mode; planned tomato → no ring; plant with no dates → no ring.
- [ ] **Step 2:** Implement per Interfaces.
- [ ] **Step 3:** Green: new spec + plot specs + smoke + unit.
- [ ] **Step 4:** Commit — `feat: harvest-timing overlay on the plot`

### Task 4: SW v62 + full verification + PR

**Files:**
- Modify: `sw.js` (cache → `garden-ai-v62`)

- [ ] **Step 1:** Bump; grep tracked JS for `garden-ai-v61` remnants (none expected).
- [ ] **Step 2:** Full suites: unit, smoke, Playwright full (temp-copy Edge, hash-verified). Off-mode regression: plot/companion/alignment specs green. Port-caused failures → STOP/BLOCKED.
- [ ] **Step 3:** Green → commit `chore: bump SW cache to v62 for virtual bed phase A`, push, `gh pr create --base main`: body = owner decisions, overlay/north/shade changes, approximation disclaimer for shade math, test evidence counts, not-ported list (Phase B interactions), local-vs-CI caveat. Do NOT merge.
- [ ] **Step 4:** Append evidence + PR URL to sdd report; return status/PR URL only.

## Self-Review

**Spec coverage:** §2 north → T1; §3 framework → T1 (control+state+legend plumbing); §4 spacing → T1; §5 shade model/warnings/placer term → T2; §6 harvest → T3; §7 SW → T4; tests per task + T4 full run.

**Consistency:** `northOf` single source for placer, shade basis, legend. Overlay branches additive in `svg()`; `off` path untouched. `KIND_HEIGHTS` reused from PR #15 (no duplicate table).

**Risks:** azimuth sign errors (mitigated by property tests: noon shadow toward north edge; winter longer); `gsSaveBed` field plumbing (read form code first — fields are positional `b` object built in gsSaveBed; add `north` there + form select); visual specs may pixel-delta from new control row (off-mode canvas identical; header row addition is intentional — update expectations only if spec asserts exact header geometry, call out in PR).
