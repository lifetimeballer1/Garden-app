# Smarter Auto-Arrange Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Evidence-based scoring in `arrangePlan` (trap crops, Three Sisters, root complementarity, shade understory, diversity) plus a succession-fill suggestion line — planner only, PR into main.

**Architecture:** Modify scoring inside `arrangePlan`/`scoreCand` in `garden-plot.js` (precomputed placed arrays already exist from PR #15's perf fix — extend them with heights/root depths). `arrangePlan` additionally returns `suggestions[]`, rendered by `syncWant` into the existing panel line. SW bump to `garden-ai-v61` in Task 2.

**Tech Stack:** Vanilla JS, seed-kit `GV6.flat/comp` + variety fields (`d` root depth, `dtm` days-to-maturity), Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-05-smarter-arrange-design.md`

## Global Constraints

- Hard rules unchanged: `pairIssue` reject (spacing precedence, keep-apart normalized), obstacles fixed, missing reported never forced, deterministic (no randomness/Date.now in scoring).
- No COMP data changes, no schema/data-shape changes, no UI structure changes beyond appending suggestion text to `#gvp-want-line`.
- Caps: diversity +24, trap +70, root +45, shade +40 (totals per candidate).
- Perf: ×40 overflow sync stays well under 1s warm (reuse precomputed placed arrays; no per-neighbour `compByKind` rescans beyond the existing memoized caches).
- SW bump `v60 → v61` ships in Task 2 commit.

---

### Task 1: Evidence-based scoring + succession suggestion

**Files:**
- Modify: `garden-plot.js` — `arrangePlan` (placed-array precompute + scoring), `syncWant` (append suggestions)
- Test: `tests/e2e/companion-autoarrange.spec.js` (add cases)

**Interfaces:**
- Consumes: Task 1-of-PR15 helpers `kindOfPlant/labelKind/compByKind/avoidKinds`, `KIND_HEIGHTS`/`heightIn` (kind-based), `cropKind`, `pairIssue`, `posOf`, `gridSlots`.
- Produces: `arrangePlan(bed, area)` additionally returns `suggestions: string[]` (empty or the one succession string from spec §4). All existing return fields unchanged.
- Scoring per spec §3 table exactly: good +30 (was +50), diversity +8/neighbour-kind≠cand cap +24, same-kind +0 (remove old +2), trap +35 cap +70 both directions squash/wintersquash↔cucumber/melon ≤24″, trio +40 once when neighbours ≤36″ include both other trio kinds, root +15/neighbour |Δd|≥6″ cap +45 (d = variety `d` via varietyOf, fallback plant `depth`, default 12), shade +20/neighbour cap +40 (cand kind in {lettuce,spinach,arugula,chard,cilantro,bokchoy}, neighbour height ≥60, ≤24″). Existing tall-north/low-south/border terms unchanged.
- Succession: slow kinds {tomato,corn,pepper}; empty area cells = area cells with no obstacle/take plant in `plotCell`; trigger when any empty cell centre within 24″ of a placed slow crop's `posOf` centre AND kit has radish/lettuce variety with defensive dtm ≤60 (`Array.isArray(dtm)?dtm[1]:dtm`, default Infinity). String verbatim: `Quick fill beside the slow crops: radish or lettuce can finish before they need the room.`

- [ ] **Step 1: Write failing e2e cases first** in `companion-autoarrange.spec.js` (reuse its seed/openBed + want-panel helpers):
  - Trio: empty 4×8, Corn ×1 + Beans ×4 + Squash ×1 (kit varieties via panel picker) → Auto-fill → stored plants include all requested kinds, pairwise distances among one corn/one bean/one squash ≤36″ (compute from `plotCell`+slot via app state in page evaluate), conflicts tile 0.
  - Trap: Cucumber ×2 + Zucchini ×2 → ≥1 squash within 24″ of a cucumber; conflicts 0.
  - Root complement: Tomato ×2 + Carrot ×8 → ≥1 carrot within 24″ of a tomato; conflicts 0.
  - Succession: Tomato ×1 only → `#gvp-want-line` text contains `Quick fill beside the slow crops` (check BEFORE Auto-fill, on preview render).
  Run in temp-copy Edge: trio/trap/root/succession assertions FAIL on current code (record which), PR #15 cases pass.
- [ ] **Step 2: Implement scoring + suggestions** per Interfaces (extend precomputed arrays with heights/rootDepths; cache good-kind sets per instance variety as today).
- [ ] **Step 3: Re-run** new spec + plot-sheet spec + `node --test tests/unit/watering.test.js` + `node tests/smoke-checks.js`. Overflow ×40 sync timing spot-check <1s warm (note measured ms in report).
- [ ] **Step 4: Commit** — `feat: evidence-based scoring and succession hint in auto-arrange`

### Task 2: SW v61 + full verification + PR

**Files:**
- Modify: `sw.js` (`garden-ai-v60` → `garden-ai-v61`)

- [ ] **Step 1:** Bump cache; grep tracked JS for `garden-ai-v60` remnants (none expected).
- [ ] **Step 2:** Full suites: unit, smoke, Playwright full run (temp-copy Edge, hash-verified). Port-caused failures → STOP/BLOCKED with evidence, no push.
- [ ] **Step 3:** Green → commit `chore: bump SW cache to v61 for smarter arrange`, push branch, `gh pr create --base main`: body = research summary (mechanisms over folklore, sources), scoring table changes, succession hint, not-ported list, intentional-outcome notes (PR #15 arrange cases still pass), test evidence counts, local-Edge vs CI caveat. Do NOT merge.
- [ ] **Step 4:** Append evidence + PR URL to sdd report; return status/PR URL only.

## Self-Review

**Spec coverage:** §3 scoring table → T1 Step 2 (each row); §4 succession → T1 Interfaces + Step 1 case; §5 SW → T2; §6 tests → T1 Step 1 cases + T2 full run. §7 out-of-scope respected (no COMP/soil/container changes).

**Consistency:** distances use existing `posOf` centres (not display positions) — placement logic unchanged, only scoring. `suggestions` additive to return shape; `syncWant` line text appends only when non-empty (existing assertions on line prefix unaffected).

**Risks:** trio/trap adjacency assertions depend on scorer actually producing them on 4×8 — if red run shows a case already passing pre-change (e.g. trap adjacency by chance), tighten seed (more competing empty cells / counts) rather than weakening the assertion, and note the change.
