# Advice audit — one owner per rule

Audit date: 2026-12-10
Scope: every recommendation surface that was live before the Simple Garden and Soil Care work.

The app gave advice in four places, and they could overlap or contradict each other. This table
names the single owner of each rule after that work, and where the gardener now reads it.

## Surfaces today

| Surface | Rule it owns | Where it is read now |
|---|---|---|
| `garden-todo.js` | Ranking, grouping, frost tiers and season windows, harvest timing, planned-crop questions, one-tap suppression | The `Today` list, which is the only ranked advice surface |
| `garden-watering.js` | Watering prediction (`WATER` / `CHECK` / `SKIP`) from soil taps, logged watering, ET0, rain and stage | Inside the Today water/check tasks; the Water screen shows the per-crop detail |
| `garden-intelligence.js` | Evidence-linked insights from saved records (phosphorus rating, compost status, wood piles, manure records, weather freshness, recent harvest/pest logs) | The evidence behind the Today task it belongs to ("Why / based on what"), or one review task when no task covers it |
| `garden-soil.js` (`seasonProfile`, `soilConditionPanel`) | The month's soil checklist and the rainfall heads-up | One grouped "Soil job this month" task, plus the Soil workspace and the new Bed verdicts card |
| `garden-bed-verdict.js` (new) | The per-bed one-glance summary: workable, covered, fed, compost, manure | The Bed verdicts card at the top of the Soil workspace |
| `garden-enhancements.js` | Harvest and pest records, their totals and their recent history | The records themselves; Today only writes into them |

## Duplicates removed

| Advice | Was shown twice as | Now |
|---|---|---|
| Seasonal soil jobs | Two rows in the Garden Advisor card and the month checklist in Soil | One grouped Today task plus the Soil checklist; the Advisor card no longer repeats it |
| "Other things to review" insights | Their own card section next to the Today list, with the same crops | The evidence on the matching Today task |
| Watering "check/water" advice | Water queue, Today tasks and the Advisor insight | `garden-watering.js` prediction, surfaced once inside the Today task |
| Phosphorus / compost / manure cautions | Advisor card and Soil planner warnings | The Advisor insight attached to the soil task, plus the per-bed verdict line |
| Heat and rain-hold guidance | Advisor insight and Today heat task | The Today heat/check task, with the insight as its evidence |

## Rules about data

- Missing, stale or malformed data is never treated as a positive reading: the watering engine needs a
  logged tap or watering to estimate, the bed verdict reports "unknown", and the Advisor reports gaps in
  the card instead of advice.
- Nothing in these surfaces changes a garden record. Inference stays read-only; only a tap in the app
  writes a record, and each one goes into the store that already owns it (`water`, `soilChecks`,
  `harvest`, `pests`).

## Baseline before changing behaviour

Run, in this order, and record the result for each phase:

```sh
node tests/smoke-checks.js
node --test tests/unit/*.test.js
npm run test:e2e
```

The static job in `.github/workflows/garden-quality.yml` runs the first two on every push and the
browser suite on top of them; it also runs the browser suite against `origin/main` so a change that
only passes because the baseline moved is visible.

Automated checks do not replace the manual gates in `QUALITY_OVERHAUL.md` (browser, backup/restore,
offline/PWA, real iPhone). None of those are claimed by this work.
