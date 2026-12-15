# Garden AI 🌱

Personal garden dashboard — live weather, rain-aware watering, plant tracking, tasks, and a field journal. Local-first: your plants, rain, watering history, tasks, and notes stay on your device.

## Use it

- **Easiest:** open `index.html` in any modern browser. Core garden data works fully offline from a plain file open.
- **Best (PWA):** serve the folder over HTTP(S), then *Install* / *Add to Home Screen*:
  ```sh
  # any static server works, e.g.
  npx serve .
  # then open the printed URL on your phone or desktop
  ```
- Weather uses [Open-Meteo](https://open-meteo.com/) — no API key needed. It refreshes on open/return and when its cache is older than 30 minutes; the last forecast stays available offline.

## Make it yours

New gardens get a short setup on Today: location/zone, how much of the app to show ("Just the basics" keeps the seed kit and hides compost, the journal and season memory; "Everything" turns all four on), and adding a first crop. The setup card also states the deal plainly: free, no account, no ads, records stay on the device, works offline. After that, **More → Settings → Your garden** has on/off switches for optional features — compost, the seed kit, the field journal and season memory. Turning one off hides its cards, reminders and advice; it never deletes the saved records behind it, and turning it back on brings them back as they were. Existing gardens keep everything on by default.

## Location and frost dates

Setup and **More → Settings** accept a town or ZIP code (looked up with Open-Meteo only when you tap Find), device location, or exact coordinates under Advanced. Pick your USDA zone from the dropdown — the app does not guess it from your place, because it has no honest source for that. Both frost dates start as zone estimates and are yours to override; planting windows, the calendar, the soil season and the winter plan all follow your dates. "Last frost passed" / "First frost happened" logging suggests next year's date from what you actually saw. Forecast frost warnings are separate: they use the 10-day Open-Meteo forecast for your saved coordinates, are labelled stale after 36 hours, and never claim the season is frost-safe.

## Watering

Tap Dry / Good / Wet on Today to record how a crop's root zone feels — a saved observation, not a sensor reading. The watering engine combines your soil taps, watering history, logged rain (counted day by day, never double-counted on the day you watered or tapped), forecast rain, growth stage, and the bed's soil type, container/grow-bag and mulch settings. Each Water row and watering task says why. With no tap and no watering history the app asks you to check the soil instead of inventing a score; missing or stale data is shown as unknown, never as a good reading.

## Backup and restore

Your garden lives only on this device, so back it up: **More → Settings → Offline and records → Export full backup** writes one JSON file with the full record (plants, rain, watering, journal, soil, compost, seeds, archived seasons and settings). The app remembers when you last exported and gently nudges when records exist but no recent backup does. **Import backup** shows a preview first — exported date and record counts, current vs backup — before anything is replaced, and older backups still import. Harvest and journal also export as CSV, sowing/planting/harvest-window/frost dates export as an .ics calendar (estimates labelled; undated crops are counted, not guessed), and there is a printable season plan. Seed inventory status — owned, recorded out, none recorded, or unknown — shows in the plant picker, plant details and the print plan. Backup files are **not encrypted**; keep them somewhere private. "Reset local data" in More clears this device only and does not touch exported files. See [PRIVACY.md](PRIVACY.md).

## Season archive and rotation memory

At season's end, wrap up from **More → Records** (or the dismissible Nov–Jan card on Today): what grew in each bed, harvest totals pre-filled from the log, and an optional great/ok/skip verdict per variety, frozen as an archive. Confirming deletes nothing; clearing finished plants is a separate, off-by-default choice. Next season the plot planner warns — never blocks — before a plant family repeats in the same bed, and the variety picker shows last year's verdicts. Custom crops keep an honest unknown family and never trigger rotation warnings. The season-memory switch hides all of it while keeping the archives.

## Honest limits

- No account, no cloud, no sync: records are in this browser's local storage on this device. Clearing site data without a backup loses them.
- Weather and place lookup are the only network calls, and only to Open-Meteo; everything else works offline. A `file://` open has no service worker (see PWA notes below).
- Dates, spacing, neighbour pairings and watering calls are planning estimates from zone averages, variety data and your logs — the seed packet, your soil and your eyes take precedence.
- Moisture values are your saved taps and logs, not live sensor readings. The app does not diagnose pests or disease from photos.

## In development (not in the app yet)

Open pull requests, not shipped: a garden-visuals refresh, an auto-layout engine that plans beds from your seed packs and garden size, installability/meta and performance passes, colour/contrast, forms and search improvements. Nothing in this README depends on them; they will be documented here when they merge.

## Tests

```sh
npm test          # static smoke checks + unit tests (no install needed)
npm run test:e2e  # Playwright browser tests (needs `npm install` first)
```

## Release plan

[docs/RELEASE_PLAN.md](docs/RELEASE_PLAN.md) is the historical release plan; its CI, privacy and functional-gap steps have largely landed since it was written, so treat its status claims as dated. Current changes are in [CHANGELOG.md](CHANGELOG.md).

## PWA / offline notes

- `manifest.json` — app name, theme (`#11180f`), standalone display, `icon-192.png` / `icon-512.png` (maskable) + `icon.svg`.
- `sw.js` — precaches the app shell (HTML, manifest, icons, enhancement scripts), serves navigations offline with a toolkit-loader guard, passes weather API calls through with a cache fallback, and cleans up old caches on activate.
- Note: service workers require HTTP(S) — a `file://` open runs the app fine but without the worker. For the full installable/offline experience, use the static-server step above.

## Project layout

| File | Purpose |
|---|---|
| `index.html` | App UI + inline logic (single file, daylight/night themes) |
| `garden-enhancements*.js` | Command Center: growth, logs, alerts, seasonal overview and backups |
| `garden-v4.js` / `garden-v5.js` | Crop library, frost calendar, soil profile and winter wood-chip pile tracker |
| `garden-seedkit.js` | The 40-variety seed-kit library, grouped by plant family with zone-based sow and harvest windows |
| `garden-soil.js` | Soil-test records and lab recommendations, bed profiles, organic input log, compost manager, manure safety and USDA-frost-zone-aware seasonal soil-preparation coach |
| `garden-features.js` | Optional-feature switches (compost, seed kit, journal); defaults on, records preserved when off |
| `garden-location.js` | Place lookup shaping and your own frost dates (overrides + actual-frost log) |
| `garden-backup.js` | Backup preview counts, CSV export shaping, backup-nudge timing |
| `garden-bed-verdict.js` | One-glance per-bed verdict — workable, covered, fed, compost, manure — from saved records only; missing data stays unknown |
| `garden-watering.js` | Watering engine: soil taps, watering history, logged/forecast rain, soil/container/mulch factors, with a stated why |
| `garden-todo.js` | Season- and location-aware Today task list, ranked, each task stating its reason |
| `garden-plot.js` | Visual garden: beds drawn to scale, placements, spacing and keep-apart checks |
| `garden-seasons.js` / `garden-season-archive.js` | Season archive, rotation memory and variety verdicts (pure engine + UI) |
| `garden-context.js` / `garden-intelligence.js` / `garden-enhancements-v3.js` | Shared context, advice signals and enhancement modules |
| `garden-calendar.js` | .ics calendar export, printable season plan, seed-inventory status |
| `plant-picker.js` | Crop picker used by setup, Garden and the plot planner |
| `manifest.json` | PWA identity + icons |
| `sw.js` | Offline shell + cache management |
| `icon-192.png` / `icon-512.png` / `icon.svg` | Install + home-screen icons |

## Manual test

Historical checks kept for regression reference; service-worker cache versions named below are as of writing — the current cache is in `sw.js`.

1. `node -e "JSON.parse(require('fs').readFileSync('manifest.json','utf8'));console.log('manifest OK')"` — manifest parses.
2. `node --check sw.js && echo "sw.js OK"` — worker syntax valid.
3. Open `index.html` from disk — Today, Garden, Soil, Water and More render; Weather and Journal open from More and provide a clear return path. Confirm v4 and v5 tools still load.
4. In Soil, confirm fall/winter/early-spring tasks follow the current date and saved USDA frost zone; test Rogersville 7b/8a and a colder zone, mark tasks complete, reload, and verify this month's progress persists.
5. Open the existing v5 wood-chip pile tracker from the Soil coach; verify prior pile records remain visible.
6. Record a sample soil report with pH, buffer pH, organic matter, CEC, P/K/Ca/Mg, lab nutrient ratings and the lab's exact recommendations; save, reopen history and verify every value and unit is preserved.
7. Test on an iPhone in a western US time zone after 5 PM: all new soil log dates should show the local calendar day, not tomorrow's UTC date. Confirm age and manure countdowns use calendar days.
8. Add a bed, open the volume calculator, and confirm Custom area starts at 100 sq ft; select a saved bed and confirm its area fills in. Switch back to Custom area and confirm manual entry still works.
9. Log raw manure from the organic input form and confirm a matching conservative 120-day record appears in the manure safety tracker automatically.
10. Add compost temperature readings on multiple dates and confirm the recent readings remain visible after reload; do the same for the v5 wood-chip pile tracker.
11. Mark phosphorus as High or Very high and confirm the app warns against automatically adding manure, compost or phosphorus fertilizer. Confirm it does not invent a lime or fertilizer rate from pH alone.
12. Check the wood-chip guidance, fish-product vs fish-scrap warning, cow-manure herbicide carryover warning, and surface-mulch/no-dig advice.
13. Serve over HTTP, open DevTools → Application → Manifest + Service Workers — no errors, icons listed, app installable.
14. Go offline (DevTools → Network → Offline) and reload — shell and Soil workspace load from cache.


## Harvest tracking follow-up

- Harvest records now capture crop, bed, date, positive amount, explicit unit and optional notes.
- Existing legacy harvest notes remain readable and deletable; new structured records can be edited or deleted.
- Totals are grouped by bed, crop and unit. Units are never silently converted or combined.
- Harvest entries remain part of the existing enhancements backup export/import payload.
- Manual checks: add/edit/delete a harvest; verify bed choices reflect Soil bed profiles; rename a bed and confirm harvest history follows it; check same-unit totals and separate-unit totals; verify a legacy harvest entry remains visible; export/import a backup and confirm harvest entries survive; test a local date near midnight.

## Professional GUI refresh

- Primary mobile navigation is reduced to Today, Garden, Soil, Water and More. Weather, Journal, Plant Library and Planting Calendar remain available from More.
- Shared visual tokens now cover the dashboard, soil workspace, forms, buttons, cards, dialogs and toasts.
- Mobile dialogs use bottom-sheet presentation with a constrained scroll area; larger screens use centered dialogs. Dialogs include an explicit close control, Escape handling, focus containment/return and keyboard-aware field scrolling.
- Installed-app theme colors and the service-worker shell cache are updated with the GUI release.

### GUI regression checks

1. On a narrow iPhone viewport, verify all five primary navigation items fit without clipping and remain reachable above the home indicator. Weather and Journal must show a visible “Back to More” control.
2. Open Weather and Journal from More; confirm the More item remains the active navigation context and the correct screen is displayed.
3. Open plant, rain, soil-test, bed, compost and harvest dialogs; verify the close control works, Escape closes on keyboard devices, focus stays inside the dialog, focus returns to the opener, and fields scroll into view with the iOS keyboard open.
4. Confirm all existing Soil and Garden extension actions still use the shared button, field and card styling. Verify tapping the backdrop closes a dialog without triggering the underlying page.
5. Verify the app in portrait and landscape, and at tablet/desktop widths; check for horizontal overflow.
6. Install/update the PWA and confirm the refreshed colors and GUI load after the service-worker cache update.
7. Repeat key workflows offline and confirm existing local records remain intact.
8. Perform a real-device iPhone pass for safe areas, keyboard behavior, touch targets and screen transitions before merging.


### Dashboard and Soil workspace refinement

- Today now groups task completion, next steps, quick actions and crop-health summaries into a clearer scan order.
- Task progress is exposed as an accessible progress indicator; empty task and crop states provide clear next actions.
- Soil workspace actions are grouped into bed/lab planning and compost/organic-input management; data export is easier to locate.
- The Soil shortcut uses the primary navigation handler so active-tab and accessibility state stay synchronized.
- Service-worker cache advanced to v16 for the updated app shell and Soil module.

Additional manual checks: complete and uncomplete a task and verify the progress indicator updates; test the no-crops/zero-task empty states; open each Today quick action; navigate to Soil using both the bottom tab and dashboard shortcut and verify the active tab remains correct; confirm soil export still downloads the same records.


### Garden screen refinement

- Replaces the crowded crop-name shortcut row with a responsive crop-card overview.
- Adds tracked-crop count, average of saved moisture readings, and a count of crops worth checking.
- Each crop card surfaces stage, sun exposure, root depth, saved moisture, watering interval and the existing watering score; plant details/edit and the watering queue remain one tap away.
- Makes clear that moisture values are saved observations, not live sensor readings. No plant fields or saved-data formats changed.
- Adds a first-crop empty state and advances the service-worker cache to v17.

Additional checks: compare the crop count and average against the saved plants; test zero, one and many crops; verify Dry/Watch/Good/Wet moisture states; open Plant details & edit and save an existing crop; add and delete a crop; follow the watering queue shortcut; confirm notes with special characters display safely; reload and verify all existing plant records are unchanged.


### Adaptive weekly winter priorities

- Adds a Monday-reset weekly checklist to Today during the winter/off-season window, using the garden's local calendar and saved compost-pile records.
- Priorities adapt to whether a pile exists, whether moisture is low, whether center-temperature readings are older than seven days, and whether the pile has gone more than ten days without a turn.
- Turning is framed as an inspection prompt, not a mandatory schedule; users are told to turn only when the pile needs airflow or is compacted/sour.
- Adds soil-test/bed-cover review and seasonal seed or seed-starting preparation.
- Weekly completion state is stored additively in `S.settings.weeklyGardenChecks`; existing garden, crop and compost records are unchanged.
- Advances the service-worker cache to v20.

Additional checks: verify checklist date uses local Monday, completion persists after reload and resets next week, missing/old readings trigger the right prompts, dry piles trigger moisture checks, no-pile state links to pile creation, and no weekly panel appears outside the winter window.

### Seasonal crop timeline

- Adds optional planted/sown and target first-harvest dates to each crop; both fields remain blank unless the user enters a date.
- The Garden screen surfaces crops with saved dates, orders them by their next recorded milestone and shows days until or past a target harvest.
- Plant profiles show the same saved dates. Editing dates never changes existing crop or watering history.
- Harvest dates are user-entered planning estimates, not automatic crop predictions; users can revise them as weather and crop development change.
- Existing saved plants remain compatible; no migration is required.
- Advances the service-worker cache to v19.

Additional checks: edit an existing crop without entering dates and confirm it remains absent from the timeline; enter only a planted date, only a harvest target, and both; verify date order and day counts around local midnight; edit/clear dates and reload; confirm old plant records and watering history remain intact.

### Individual plant profiles

- Adds a profile view for each crop with growing conditions, saved moisture, the existing watering score and actual watering-log history.
- Shows the six most recent watering records, total logged waterings and last logged date; empty history is explicit.
- Separates View plant profile from Edit so the main crop card is easier to use.
- Keeps profile data read-only except for existing Log watering and Edit plant actions; does not invent growth history or change saved data structures.
- Advances service-worker cache to v18.

Additional checks: open profiles with no watering history and with several watering records; verify the count, dates and last-watered value match saved records; log watering from the profile and confirm history updates; edit a plant and verify profile values refresh; test notes containing HTML-like characters; close/reopen the profile and reload to confirm existing data persists.

### Local frost and freeze forecast watch

- Adds a Today and Weather-card advisory using the garden's saved latitude/longitude forecast from Open-Meteo, not a hardcoded regional frost date.
- Forecast overnight lows at or below 36°F are flagged as possible frost risk; lows at or below 32°F are flagged as possible freezing conditions. These are conservative screening thresholds, not crop-specific guarantees.
- Shows forecast dates, saved garden location, provider and last-download time. Data older than 36 hours is explicitly marked stale and should be refreshed before acting.
- If no forecast low crosses the threshold, the app says only that the available 10-day forecast has no such lows; it does not claim the season is frost-safe.
- The USDA-zone last-frost calendar remains a separate historical planning estimate. It is not presented as a live forecast. Existing plant and weather data formats are unchanged.
- Advances the service-worker cache to v21.

Additional checks: test forecast lows of 37°F, 36°F, 33°F and 32°F; confirm the threshold labels and dates; test missing forecast, stale forecast and refreshed forecast; change saved coordinates and confirm the next weather refresh uses them; verify the advisory never calls a zone-average date a forecast. Confirm plant-specific protection guidance is not inferred where crop tolerance data is unavailable.

### Rainfall-aware soil workability coach

- Adds a Soil workspace decision aid combining the user's logged rainfall from the last three calendar days with the available three-day Open-Meteo precipitation forecast.
- A rainfall signal is a heads-up only: soil type, drainage, slope and shade determine how quickly beds dry. The app does not claim a bed is workable based on rainfall or forecast alone.
- Recent logged rainfall of 1 inch or more, or a fresh forecast of 1 inch or more over three days, triggers a caution to avoid compaction and delay loose amendments when beds are wet.
- Forecast advice is suppressed when the cached forecast is older than 36 hours. Missing or stale data never means the soil is dry.
- Includes a practical squeeze test and reminders to keep fresh wood chips out of vegetable-bed soil. No saved data format changed.
- Frost alerts also hide old temperature warnings when the forecast is stale; the user is asked to refresh before acting.
- Advances the service-worker cache to v22.

Additional checks: test recent logged rain at 0.99 and 1.00 inches; forecast rain at 0.99 and 1.00 inches over three days; test both sources together; verify stale forecast rainfall is ignored; verify missing forecast plus no rain log produces a manual-check fallback; verify a low-rain fresh forecast never claims the bed is dry or workable.

### Seed kit library (40 varieties)

- Adds `garden-seedkit.js`: the 40 varieties in a Sereniseed organic 40-pack, grouped by plant family so rotation and pest planning stay together — Nightshades (8), Brassicas (5), Greens & salads (7), Roots & alliums (6), Peas, beans & okra (3), Squash, melons & cucumbers (6), Corn (1), Herbs (4).
- Each variety carries days to maturity as a range, germination days, indoor-started vs direct-sown, spacing, root depth, sun, pH, weekly water and a picking note.
- Sow, set-out and first-to-last harvest dates are derived from the saved USDA zone and last-frost date: indoors is counted back from last frost, set-out/sowing forward from it, and the harvest window is days to maturity plus a crop-typical picking period. The kit plans the upcoming season, so after last frost has passed it shows next spring's dates.
- Varieties register into the existing `GV4.DB` crop database, so the v4 plant library, planting calendar, the Today weekly task card and the soil bed-rotation picker all include them. The soil crop-family lookup falls back to the kit's family map, so rotation warnings work for the new crop ids. Arugula is filed as a brassica for rotation even though it is listed with the salad greens for sowing.
- The seed kit is the single source of truth for all 40 varieties: Bok Choy's older hand-written row was removed from `garden-v4.js` so the library, calendar and kit all read one record (direct sow, same dates). Do not re-add a kit variety to the v4 database, or the two copies will drift again.
- Adding a variety creates a normal plant record (depth, watering interval, planned sow/set-out date, target first harvest, spacing/germination/maturity notes). Existing plants, waterings, harvests, soil records and settings are unchanged; nothing is written until a variety is added.
- Dates are planning estimates from variety maturity ranges, not predictions. The packet instructions, local weather and actual crop development take precedence, and both dates stay editable on each plant.
- Neighbours & spacing adds in-row and between-row spacing for all 40 varieties plus good-beside and keep-apart lists, one line per crop kind, so the four brassicas and the three lettuces share one neighbour list. Pairings come from the charts most seed companies and extensions agree on (basil with tomato, corn with beans, alliums apart from legumes, fennel apart from nearly everything); they are labelled as planning hints because pest-repelling evidence is mixed. Adding a variety writes its spacing and top neighbour pairings into the plant notes; a crop with no neighbour data shows a visible warning instead of an empty list.

Manual checks: open Seed kit from More and confirm 40 varieties across the 8 groups; change the saved zone (7b/8a vs 5a) and confirm the windows shift; add a variety and confirm it appears on Garden with its planned dates and in the watering queue; open the soil bed-rotation picker and confirm kit varieties are listed and two nightshades in consecutive seasons raise a warning; reload and confirm existing plants and soil records are intact; open Neighbours & spacing from the kit and from More and confirm 27 crop-kind rows cover all 40 varieties with in-row and between-row spacing plus good/keep-apart lists; add a variety and confirm spacing and neighbours land in its notes; confirm the service-worker cache advanced to v53 and the seed-kit and visual-garden files are precached.

Manual checks (closing dialogs, phone width): open Seed kit, Neighbours & spacing, All fall dates, the planting calendar and the soil test form, scroll each to the bottom, and confirm the × is still visible at the top-right and closes the sheet with one tap; confirm the sticky Close button at the foot of each sheet also closes it and the page scrolls again afterwards. Open Add garden bed and Record a soil report without scrolling and confirm Save and Cancel are pinned at the bottom of the sheet and reachable.

Manual check (update prompt): with the app open, change `CACHE` in `sw.js` and reload the tab once; the next update check shows the "A new version is ready" banner, and Reload dismisses it and leaves the new cache name as the only entry in `caches.keys()`.

### Seed-kit dates as weekly tasks on Today

- Adds a Seed kit · this week card to Today, above Your next steps: a rolling seven-day window of Start indoors / Sow outdoors / Set out or transplant rows, each with its date and an Add button that writes the normal plant record.
- Dates come from the same `plan()` the kit uses, so the kit, calendar and Today card cannot disagree. When no seed-kit date falls in the week, the card names the next three sowings by date instead of rendering an empty list.
- Fall sowing is counted back from the saved zone's first frost: each window runs from the slowest days-to-maturity plus three weeks for harvest to the fastest plus one week, for the 20 cool-season varieties (greens, roots, brassicas, peas, bush beans, cilantro). Warm-season crops and the indoor-started storage onion are excluded.
- The Today card lists only fall windows that are open now or open within four weeks, so a passed window never offers an Add button. All fall dates lists every window; passed ones are marked "too late for a fall crop" and have no Add button. Once first frost has passed, the fall block moves to next year's windows.
- Sheet close controls call `closeSheet()` rather than `close()`: inline handlers resolve `close` against `document`, so `document.close` swallowed every pop-up's × and Close/Cancel buttons. All dialogs, including the seed kit, neighbours, fall and soil sheets, close again.
- The sheet header (with its × button) is pinned to the top of the scrolling dialog, and the sheet's top padding moved inside that header. Long sheets — the 40-variety kit, neighbours, fall dates, calendar, library and soil test form — previously scrolled their × off screen (measured at y = −979 to −4912 px after scrolling to the bottom at 390 px wide), so closing meant scrolling back up. The × and the sticky footer Close/Cancel are now tappable at every scroll position.
- Soil forms pin their Save/Cancel row the same way. On the long soil-test and garden-bed forms those buttons previously sat 1150–1700 px below the fold, so saving or cancelling meant scrolling the whole form first.
- A new-version banner appears when a replacement service worker takes control. The worker calls `skipWaiting()`, so without it an open tab kept running the old scripts until a manual reload; the banner offers Reload, which loads the new cache (v39). It stays hidden on a first install, and the worker is re-checked whenever the tab becomes visible again.
- Replaces the old v4 sow-window list on Today, which only matched crops already in the garden and repeated dates the kit already knows.

Manual checks (weekly task card): a mid-February day in 7b/8a shows Start indoors with the tomato dates and Add buttons; an early-December day shows the next three sowings and no fall rows; mid-July and mid-August show fall windows as opens in N days / open now; switch the saved zone to 5a and confirm both spring and fall dates move; add a variety from the card and confirm it appears on Garden and the button becomes In garden; open All fall dates and confirm every row matches the kit's fall crop list.

### Visual garden v1 — plan a soil bed to scale

- Garden now opens with a Visual garden card. It lists the beds from the soil workspace that have a length and width, and draws the chosen bed as a 12-inch grid to scale: a 4 × 8 ft bed is 4 × 8 cells.
- Pick one of the 40 kit varieties and tap a free cell to plant it. Each plant's ring is its in-row spacing footprint, so a 30" tomato visibly wants 2.5 cells, and the anchored cell is shaded. A summary chip and a list flag two things: plants closer than the wider one's in-row spacing ("too tight"), and kit keep-apart pairs within three feet. Rings turn red for too tight and amber for keep-apart. Both are planning hints — a plan cannot see shade, slope or a fence.
- Placements are normal plant records: `plotBed`, `plotCell`, `plotKey` and `plotSpacing` are written onto the same plant Garden, Water and Soil already read, so the placement appears on Garden under Planned placements, stays out of the watering queue until its stage is set to Growing, and survives a reload. Tapping a planted cell opens its actions inline: Mark planted turns a plan into a growing crop, Move relocates an existing plant, and Remove still asks before deleting it. On a phone the action card is pinned to the bottom of the sheet while the grid is in view.
- Move keeps the same record: only `plotCell` changes, so the plant's id, stage, dates, `plotKey` and spacing stay put, the footprint ring moves with it and the spacing and keep-apart checks re-run at the new cell. Move mode asks for a free cell — an occupied cell is refused with a toast and the plant stays where it is until Cancel is pressed or a free cell is tapped.
- Beds carry a stable id (`bed-…`) assigned by the soil workspace on load, and placements store `plotBedId` next to the bed name. Renaming a bed keeps its id, updates the stored name on its plants, and leaves every placement in place; placements made before ids existed are claimed on first open of their bed.
- Limits: a bed with no length or width gets an "Add a garden bed" button instead of a grid; cells are fixed at 12 in, so a very wide bed makes small cells.

Manual checks (visual garden): Garden → Plan a bed → pick a sized bed, place a tomato and a pepper in adjacent cells and confirm the conflict chip turns red with a spacing explanation; place corn beside a tomato and confirm the keep-apart note; place two carrots in adjacent cells and confirm no conflict is raised; close, confirm those crops appear on Garden, reload and confirm the plot still shows them; tap a planted cell and confirm it is removed after confirming.

### Planned placements stay out of watering and crop counts

- A record is a plan when its stage reads `Planned`, whatever created it. Rule: no record labelled Planned is ever given a watering score or counted as a crop.
- A plot placement is stored with `stage: 'Planned'`, meaning planned, not planted. Adding a crop from the plant picker or the seed kit now saves it as `stage: 'Growing'`, because adding it means you are tracking it, so these plants appear in the crop counts and the watering queue straight away. Records saved as Planned before this change — with or without plot data — are treated as plans until you set their stage to Growing.
- Garden, Water and the Today counters now skip plans: no watering score, no Water/Check task, no contribution to the crop total, average moisture, Worth checking or the seasonal timeline. The plant profile shows an em dash instead of a score and hides Log watering.
- Garden lists plans under "Planned placements" with a Not planted badge and a Mark planted button; Water lists them below the queue with "No watering". The header reads e.g. `3 crops · 1 planned`.
- A plan in a plot can be marked planted from the plot sheet itself: tap its cell, then Mark planted. It keeps its cell, joins the crop count and the watering queue, and the cell's actions switch to Remove alone.
- Marking one planted from Garden uses the existing Edit plant sheet: set Stage to Growing and it rejoins the crop count and the watering queue on the next render, keeping its plot cell. No record is deleted or rewritten.
- Older picker-added crops: the picker used to save every crop as Planned, so Garden shows a one-time card when it finds crops saved as Planned with no plot cell. The card lists those crops (name plus any saved planting date) with a checkbox each; tick only the ones already in the ground, then Mark N as growing, or use Leave them all as planned to keep them all as plans. The button is disabled until something is ticked, and ticks survive a Garden re-render (weather refresh, task toggle, switching tabs) because they are held in memory while the card is open. Either answer is stored in `settings.plannedFix` and the card does not come back. Unticked crops keep the planned behaviour and can still be moved over from their Edit sheet.

Manual checks (planned reads): place a tomato in a bed, then open Garden and Water and confirm it appears only under Planned placements with no watering score and no water task on Today; tap the tomato's cell in the plot and confirm Mark planted moves it to the crop count and queue without moving it off its cell, and that Remove still confirms; use Move on it, confirm the plot outlines the grid and the card says Moving, drop it next to a pepper and confirm the spacing conflict appears at the new cell, then try an occupied cell and confirm it is refused until Cancel; seed a crop saved as Planned with no plot cell and confirm the one-time card appears, that it lists only crops without a plot cell, that its button stays disabled until a box is ticked, that ticking one of two crops marks only that crop as growing while the other stays planned, that ticks and the button count survive a re-render or a tab switch before the card is answered, that Leave them all as planned keeps every crop planned, and that the card does not return after a reload either time; add a crop from the picker and confirm it is saved as Growing, counts as a crop and is watered; edit the plan's stage to Growing and confirm it moves into Your crops, the watering queue and the crop total, still on its cell.

### Visual garden v2 — auto-fill a bed in rows

> Superseded by Visual garden v4 below: the plot sheet now fills a list of crops instead of one variety, and packs each 12-inch cell to its spacing instead of one plant per cell. The row-fill rules are kept here for history.

- The plot sheet has a "Fill the bed in rows" panel under the variety picker. It reads the kit's in-row spacing (30" for tomato) and between-row spacing (48"), then shows the fill it would make on the 12-inch grid and how many cells it leaves clear before anything is written.
- Auto-fill places one variety every whole number of cells across and down, starting at the top-left cell, and writes the same plant records as tapping (with "by row fill" in the notes), so Garden, Water and Soil see them. It never overwrites a planted cell and leaves a cell empty rather than planting a spacing or keep-apart conflict with existing plants or with plants placed earlier in the same fill.
- Gaps round up to whole cells, so a real gap can be slightly wider than the kit's minimum: 30" becomes 36" on a 12" grid. Use the variety picker for crops where the exact gap matters, or move plants by hand afterwards.
- Limits: fill always starts at the top-left cell and fills every row it can; it cannot stagger rows, skip a row, or stop partway down the bed. Remove individual plants by tapping their cells.

Manual checks (row fill): open a 4 × 8 ft bed, choose tomato (30" in-row, 48" between rows) and confirm the panel reads 36" across, 48" down and 4 plants in 2 columns and 2 rows; press Auto-fill and confirm 4 tomatoes appear, the bed reads 4 planted and no conflict is flagged between them; fill the same bed again and confirm the button reports no room and adds nothing; place a pepper beside a tomato and confirm the fill skips the cells that would break spacing or a keep-apart note; close, confirm the placements appear on Garden under Planned placements and not in the watering queue.

### Visual garden v3 — several plants per 12-inch cell, and small crops can share one

- A 12-inch cell holds as many plants as the kit's spacing allows, so a 4 × 8 ft bed is no longer capped at 32 plants: six 2" carrots (192 in that bed), four 3" beets, two 6" spinach, one 8" lettuce.
- Data change: `plotSlot` is a point on a 1-inch lattice inside the cell, `y * 12 + x` (0–143), so a position belongs to the cell instead of the crop. A variety's points come from the kit: in-row `x = 0, sp, 2sp …` under 12, between-row `y = 0, rowGap, …`. The points are shared, so a 2" carrot and a 2" radish use the same six points and interplant one for one; an 8" lettuce has its own single point and competes with the carrots for it.
- Different crops in one cell are allowed. The cell card lists them (`🥕 Carrot ×3 · 🌱 Radish ×3`), says which variety the picker would add and how many fit ("Adding Cherry Belle Radish · 2" in-row · 3 fit here", or "No free spot for …"), and Add another / Fill +N add the picker's variety at its next free point — so a cell of carrots takes radishes, and a cell with no room says so.
- Spacing and keep-apart checks still measure slot positions, now across cell edges as well as inside a cell: 2" carrots and radishes interplant cleanly, while a lettuce beside carrots is flagged (2" apart, needs 8").
- Move takes every plant in the cell and only moves them where each crop finds a free point; otherwise the toast says there is no room. Remove one takes the last plant in the cell and names its crop in the confirm; Remove all N clears the cell. Mark planted marks every planned plant in the cell.
- Migration: plants saved with the old per-variety slot number are rewritten to the new point once (`plotSlotV: 2`) when the bed is opened, which leaves their positions effectively unchanged. New placements carry `plotSlotV: 2` from the start.
- Auto-fill is still one variety at a time: it skips cells holding another crop and packs the variety's own points to capacity. The preview reads e.g. "2" in-row, 12" between rows → 6 × 1 per 12" cell. 192 plants fit in 32 cells." and the button names the count.
- Limits: only the variety's own grid points are offered, so a crop cannot take a half-step offset between another crop's points; capacity uses the crop kind's between-row figure, so a variety whose real rows are narrower still takes the kit cell.

Manual checks (mixed cell): open a 4 × 8 ft bed, choose Scarlet Nantes Carrot, tap a cell then Add another twice for 3 carrots; choose Cherry Belle Radish and confirm the card reads "Adding … · 3 fit here", press Fill +3 and confirm the cell holds `🥕 Carrot ×3 · 🌱 Radish ×3` with no spacing conflict; switch to Gourmet Mix Lettuce and confirm the same cell says "No free spot"; remove all in the cell, place the lettuce alone, then choose carrot and confirm only the two far-edge points (8" and 10" from it) fit beside the 8" lettuce; move the mixed 3 + 3 cell into an empty cell and confirm all six arrive with both crops, and that a cell holding a lone 8" lettuce refuses that move with a toast; reload and confirm both crops and their counts persist; open a bed seeded with an old slot number and confirm it lands on the matching point.

### Visual garden v4 — plant the crops you want, choose rows and columns

- The plot sheet's single-variety fill panel is replaced by "Plant what I want". Pick a variety in the picker and press Add the picked variety; each crop then appears with a cell count, its plant total and where it will sit (e.g. "Carrot · 48 plants · rows 1–2"). `+` and `−` give a crop another 12-inch cell, `✕` removes it.
- Adding a crop shares the chosen area out evenly between the crops; changing Rows or Columns resizes the blocks in the same proportions. The preview and every count update as you go.
- The bed previews the planting as dashed ghosts before anything is written. The footer reads e.g. "96 plants in 16 of 16 cells · 4 rows × 4 columns from the top-left", and the button names the count (Auto-fill 96 plants).
- Auto-fill writes one normal plant record per ghost, clears the crop list, and leaves the bed showing the new plants with the usual spacing and keep-apart checks.
- Blocks go down in the order crops were added, starting at the top-left, each cell packed to its spacing capacity. Cells already holding another crop, or where a plant would break spacing or a keep-apart note, are skipped and shown as "N blocked".
- Rows and columns are 12-inch cells and are clamped to the bed; the fill starts at the top-left and works row by row. Nothing is saved until Auto-fill is pressed.
- Limits: blocks are contiguous in row-major order (no drag-to-arrange, no per-row crop mix), a crop cannot exceed the area's cell count, and the plan still packs each cell by the crop kind's spacing.

Manual checks (crop planner): open a 4 × 8 ft bed, add Scarlet Nantes Carrot and confirm one crop takes all 32 cells with the preview reading 192 plants; add Cherry Belle Radish and confirm the cells split 16/16 and the ghost shows two blocks; set Rows to 4 and confirm the area becomes 16 cells shared 8/8 with 96 plants; press + on carrot and confirm it reports the area is full, then − and confirm the plant total falls; press Auto-fill and confirm the plants appear on the bed, the panel resets, and Garden lists them under planned placements; reload and confirm the planted mix persists.

### Visual garden v5 — a bed that reads by colour

- One colour per crop kind (carrot `#d9822b`, radish `#d6567a`, lettuce `#8fbf6a`, brassica `#7fa3c8`, …) drives the plant marks, the planner's block tints and the colour chip beside each crop in the crop list, so the bed reads by crop before the emoji do.
- Plant marks are solid tinted discs with a hairline edge; the dashed ring on every plant is gone. Only conflicts get a ring: red for too close, amber for keep-apart. Planner ghosts are 45 % coloured discs over a 14 % cell tint in the crop's colour.
- Density mode: a cell holding four or more plants drops the emoji for small coloured dots at the real slot positions plus a count badge in the corner. One to three plants keep their emoji.
- The bed carries row and column rulers (1–8 down, 1–4 across) matching the planner's "row 2, column 4" wording. Taps map through the SVG matrix, so the ruler margin does not shift the hit test.
- The bed is framed as a raised bed: soil gradient, wood-toned border and an inset shadow on the canvas.
- Limits: colour is per crop kind, so two tomato varieties share one colour; the rulers are numbers on both axes.

Manual checks (readable bed): open a 4 × 8 ft bed and confirm 1–8 down the left and 1–4 across the top; plant three carrots in one cell and confirm emoji, then add to six and confirm dots plus a "6" badge; plant a tomato beside the carrots and confirm only those marks carry a red ring while the rest have none; preview a carrot/radish mix and confirm orange and pink cell tints plus a colour chip per crop row; tap a cell and confirm the card names the cell the rulers show.

### Visual garden v6 — the bed first, plans drawn as plans

- The plot sheet opens on the bed: a sticky row with the variety picker and `+ Plant`, four tiles (growing, planned, cells used of total, conflicts), then the bed and its legend. The sticky row stays in view while the bed scrolls, so a tap always plants the variety on screen. The size and tap instructions are down to two lines.
- Growing and planned plants are counted separately in the tiles, matching the solid and hollow marks; a cell marked planted moves its plants from planned to growing without reloading.
- "Plant what I want" lives in a drawer opened by `+ Plant` (the button reads "Close plan" while it is open). With the drawer open the bed previews the plan as ghosts over block tints; closing it drops the preview, so the bed only shows what is really there. Auto-fill writes the plants, clears the crop list and closes the drawer.
- Planned records draw as hollow, faded marks: a 14 % fill with a dashed edge in the crop colour. A cell of four or more draws as a 30 % fill with an open ring, because a dash is not readable at dot size. Growing records stay solid; count badges, conflict rings and rulers are unchanged.
- A placement made from the sheet is still `stage: 'Planned'`, so a fresh plan reads as a plan until its cell is marked planted. Mark planted flips that cell's marks to solid in place without moving them.
- The legend names the two states first: growing, planned, too close, keep apart.
- Cache bumped to `garden-ai-v56`.

Manual checks (bed first): open a bed and confirm the variety picker and `+ Plant` sit above the tiles and the bed, that scrolling the bed pins that row under the sheet header with the picker still usable, and that the four tiles read growing, planned, cells and conflicts; add a crop through the drawer and confirm ghosts and tints appear on the bed, then close and confirm they clear; auto-fill and confirm the drawer closes, the planned tile rises and the bed shows hollow marks; confirm one cell's marks turn solid and the growing tile rises while the planned tile falls after Mark planted; update a plant's stage elsewhere and confirm only its mark and the tiles change.
### Organic practice pass: IPM pest log, evidence-graded neighbours, honest numbers

- The pest log now follows IPM: pest, severity, the damage you will accept, and the step taken, with the ladder stated as least-toxic first. Tolerance is written into the record's note text, so existing pest records and the backup schema are unchanged; the generic pest check on Today points at the same sequence.
- Neighbours & spacing gains a short tested-evidence block (sweet alyssum and lettuce, Blue Hubbard as a perimeter trap crop, hairy vetch before tomatoes, clover undersown under brassicas, three-plus kinds mixed, black walnut and tomatoes) and states plainly that marigolds against Colorado potato beetle and scent-repellent herbs are not supported.
- The compost coach adds the ~65/35 browns-to-greens volume starting point and the 4 × 5 × 5 ft pile size alongside the existing 25–40:1 C:N guidance.
- Wood-chip mulch now reads 2–3 in around stems and crowns, 4–6 in where weeds and winter cover matter.
- The soil-test sheet asks for a lead test near old paint, roads or industry and names the 400 ppm lab flag.

Manual checks: log a pest with tolerance "Some damage" and confirm the saved record reads `Tolerance: Some damage. <what you did>` and older pest records still display; confirm the pest form refuses an empty pest; open Neighbours & spacing and confirm the tested-evidence card appears above the crop groups; open the wood-chip guide and confirm the mix and pile-size rows; open Record a soil report and confirm the lead sentence; confirm the service-worker cache advanced to v54.
### Soil-tap check and watering engine v2

- Today now opens with a soil check: tap Dry, Good or Wet for each growing crop to record how the root zone feels. The newest tap shows as a chip for 24 hours, taps older than 30 days are pruned, and planned crops are not listed. Checks are saved observations, not sensor readings; they are stored additively as `soilChecks` (existing saved gardens without the key load with an empty list) and ride along in full backups.
- A watering engine (`garden-watering.js`) now advises plant status and Today tasks for crops that have a soil tap or a watering history: the freshest tap decays day by day, and forecast rain, growth stage and soil type moderate the call. Crops with neither a tap nor a watering history keep the existing behaviour, and the older score remains the fallback if the engine is unavailable. Honest limits: the engine uses a generic dry threshold of 45. (Update: logged rain, bed soil type, container/grow-bag and bed mulch are now wired in — see Watering above and the changelog.)
- Cache bumped to `garden-ai-v57`.

Manual checks (soil tap): on Today, tap Dry for a growing crop and confirm the chip appears, survives a reload, and is stored with plant, time and level; confirm a planned crop has no row; with no taps and no watering history, confirm crops still show the existing check-soil prompts and no invented Water task; log a watering and confirm status follows the engine; restore a pre-soilChecks backup and confirm the garden loads normally.

### Season- and location-aware to-do list

- Today's task list is now built by `garden-todo.js` from three things: the season (your saved zone's average last and first frost dates, today's date, and the forecast when it is under 36 hours old), each crop's stage and dates, and the bed each crop sits in. The generic "Check soil moisture", "Inspect leaves" and "Harvest anything ready" tasks are gone.
- Every task states its reason in its first sentence, shows its bed as a small chip, and is ranked: cold risk, watering, heat, harvest, sowing, soil checks, status questions, compost, planning, pest scouting. "Do this first" is the highest-ranked task not yet done, and its second button opens the screen the task is about.
- Rules: protect crops before a forecast low at or below their tier (tender 36°F, semi-hardy 28°F, hardy 24°F; crop lists from the Purdue and South Dakota State extension frost-tolerance pages; crops not on either list get no frost task); hot-day check at a forecast high of 90°F or more; start indoors, set out or sow and hold-for-frost for Planned crops; harvest ready or coming within a week when a harvest date or planting date plus days to maturity exists; one grouped soil check per bed for crops with no watering history; pest scouting only while a crop is growing in season.
- A crop marked Growing that the season or its dates contradict (a frost-tender crop long after first frost, a planting date in the future, a harvest window that ended) is asked about in one "Is it still growing?" task. The app never changes a crop's stage; the gardener does that from the crop profile.
- Unverified, app rules rather than extension numbers: the season window for frost-tender crops (6 weeks before last frost to 2 weeks after first frost), for perennials such as strawberries (3 weeks before to 4 weeks after), the 6 am cutoff for tonight's low, and the 90°F hot-day line.
- No new storage. Cache bumped to `garden-ai-v64` and `garden-todo.js` is precached.

Manual checks: on a real iPhone, open Today in December with summer crops saved as Growing and confirm the status question leads; add a bed with crops and confirm tasks show the bed; set a frost-range forecast for tomorrow and confirm "Protect … tonight" leads; turn on airplane mode and reload to confirm the list still builds offline.
