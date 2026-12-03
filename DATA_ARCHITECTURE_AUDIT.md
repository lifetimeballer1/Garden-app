# Virtual Garden 2.0 — Existing Data Architecture Audit

Audit date: 2026-12-03
Repository: lifetimeballer1/Garden-app
Audited ref: chat-gbt

## Executive summary

The application is a local-first, plain-JavaScript PWA with three principal localStorage domains plus a legacy migration surface. The existing 2D visual garden does not maintain a separate placement database: plant placements are stored on canonical plant records and point to bed IDs/names in the soil store. Preserve this design unless tests demonstrate a specific limitation.

Do not introduce a new database, framework, or consolidated store as the first architecture change. First establish tested read/write contracts across the current stores and backup importer/exporter.

## Current storage inventory

| Storage key | Owner/module | Current shape / responsibility |
|---|---|---|
| `garden-ai-v6` | `index.html` main app | Primary garden state: settings, plants, rain, water, journal, completed-task map, weather payload and weather freshness timestamp. |
| `garden-ai-soil-v1` | `garden-soil.js` | Soil workspace: beds, soil tests, organic inputs, compost records, manure records and seasonal checklist state. |
| `garden-ai-enhancements-v1` | `garden-enhancements.js` | Extended records: fertilizer, amendments, pests, harvest, seeds, reminders, photos, journal and plant metadata. |
| `garden-ai-toolkit-v2/v3` | legacy migration | Older enhancement/toolkit payloads adopted when the consolidated enhancement store is empty. |
| `garden-ai-v1...v5` | legacy migration | Older primary garden-state keys read when the current v6 key is absent. |

The reset flow currently clears the primary v6 key, legacy garden v1-v5 keys, enhancement and toolkit keys, and the soil key. Keep this list synchronized with any new persistent module.

## Important relationships already implemented

### Garden and crop records

- The main state stores the active `plants` array.
- Garden enhancement records reference plant IDs/names and extend plant metadata without replacing the main plant records.
- Crop library metadata is supplied by the static `GV4.DB` and `GV6` seed-kit registry; adding a crop creates a plant record in the main state.
- The seed kit currently registers varieties and exposes grouping, family, companion, row-spacing and planting-plan helpers. It is not a separate authoritative seed database.

### Soil beds and 2D garden placements

- Soil beds are stored in `garden-ai-soil-v1.beds`.
- Beds receive stable IDs when loaded if older records do not already have IDs.
- The visual garden uses a 12-inch grid based on bed dimensions.
- Plant placement is stored directly on main plant records, using fields including `plotBed`, `plotBedId`, `plotCell`, `plotSlot`, `plotKey` and spacing metadata.
- The planner resolves placements by stable bed ID, with a legacy bed-name fallback. A one-time claim step stamps IDs onto older name-based placements.
- This means Garden, Water and Soil can continue to use the same plant records. Do not add a second map-only plant collection.

### Compost and organic resources

There are currently two distinct-looking compost representations:
- `garden-ai-soil-v1.compost` is part of the Soil workspace record set and is included in the full backup.
- `garden-ai-v6.settings.piles` is used by the v5 wood-chip/compost pile tracker.

Before adding another compost or resource schema, determine whether these represent different workflows (compost batches vs. tracked piles) or overlapping records. If they overlap, define a compatibility/read-through plan; do not merge or delete either store without sample-data migration tests.

### Enhancement and input records

- The enhancement store consolidates older toolkit v2/v3 records.
- v4 input logs reuse the enhancement store so those records are included in the full backup.
- The separate soil store holds bed tests, organic inputs, compost and manure records.

Avoid creating a third input log or duplicate amendment history. Document which module owns each record and which screens read it.

## Backup and restore

The full Garden AI backup is version 5 and exports:
1. Main garden state.
2. Enhancement state.
3. Soil state, including an explicit empty snapshot if the soil store does not exist.

Restore normalizes enhancement and soil sections, supports older backup shapes, asks before replacing records, attempts rollback if a storage write fails, and reloads modules after success.

The existing standalone soil export is version 1. Preserve its import compatibility if it remains a supported user workflow.

Before any schema change, test:
- v5 full backup round-trip with representative records from all three stores;
- v4 and older supported backups;
- standalone soil backup import;
- absent soil section vs. explicit empty soil section;
- malformed JSON and malformed sections;
- user cancellation;
- storage write/quota failure and rollback;
- reload persistence after restore.

## Key architectural risks and opportunities

1. **Multiple stores are intentional but weakly typed.** Establish module-level read/write contracts and schema validators before centralizing storage.
2. **Compost concepts may overlap.** Map their workflows and fields before adding a unified inventory.
3. **Date semantics differ by data type.** Keep date-only garden events in local calendar format; retain UTC timestamps for export metadata and actual instants.
4. **Stable IDs matter.** Beds and plants should be related by stable IDs; names are display labels, not primary keys.
5. **The AI must be read-only by default.** Recommendations should cite the source records they used and require explicit user action before changing tasks, quantities or garden records.
6. **Offline remains foundational.** Weather/AI integrations may be unavailable; locally saved garden, soil, compost and map records must remain usable.
7. **The current smoke test is mostly static.** It parses scripts and checks source wiring but does not exercise localStorage behavior, DOM interactions, backup round-trips, or actual service-worker cache updates.

## Recommended next engineering slice

Build a small, testable data-contract layer around the existing stores without changing their keys or payloads:
- Read current primary, soil and enhancement state through explicit adapters.
- Return normalized, read-only context objects for downstream features.
- Preserve source key, record ID, timestamp/date and provenance for every field.
- Distinguish absent, empty, stale and invalid values.
- Add fixture-based tests using representative legacy and current backup payloads.
- Keep writes routed through existing module APIs until a separately reviewed migration is justified.

Only after these tests pass should the shared AI context builder consume the adapters.

## GitHub branch and release note

PR #6 (Garden AI quality and intelligence overhaul) is already merged into `main` as a squash/merge release. The working branch still has a separate history from that merge and has diverged from `main`. Do not force-update or reset `chat-gbt`. Before the next code PR, create a reviewed branch synchronization strategy that preserves the current plan commit and avoids reintroducing the already-merged GUI/backup diff.

The product plan remains on `chat-gbt`. No production merge is performed by this audit.
