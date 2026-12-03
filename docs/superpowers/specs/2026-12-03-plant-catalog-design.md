# Plant Picker Unification — Design Spec (revised)

- **Date:** 2026-12-03
- **Status:** Approved direction; revised after new remote work was discovered
- **Repo:** Garden-app (`lifetimeballer1/Garden-app`)

## 1. Context and revision

The original spec proposed a new 50-record `plant-catalog.js`. After that spec was written, four commits landed on `main` adding **`garden-seedkit.js`**: a 40-variety database with root depth, spacing, sun, pH, germination, days to maturity, sow/harvest windows, water, harvest instructions and variety notes, grouped by plant family. It already provides a picker (`gv6Kit()`), one-tap add (`gv6Add()`), duplicate checking, a Today card, fall windows and companion notes, and registers every variety into `GV4.DB`.

Together with `garden-v4.js`'s 25 base crops, `GV4.DB` now holds **64 plants** with complete presets (25 + 40 − 1: Bok Choy exists in both datasets, so the seed kit's registration skips the duplicate). The actual gap is that Today and Garden's **"＋ Add a crop"** buttons still open the blank `plantModal()` form.

Building a third dataset would duplicate the seed kit and violate the single-source-of-truth goal. **The revised design adds no new plant data.** It adds one picker module over the existing datasets.

## 2. Goals and non-goals

### Goals
1. One searchable, categorised picker over the 64 existing plants.
2. All "Add a crop" entry points open that picker; manual entry stays as "Add custom".
3. One-tap add reusing the existing `gv4Add`/`gv6Add` implementations — no new add logic.
4. Details view showing the reference data already present in the records.
5. Fully offline: the new module is local and service-worker cached.
6. No new plant records; no storage-key, state-schema, weather, task or watering changes.

### Non-goals
- No new data file, no rewrites of `garden-v4.js` or `garden-seedkit.js`.
- No cloud sync, user-contributed entries, photos, or ornamentals.
- No CSS extraction; styles stay inline in `index.html` as agreed.

## 3. Decisions

| Topic | Decision |
|---|---|
| Relationship to existing data | Unify over `GV4.DB` + `GV6.flat`; add no new dataset |
| Catalog scope | The 64 plants already shipped (25 v4 crops + 40 seed-kit varieties) |
| Add behavior | One tap, instant add via existing `gv4Add`/`gv6Add` |
| Data location | Existing local JS modules; new file contains UI only |
| Reference data | Shown in a Details view, never typed |
| Entry points | Today, Garden, empty-state button, More → Plant library, Today seed-kit card, More seed-kit card |
| Duplicates | Existing duplicate checks; row shows "Added" and is disabled |
| Approach | New `plant-picker.js` module, override `gv4Lib`/`gv6Kit` to delegate to it |

## 4. Architecture

### 4.1 New module: `plant-picker.js`

Loaded with `<script defer>` **after** `garden-seedkit.js`, so `GV4.DB` has all 64 rows registered. IIFE, sets `window.PlantPicker`, reads host globals lazily like the other modules.

Public API:

| Function | Purpose |
|---|---|
| `open()` | Render the unified picker through `openSheet()` |
| `details(key)` | Render the reference sheet for one plant |
| `add(key)` | Delegate to `gv4Add(v4Index)` or `gv6Add(flatIndex)` |
| `isAdded(name)` | Normalized-name check against current `S.plants` |
| `entries()` | Build the unified, categorised list from `GV4.DB` and `GV6.flat` |

### 4.2 Unified entries

Each entry is derived, not authored:

```js
{ key, name, emoji, category, row, v4Index, seedIndex, summary }
```

`row` is the existing 14-column `GV4.DB` row. `seedIndex` is set when `GV6.flat` has a matching `k`, enabling richer Details. `category` is derived from a deterministic keyword map over the name (Herbs, Small fruits, Legumes, Alliums, Brassicas, Roots, Leafy, Fruiting, Other); `GV6` family labels are used as a hint when present. `summary` is `root depth · sun · days to harvest` from the row.

