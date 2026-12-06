# Virtual Bed Phase B Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Undo for every bed mutation, long-press drag-to-move between cells, and pinch/button zoom-pan on the plot — interaction layer only in `garden-plot.js`, PR into main.

**Architecture:** Undo snapshot stack on `S.plants` pushed at mutation entry points; pointer-gesture layer on `#gvp-svg` (long-press drag with HTML ghost + SVG cell highlight; two-pointer pinch + one-pointer pan driving a `gvpZoom` viewBox state consumed by `svg()`); SW → `garden-ai-v63`.

**Tech Stack:** Vanilla JS Pointer Events + SVG CTM conversion (existing `tap()` pattern), Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-06-virtual-bed-phase-b-design.md`

## Global Constraints

- No data-shape changes; `data-pid`/`data-cell` attributes on marks are additive only.
- Tap flows, drawer actions, auto-fill, conflicts, overlays behavior unchanged when not gesturing (existing specs green).
- Undo snapshots: deep clone of `S.plants` only, cap 20, session-only.
- Zoom clamp 1×–4× of fit width; pan clamp ±25% overflow; bed switch resets zoom.
- Deterministic tests: drag/zoom specs use CDP mouse + dispatched pointer events with the CTM cell-point helper pattern from `plot-sheet.spec.js`.

---

### Task 1: Undo stack for bed mutations

**Files:**
- Modify: `garden-plot.js` — `gvpUndoStack`, `pushUndo()`, `gv7Undo()`, Undo button in sheet header, `pushUndo()` calls at mutation entry points (`place`, `gv7AddHere`, `gv7RemoveOne`, remove-all path, move commit in `dropHere`, `gv7PlantedCell`, `gv7FillWant`, `gv7ApplyPicks` — confirm exact function names/grep before editing; internal shared helpers must not double-push)
- Test: `tests/e2e/virtual-bed.spec.js` (add undo cases)

**Interfaces:**
- Produces: `pushUndo()` (no-op if `S()` absent), `gv7Undo()` global for the button, button `#gvp-undo-btn` with `disabled` synced on render (`refresh`/sheet render paths must re-sync disabled state — call the sync helper from existing render refresh).
- Snapshot: `JSON.parse(JSON.stringify(S().plants || []))`.

- [ ] **Step 1:** Failing e2e: seed empty bed → tap-place a tomato via existing flow → plant present → click `#gvp-undo-btn` → plant gone, stats back to 0 growing/planned as applicable; seeded-remove case: seed 1 plant → remove via drawer → Undo → plant restored (same plotCell). Button disabled before any mutation.
- [ ] **Step 2:** Implement stack + button + entry-point hooks. Careful: `gv7AddHere(true)` fill loops must push once (hook at the entry function, not per-plant helper).
- [ ] **Step 3:** Green: new cases + plot-sheet/plot-alignment/companion/virtual-bed specs + smoke + unit.
- [ ] **Step 4:** Commit — `feat: undo for plot bed changes`

### Task 2: Long-press drag to move

**Files:**
- Modify: `garden-plot.js` — mark attributes (`data-pid`, `data-cell`), pointer handlers on svg (pointerdown/move/up/cancel), drag ghost div + `.gvp-dropcell` highlight rect in `svg()` defs/group, drop executes existing move logic with one `pushUndo()`
- Test: `tests/e2e/virtual-bed.spec.js` (drag cases)

