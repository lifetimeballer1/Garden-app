# Code modularity — audit and boundaries

Swarm slice "code modularity" (term 28), audited against main `bd131b2`.
Standard: small files with clear jobs; pure engines separable and
testable; no god-files growing unchecked. No build step and no framework
rewrite — the app is plain script tags, and this document is the contract
that keeps that architecture honest.

## What the audit found

Sizes at audit time (bytes):

| File | Size | Shape |
|---|---:|---|
| `index.html` | 144,367 | ~52.8k CSS + ~86.7k inline host JS + markup: the real god-file |
| `garden-plot.js` | 104,766 → 99,636 | Visual bed: rendering, drag, planner, overlays (39 `window.*` assignments) |
| `garden-soil.js` | 57,349 | Soil UI + records (36 `window.*` assignments) |
| `garden-enhancements.js` | 49,269 | Command Center + backup/restore UI (51 `window.*` assignments) |
| `garden-todo.js` | 40,319 | Pure to-do engine **plus** host `tasks()` wiring in the same factory |
| `garden-seedkit.js` | 37,444 | 40-variety data table + kit UI |
| `garden-seasons.js` | 21,138 | Pure engine (UMD) |
| `garden-intelligence.js` | 19,052 | Pure rules, but window-only (not Node-loadable) |

The good pattern already exists and is worth naming: eight engines are
pure UMD modules (`garden-features`, `garden-location`, `garden-backup`,
`garden-calendar`, `garden-seasons`, `garden-watering`,
`garden-bed-verdict`, and now `garden-sun`) — no DOM, no storage,
`module.exports` for Node unit tests, one `window.Garden*` global in the
browser. Everything else is a UI module: an IIFE that reads host state
(`window.S`, `window.save`, `window.render`, the shared modal) and
publishes `window.*` handlers for inline `onclick` attributes. That split
is the boundary; the problems are where it leaks:

1. **Pure maths trapped in UI files.** The sun/shade engine (declination,
   shadow geometry, shade warnings) lived inside `garden-plot.js`, so it
   could only be tested through a browser. Fixed by this slice (below).
2. **Window-only pure code.** `garden-intelligence.js` (19k of pure rules)
   and `garden-context.js` (read-only store adapter) attach to `window`
   only, so Node tests must stub a window via `vm`. They are one UMD
   wrapper away from the standard pattern.
3. **Mixed factory.** `garden-todo.js` is a pure engine whose factory also
   installs the host `tasks()` override when `window` exists. It works,
   but the engine cannot be loaded in Node without the wiring coming
   along (guarded, so harmless — still a boundary smell).
4. **Load order is implicit.** Six pure engines load synchronously before
   the inline host script; twelve UI modules load `defer` after it, in an
   order that encodes real dependencies (seedkit → plot → soil;
   context → intelligence → todo). Two pure engines (`garden-bed-verdict`,
   `garden-todo`) sit in the deferred group for historical reasons.
   Nothing checked any of this; a reordered tag would fail at runtime on
   a phone, not in CI. Now guarded (below).
5. **Globals are the API.** ~200 `window.*` assignments across the UI
   modules, many of them inline-handler names. That is the cost of the
   no-build design and is acceptable, but new code should publish one
   namespaced object (`window.GardenSun`, `window.GV7`) rather than loose
   handler names where it can.

## This slice: garden-sun.js extraction

The sun/shade engine moved verbatim from `garden-plot.js` to the new pure
`garden-sun.js` (`northOf`, `dayOfYear`, `stageFactorOf`, `sunAt`,
`sunVectors`, `shadeZones`, `pointInShadeZone`, `shadeWarningsFor`).
Host state stayed in the plot: saved latitude (`shadeLat`), chosen shade
date (`currentShadeDate`), plant positions (`posOf`/display positions),
crop heights (`kindHeight` × stage factor) and canopy radius
(`shadeDiscRadius`) are passed in as options/callbacks. The plot wrappers
keep the original names, signatures and defaults, so no call site changed
and `window.GV7` / `window.gv7Sun*` behave identically — pinned by golden
values captured from the pre-extraction code in `tests/unit/sun.test.js`.
`garden-plot.js` shrinks by ~5.1k; `garden-sun.js` loads with the other
pure engines before the inline host and is precached by the service
worker (cache `garden-ai-v89`).

## Guard tests

`tests/unit/modularity.test.js` pins the contracts, not file sizes:

- every pure engine touches no DOM/storage and loads in Node;
- the declination maths exists only in `garden-sun.js` (no re-duplication
  in the plot) and the plot delegates to it;
- every script `index.html` loads exists and is in the `sw.js` precache;
- load order: pure engines before the inline host, `garden-sun` and
  `garden-seedkit` before `garden-plot`.

File-size ceilings are deliberately **not** CI gates: a hard cap would
block legitimate feature work landing from other slices. Instead, treat
these as review triggers — if a change grows `index.html`'s inline script
or any file past ~60k, the review question is "what pure part can leave?"
not "how do we squeeze it in?".

## Ranked next extractions (not done here)

1. **`garden-intelligence.js` + `garden-context.js` → UMD.** Smallest,
   safest: same wrapper as the other engines, then direct Node unit tests
   replace the `vm` window stubs in smoke checks.
2. **`garden-todo.js` wiring split.** Move the host `tasks()` override out
   of the engine factory (a thin deferred UI module), leaving a pure
   engine like the rest.
3. **Seed-kit data vs UI.** `garden-seedkit.js` is mostly the 40-variety
   table and pure planning maths (`plan`, `comp`, `family`) with UI on
   top; the data+maths half is extractable, but `window.GV6` is read by
   plot, soil, season-archive and todo, so it needs a careful pass.
4. **`index.html` inline host.** The biggest win and the riskiest: extract
   in seams (theme, navigation, weather) only with e2e coverage per seam.
   Do not attempt as one move.
5. **Soil/enhancements pure cores.** Both mix records maths with modal UI;
   extract per-feature (e.g. compost C:N maths) when that feature is next
   touched, not as a standalone rewrite.
