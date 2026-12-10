# Plot Planner Visual Refresh — Design Spec

**Date:** 2026-12-05 · **Status:** Approved direction (mockup option A), pending spec review
**Base:** live `main` @ `19be09d` (after PR #12)

## 1. Problem

The plot sheet (`garden-plot.js` `svg()`, ~10×30 ft plot, 12″ cells) renders plants as tiny specks: emoji glyphs capped at 2.6 SVG units (≈7px at phone width), planned plants at 14% opacity (near-invisible), occupied cells as grey slabs, rulers clipped by a 4.5-unit pad, flat gradient soil with no texture. At a glance a tomato and a pepper are indistinguishable and planned vs growing can't be told apart.

## 2. Decisions (locked with owner)

| Question | Decision |
|---|---|
| Direction | Reference-rich hybrid: wooden frame, furrowed soil, big glyphs — inside the live day/night design |
| Plant marks | Big emoji (18–20px at phone width) on crop-color canopy discs (works for all seed-kit varieties) |
| Planned plants | Faded (~60%) + dashed ring, glyph still readable |
| Viewing | Whole-plot overview, fit-width + vertical scroll (no zoom/pan) |
| Soil theming | Soil always dark furrowed brown in both themes; chrome follows day/night |
| Scope | Visual layer only — no interaction, data, conflict-logic, or stats changes |

## 3. Changes

All in `garden-plot.js` `svg()`/`render` helpers and `.gvp-*` CSS in `index.html`:

1. **Soil:** SVG `<pattern>` of horizontal furrow bands (fixed `#3a2a1b` / `#2c1f12`) over the soil gradient; in both themes (pattern colors are fixed hex, not theme vars). Grid lines: faint cream `rgba(240,234,216,.10)`.
2. **Frame:** thick wooden rail — `rect` with brown gradient stroke (new `linearGradient` def) plus a darker outer rect; corner radius kept.
3. **Plants (growing):** canopy disc radius/display scaled from cell size (CELL=12 units): emoji font-size ≈6.5 units (≈18–19px at 340px wide), disc radius ≈5–5.5 units (capped so same-cell neighbours don't fully overlap), fill-opacity ≈0.5, solid ring in crop color. Same-cell multi-plant slot math (`posOf`/`slotOf`) unchanged.
4. **Planned:** fill-opacity ≈0.30 (disc) with glyph opacity ≈0.65, dashed crop-color ring — recognizable, clearly not planted. Growing keeps full glyph opacity.
5. **Dense cells (>3):** keep dot-cluster + count badge concept; dots radius up (≈1.1 units), badge rect/text scaled up proportionally.
6. **Occupied cells:** `.gvp-cell` fill removed (transparent; no grey slab). Selection highlight unchanged.
7. **Conflicts:** plants flagged `gvp-keep`/`gvp-space` additionally get a ⚠️ text marker at the disc's upper-right (sized with the glyph), so conflicts don't rely on color alone.
8. **Rulers:** pad increased (4.5 → ~7.5 units each side as layout allows), ruler font-size up (~4 units), cream fill for contrast on dark soil in both themes. Frame rect offsets adjusted to the new pad.
9. **Clip:** soil clip rect widened into the frame pad so edge plants' discs/glyphs aren't half-cut (glyphs were already unclipped; discs now may overlap the wooden rail slightly, like the reference).

Unchanged: `placed()/conflicts()/cellsOf()` logic, tap/drag/select handlers, stats tiles, selector pill, drawer/report panels, `cropColor()` mapping, data shapes.

## 4. Service worker

Cache bump `garden-ai-v57 → garden-ai-v58` (byte change required for cache-first shell; every precached-file change ships with an `sw.js` change). No precache list changes (same files).

## 5. Testing

- `node --test tests/unit/watering.test.js` still green (untouched, sanity that nothing else broke).
- `node tests/smoke-checks.js` green (update its cache-version assertion if it hardcodes one).
- Playwright full suite on final tree (temp-copy Edge method locally; CI Chromium authoritative). Visual/plot specs: selectors and DOM/text assertions must pass without changes where possible; intentional pixel-level visual differences in `visual-screens.spec.js` baseline captures are expected — update expectations only where they assert the *old* rendering, and call that out in the PR.
- Manual/headless spot-checks: day *and* night themes (soil dark in both, chrome themed), planned vs growing distinguishable, conflict ⚠ visible, edge plants not clipped, dense-cell badge readable, zero console errors.

## 6. Out of scope

Zoom/pan; custom SVG plant illustrations; changing cell size (12″) or plot dimensions; companion-planting rules in `conflicts()`; any data/schema change; restyling other screens.

## 7. Risks

- SVG `<text>` emoji rendering/scaling varies by platform — mitigate by sizing in viewBox units proportional to CELL and verifying in Edge/Chromium headless at 390px width.
- Larger discs may overlap neighbours in dense cells — existing slot offsets + the >3 cluster rule bound this; spot-check a 6-per-cell case.
- Visual-baseline spec deltas — intentional redesign; document in PR rather than hiding.
