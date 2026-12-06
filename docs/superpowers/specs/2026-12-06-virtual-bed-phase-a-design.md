# Virtual Bed Phase A — North Edge, Shade, Spacing & Harvest Overlays

**Date:** 2026-12-06 · **Status:** Approved plan (owner answers 2026-12-06), pending spec review
**Base:** live `main` @ `4f5921a` (after PR #16)

## 1. Owner decisions

- Virtual bed's primary job: **plan future beds** (planned vs growing stays central).
- Biggest pain: **advice misses things** — intelligence gaps first, interactions second (Phase B later).
- Orientation: owner's bed top = north/back confirmed; other beds may differ → per-bed setting, default top.
- Overlays wanted: **spacing rings, harvest timing, sun/shade**. (Water/moisture overlay not selected.)
- Interactions queued for Phase B (undo, drag, pinch zoom) — out of scope here.

## 2. Per-bed north edge

- Soil bed records gain `north`: `'top'|'bottom'|'left'|'right'`, default `'top'` (existing beds without the field behave as today).
- Bed form (`garden-soil.js` `gsBedForm`/`gsSaveBed`) gains a *North edge* select; saved on the bed record (additive field, rides existing soil store/backup).
- Consumers:
  - `arrangePlan` tall/low scoring: northness = distance from the north edge (`top → (R-1-r)`, `bottom → r`, `left → (C-1-c)`, `right → c`); low crops get the inverse preference. Border bonus unchanged.
  - Shade math (below) converts absolute sun azimuth into plot coordinates via the bed's north/east basis: northVec per edge (`top (0,-1), bottom (0,1), left (-1,0), right (1,0)`), eastVec = `(-northVec.y, northVec.x)`.

## 3. Overlay framework

- Module state `gvpOverlay`: `'off'|'spacing'|'shade'|'harvest'` (in-memory only, default `'off'`), `gvpShadeDate` (default today, `YYYY-MM-DD`).
- Segmented control above the canvas in the plot sheet: four buttons (`Off`, `Spacing`, `Shade`, `Harvest`) with `aria-pressed`, min-height 40px, existing token styling. When mode is `shade`, a date input appears beside it (`onchange` re-renders).
- `svg(bed)` reads the module state; switching mode re-renders canvas only (existing `refresh(bed)` path). Legend line under the canvas updates per mode (small text, existing `.small` style).
- Existing rendering (discs, glyphs, planned style, conflicts, alignment from PR #14/#15) is unchanged in `off` mode — pixel-identical except the new control row.

## 4. Spacing rings overlay

For each non-dense (`!many`) placed plant: dashed circle at its display position, radius `spOf(p)/2` inches, stroke cream `rgba(240,234,216,.75)`, width `.35`, fill none, drawn under the plant disc. Dense cells (>3) omitted (dots). Legend: “Dashed circle = spacing the plant needs”.

## 5. Shade model + overlay + warnings

**Model (documented approximation):** for a given date and the garden latitude (`S.settings.lat`, default 34.83):
- Solar declination δ = −23.44°·cos(360/365·(N+10)), N = day of year.
- Evaluate at 10:00 and 15:00 solar time (hour angle H = ∓30°): altitude from sinAlt = sinφ·sinδ + cosφ·cosδ·cosH; sun azimuth from the standard atan2 formulation. Shadow length L = h / tan(alt) (skip if alt ≤ 2°); shadow direction = azimuth + 180°, converted to plot coords via the bed basis (§2).
- Plant height h = `KIND_HEIGHTS`-style kind table (PR #15) × stage factor: seedling .25, transplant .4, vegetative/growing .65, flowering/fruitset 1, harvest .9, planned .6 (a plan still casts its future shade — that's the point of planning), unknown .8. Heights in inches.
- Shadow shape per plant: translated canopy disc (centre = pos + shadowVec, r = disc radius from the normal mark sizing, min 2) plus the quad hull between original and translated disc — approximated as polygon [p1+perp·r, p2+perp·r, p2−perp·r, p1−perp·r] + translated circle. Fill `rgba(10,16,28,.32)` at 10:00 and `.22` at 15:00 (overlaps darken), drawn under plant discs.

**Warnings:** in the conflicts report (`report(bed)`), after pair conflicts, a shade section: for each growing sun-loving plant (kinds {tomato, pepper, eggplant, cucumber, squash, melon, wintersquash, corn, okra}) where ≥50% of sample points (centre + 4 offsets at r/2) fall inside any 13:00-equivalent shade zone — implemented as the union of the two evaluated shadows — emit `Shade: <name> is mostly shaded <date> — tall neighbours may be crowding its sun.` Stats tile count stays pair-conflicts only (documented).

**Placer integration:** in `arrangePlan` scoring, sun-loving candidates whose centre falls in an obstacle's midday (13:00) shadow zone get −25; shade-tolerant kinds {lettuce, spinach, arugula, chard, cilantro, bokchoy} keep their existing tall-neighbour bonus (now consistent with the model). Obstacles only (not sequentially placed takes) to bound cost — documented.

## 6. Harvest timing overlay

Bucket per plant:
- `planned` if stage planned (existing planned styling wins; overlay ring still drawn in planned color? — No: planned plants get no harvest ring, legend explains)
- Else target date = valid `p.harvestDate`, else `p.plantedDate` + variety `dtm` midpoint days (defensive: array → mean of bounds, scalar → itself, missing → null bucket `unknown`)
- `ready` daysLeft ≤ 0 · `soon` 1–7 · `growing` >7 · `unknown` no target
Overlay draws an outer ring at `rad + 0.9`: ready `#ffb020` width .8 solid, soon `#8fd694` width .5 dashed, growing `rgba(240,234,216,.35)` width .35, unknown none. Legend per mode.

## 7. SW + testing

Cache bump `garden-ai-v61 → v62`.

Playwright (new cases in `tests/e2e/virtual-bed.spec.js`, temp-copy Edge locally, CI Chromium authoritative):
- North edge: bed form saves `north:'left'`; arrange with tomato+cabbage on that bed → tomato column index < cabbage column index (west = north).
- Spacing overlay: toggle Spacing → a seeded tomato (sp 30) has ring r≈15 at its display centre.
- Shade: seeded tall tomato north of lettuce, shade mode + summer date → lettuce disc area covered by a `.gvp-shade` polygon/circle element; report contains `Shade:` warning for a sun-lover seeded in tall shadow; winter date shade length > summer (assert via shadow element geometry bounds or warning presence difference — property-based).
- Harvest: seeded plant with `plantedDate` 90 days ago + tomato variety dtm → ready ring class present; planned plant → no harvest ring.
- Overlay off = today's rendering (existing plot/alignment/companion specs green unchanged).

## 8. Out of scope

Phase B interactions (undo/drag/zoom); per-hour shade animation; water overlay; rotation history; bed form redesign beyond the one select.

## 9. Risks

- Sun-position math sign errors — mitigated by property tests (noon shadow points north for top-north bed; winter longer than summer; morning shadow points west-of-north).
- Shade warnings false positives from the approximate model — threshold ≥50% sampled points + sun-lover kind list bounds them; message wording is advisory ("may be").
- `gsSaveBed` rename logic (bed name changes cascade) — `north` is additive, no cascade needed.
