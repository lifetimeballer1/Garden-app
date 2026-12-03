# Plant Catalog — Design Spec

- **Date:** 2026-12-03
- **Status:** Draft for user review
- **Repo:** Garden-app (`lifetimeballer1/Garden-app`)
- **Path classification:** Architectural (new data subsystem and new add-plant flow)

## 1. Context and problem

The app already contains a 25-crop plant library in `garden-v4.js` (`DB`, a positional array). `gv4Lib()` renders it under **More → Plant library** and `gv4Add()` one-tap-adds a crop with sensible defaults. However:

- The primary **"＋ Add a crop"** buttons on Today and Garden open `plantModal()`, a blank form requiring the user to type name, emoji, root depth, interval, sun, stage and notes.
- The library is buried two levels deep in More.
- The data is a positional array that is hard to read and extend.
- The planting calendar (`gv4Cal()`) reads the same array, so any future catalog must not create a second source of truth.

**Goal:** make a curated catalog the normal way to add a plant, so a common crop can be added with one tap and no typing, while manual entry remains available for unusual plants.

## 2. Goals and non-goals

### Goals
1. A single curated catalog of ~50 common edible garden crops suited to Zone 7b/8a.
2. One-tap add from every "Add a crop" entry point, with all existing plant fields prefilled.
3. A searchable, categorised picker and a per-plant reference view.
4. One source of truth shared by the picker, the v4 library button and the planting calendar.
5. Fully offline — the catalog ships with the app and is service-worker cached.
6. No change to storage keys, saved-state schema, weather logic, task logic or watering scores.

### Non-goals
- Cloud sync, accounts, or user-contributed catalog entries.
- Photos/images, ornamentals, cover crops, or AI-generated care plans.
- Editing the default preset values in the UI before adding (manual entry covers this).
- Extracting the inline CSS into a separate stylesheet (deferred from earlier phases).

## 3. Decisions made with the user

| Topic | Decision |
|---|---|
| Relationship to v4 library | Unify and expand: new catalog owns the data; v4 becomes a consumer |
| Catalog scope | ~50 food crops (vegetables, herbs, small fruits) |
| Add behavior | One tap, add instantly; "Edit" remains available afterward |
| Data location | Static file in the repo, precached by the service worker |
| Extra reference data | Keep it; show it in a Details view, do not require typing it |
| Entry points | All add buttons plus More → Plant library |
| Duplicates | Mark as "Added", disable, and block in code |
| Approach | New `plant-catalog.js` module, rewire entry points, v4 derives from it |

## 4. Architecture

### 4.1 New module: `plant-catalog.js`

Loaded with `<script defer>` **before** `garden-v4.js` in `index.html`. Wrapped in an IIFE, sets `window.PlantCatalog`, and reads host globals (`S`, `save`, `render`, `toast`, `open`, `close`) lazily at call time, matching the pattern used by `garden-v4.js` and `garden-v5.js`.

Public API:

| Function | Purpose |
|---|---|
| `all()` | Return the catalog array (read-only by convention) |
| `find(id)` | Return one record or `null` |
| `categories()` | Ordered category labels used by the chips |
| `preset(id)` | Return an object with exactly the fields a `S.plants` entry needs |
| `add(id)` | Duplicate-check, push preset onto `S.plants`, `save()`, `render()`, toast, return boolean |
| `isAdded(id)` | Normalized-name check against current `S.plants` |
| `openPicker()` | Render the picker sheet through the host `open()` |
| `details(id)` | Render the reference sheet through the host `open()` |
| `rowsForV4()` | Return records mapped to v4's existing positional `DB` shape |

### 4.2 Data model

Each record is a named object. Required fields:

```js
{
  id: 'tomato', name: 'Tomatoes', emoji: '🍅',
  category: 'Fruiting',                 // one of categories()
  depth: 18, interval: 2,               // root depth (in), watering interval (days)
  sun: 'Full sun', moisture: 55,        // starting saved moisture (%), sun exposure
  stage: 'Planned',                     // starting growth stage
  spacing: 24,                          // in
  phLo: 6, phHi: 6.8,
  germDays: 7, harvestDays: 75,
  sowInWeeks: 6,                        // weeks before last frost; 99 = direct sow
  sowOutWeeks: 2,                       // weeks after last frost
  waterPerWeek: 1.5,
  notes: '…'                            // concise care note, prefilled into plant.notes
}
```

`preset(id, zone)` returns only `name, emoji, depth, interval, sun, stage, moisture, notes` — the exact fields the existing `S.plants` objects use. Therefore **no storage-key or state-schema change** occurs. All numeric values are passed through the app's existing `clampNum`/`finNum` helpers before being saved.

### 4.3 Planned crop list (50)

Existing 25: tomato, cucumber, zucchini, bell pepper, serrano pepper, green bean, beet, broccoli, Brussels sprout, cabbage, carrot, cauliflower, celery, sweet corn, eggplant, kale, lettuce mix, spinach, onion, radish, cantaloupe, watermelon, strawberry, basil, bok choy.

Added 25: asparagus, garlic, leek, shallot, potato, sweet potato, pumpkin, butternut squash, okra, English pea, snow pea, sugar snap pea, arugula, cilantro, dill, parsley, mint, oregano, thyme, rosemary, turnip, parsnip, blueberry, raspberry, blackberry.

