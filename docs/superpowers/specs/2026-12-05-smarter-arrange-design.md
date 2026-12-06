# Smarter Auto-Arrange — Design Spec

**Date:** 2026-12-05 · **Status:** Approved direction (research-backed scoring), pending spec review
**Base:** live `main` @ `d7d4380` (after PR #15)

## 1. Research basis (2026-12-05, web)

- Companion planting works through mechanisms — pest confusion/diversity (3+ kinds mixed beats single companions), trap crops (Blue Hubbard squash border for cucurbit beetles; mixed brassica traps for flea beetles), insectary flowers, nematode suppression — per UMN/UMass/UConn Extension and intercropping literature. Most folklore pairings are untested; legume nitrogen transfer to neighbours in-season is largely a myth (benefits are long-term/rotational).
- Three Sisters (corn + bean + squash) out-yields monocultures (LER 1.2–1.4) via structure/support/shade/root complementarity.
- Space efficiency: tall/trellised crops on the north edge, low crops south, vertical growing as multiplier, square-foot intensive counts, succession sequences in one spot (radish → beans → lettuce), shade-tolerant leafy crops under tall neighbours, grouping by water needs.
- Below ground: deep + shallow root complementarity and canopy stratification are measured intercropping advantages.

Sources consulted: Farmer's Almanac companion guide synthesizing UMN Extension; GrowPerma science review (Mead & Willey 1980; Zhang et al. 2014); Guru Gardeners (UMass/UConn IPM trap-crop guidance); Garden Ledger evidence grading; Phipps Conservatory square-foot guide; intercropping root-complementarity reviews (OAPA 2026; Oxford Academic J. Plant Ecology).

## 2. Decisions (locked with owner)

| Item | Decision |
|---|---|
| Scope | Smarter scoring inside existing `arrangePlan` + succession suggestion line. No data/schema/UI-structure changes. |
| Evidence weighting | Mechanism bonuses (trap, trio, roots, shade, diversity) outweigh table good-list bonus (folklore-weighted) |
| Hard rules unchanged | Spacing + keep-apart remain absolute rejects; existing plants fixed; missing reported, never force-placed |
| Succession | Informational suggestion only — nothing auto-planted |

## 3. Scoring changes (`arrangePlan` scoreCand in `garden-plot.js`)

Per candidate, neighbours = obstacles + already-placed with centre distance (existing `posOf` math):

| Bonus | Rule | Points |
|---|---|---:|
| Good companion (table) | neighbour kind ∈ cand kind's COMP `good` (normalized kinds) within 24″ | +30 each (was +50) |
| Diversity | neighbour kind ≠ cand kind within 24″ | +8 each, cap +24 total |
| Same-kind | ~~+2~~ removed (pest-confusion evidence favours mixing over blocks) | 0 |
| Trap crop | cand kind ∈ {squash, wintersquash} and neighbour kind ∈ {cucumber, melon} within 24″ (or reverse) | +35 each, cap +70 |
| Three Sisters | cand kind ∈ {corn, bean, squash} and neighbours within 36″ include both other trio kinds | +40 once |
| Root complement | neighbour root depth differs by ≥6″ (variety `d`, fallback plant `depth`, default 12) within 24″ | +15 each, cap +45 |
| Shade understory | cand kind ∈ {lettuce, spinach, arugula, chard, cilantro, bokchoy} and neighbour height (KIND_HEIGHTS) ≥60 within 24″ | +20 each, cap +40 |

Unchanged: tall-north / low-south terms, creeping border +5, deterministic scan + strict-> first-wins ties, spacing-desc/height-desc/add-order instance sort, `pairIssue` hard reject.

Precompute per-candidate-scan arrays once per `arrangePlan` call (placed kinds, positions, heights, root depths) — no perf regression vs the memoized PR #15 implementation; the ×40 overflow sync must stay well under 1s warm.

## 4. Succession suggestion

After placement in `arrangePlan`, compute `suggestions: string[]`:
- If ≥1 placed slow crop (kind ∈ {tomato, corn, pepper}) exists, AND ≥1 empty cell in the chosen area lies within 24″ (centre distance) of a placed slow crop, AND the kit has a quick variety (radish or lettuce with `dtm[1] ≤ 60`):
  - push `Quick fill beside the slow crops: radish or lettuce can finish before they need the room.`
- `syncWant` appends suggestions to the panel line (`#gvp-want-line`). Informational only; Auto-fill still writes exactly `plan.take`.

## 5. Service worker

Cache bump `garden-ai-v60 → garden-ai-v61`.

## 6. Testing

New Playwright cases in `tests/e2e/companion-autoarrange.spec.js` (temp-copy Edge locally, CI Chromium authoritative):
- Trio: empty 4×8 bed, want Corn ×1 + Beans ×4 + Squash ×1 → all placed, pairwise centre distances ≤36″ among the trio representatives (corn–bean, bean–squash, corn–squash within 36″), zero conflicts.
- Trap: want Cucumber ×2 + Zucchini/squash ×2 (kit squash variety) → at least one squash within 24″ of a cucumber; zero conflicts.
- Root complement: want Tomato ×2 + Carrot ×8 on empty bed → at least one carrot within 24″ of a tomato (carrot `d`≈? deep/shallow diff vs tomato 18 — assert adjacency property, not exact cells).
- Succession hint: want Tomato ×1 only on 4×8 → panel line contains `Quick fill beside the slow crops`.
- Regression: all PR #15 companion/arrange cases still pass (tomatoes north of cabbage, overflow missing, drawer line).
Unit (watering) + smoke stay green; SW grep verifies no `v60` remnants in tracked JS.

## 7. Out of scope

Soil-type wiring; container/mulch fields; COMP table content changes; new plant kinds (marigold/alyssum not in kit); water-needs grouping (no variety water field exists); rotation planning across seasons; UI structure changes beyond the panel line.

## 8. Risks

- Scoring changes may shift existing arrange outcomes (tomato/cabbage north test must still pass — tall-north term unchanged).
- Diversity bonus could scatter same-kind rows the owner likes tidily — capped bonus keeps good-companion/tall terms dominant; accepted per pest-confusion evidence.
- `dtm` field shape varies by variety (array or scalar) — read defensively (`Array.isArray ? dtm[1] : dtm`), default Infinity.