### 4.3 Delegation, not duplication

- `add(key)` finds the seed-kit entry by `k`; if found calls `gv6Add(flatIndex)`, otherwise `gv4Add(v4Index)`. Both existing functions already duplicate-check, push a preset-filled plant, save, render and toast.
- After load, `window.gv4Lib` and `window.gv6Kit` are replaced with `PlantPicker.open`. Because `gv4Add()` ends with `window.gv4Lib()` and `gv6Add()` ends with `window.gv6Kit()`, the unified picker stays open after an add.
- Existing seed-kit UI buttons that call `gv6Kit()` (Today card, More card, Back buttons) therefore open the unified picker too.
- `GV4.planFor(row, zone)` supplies sowing windows in Details for every row; seed-kit entries additionally show harvest instructions.

## 5. UI flow

### 5.1 Picker sheet

- Heading "Add a plant"; subtitle "64 crops and varieties · Zone 7b/8a".
- Labelled search input filters by name or category.
- Category chips (All + nine categories) are real buttons with `aria-pressed`.
- Result rows: emoji tile, name, one-line summary, a **Details** button and an **Add** button.
- Add calls `PlantPicker.add(key)`; on success the row becomes "Added" and disabled, with a toast from the existing add function.
- Footer link **"Can't find it? Add custom"** calls `plantModal()`.
- Footer links to `gv6Companions()` and `gv4Cal()` keep existing reference views reachable.

### 5.2 Details sheet

- Emoji, name, category.
- Facts from the row: spacing, pH range, germination days, days to harvest, water per week.
- Zone-aware sowing windows via `GV4.planFor()` and the saved zone.
- Care notes; for seed-kit entries also harvest instructions.
- Buttons **Add to garden** and **Back** (reopens the picker).

### 5.3 Entry points

Today "＋ Add a crop", Garden "＋ Add a crop", Garden's empty-state button, More → Plant library, and both seed-kit buttons all open the unified picker. `plantModal()` is reached via "Add custom" and Edit actions only.

## 6. Error handling

- `GV4`/`GV6` may be unavailable: picker shows a short "Plant data is still loading" message rather than throwing; a `window.load` retry rebuilds the list.
- Duplicate checks remain in the existing add functions; `isAdded()` only controls the disabled label.
- All interpolated text is escaped with the app's `esc()`.
- Unknown keys no-op with a toast.
- Zone/frost lookups are guarded; fallback "after last frost" text is used.
- Storage failures stay inside the existing `save()`.

## 7. Files touched

| File | Change |
|---|---|
| `plant-picker.js` (new) | Unified picker and details UI, category mapping, delegation (~10 KB) |
| `index.html` | Script tag after `garden-seedkit.js`; three `onclick` changes; appended CSS using Phase 1 tokens |
| `sw.js` | Precache `plant-picker.js`; cache `garden-ai-v39` → `garden-ai-v40` |

`garden-v4.js` and `garden-seedkit.js` are **not edited**. No new asset weight beyond ~10 KB of JS and ~2 KB of CSS.

## 8. Testing

1. `node --check` on all JS files and the inline script.
2. CSS brace balance and undefined-variable check.
3. Headless Edge over local HTTP at 390 px and 1280 px:
   - Picker opens from all entry points and lists 64 plants.
   - Search and category chips filter correctly.
   - Details opens, shows zone-aware windows and returns via Back.
   - Adding a plant increases `S.plants` by one with all preset fields; a second add is blocked and shows "Added".
   - "Add custom" opens the original blank form.
   - Seed-kit family view, companions, calendar and Today card still work through the delegated globals.
   - Service worker cache `v40` includes the new module; no horizontal overflow at either width.
4. Regression: storage keys, state shape, weather, tasks and watering scores unchanged.

## 9. Implementation sequence

1. Create `plant-picker.js` with entry building, category map, add delegation and picker/details UI.
2. Add the script tag and rewire the three add buttons in `index.html`; append CSS.
3. Update `sw.js` precache and cache version.
4. Run the test plan.