Categories: Fruiting, Leafy, Roots, Herbs, Legumes, Brassicas, Alliums, Small fruits, Other. Every crop belongs to exactly one category. Numeric and text values are hand-curated from common extension-style guidance for Zone 7b/8a and are treated as planning estimates, not guarantees — the app's existing advisory disclaimers apply.

### 4.4 Avoiding duplicate data

`garden-v4.js` stops defining its own `DB` literal. Instead:

```js
var DB = window.PlantCatalog.rowsForV4();
```

`gv4Lib()` becomes `window.PlantCatalog.openPicker()`; `gv4Add(i)` becomes `window.PlantCatalog.add(DB[i].id)`. `planFor()`, `gv4Cal()`, `gv4Inputs()` and `gv4Soil()` keep working against the derived rows. There is no fallback copy: v4 depends on the catalog file, which is local and precached.

`rowsForV4()` must return v4's existing 14-column positional shape exactly: `[id, name, emoji, depthIn, spacingIn, sun, phLo, phHi, germDays, matDays, inWksBeforeLastFrost, outWksAfterLastFrost, waterInWk, notes]`. The `99` sentinel for `inWksBeforeLastFrost` still means direct sow.

## 5. UI flow

### 5.1 Picker sheet

Rendered with the host `open()` so the existing focus trap, Escape handling and grab handle apply.

- Heading "Add a plant"; subtitle "Pick from common garden crops · Zone 7b/8a".
- Labelled search input filters by name or category.
- Category chips (All + the nine categories) are real buttons with `aria-pressed`.
- Result rows: emoji tile, name, one-line summary (`root depth · sun · days to harvest`), a **Details** button and an **Add** button.
- `Add` calls `PlantCatalog.add(id)`; on success the row becomes "Added" and disabled, and a toast confirms.
- Footer link **"Can't find it? Add custom"** calls the existing `plantModal()`. Manual entry stays available but demoted.

### 5.2 Details sheet

- Emoji, name, category.
- Facts: spacing, pH range, germination days, days to harvest, water per week.
- Zone-aware sowing windows via `GV4.frostFor()` with the saved zone: "Start indoors ~Feb 8 / out ~Apr 5", or "Direct sow ~Apr 12" for direct-sown crops.
- Care notes.
- Buttons: **Add to garden** (same `PlantCatalog.add`) and **Back** (reopens the picker).

### 5.3 Entry points

- Today's "＋ Add a crop" → `PlantCatalog.openPicker()`
- Garden's "＋ Add a crop" → `PlantCatalog.openPicker()`
- Garden's empty-state "＋ Add your first crop" → `PlantCatalog.openPicker()`
- More → Plant library (`gv4Lib`) → `PlantCatalog.openPicker()`
- `plantModal()` remains reachable via "Add custom" and from Edit actions, unchanged.

## 6. Error handling

- **Duplicates:** `isAdded()` compares normalized (lowercase, trimmed) names; `add()` rechecks before pushing and toasts "Already in garden".
- **Bad data:** every numeric preset is clamped with existing helpers; strings are escaped with the app's `esc()` before insertion into HTML.
- **Missing globals:** host functions are resolved at call time; a missing `toast`/`render` is skipped rather than throwing.
- **Unknown ID:** `find()` returns `null`; `add()` and `details()` no-op with a toast.
- **Zone/frost:** `GV4.frostFor` access is guarded; fallback text "after last frost" is used.
- **Storage:** existing `save()` already catches quota/permission failures.

## 7. Files touched

| File | Change |
|---|---|
| `plant-catalog.js` (new) | 50 records, API, picker and details UI, v4 row mapping |
| `index.html` | Script tag before v4; three `onclick` changes; appended CSS using Phase 1 tokens |
| `garden-v4.js` | `DB` derived from catalog; `gv4Lib` and `gv4Add` delegate |
| `sw.js` | Precache `plant-catalog.js`; cache `garden-ai-v23` → `garden-ai-v24` |

Estimated added weight: ~20 KB of JS. Existing Phase 1 asset budget was ≤120 KB added; this stays well within it.

## 8. Testing

1. Static: `node --check` on all JS files, including `plant-catalog.js` and the inline script in `index.html`.
2. Structure: 0 CSS brace imbalance, 0 undefined `var(--…)` references, all 50 records have every required field and unique IDs/names.
3. Headless Edge over local HTTP at 390 px and 1280 px:
   - Picker opens from Today, Garden, empty-state button and More → Plant library.
   - Search narrows results; category chips filter correctly.
   - Details opens and Back returns to the picker.
   - Adding a plant increases `S.plants` by one and the new entry contains all preset fields.
   - A second add of the same plant is blocked and the row shows "Added".
   - "Add custom" opens the original blank form.
   - The planting calendar still lists crops after the v4 rewiring.
   - Service worker cache `v24` contains `plant-catalog.js`.
   - No horizontal overflow at either width.
4. Regression: storage keys, state shape, weather logic, task generation and watering scores unchanged.

## 9. Implementation sequence

1. Create `plant-catalog.js` with the data records and pure API (`all`, `find`, `categories`, `preset`, `rowsForV4`).
2. Add picker/details UI and `add()` to the same module.
3. Rewire `index.html` entry points and append CSS.
4. Rewire `garden-v4.js` to derive `DB` and delegate library/add.
5. Update `sw.js` precache and cache version.
6. Run the test plan above.

A detailed implementation plan will be produced with the `writing-plans` skill after this spec is approved.
