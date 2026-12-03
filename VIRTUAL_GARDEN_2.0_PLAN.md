# Virtual Garden 2.0 — Product and Implementation Plan

Status: approved product direction; implementation begins with repository audit and release-quality gates.

## Product vision

Virtual Garden is a mobile-first, local-first gardening and homestead management platform. It combines expert agricultural guidance, a connected record of the user's land and activities, practical resource management, and an interactive 2D garden map.

The application must recommend useful actions, explain why they are appropriate, distinguish measured facts from estimates, and learn from recorded outcomes. It is not a generic chatbot or a set of disconnected gardening tools.

## Fixed product decisions

- AI depth: expert agricultural advisor.
- Visualization: interactive 2D overhead garden map; no 3D implementation in this roadmap.
- Post-GUI priority: balanced development across AI intelligence, soil/compost management, and 2D visualization.
- Experience: mobile-first, accessible, responsive, offline-capable where practical.
- Data: preserve the existing local-first storage and backup formats; use additive, versioned migrations.
- Architecture: retain the existing stack and conventions unless an audited technical need justifies a change.

## Existing capabilities to preserve

The current application already includes Today/Garden/Soil/Water/More navigation; weather and watering guidance; crop and plant tracking; garden journal; seasonal soil coaching; soil tests; beds and bed-linked planning; compost, manure and organic-input tracking; seed library and planting calendar; harvest tracking; backup/restore; PWA/offline shell; and a visual garden planner.

The current visual garden is already a functional 2D bed planner: it uses existing soil-bed dimensions, a 12-inch grid, crop spacing and companion/keep-apart hints, multi-plant cells, crop planning by rows/columns, persistent plant records, move/remove/mark-planted actions, and crop-coloured marks with rulers. Extend this implementation; do not replace it with a parallel map or data store.

## Architecture target

Keep the application modular and compatible with the current plain-JavaScript/PWA architecture.

1. Shared domain/data interfaces: garden settings, beds, crops/plants, planting plans, soil tests, amendments, compost piles and activities, weather observations, watering/rain logs, inventory, harvests, tasks, recommendations, and map placements.
2. Intelligence layer: context builder, agricultural knowledge/evidence, recommendation generation, priority ranking, explanation/confidence, and outcome feedback.
3. Feature modules: Today, Garden/Crops, Soil, Compost, Water/Weather, Inventory/Harvest, Calendar/Tasks, and 2D Garden Map.
4. Persistence layer: existing local stores remain authoritative until a deliberate, tested migration is approved. New records use stable IDs, explicit units, local-calendar date handling where appropriate, and additive versioned schemas.
5. Integration layer: existing Open-Meteo weather integration and current app services are reused. AI/network features must fail gracefully and never block core offline garden workflows.

Do not reorganize the repository into a new framework or move files merely to match a proposed folder diagram. Establish clear module boundaries in the existing structure first.

## Agricultural intelligence requirements

Every recommendation should include:
- action and relevant garden object;
- reason and supporting observations;
- source/evidence references where technical claims are made;
- confidence/uncertainty;
- priority and suggested timing;
- completion/outcome state.

The engine must distinguish user-entered measurements, sensor/provider observations, derived calculations, and estimates. Missing or stale data must remain missing/stale, never be interpreted as a positive reading. Do not invent soil values, nutrient rates, crop diagnoses, weather, or completed actions. Prefer land-grant extension, USDA, and other reputable agricultural references. Avoid unnecessary watering, fertilizer, and pesticide recommendations.

## Milestones and exit gates

### M0 — GUI and reliability release gate
- Complete outstanding GUI verification: primary and secondary navigation, all dialogs and close/cancel/save actions, keyboard/focus behavior, iPhone safe areas and scrolling, responsive layouts, and visual garden interactions.
- Verify backup export/import round-trip, reset behavior, offline/PWA update, and existing soil/crop/compost/harvest workflows.
- Improve automated regression coverage where the repository can test behavior reliably.
- Exit only when automated checks pass and browser/device/manual QA is recorded. Static syntax checks alone are insufficient.

### M1 — Repository and data foundation
- Audit every current data store, read/write path, backup payload, script load order, and service-worker cache entry.
- Document canonical records and relationships without duplicating existing stores.
- Add compatibility tests before any schema changes.
- Exit: old records remain readable and full backup/restore round-trip succeeds.

### M2 — Shared garden intelligence
- Build a context assembler that retrieves only relevant garden, soil, crop, compost, weather and history records.
- Add evidence-aware recommendation contracts, confidence/uncertainty, priorities and explanations.
- Connect recommendations to existing Today tasks without silently creating or completing records.
- Exit: scenario tests demonstrate recommendations are grounded in saved data and stale/missing inputs are handled safely.

