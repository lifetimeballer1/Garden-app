# Changelog

## Unreleased

- Reminders on Today, in-app only (no server, no push): More → Settings → Reminders on Today has switches for frost watch, watering jobs and the backup reminder, all on by default so existing gardens keep their reminders; sowing follows the Seed kit switch and the season wrap-up follows Season memory, and turning any switch off keeps every record. The frost banner is dismissible for that night, only ever names a cold night in the next three evenings (a night that has passed never banners), and a stale forecast says "Forecast out of date — frost watch paused" with a week-long dismiss instead of presenting an old low as tonight's. The backup reminder now also appears as a dismissible card on Today ("Remind me later" quiets it for 30 days, as before). Service worker cache: garden-ai-v89.

- Calendar and print export: sowing, planting, harvest-window and frost dates export as an .ics calendar (estimates labelled, undated crops counted not guessed), plus a printable season plan. Seed inventory status (owned, recorded out, none recorded, or unknown) shows in the plant picker, plant details and print plan. Service worker cache: garden-ai-v88.

- Season memory: wrap up a season from More → Records (or the dismissible Nov–Jan card on Today, hidden for the basics preset) into a frozen archive — what grew in each bed, harvest totals pre-filled from the log, and an optional great/ok/skip verdict per variety. Confirming deletes nothing; clearing finished plants is a separate, off-by-default choice. Next season the plot planner warns (never blocks) before a family repeats in the same bed, and the variety picker shows last verdicts ("★ great in 2026", "skipped after 2026"). Custom crops keep an honest unknown family and never trigger rotation warnings. The seasonMemory switch in More → Settings → Your garden hides it all while keeping archives; backups carry seasons additively and old backups still import. Service worker cache: garden-ai-v87.

- First run says the quiet part: free, no account, no ads, records stay on this device, works offline (only weather/place lookup leaves the device, when asked). Setup and More → Settings → Your garden also offer one-tap presets — "Just the basics" (seed kit on, compost and journal hidden) or "Everything" — and show "custom" honestly once a switch is flipped by hand. Presets only set the switches; saved records are never deleted. Service worker cache: garden-ai-v85.

- The bed looks like a bed: warm topsoil instead of a near-black slab (the furrow texture is now a soft overlay, not an opaque fill), lighter wood frame with corner posts, theme-aware grid and rulers, solid cream-rimmed plant markers, and a readable empty-bed hint. Service worker cache: garden-ai-v84.

- Backup safety: More shows when the last backup was exported and gently nudges (dismissible for 30 days) when records exist but no recent backup does. Importing shows a preview first — exported date and counts per store, current vs backup — before anything is replaced. Harvest and journal also export as CSV for spreadsheet gardeners. Backup format unchanged; service worker cache: garden-ai-v83.

- Friendly location: setup and Settings accept a town or ZIP code (Open-Meteo geocoding, only when you tap Find) or device location; exact coordinates moved under Advanced. USDA zone is a dropdown, and both frost dates are yours to set — planting windows, the calendar, soil season and winter plan all follow your dates instead of the zone estimate. One-tap "last frost passed" / "first frost happened" logging suggests next year's date. Service worker cache: garden-ai-v82.

- Watering, wired together: logged rain now counts in the moisture estimate day by day (rain on the day you watered or tapped the soil is not double-counted, and logged rain still counts when the forecast is stale). Beds have a mulch setting, grow bags dry like containers, and each Water row and watering task says why — soil tap, last watering, logged/forecast rain, estimated moisture vs threshold, and the soil/container/mulch factors used. Service worker cache: garden-ai-v81.

- Your garden, your features: More → Settings → Your garden has on/off switches for compost, the seed kit and the field journal. Turning compost off hides its piles, batches, reminders, bed-verdict line and advice everywhere; saved compost records (both trackers) are kept untouched and return when it is switched back on. Existing gardens default to everything on.
- First run: a fresh install gets a short setup card on Today (location/zone, do you compost, add a first crop) that can be skipped and never shows to existing gardens.
- Accessibility: dialog close, back-to-More, secondary buttons and the task "Why" row are at least 44px; bottom-navigation labels are larger. Fixed a duplicated soil icon in Today's quick actions.
- `npm test` now runs the smoke checks and unit tests; service worker cache: garden-ai-v80.

- A fresh install starts with an empty garden: the five demo crops are no longer seeded, and a stored crop that is still exactly the demo record is removed on load, so the app stops asking for soil checks and water on plants you never planted. Watering history stays saved.
- An empty garden is quiet: the generic "Check soil moisture" task needs a growing crop, a planned crop shows "Not planted" instead of a soil check, and Today says "Nothing in the ground yet" rather than asking for a soil check.
- Today is the one advice surface: the Garden Advisor card keeps only what the advice is missing, and every task carries its own "Why / based on what" evidence (see [docs/ADVICE_AUDIT.md](docs/ADVICE_AUDIT.md)).
- Today tasks log in one tap: Watered, Checked: fine, Dry, Harvested and Log damage write into the existing watering, soil-check, harvest and pest records.
- Soil: a Bed verdicts card summarises workable, covered, fed, compost and manure per bed, and says unknown when a record is missing instead of guessing.
- Today stops re-asking: a watering, soil check or harvest already logged today (harvests: last two days) quiets its task.
- The month's soil checklist arrives as one grouped "Soil job this month" task instead of competing rows.
- Crop profile: a "Recent actions" strip names the last harvest and the recent garden pest log, without diagnosing anything.
- Release gates: `node tests/smoke-checks.js`, `node --test tests/unit/*.test.js` and `npm run test:e2e`; service worker cache: garden-ai-v79.
- Release-readiness pass (see [docs/RELEASE_PLAN.md](docs/RELEASE_PLAN.md)).
- Today: soil-check buttons show which level was tapped in the last 24 hours. The Soil check heading is shorter.
- Plant profile: the watering signal shows an em dash when there is no watering history, never "null".
- Header and bottom navigation are solid, not see-through. Night theme cards have more contrast.
- Frost banner wraps cleanly on narrow phones.
- Water: one "Watering" eyebrow and one rain-history icon. Log rain warns that saving a day with an automatic reading replaces it.
- Plant picker: category chips and Add/Details buttons are at least 44px tall.
- More: removed the duplicate "Soil-first organic growing" card (the Soil workspace row remains).
- Settings: Appearance applies immediately, location and zone need Save. Privacy and unencrypted-backup notes added.
- CI: the static job now checks every root script parses and runs the unit tests.
- Service worker cache: garden-ai-v76.
- Virtual bed: the cell whose card is open stays outlined on the bed, so the actions always say which cell they act on.
- Virtual bed: the plant planner (rows, columns, Auto-fill) sits directly above the bed, so its preview stays on screen while you set it up.
- Virtual bed: the checks area has a heading and a preview line saying nothing is saved until Auto-fill.
- Virtual bed: planned marks are hollow, dashed and crop-coloured, matching the legend.
- Virtual bed: legend markers keep their labels on one line; the crop row shows its count once and separates the remove control.
- Virtual bed: clearer cell grid, softer rulers and furrows, and every control at least 44px tall.
- Virtual bed: a 4x8 bed is shown whole on a phone, with the Shade date on its own row.
- Virtual bed: an empty bed says what a tap will plant, and the planner is cached per bed state so a tap does not replan the whole bed.
- Sheet header: the pinned bar shows the sheet title instead of empty space.
