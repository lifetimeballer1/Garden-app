# Companion Matching + Auto-Arrange — Design Spec

**Date:** 2026-12-05 · **Status:** Approved direction (design v2), pending spec review
**Base:** live `main` @ `bee8a05` (after PR #14)

## 1. Problem

The plot checker already warns "Keep apart" for bad neighbours and the seed kit carries good/avoid companion lists for all 27 crop kinds — but matching compares avoid-*labels* (`'Cabbage family'`, `'Beans'`, `'Squash'`) against variety crop names, so many entries silently never match. Custom (non-kit) plants get no warnings at all. Separately, "Plant what I want → Auto-fill" allocates *cells* in add-order blocks from the top-left with no optimization: the grower must think in cells, tall crops can land anywhere, good companions aren't clustered, and blocked placements are only discovered after the fact.

## 2. Decisions (locked with owner)

| Question | Decision |
|---|---|
| Scope now | Companion correctness + auto-arrange only. Soil-type wiring and container/mulch fields deferred. |
| Companion data authority | Existing seed-kit `COMP` table — no new pairs invented; fix matching only. |
| Auto-arrange input | Plant **counts** per crop (not cells). |
| Auto-arrange safety | Existing placed plants are fixed obstacles; anything that can't fit is reported, never force-placed into a conflict. Preview (ghost) before writing, existing pattern. |
| Layout quality | Deterministic scoring: largest-spacing crops first, tall crops toward north/top rows, good-companion adjacency bonus, hard reject on spacing/keep-apart conflicts. |

## 3. Companion matching fix (`garden-plot.js` `pairIssue`)

Current: `A.avoid.indexOf(vb.c) >= 0` — label vs variety crop-name string.

New:
- `kindOfPlant(p)`: `cropKind(varietyOf(p))` if a kit variety resolves, else `cropKind({n: p.name})` (name-hint fallback so custom plants like "Tomatoes" participate).
- `avoidKinds(entry)`: map each avoid label to a kind via the existing `KIND_HINTS` longest-substring match on the lowercased label (`'Cabbage family'` → brassica via `cabbage` hint; `'Beans'` → bean; `'Pumpkin'` → wintersquash). Labels with no hint match (fennel, potato, garlic, dill, sage…) map to `''` and never match — correct, they aren't plantable kit kinds.
- Flag when `avoidKinds(compA).includes(kindB) || avoidKinds(compB).includes(kindA)` and centre distance < 36″. Kind `'keep'`, text, precedence (spacing first), and threshold unchanged.
- `comp()` lookups accept a pseudo-variety: derive entry by kind (`COMP` accessed via a kit variety of that kind from `kit().flat`, or expose nothing new — plot code already has `kit().flat`).

## 4. Drawer neighbour info

In the planted-cell drawer (`selectCell`), add one line per selected plant's crop: `Good beside: <first 3 good>. Keep apart: <first 3 avoid>.` sourced from the same COMP entry (by kind, incl. custom-plant fallback). If no COMP entry exists for the kind, omit the line (no "data missing" noise in the drawer; the More panel already says that).

## 5. Auto-arrange ("Best setup") in the existing want panel

Replace cell-allocation planning (`wantPlan` block cursor) with count-based placement; keep the panel, ghost preview, and write-on-Auto-fill flow (`gv7FillWant` writes `plan.take` records via existing `recordFor`).

**Inputs:** per-crop **plant count** (stepper ±1 plant; default when a crop is added: variety's sensible count for the bed area — use 4 for spacing ≥24″, 6 for 12–23″, 12 for <12″, clamped ≥1). Rows/cols area inputs retained: placement is restricted to that top-left rectangle (default whole bed).

**Algorithm (`arrangePlan(bed, area)`), deterministic:**
1. Obstacles = `placed(bed)` (fixed, never moved).
2. Desired instances: for each want crop (in add order for tie-breaks), `count` instances of its variety.
3. Sort instances by spacing (`sp`) descending, then variety height (`hw`, inches if ≤30 else ×12 — kit `hw` values are feet for tall crops; treat `hw>=3` as feet→inches for ordering only) descending, then add-order.
4. For each instance, scan candidate cells in the area in score order and slots via existing `gridSlots(v)`:
   - Hard reject: `pairIssue(candidate, obstacleOrPlaced)` non-null for any plant (spacing + normalized keep-apart).
   - Score: `+50` per good-companion kind within 24″ centre distance; `+2` per same-kind plant within 24″ (tidy rows); north preference for tall crops: `+(rows-1-r) * heightFactor` where heightFactor scales with `hw`; low crops (hw ≤ 12″) slight south preference `+r`; edge bonus `+5` for creeping squash/cucumber kinds on border cells.
   - Pick highest score; ties → first in row-major scan (north-west first).
5. Unplaced instances counted per crop (`info.missing`); panel row shows `placed/total · missing N` instead of cell spans. Ghost preview = placed set (existing `ghost`/`ghostTint` rendering; tint per crop cell as today).
6. `gv7FillWant` writes only placed instances (existing behavior via `plan.take`).

Removed: `rebalance`/`fitAllocs` cell sharing (counts are absolute now). `gv7WantStep` steps plants (±1). `wantRowHtml` shows plant counts. Panel copy updated ("give each crop how many plants… Best setup…").

## 6. Service worker

Cache bump `garden-ai-v59 → garden-ai-v60` (byte change; no precache list change).

## 7. Testing

- Unit/smoke suites stay green.
- Playwright (temp-copy Edge locally; CI Chromium authoritative):
  - Regression: tomato + kale (brassica) seeded 33″ apart, spacing satisfied → conflicts tile ≥1 and report contains "Keep apart" (fails before fix: `'Cabbage family'` ≠ `'Kale'`).
  - Custom plant named "Tomatoes" beside kit cabbage → keep-apart flags.
  - Auto-arrange seed: empty 4×8 test bed, want tomatoes ×2 + cabbage ×2 → after Auto-fill: no conflicts in placed set, tomatoes in rows north of (smaller row index than) cabbage, counts written = requested (or missing reported if impossible).
  - Drawer: tapping a planted tomato cell shows "Good beside:" line.
  - Existing plan-drawer spec updated where it asserted cell counts/span text (counts now plants) — called out in PR.
- Headless spot-check both themes render (no visual changes expected beyond drawer line).

## 8. Out of scope

Soil-type wiring; container/mulch fields; new companion pairs/data; changing COMP table contents; changing spacing numbers; moving existing placed plants in auto-arrange; multi-bed optimization.

## 9. Risks

- Kind normalization could over-match via substring hints (e.g. label containing a hint for the wrong kind) — longest-hint match (existing `cropKind` behavior) bounds this; labels are a closed 27-kind vocabulary.
- `pairIssue` is also used by the old wantPlan path — replaced by arrangePlan, but `pairIssue` itself stays the single conflict authority for warnings, drawer, and placement.
- Auto-arrange on a nearly-full bed may place few plants — missing counts reported honestly; existing plants never moved.
