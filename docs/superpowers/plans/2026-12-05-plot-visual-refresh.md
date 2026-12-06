# Plot Visual Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the 10×30 ft plot sheet readable and rich — furrowed dark soil, wooden frame, big emoji plants on canopy discs, clear planned/growing distinction — renderer-only, landing via PR like #12.

**Architecture:** Evolve `svg()` in `garden-plot.js` and `.gvp-*` CSS in `index.html` in place. Same data, handlers, conflicts logic, stats. SW cache bumped to `garden-ai-v58`.

**Tech Stack:** Vanilla JS/CSS SVG, existing Playwright suite, Node builtin tests.

**Spec:** `docs/superpowers/specs/2026-12-05-plot-visual-refresh-design.md`

## Global Constraints

- Renderer-only: no changes to `placed()/conflicts()/cellsOf()/posOf()/slotOf()`, tap/select/drag handlers, stats, drawer/report, or any data shape.
- Soil always dark furrows (`#3a2a1b`/`#2c1f12` bands) in both themes — fixed hex in the SVG pattern, never theme vars. Chrome keeps live day/night tokens.
- Glyph/disc sizes in viewBox units (CELL=12): emoji font-size ≈6.5–6.8 units for single plants (≈18px at 340px wide), disc radius 4.2–5.6 units.
- Planned: disc fill-opacity ≈0.30 + dashed ring + glyph opacity ≈0.65. Growing: fill ≈0.50, solid ring.
- Every visual change ships with the `sw.js` cache rename to `garden-ai-v58`.
- Keep selectors/text stable (`#gvp-svg`, `.gvp-mark`, stats labels) so Playwright assertions survive; only intentional pixel deltas in visual captures change.

---

### Task 1: SVG renderer overhaul + CSS

**Files:**
- Modify: `garden-plot.js` — `svg()` (lines ~246–315: defs, frame, soil, cell rects, plant loop, count badges, rulers)
- Modify: `index.html` — `.gvp-*` CSS rules only

**Interfaces:**
- Consumes: existing `dims/placed/conflicts/posOf/spOf/cropColor/cellCount` unchanged.
- Produces: same DOM contract — `<svg id="gvp-svg">`, circles `.gvp-mark` (+`gvp-keep`/`gvp-space` state classes), `<text class="gvp-emoji">`, `.gvp-countbg/.gvp-count`, `.gvp-ruler`, ghost marks; plus new `<text class="gvp-conflict">⚠</text>` for flagged non-dense plants.

- [ ] **Step 1: Defs + frame + soil.** Replace the defs block: keep `gvp-soilg` gradient as underlay; add furrow pattern and wood gradient:
  ```js
  '<pattern id="gvp-furrow" width="12" height="3" patternUnits="userSpaceOnUse">' +
  '<rect width="12" height="3" fill="#33261a"/><rect y="1.4" width="12" height="1.6" fill="#2c1f12"/><rect y="2.75" width="12" height="0.25" fill="#201609"/></pattern>' +
  '<linearGradient id="gvp-wood" x1="0" y1="0" x2="1" y2="1">' +
  '<stop offset="0" stop-color="#7d5a36"/><stop offset=".5" stop-color="#5d4126"/><stop offset="1" stop-color="#6e4f2e"/></linearGradient>'
  ```
  Soil: gradient rect at (0,0,W,H) then identical rect `fill="url(#gvp-furrow)"`. Frame: outer rect `x=-3.2 y=-3.2 w=W+6.4 h=H+6.4 rx=3 fill=none stroke="url(#gvp-wood)" stroke-width="2.8"` plus a darker thin inner rect `x=-1.6… stroke="#3a2a16" width .5`. Widen clip to `x=-3 y=-3 w=W+6 h=H+6`.
