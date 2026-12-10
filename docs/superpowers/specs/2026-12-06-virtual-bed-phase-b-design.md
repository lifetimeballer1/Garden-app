# Virtual Bed Phase B — Undo, Drag-to-Move, Pinch Zoom

**Date:** 2026-12-06 · **Status:** Approved direction (owner answers 2026-12-06), pending spec review
**Base:** live `main` @ `d618b76` (after PR #17)

## 1. Owner decisions

- Phase B interactions wanted: **Undo last change, Drag to move, Pinch zoom/pan** (list view not selected).
- Same constraints as Phase A: renderer/interaction only in `garden-plot.js`; no data-shape changes; off/zoomed-out behavior identical; SW bump per PR.

## 2. Undo

- In-memory stack `gvpUndoStack` (cap 20), each entry a deep-cloned `S.plants` array captured **before** a mutation.
- `pushUndo()` called once at the start of every user-level bed mutation entry point: tap-place (`place`), add-here/fill (`gv7AddHere`), remove one/all (`gv7RemoveOne`/`gv7RemoveAll`/`removeP` paths), move commit (`dropHere` execution), mark planted (`gv7PlantedCell`), auto-fill write (`gv7FillWant`), mark-checked-growing (`gv7ApplyPicks`). Internal helpers shared by these do not push themselves.
- `gv7Undo()`: pops snapshot, replaces `S.plants`, `saveH()`, re-renders (stats/canvas), toast `Undone`. Empty stack → button disabled, no-op.
- UI: *Undo* button in the plot sheet header row (near Change bed/Close), `disabled` when stack empty; label includes count? Keep static label `Undo`, disabled state communicates emptiness.
- Stack is session-only (not persisted) — documented limitation; survives re-renders and bed switches within the sheet session, cleared on app reload.

## 3. Drag to move (long-press lift)

- Pointer handling on `#gvp-svg` marks (`.gvp-mark` circles; glyphs are `pointer-events:none` already):
  - `pointerdown` on a mark: record plant id (from `data-pid` attribute — added to mark circles), start point, start 250ms timer.
  - Movement >10px before timer → cancel lift (page scroll/pan proceeds).
  - Timer fires → lift: `touch-action:none` on svg, show drag ghost (HTML div in canvas container: crop disc color + emoji, 44px, follows pointer via `position:fixed`), highlight target cell with an SVG rect (`.gvp-dropcell`, gold dashed) moved to the hovered cell.
  - `pointermove` while lifted: update ghost + highlight (cell from pointer via inverse CTM, same conversion `tap()` uses).
  - `pointerup`: if lifted and target cell differs → execute existing move logic for that plant into target cell (first free slot via `freeSlotsIn`); if no free slot → toast `No room for <name> in that cell` and no change. If same cell → cancel silently. Always `pushUndo()` once before the actual move write. Cleanup ghost/highlight/touch-action.
  - `pointercancel` → cleanup, no change.
- Existing tap/move-mode flows unchanged (drag is additive). Marks get `data-pid` + `data-cell` attributes (additive DOM, no logic depends on absence).

## 4. Pinch zoom / pan

- Zoom state `gvpZoom = null | {x,y,w,h}` in viewBox units; `svg()` builds its viewBox from `gvpZoom` when set, else the fit viewBox (computed from dims/PAD exactly as today). Switching beds resets `gvpZoom = null`.
- Gestures on `#gvp-svg`:
  - Two-pointer pinch: track pointers, scale = prevDist/curDist clamped to [fitW/4 … fitW], anchor at pinch midpoint (converted via current CTM), pan clamped so viewBox stays within `[baseX - w*0.25, baseRight + w*0.25]` (similarly y).
  - One-pointer pan: only when zoomed in (scale < fit): drag on empty soil pans; movement threshold: <8px & <400ms still counts as the existing tap (tap handler unchanged for non-moved pointers).
  - Double-tap / double-click: reset to fit.
  - Buttons in overlay row: `+`, `−`, `Reset` (zoom centred on current view centre, ×1.25 steps, clamp 1×–4×).
- While zoomed, cell taps keep working (`tap()` uses CTM conversion, zoom-aware by construction — verified by spec).
- `touch-action`: svg gets `touch-action:none` only while a pinch/pan/drag gesture is active; otherwise `manipulation` as today (page scroll preserved).

## 5. SW + testing

Cache bump `garden-ai-v62 → v63`.

Playwright (`tests/e2e/virtual-bed.spec.js` additions):
- Undo: plant via tap-cell flow → Undo → plant gone; remove a seeded plant → Undo → restored; Undo button disabled initially.
- Drag: seed 1 tomato; CDP mouse long-press (down, wait 350ms, move to target cell centre via CTM helper, up) → plant `plotCell` equals target; conflicting/no-room drop leaves plant unmoved (seed target cell full of same-spacing plant? — use a cell packed >3 with the same variety spacing so no free slot passes pairIssue… implementer picks a deterministic seed that works with existing `freeSlotsIn`/`pairIssue` semantics and documents it).
- Zoom: click `+` twice → `#gvp-svg` viewBox width < fit width; Reset → back to fit width; pinch via dispatched pointer events on svg → viewBox width shrinks (or skip pinch-pointer simulation if flaky — buttons + dblclick reset are the required assertions, pinch is best-effort with the pointer-map code path exercised by dispatched events).
- Regression: all existing plot/companion/alignment/virtual-bed specs green; off-zoom tap-to-plant still works after zoom+reset.

## 6. Out of scope

Persisting undo across reloads; multi-select drag; drag from drawer/list; rotating bed; pinch on harvested overlay modes interplay (overlays work at any zoom by construction).

## 7. Risks

- Long-press vs page scroll conflicts on touch — mitigated by movement threshold + timer cancel; verified via CDP mouse (touch emulation note in PR).
- Pointer events on SVG text/circles across browsers — marks are circles (stable targets), glyphs pointer-events none.
- Zoom viewBox + existing `cellPoint` spec helper use CTM — should be transparent; plot specs are the regression net.
