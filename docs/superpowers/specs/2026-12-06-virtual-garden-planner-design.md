# Virtual Garden Planner — Major Update Design

Date: 2026-12-06
Status: awaiting user review
Scope: **only** the virtual garden / garden planner (`garden-plot.js` and its entry points). No other app area changes.

## Decisions locked by user

- **Approach A — extend in place.** Keep the existing data model (placements on normal plant records) and plain-JS/PWA stack. No canvas rewrite, no new store, no 3D.
- **Priority: seeing the whole garden and the season.** Whole-garden overview and a season timeline outrank editing-UX polish.
- **Deadline: ready for indoor starts.** The MVP slice below must be usable before the earliest indoor-start dates in the user's plan (tomato/pepper, weeks before the Apr 5 last frost in Rogersville, AL, zone 7b/8a). Later phases follow after spring planting.

## Current state (audited 2026-12-06)

- `garden-plot.js` (~54 KB, IIFE `__gv7`): one soil bed at a time in a modal sheet, drawn as SVG on a 12-inch grid with rulers.
- Placements are ordinary plant records: `plotBedId`, `plotBed`, `plotCell [col,row]`, `plotSlot` (1-inch point in cell), `plotSlotV`, `plotKey`, `plotSpacing`. Garden/Water/Soil read the same records — there is no separate map store. Beds resolve by stable `bed.id` with a legacy name fallback (`claim()` stamps ids onto old placements).
- Existing checks: slot-distance spacing (`pairIssue`), keep-apart companions within 36 in, multi-plant cells with per-variety capacity, row-fill ("want") auto-placement with ghost previews, planned vs growing rendering, per-bed stats and conflict report.
- Existing date intelligence in `garden-seedkit.js` (`GV6.plan(v)`): from the saved zone's last frost it returns `{year, last, sowIn, out, h0, h1, hEnd}` per variety — indoor start (`sowIn`, null for direct-sow-only), outdoor date, harvest window. `recordFor()` stamps `plantedDate = out`, `harvestDate = h0` on planned plants.
- Beds live in the soil store (`garden-ai-soil-v1.beds`): `id, name, kind, l, w, area, soil, crops, crop0/1/2, cropNext, notes`. Tests/inputs/compost/manure are bed-linked by name (legacy) — planner itself uses bed id.
- Backup v5 exports all three stores; placements ride along in the main store. No new localStorage keys are permitted by repo convention; new state must be additive on existing records.

## Goals

1. See **all beds at once**, proportionally sized, with per-bed planned/growing counts and conflict badges. Tap a bed to open its existing plot sheet.
2. See **the season**: scrub a date and see, per bed and per plant, whether a crop is not-yet-started, to-start-indoors, planned/growing, in harvest window, or done — derived from `GV6.plan()` dates, never invented.
3. **Indoor-start readiness**: a read-only panel listing planned varieties grouped by `sowIn` date with counts and target bed, plus a separate direct-sow list. This is the Feb-start deliverable.
4. Preserve every existing planner behavior and all current backups.

## Non-goals

- No 3D, no property/landscape drawing, no drag-and-drop canvas editor (Approach B, rejected).
- No new localStorage keys, no new plant/map collection, no season/scenario entity (Approach C deferred; a "copy plan" action may be added later if it clones normal plant records safely).
- No automatic creation/completion of tasks or plants from the new views. Overview/season/indoor panels are read-only derivations.
- No changes to Soil, Water, Today, seed kit, or backup format in this update. (Pre-existing uncommitted `index.html` Today changes in the working tree are unrelated and must be preserved untouched.)

## MVP slice (before indoor starts)

### F1 — Whole-garden overview