- [ ] **Step 2: Ruler pad.** `PAD` 4.5 → 7.5; viewBox height/width extras adjusted (`W+PAD+2.5`, `H+PAD+2.5`); frame offsets from Step 1 relative to origin unchanged. Ruler text y/x offsets keep their formulas.
- [ ] **Step 3: Plant marks.** In the items loop: `rad = many ? 1.15 : Math.min(5.6, Math.max(4.2, spOf(p)/2))`; growing `fillOp = many ? .95 : .5` with `stroke=col stroke-width=.45`; planned `fillOp = many ? .5 : .3`, `stroke=col stroke-width=.5 stroke-dasharray="1.6 1.1"`; glyph `fs = Math.min(6.8, rad*1.25)` and planned glyph gets `opacity=".65"`. Dense (>3) plants still skip glyphs (dots only). Add conflict marker for flagged `!many` plants:
  ```js
  labels += '<text class="gvp-conflict" x="' + (pos.x + rad*0.72).toFixed(2) + '" y="' + (pos.y - rad*0.72).toFixed(2) + '" text-anchor="middle" dominant-baseline="central">⚠</text>';
  ```
- [ ] **Step 4: Count badge.** Badge rect 2.6→3.4 units (adjust bx/by centering math), keep class names.
- [ ] **Step 5: CSS.** In `index.html` `.gvp-*` rules: `.gvp-cell{fill:transparent}` (keep stroke subtle if present), `.gvp-tint{opacity:.55}`, `.gvp-ruler{font-size:3.8px;fill:#e8c96a;font-weight:700}`, `.gvp-count{font-size:2.6px}`, `.gvp-conflict{font-size:4.5px}`, `.gvp-grid{stroke:rgba(240,234,216,.12)}` if not already cream-based. Do not touch non-gvp rules.
- [ ] **Step 6: Verify.** `node --check garden-plot.js`; `node --test tests/unit/watering.test.js`; `node tests/smoke-checks.js`. Headless Edge at 390px: screenshot/DOM check — glyphs visibly ≥16px (measure a `.gvp-emoji` computed font-size in rendered SVG ≈6.5 units), planned dashed discs, no console errors, both themes (toggle `data-theme`) soil still dark.
- [ ] **Step 7: Commit** — `feat: plot renderer — furrow soil, wood frame, readable plants`

### Task 2: SW bump + full verification + PR

**Files:**
- Modify: `sw.js` (cache `garden-ai-v57` → `garden-ai-v58`), `tests/smoke-checks.js` (cache-name assertion if hardcoded)

- [ ] **Step 1:** Rename cache constant; update smoke assertion to the new name (ideally derive from sw.js like the e2e spec now does — match its approach).
- [ ] **Step 2:** Full suites: unit + smoke; Playwright full run via temp-copy Edge method (hash-verify copied files vs HEAD; copy-only `channel:'msedge'` tweak). Expected: all pass except CI-only baseline skip. Visual-capture deltas are intentional — if `visual-screens.spec.js` asserts pixel equality, STOP and report which assertions fail rather than weakening them silently.
- [ ] **Step 3:** If green: commit `chore: bump SW cache to v58 for plot refresh`, `git push -u origin plot-visual-refresh`, `gh pr create --base main` with body: problem (specks/slabs/clipped rulers), what changed (renderer only), test evidence with exact counts, note visual-capture deltas intentional, CI caveat (local Edge vs CI Chromium).
- [ ] **Step 4:** Append evidence + PR URL to the sdd report; return status/PR URL only.

## Self-Review

**Spec coverage:** furrow soil §3.1 → T1 Step 1; wood frame §3.2 → T1 Step 1; big glyphs/discs §3.3 → T1 Step 3; planned style §3.4 → T1 Step 3; dense cells §3.5 → T1 Steps 3–4; cell slabs removed §3.6 → T1 Step 5; conflict ⚠ §3.7 → T1 Step 3; rulers §3.8 → T1 Steps 2,5; unclipped edge discs §3.9 → T1 Step 1 clip; SW v58 §4 → T2 Step 1; testing §5 → T1 Step 6 + T2 Step 2. Out-of-scope §6 respected (no logic/data/zoom changes).

**Type consistency:** DOM contract (ids/classes) preserved from current `svg()` output; new class only `.gvp-conflict`. Constants (PAD 7.5, rad/fs ranges, opacities) defined once in Task 1 steps.

**Known risk:** visual-baseline spec may pixel-compare — handled by T2 Step 2 STOP rule.
