# Watering Accuracy Bundle — Design Spec

**Date:** 2026-12-07 · **Status:** Approved direction, pending spec review
**Base:** live `main` @ `c280923` (after PR #18)

## 1. Problem

The watering engine v2 (`garden-watering.js`, PR #12) already models soil type (sand 1.3 / loam 1 / clay 0.75 dry-down), container drying (1.6×), and mulch (0.8×) — but the app never feeds it: `wateringPredict` passes no `soilType` (always loam), and plants have no container/mulch fields. Soil beds already record a free-text soil and a kind (In-ground / Raised bed / Container…) that go unused by watering advice.

## 2. Decisions (owner-approved)

| Item | Decision |
|---|---|
| Soil source | Soil-store beds (`garden-ai-soil-v1`), matched per plant; single-bed fallback |
| Container source | Per-plant explicit choice wins; otherwise inherit bed `kind === 'Container'` |
| Mulch | Per-plant Yes/No only (no bed-level mulch field exists) |
| Fallbacks | No tap + no watering history → pre-port behavior unchanged (engine gate from PR #12) |

## 3. Soil-type derivation (`index.html`)

`soilTypeFor(p)`:
- Read `garden-ai-soil-v1` from localStorage (guarded parse; cached by raw string so per-render calls don't re-parse). Corrupt/absent → no beds.
- Match bed: `p.plotBedId === bed.id`, else `p.plotBed === bed.name`; if no match and exactly one bed exists, use it; else none.
- Map `bed.soil` text (lowercased): contains `clay` and not `sand` → `'clay'`; contains `sand` and not `clay` and not `loam` → `'sand'`; else `'loam'` (covers “Sandy loam”, empty, unknown). No matched bed → `'loam'`.

`wateringPredict` passes `soilType: soilTypeFor(p)` in stateLike. Engine unchanged.

## 4. Effective container resolution

In `wateringPredict`, before calling predict, resolve:
- `effectiveContainer(p, bed)`: if `p.container` is a boolean → it; else `bed && bed.kind === 'Container'`.
- Pass a shallow clone `{...p, container: effective}` to `predict` (all other fields identical; predict only reads plant fields). `p.mulch` passes through as stored (true → 0.8×).

## 5. Plant form fields

In `plantModal` grid (after Sun/Stage row or its own grid row):
- *Growing in* select `#pcn`: `''` = "Bed default", `ground` = "In ground", `container` = "Container". Selected from `p.container`: `true→container`, `false→ground`, `undefined→''`.
- *Mulch* select `#pmu`: `''` = "No" (`p.mulch` falsy default), `yes` = "Yes". Selected when `p.mulch === true`.
In `plantSave` assign:
- container: `''` → `delete p.container` (absent = inherit), `ground` → `false`, `container` → `true`.
- mulch: `yes` → `true`, else `delete p.mulch`.
Field ids deliberately avoid existing `#pm` (moisture %) collision: `#pcn`, `#pmu`.

## 6. SW + testing

Cache bump `garden-ai-v63 → garden-ai-v64`.

Playwright (`tests/e2e/watering-accuracy.spec.js`, temp-copy Edge locally, CI authoritative):
- Soil: seed soil bed `soil:'Clay loam'`… wait — mapping: clay+not sand → clay. Seed two beds/plants identical except bed soil `Clay` vs `Sandy` (both with watering history 2 days ago, no tap): Why?/detail predicted moisture for clay > sand (assert via plant detail text or status difference — implementer picks the stable DOM surface the existing Why? detail exposes; if none exposes moisturePct, assert via `wateringPredict` exposed result in page evaluate — prefer DOM).
- Container inherit: plant in Container-kind bed (no explicit field) predicts drier than identical plant in In-ground bed.
- Override: same plant with modal set to *In ground* predicts like in-ground despite Container bed.
- Form round-trip: set Container + Mulch Yes in modal, save, reopen → selects show the choices; stored plant has `container:true, mulch:true`; moisture prediction reflects both (wetter than container-only twin).
- Regression: existing watering/today specs green (no-tap/no-history fallback untouched).

## 7. Out of scope

Bed-level mulch field; soil-text structured enum in bed form (free text stays); changing engine factors; water overlay on plot.

## 8. Risks

- Soil free-text heuristics misclassify exotic texts (“clay-sand mix” → loam by the not-sand rule for clay branch: contains clay AND sand → falls to else → loam, intended middle).
- `garden-ai-soil-v1` parse on every predict call — mitigated by raw-string cache.
- Clone passed to predict must not mutate stored plant — shallow spread is copy-on-write safe for reads.
