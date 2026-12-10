# Changelog

## Unreleased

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