**Interfaces:**
- Consumes: Task 1 `pushUndo`; existing `freeSlotsIn`, `pairIssue`, `posOf`, `tap()` CTM conversion pattern, `cellPoint`-equivalent math (in-app: invert CTM manually like `tap` does — read it first).
- Drag state machine per spec §3 verbatim (250ms lift, >10px pre-lift cancel, ghost div 44px in canvas container, highlight rect gold dashed, drop→first free slot + `pairIssue` gate already inside move logic if present — if the existing move path doesn't check, apply `freeSlotsIn`+`pairIssue` check here and toast `No room for <name> in that cell`).

- [ ] **Step 1:** Failing e2e: seed tomato at cell (0,0) via localStorage → CDP mouse: move to mark centre (CTM helper), down, wait 350ms, move to cell (2,1) centre, up → `S.plants[0].plotCell` equals [2,1]. No-room case: target cell packed so no slot passes → plant unmoved + toast text present.
- [ ] **Step 2:** Implement per Interfaces. Ensure `touch-action` toggling and cleanup on pointercancel/up; drag must not break tap-to-select (short tap still opens drawer — existing plot specs cover).
- [ ] **Step 3:** Green: drag cases + plot-sheet/alignment/companion/virtual-bed + smoke + unit.
- [ ] **Step 4:** Commit — `feat: long-press drag to move plants between cells`

### Task 3: Pinch zoom / pan / buttons

**Files:**
- Modify: `garden-plot.js` — `gvpZoom` state consumed by `svg()` viewBox, pointer pinch/pan handlers, `+`/`−`/`Reset` buttons in overlay row, bed-switch reset
- Test: `tests/e2e/virtual-bed.spec.js` (zoom cases)

**Interfaces:**
- `gvpZoom=null|{x,y,w,h}`; `svg()` fit viewBox computed exactly as today when null; bed open/switch (`gv7Bed`/sheet open) resets to null.
- `gv7ZoomStep(factor)`, `gv7ZoomReset()` globals for buttons; clamp scale ∈ [fitW/4, fitW] width; pan clamp ±25%.
- Pinch: Map of active pointers on svg; two-pointer move → scale about midpoint (CTM-converted), `touch-action:none` while ≥2 pointers or panning; one-pointer pan only when zoomed; tap preserved (<8px, <400ms → existing tap handler path untouched).
- Double-click/double-tap (two taps <300ms apart, <24px apart, not on a mark long-press) → reset.

- [ ] **Step 1:** Failing e2e: click `+` twice → svg viewBox width < fit width; Reset → equals fit; after zoom-in, tap a cell via CTM helper → drawer opens for that cell (tap accuracy under zoom); dispatched two-pointer pinch sequence (evaluate PointerEvent dispatches on svg) shrinks viewBox width.
- [ ] **Step 2:** Implement per Interfaces.
- [ ] **Step 3:** Green: zoom cases + all plot specs + smoke + unit.
- [ ] **Step 4:** Commit — `feat: pinch zoom and pan on the plot bed`

### Task 4: SW v63 + full verification + PR

**Files:**
- Modify: `sw.js` (cache → `garden-ai-v63`)

- [ ] **Step 1:** Bump; grep tracked JS for `garden-ai-v62` remnants (none expected).
- [ ] **Step 2:** Full suites: unit, smoke, Playwright full (temp-copy Edge, hash-verified). Gesture-spec flakiness: if drag spec flakes, stabilize with CDP touch dispatch before declaring blocked; port-caused failures → STOP/BLOCKED.
- [ ] **Step 3:** Green → commit `chore: bump SW cache to v63 for virtual bed phase B`, push, `gh pr create --base main`: body = Phase B summary (undo/drag/zoom), session-only undo limitation, long-press-vs-scroll note, test evidence counts, local-Edge vs CI caveat. Do NOT merge.
- [ ] **Step 4:** Append evidence + PR URL to sdd report; return status/PR URL only.

## Self-Review

**Spec coverage:** §2 undo → T1; §3 drag → T2; §4 zoom → T3; §5 SW/tests → T2/T3 cases + T4. §7 risks addressed in T2 thresholds + T3 tap preservation tests.

**Consistency:** single `pushUndo` semantics from T1 reused by T2 drop; `svg()` viewBox from `gvpZoom` (T3) doesn't affect T2 drag math (CTM-based). DOM ids preserved; new ids `#gvp-undo-btn`, `#gvp-zoom-in/out/reset` additive.

**Risks:** long-press vs scroll on real touch devices (CDP mouse approximates; CI Chromium touch emulation in specs if available — note in PR); pinch pointer-map complexity (buttons are the reliable path, pinch best-effort test); undo snapshot size on huge plant lists (cap 20 × plants JSON is small).