### M3 — Soil, compost and resource integration
- Connect bed-specific soil tests, amendments, compost maturity observations and available inventory.
- Add resource quantities and usage history only where the current data model cannot already represent them.
- Exit: recommendations use the correct bed/pile/material and preserve units and history.

### M4 — 2D garden map refinement
- Extend the current visual garden: property/area overview, multiple beds, crop placement, crop/soil/task overlays, seasonal planning and accessible touch controls.
- Keep map placements linked to canonical plant and bed records.
- Exit: map changes persist, synchronize with Garden/Soil/Water, and do not corrupt existing placements.

### M5 — Crop, weather and adaptive planning
- Add lifecycle and diagnosis improvements, weather-aware watering/planting guidance, and adaptive calendar dependencies.
- Diagnosis must communicate uncertainty and request additional observations when necessary.
- Exit: tests cover representative seasonal, rainfall, frost, crop and stale-weather scenarios.

### M6 — Homestead production and analytics
- Connect seed/supply inventory, harvests, preservation records and resource consumption.
- Add bed/crop/season comparisons with explicit units and no unsupported conversions.
- Exit: totals reconcile to source records and reports label estimates clearly.

After M0/M1, M2, M3 and M4 proceed as coordinated workstreams with shared interfaces and frequent integration. Do not build isolated subsystems that later require duplicate records.

## Quality and acceptance criteria

- All existing primary and secondary navigation and modal actions work.
- Existing garden, crop, soil, compost, manure, weather, watering, journal, seed, harvest and backup workflows remain functional.
- No data loss across reload, migration, reset confirmation, export/import, or offline use.
- Existing and older supported backups remain restorable.
- Local dates do not shift due to UTC conversion.
- Soil tests preserve exact values, ratings, units and lab recommendations.
- Map placements remain linked to stable bed and plant IDs.
- AI output never invents measurements or asserts uncertain diagnoses as facts.
- Mobile touch targets, keyboard use, screen-reader labels, reduced motion and responsive layouts are checked.
- Performance is measured on realistic larger gardens; expensive history and map rendering are bounded/cached.
- Every milestone has automated tests plus documented manual QA appropriate to the changed workflows.

## GitHub workflow — mandatory

Repository: lifetimeballer1/Garden-app

- Production branch: main.
- Working branch: chat-gbt.
- Inspect current refs and diffs before editing.
- Never commit development work directly to main.
- Preserve existing unmerged work; do not force-push, reset, or overwrite branch history.
- Use small, focused commits on chat-gbt.
- Run the repository's static checks and relevant regression tests after each meaningful change.
- Review the diff and CI results before opening/updating a PR.
- Merge into main only after the acceptance gates pass and the user has had the agreed preview opportunity.
- Verify the deployed build after merge; do not equate a successful static workflow with successful deployment or iPhone QA.

## Initial audit findings (2026-12-03)

- Repository and chat-gbt branch were located.
- The branch contains substantial GUI, soil, crop, seed-kit, backup/restore, quality-check and 2D visual-garden work.
- `.github/workflows/garden-quality.yml` runs `node tests/smoke-checks.js` on pushes to main/chat-gbt and PRs to main.
- The static smoke checks cover inline/external JavaScript parsing, local script references, manifest JSON, core screens/navigation, modal API wiring, local date defaults, reset stores, and backup/restore safeguards.
- `QUALITY_OVERHAUL.md` explicitly records browser/device interaction, real backup round-trip, offline/PWA, performance and real-iPhone QA as outstanding. Do not claim those have passed without evidence.
- The current visual garden already has substantial 2D functionality; the next work should improve reliability and integration, not rebuild it.
- The GitHub compare reports chat-gbt and main have diverged (chat-gbt 29 commits ahead and 2 behind at audit time). Do not reset or force-update either branch. Inspect and safely reconcile the two main-side commits before relying on a new PR diff.
- A successful static workflow was observed on main commit `5f32f0e57cb8d51935521f3f3127e9c03dcce031` (run #49). This is not evidence of browser, offline, performance or iPhone acceptance.

## Immediate next actions

1. Finish the M0 audit and establish which manual checks can be performed in the available environment.
2. Safely reconcile branch divergence without rewriting history.
3. Confirm the current CI run on the working branch.
4. Add targeted tests for high-risk existing flows before changing application behavior.
5. Begin M1 with a data-store and backup compatibility map.
