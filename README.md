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

## PWA / offline notes

- `manifest.json` — app name, theme (`#11180f`), standalone display, `icon-192.png` / `icon-512.png` (maskable) + `icon.svg`.
- `sw.js` — precaches the app shell (HTML, manifest, icons, enhancement scripts), serves navigations offline with a toolkit-loader guard, passes weather API calls through with a cache fallback, and cleans up old caches on activate.
- Note: service workers require HTTP(S) — a `file://` open runs the app fine but without the worker. For the full installable/offline experience, use the static-server step above.

## Project layout

| File | Purpose |
|---|---|
| `index.html` | App UI + inline logic (single file, premium dark theme) |
| `garden-enhancements*.js` | Command Center: growth, logs, alerts, seasonal overview and backups |
| `garden-v4.js` / `garden-v5.js` | Crop library, frost calendar, soil profile and winter wood-chip pile tracker |
| `garden-soil.js` | Soil-test records and lab recommendations, bed profiles, organic input log, compost manager, manure safety and USDA-frost-zone-aware seasonal soil-preparation coach |
| `manifest.json` | PWA identity + icons |
| `sw.js` | Offline shell + cache management |
| `icon-192.png` / `icon-512.png` / `icon.svg` | Install + home-screen icons |

## Manual test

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
