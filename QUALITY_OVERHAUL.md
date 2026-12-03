# Garden AI — Quality & Intelligence Overhaul

Working branch: \`chat-gbt\`

Base: current \`main\`. This work is isolated from production.

## Goal

Make the existing app dependable, clear and seasonally useful before adding more features. Preserve local-first garden, soil, compost, weather, crop and harvest records.

## Priority order

1. **Functionality:** shared dialog lifecycle, every action, navigation, forms, save/cancel/delete and focus/keyboard behavior.
2. **Information architecture:** make Today a clear priority list; separate crop care, soil planning, compost, weather and records without duplicate controls.
3. **Gardening intelligence:** base recommendations on local date, saved zone/location, actual crop records, rain freshness, soil tests and compost observations. Missing/stale data must never be treated as a positive reading.
4. **Data reliability:** backup/restore round-trip, schema compatibility, storage failures, local calendar dates and reload persistence.
5. **Performance/accessibility:** avoid repeated render wrappers/listeners, reduce unnecessary DOM work, support reduced motion, keyboard navigation, screen readers and small screens.
6. **Release QA:** automated checks plus manual browser, PWA/offline and real-iPhone verification.

## Findings addressed on this branch

- The main app now exposes explicit \`gardenModalOpen\` and \`gardenModalClose\` aliases around its existing accessible dialog controller.
- v4 and v5 previously called the browser's native \`window.open()\` with dialog HTML. They now route dialogs through the shared app controller.
- Enhancement, v4 and v5 dialog actions now use the explicit shared close API.
- Date-only keys and date defaults in the app, rain report, v4 input logs and v5 compost pile tracker now use local calendar dates rather than UTC ISO slicing.
- Added a Node static regression script and GitHub Actions workflow.

## Automated checks

Run:

\`\`\`sh
node tests/smoke-checks.js
\`\`\`

This checks inline and external JavaScript syntax, local script references, manifest JSON, core screen IDs, modal API wiring and date-only defaults. It does not simulate a browser.

## Manual acceptance checklist

### Navigation and dialogs
- [ ] Tap every primary navigation item and every secondary destination.
- [ ] Open and close every dialog using its visible close control.
- [ ] Test Cancel, Save, Delete, backdrop tap and Escape where a keyboard exists.
- [ ] Verify focus returns to the opener and keyboard fields remain visible.
- [ ] Verify dialog content scrolls while the page behind it stays locked.

### Garden and seasonal guidance
- [ ] Test zero, one and many crops; add, edit and delete a crop.
- [ ] Check watering queue, rain log and plant profile history.
- [ ] Test current season and zone changes; verify winter priorities do not recommend irrelevant active-crop care.
- [ ] Confirm stale/missing weather is labelled and never interpreted as dry or safe.

### Soil, compost and records
- [ ] Create/edit/delete beds and verify bed-specific reports remain associated correctly.
- [ ] Record and reopen a soil test; preserve lab values, units, ratings and recommendations exactly.
- [ ] Record organic inputs, raw-manure safety dates and compost batches.
- [ ] Add multiple compost temperature readings and verify history after reload.
- [ ] Verify wood-chip pile local dates, moisture, temperature, turns and notes after reload.
- [ ] Confirm unfinished wood chips are recommended as surface mulch, not mixed into vegetable-bed soil.

### Data and PWA
- [ ] Export a full backup and verify it contains garden settings/plants, enhancement logs, seed inventory, soil beds, soil tests, inputs, compost batches, manure applications and seasonal checks.
- [ ] Restore into a clean test profile and compare all exported records; also verify older v4 backups still restore without erasing soil records.
- [ ] Test malformed JSON, empty/malformed sections, user cancellation and storage-quota failure; confirm failed writes attempt rollback and do not silently overwrite valid records.
- [ ] Install/update the PWA; verify the new service-worker cache activates.
- [ ] Load once online, then test app shell and saved records offline.
- [ ] Test narrow iPhone viewport, keyboard, safe areas, portrait/landscape and desktop widths.

## Release gate

Do not merge to \`main\` until automated checks pass, browser workflows are verified, backup/restore and offline behavior pass, and a real iPhone pass is completed. Syntax checks alone do not satisfy this gate.