- New entry: the existing "Visual garden" card on the Garden screen gains **"View whole garden"** alongside "Plan a bed"; existing `bedList()` flow unchanged.
- New sheet (`gv7Overview()` following existing `gv7*` global naming): one scaled rectangle per sized bed (proportional to `w × l`, same orientation convention as `dims()`, minimum tap size), bed name, ft dimensions, `planned/growing` counts, cells used, conflict count badge (0 conflicts = neutral, not a guarantee).
- Each rectangle is a real `<button>` for keyboard/screen-reader access; activating it opens the existing plot sheet for that bed (`openPlot(bed)`), and closing returns to the overview where practical.
- Edge cases: no beds → reuse existing "add a bed" prompt; unsized beds omitted from rectangles but listed as text with the existing explanation; a bed with zero plants shows "empty".

### F2 — Season timeline

- A date scrubber (native range input + readable date label) in both the overview and the per-bed plot sheet. Range: Jan 1–Dec 31 of the current `seasonYear()` (as computed by the seed kit), defaulting to today.
- Stage derivation per plant at date D (first match wins):
  1. No variety/`plan()` unavailable → fall back to the plant record's own `plantedDate`/`harvestDate`: before planted = "not yet", between = "growing/planned", after harvestDate = "done"; if both missing, stage shown as "—".
  2. `D < sowIn` → "not yet" (no indoor start due).
  3. `sowIn ≤ D < out` (crops with `ind`) → "start indoors".
  4. `out ≤ D < h0` → "planned/growing" (respecting the record's `stage`: Planned renders hollow as today).
  5. `h0 ≤ D ≤ hEnd` → "harvest window".
  6. `D > hEnd` → "done".
  Direct-sow crops (`sowIn = null`) skip step 3.
- Rendering: at the scrubbed date, plants not yet started are dimmed/outlined in the existing SVG; harvest-window plants get a harvest ring. The per-bed report line summarizes counts per stage ("On Mar 1: 2 to start indoors · 6 planned · 0 harvesting") linking visually to F3. All existing marks, colors, rulers, and conflict states are preserved unchanged at every date.
- Dates are planning estimates from the seed kit (zone-based), labeled as such in the UI; weather and the packet still decide. Local-calendar date math only — no UTC shifting.

### F3 — Indoor-start panel

- Read-only panel in the overview (and a compact version in the plot sheet): all planned plants (plus growing plants whose variety has `sowIn`) grouped by `sowIn` week, each row: variety, count, bed name(s). Groups sorted ascending; groups already past relative to today are marked "due/overdue" but remain estimates.
- Direct-sow-only planned varieties listed separately under "Direct sow when soil is workable", with their `out` dates.
- Counts reconcile to plant records exactly (same records Garden shows); nothing is created or scheduled by viewing this panel.
- Acceptance example: with the session's tomato (ind 7 wk) and pepper (ind 8 wk) planned for last frost Apr 5, they appear in separate week-groups at the seed kit's computed dates (not hard-coded).

### F4 — Bed switching inside the plot sheet

- Prev/next bed arrows (or a bed `<select>`) in the plot sheet header so moving bed-to-bed does not require closing to the list. Switching re-runs the existing `claim()`/`migrateSlots()` path for the newly opened bed. This is the only editing-adjacent change in the MVP.

## Phase 2 (after spring planting, same spec)

- Searchable variety picker reusing `plant-picker.js` instead of the flat dropdown index.
- Row/rect paint-fill and drag-move on the SVG; in-memory undo stack for place/move/remove within a session.
- Blocked cells (paths, trellis posts) as an additive optional `bed.blockedCells: [[col,row],…]` on soil-bed records — planner renders them non-plantable; soil store tolerates unknown fields; backup carries them automatically. No schema migration.
- "Copy bed plan" action cloning planned plant records into another bed/season with fresh ids, reusing slot/conflict checks after cloning.

## Phase 3 (only if Phase 2 lands cleanly)

- Overlay toggles: height/sun shading hints, soil pH fit (bed test vs variety `ph`), family rotation vs bed history (`crop0/1/2` + soil families), water-need grouping. Each is a labeled hint; missing data produces no flag.
- Printable bed sheet and row-by-row planting checklist / seed-needed counts.

## Data and compatibility

- No new localStorage keys. MVP adds **no new persisted fields at all** — overview, timeline, and indoor panel are pure derivations from beds + plant records + `GV6.plan()`.
- Phase 2 adds only additive optional `bed.blockedCells`; old backups without it must load unchanged, and new backups must remain importable by the current importer (unknown bed fields are already tolerated by the soil store).
- Placement fields, bed-id resolution, and the legacy name fallback are unchanged. Backup/restore, reset, and offline behavior must be re-verified with a placements-containing fixture (Phase 0 of implementation).

## Architecture

- All changes inside the existing `garden-plot.js` IIFE (`__gv7`), following its conventions: defensive reads (`S()`, `kit()`, `beds()`), existing `modal()/saveH()/rer()/toast()` seams, `gv7*` globals for inline handlers, CSS injected via the existing `css()` block pattern.
- New pure-ish helpers (testable in isolation): `stageOn(plant, date)` (variety date plan with record fallback), `indoorGroups()` (group planned varieties by `sowIn`), `overviewStats(bed)` (counts + conflicts, reusing `conflicts(bed)`).
- No new files in the MVP → no `sw.js` precache change; bump the SW cache version on release per repo convention since `garden-plot.js` content changes.
- Performance: overview calls existing per-bed placement/conflict logic once per bed per render — acceptable for realistic home gardens; if a bed set is large, conflict computation is the known O(n²) hotspot already present today, not worsened asymptotically.

## Accessibility and mobile

- Overview rectangles and bed switcher are native buttons/selects with ≥40 px touch targets (existing CSS standard); SVG remains `role="img"` with per-bed aria-labels that include the bed summary.
- Timeline is a labeled range input whose current value is also shown as text; stage changes are summarized in text (the F2 counts line), never color-only.
- Reduced-motion and existing sheet scrolling behavior inherited from the host app; no new animations required.

## Verification gates (per slice)

1. `node --check garden-plot.js`; repo smoke checks pass (`node tests/smoke-checks.js`).
2. Interaction checks (extend README manual visual-garden checks): overview opens from Garden; each bed rectangle opens the correct bed; scrubbing Feb→Apr→Jul changes stages as derived above; indoor panel groups match `GV6.plan()` for tomato/pepper fixtures.
3. Regression: place/two-crops-per-cell/conflict/move/remove/reload-persistence in a single bed behaves exactly as before (README manual checks).
4. Backup v5 round-trip with beds + placements + planned plants; older backup without soil section still restores; malformed backup still rejected/rolled back.
5. iPhone-viewport manual pass: sheet scrolling, sticky plant bar, safe areas, tap targets, offline reload after SW update.

## Risks and open questions

- **Date precedence ambiguity:** user-edited `plantedDate` vs variety-derived `out` can disagree. MVP rule: variety plan wins for stage derivation when a variety is resolved; record dates are only the fallback for unknown varieties. Revisit only if user editing of planned dates proves common.
- **`seasonYear()` rollover:** in December the seed kit already targets next year — desired here (planning next spring), but the UI must label the year explicitly.
- **Scale distortion:** very different bed sizes in one overview — proportional rectangles with a minimum tap size; exact ft labels carry the true dimensions.
- **Branch/sync state:** working tree has an unrelated uncommitted `index.html` change and local `main` is behind origin. Implementation must start from a synced, dedicated branch per repo workflow once the user decides how to handle that local change; this spec file is written uncommitted for the same reason.
- Open: bed orientation/north field (needed only for Phase 3 shading hints) — explicitly deferred, not in MVP.

## Roadmap

| Slice | Contents | Exit gate |
|---|---|---|
| 0 | Sync/branch decision, interaction-test baseline, backup fixture | Tests green on unmodified planner |
| MVP | F1 overview, F2 timeline, F3 indoor panel, F4 bed switching | Gates 1–5 above; usable before earliest `sowIn` in the user's actual plan |
| 2 | Picker search, paint-fill, undo, blocked cells, copy-plan | Same gates + blocked-cell/backup checks |
| 3 | Overlays, print/checklist output | Same gates |

