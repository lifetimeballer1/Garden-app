# Garden AI: master plan to release

> **Historical (2026-12-15):** most steps below have landed — CI runs smoke + unit tests on every PR, the privacy note exists, and the service-worker cache has moved well past the version named here. Kept for the reasoning and checks; do not trust its status claims without verifying against the code and [CHANGELOG.md](../CHANGELOG.md).

Audience: an engineering agent who will finish this app. The repo is `Garden-app` (a clone of `lifetimeballer1/Garden-app`, branch `main`). It is a static, offline-first PWA, with no build step and no server. Read this whole file before changing anything.

## 0. Ground rules

- Keep the existing architecture. The app is one `index.html` with inline logic, plus feature modules (`garden-*.js`, `plant-picker.js`) that register into the host through `window.GardenSections`, `window.gardenModalOpen`, `window.goTab` and similar hooks. Do not add a framework, a bundler or a dependency unless a step below says so.
- Storage keys are a contract with existing users' data. Never rename `garden-ai-v6`, `garden-ai-soil-v1`, `garden-ai-enhancements-v1` or any field in them. Add fields only, and default missing ones.
- Every change that touches `sw.js` bumps `CACHE` (currently `garden-ai-v76`). Any new file the app loads must be added to `SHELL` in `sw.js`.
- Dialogs use `open()` / `closeSheet()`. Never call `window.open`, `window.close`, or inline `onclick="closeSheet()"` in a module (`tests/smoke-checks.js` enforces this).
- Do not edit generated or vendored output (`fonts/` binaries, icons, `test-results/`).
- Each step has a verify line. Run it before moving on. If the step's checks fail, fix the cause in the same step.

## 1. Verification baseline (do this first)

The agent has no shell in some setups. Where a command can't run locally, it runs in CI, which is the only place this project is built and tested.

1. Run the static checks: `node tests/smoke-checks.js`. Also run `node --check sw.js` and `node --check` on each `garden-*.js` and `plant-picker.js`.
2. Run the unit tests: `node --test tests/unit/`. They are not in CI today (see step 2).
3. Run the browser tests: `npm install`, `npx playwright install --with-deps chromium`, `npm run test:e2e`.
4. Record the baseline: which tests pass and which fail before any change. Do not start a feature step on a red baseline without noting it.

Verify: the baseline is written in the PR description, with pass/fail counts for each of the three suites.

## 2. CI: make the existing tests actually gate the release

File: `.github/workflows/garden-quality.yml`.

- Add a step to the `static-checks` job that runs `node --test tests/unit/`. Those files use the built-in `node:test` runner, so no install is needed. Run it after the smoke checks.
- Add `node --check` for every `*.js` file at the root, so a syntax error in a module fails before the browser stage. (The smoke checks already parse the scripts that `index.html` loads, but a file that is not referenced would slip through.)
- Keep the baseline-server step as it is.

Verify: push to a branch, open a PR, and confirm `static-checks` runs both new steps and goes green.

## 3. Fix the known functional gaps

Each item is a bug or a gap found in the audit. Fix them one at a time, with the test named in brackets.

### 3a. Watering-signal and profile correctness
- The plant profile is correct now (it shows an em dash when there is no watering history). Confirm with a test that a plant with no watering history shows `—` and never `null`. Add it to `tests/e2e/garden-workflows.spec.js`.

### 3b. Rain logging
- `rainSave()` silently drops an automatic rain reading for the same date. The Log rain sheet now warns about that. Keep the warning, and add a test that saving a date with an automatic reading replaces it, and that a manual reading is never overwritten by the automatic sync.
- Validation says "Enter a valid amount" with no range. Change the toast to say "Enter a rainfall between 0 and 20 inches".

### 3c. Backup and restore
- Test the round trip in `tests/e2e/data-and-backup.spec.js` for every store: garden, soil, enhancements. Do not change the backup format.

### 3d. Soil tab
- The December plan title wraps next to the "0/8 done" chip. Move the count under the title, or give it `white-space:nowrap`.
- The progress bar at 0/8 has no visible fill. Make the track and fill contrast at least 3:1 in both themes.
- "More seasonal jobs", "Latest soil intelligence" and "Recent activity" look like headings, not expandable controls. Give each a disclosure glyph or make it a `<details>` with a summary count.
- Remove the empty space under the "Can I work the beds?" card.

### 3e. More tab
- The "Soil-first organic growing" card at the bottom is outside every More group and repeats the Soil workspace row. Remove it from `garden-soil.js` (its `more.appendChild(card)` block, around line 317), then check that nothing else refers to it (`search_files` for `Soil-first organic growing`).
- The "Open center" button wraps on the Garden health card. Give it `white-space:nowrap` or shorten the label.
- Settings: say which changes apply immediately (Appearance) and which need "Save settings" (location and zone).
- "Seed kit · 40 varieties" and "64 crops and varieties" give two counts. Make both read from the same list.

### 3f. Add-a-plant sheet
- The top band above the title is too tall, and the sticky footer covers the list. Reduce the top padding and make the footer's gradient opaque (`--sheet-gradient-top` is translucent).
- Naming: the button says "Add a crop", the sheet says "Add a plant". Use "Add a crop" for both.
- The search field needs a result count and a clear control.

### 3g. Weather tab
- The 7-day strip clips its fifth card with no cue. Add a right-edge fade, or show a "Scroll for more" hint on phones.
- The ET₀ card has no unit. Add "in/day" or the documented unit from the Open-Meteo field.
- Use one temperature unit style across the screen: "53°F" in the hero and "53°" in day cards.

### 3h. Journal
- The empty state text ("Use New note above") points to a button above it. Reword it, and make the new-note sheet's observation placeholder fit on one line.

### 3i. Sheets
- Reduce the empty band above the title in every sheet (the 46px close button sits in a header row that is taller than needed).
- Save and Cancel in form sheets should be the same width, pinned, and at least 44px tall.

### 3j. Virtual bed (Plot sheet)

Done (PR #24; `tests/e2e/virtual-bed.spec.js` covers each): the planner sits above the bed so its preview stays on screen; the checks area has a heading and a preview line; planned marks are hollow and dashed; the legend keeps markers with labels; the crop row shows its count once; controls meet the 44px floor; the grid is clearer than the furrows; a 4x8 bed is shown whole; the open cell is outlined on the bed; an empty bed says what a tap will plant; the planner is cached per bed state.

Remaining:
- Sticky column ruler: on beds taller than one screen the column numbers scroll away while the row numbers stay. Either keep a column ruler in the pinned picker row or accept it and rely on the cell card's `cell c,r` label. Pick one and record it.
- Preview spacing problems: the planner hard-rejects spacing and keep-apart conflicts, so the preview never lists them. If that changes, the checks line must say it too.
- Large-bed timing: seed a 12x20 ft bed with 40 plants and 6 wanted crops, and record how long a tap takes with the cached planner. If it is over 100 ms, cache the SVG string too.

Verify for each: the named test passes, and the screen fits at 375 and 390px in both themes (`tests/e2e/visual-screens.spec.js` already checks for horizontal overflow).

## 4. Accessibility pass

- Contrast: check text and interactive colours against 4.5:1 (body) and 3:1 (large text and UI) in both themes. The inspector reported that uppercase labels (about 11px, muted green) and the "Weather updated" status line are the dimmest text. Raise them.
- Touch targets: every button and chip, including plant-picker chips and Details/Add, is at least 44×44px. Check `.pp-cats .pill`, `.pp-actions .btn`, `.crop-status` (if it is ever made interactive), and the Soil chips.
- Focus: each dialog must return focus to its opener. `tests/e2e/navigation-and-dialogs.spec.js` covers part of this; extend it to the Add-a-crop and Log-rain sheets.
- Labels: every input has a visible `<label>`. The date input in Log rain currently has a visible label but its value is centred and the amount is left-aligned; align them.
- Reduced motion: `prefers-reduced-motion` already disables transitions. Confirm the update banner and sheet animations respect it too.

Verify: add an axe-style check only if it can be added without a dependency. Otherwise, a manual checklist in the PR description, with each item ticked.

## 5. Visual polish, once function is fixed

- One button scale: primary, secondary and danger, each in one size (44px min), one radius, one padding. Today's "Mark done" and the "Plan a bed" button currently differ in size.
- One radius scale (`--r-sm`, `--r-md`, `--r-lg`, `--r-xl`) used for cards, buttons and sheets. The current values are 12 to 24px with no pattern.
- One heading scale. Bitter is used for the wordmark, page sections, card titles and card headlines at almost the same size. Set four levels and apply them.
- Icon gap: all icon-plus-label buttons use the same gap (8px). Done for `.btn`, `.gxbtn`, `.more-links`; confirm on every screen.
- Night theme: cards need a visible edge. Borders and card fill were raised in the last pass; re-check the Plan, Records and Settings cards.

Verify: screenshots at 390px in both themes for Today, Garden, Soil, Water, Weather, Journal and More, compared with the baseline in `test-results/visual/`.

## 6. Icons, metadata and store readiness

- App icons: `icon-192.png`, `icon-512.png` and `icon.svg` exist. Check that the 512 maskable icon has its key content inside the safe zone (the central 80%). Replace it if it does not. The manifest's `maskable` entry points to the same file as `any`, so give maskable its own file if the content is near the edge.
- Manifest: `short_name` is "Garden AI", `name` is "Garden AI", `description` is set, `categories` set, `id` `./index.html`. Add `"lang"` (present), and check `theme_color` matches `meta[name=theme-color]` in both themes. The night theme sets its own `theme-color` in `applyTheme()`; confirm it still works.
- Add a `"screenshots"` entry only if you have real screenshots at phone size. Do not invent them.
- Page title and meta description are set. Keep them.

Verify: run Lighthouse-style checks manually, or inspect the manifest in DevTools → Application. The PWA must be installable from a static host.

## 7. Offline and update behaviour

- The shell in `sw.js` must list every local file the app loads. Compare the list with every `<script src>` in `index.html` and every file that modules load. Add anything missing and bump `CACHE`.
- Test the offline path in `tests/e2e/pwa-offline.spec.js`: load, go offline, reload, confirm Today, Garden, Soil, Water and More render from cache.
- Test the update banner: change `CACHE`, reload once, confirm the banner appears, and that Reload leaves only the new cache in `caches.keys()`.
- Known risk: the service worker caches `index.html` and serves it cache-first (`page()` in `sw.js`). A user can see an old app after an update until the banner is used. Keep the banner, and document it in the release notes.

Verify: the PWA offline spec passes and the manual update checklist in `README.md` is run on a phone.

## 8. Data safety and privacy

- Nothing leaves the device except weather requests to `api.open-meteo.com` (the coordinates are sent to that service). State this in the app's More → Settings text, and in the store listing. The app has no accounts and no analytics. Confirm this by searching for `fetch(` and `XMLHttpRequest` (only Open-Meteo should appear).
- Add a privacy note. The repo has no privacy policy. If the app will be published on a store, the agent must write a short policy that matches the behaviour above and link it from the More tab. Put the text in `PRIVACY.md` at the repo root and link it from the app. Ask the owner to host it if the store requires a URL.
- Reset local data must clear every store listed in `resetAll()`. Confirm that list includes every key that the app writes (search `localStorage.setItem` and `garden-ai-`).
- Backup files contain the full garden record. Warn that they are not encrypted. The export sheet should say so.

Verify: a search of `fetch(` returns only the Open-Meteo calls, and the reset list matches the storage search.

## 9. Documentation

- `README.md` is long and mixes release notes with setup. Restructure it: a short intro, how to run it, how to test, how to install, and a release-notes file. Move the per-version history into `CHANGELOG.md` and leave a summary in the README.
- Remove the one-line "Manual test" steps that refer to iOS-only behaviour that is not in the app.
- Keep `DATA_ARCHITECTURE_AUDIT.md`, `QUALITY_OVERHAUL.md` and `VIRTUAL_GARDEN_2.0_PLAN.md` as history, and link them from a `docs/README.md`. Do not delete them.

Verify: a new reader can run the app, run the tests and find the privacy note from the README in under two minutes.

## 10. Release checklist (all must be true)

- [ ] `node tests/smoke-checks.js` passes.
- [ ] `node --test tests/unit/` passes.
- [ ] `npm run test:e2e` passes in CI on `main`.
- [ ] Every `garden-*.js` and `plant-picker.js` passes `node --check`.
- [ ] `sw.js` `CACHE` is bumped, and `SHELL` lists every loaded file.
- [ ] Manifest and icons pass the checks in section 6.
- [ ] Visual screenshots at 375 and 390px in both themes show no horizontal overflow and no clipped controls.
- [ ] Contrast and touch-target checks in section 4 are recorded.
- [ ] Offline load and update banner were tested on a real phone (iPhone Safari, added to Home Screen).
- [ ] Backup export and import round-trip was tested with a file from the device.
- [ ] Reset local data clears every key the app writes.
- [ ] The privacy note exists and matches what the app does.
- [ ] `CHANGELOG.md` has an entry for the release.
- [ ] Version: set `package.json` `version` and the release tag to the same number.

## 11. Order of work

1. Section 1 (baseline) and section 2 (CI gating), so every later step is measured.
2. Section 3 (functional gaps), one item at a time, each with its test.
3. Section 8 (data safety and privacy), because it can block a store release.
4. Section 4 (accessibility) and section 5 (visual polish).
5. Section 6 (icons and metadata) and section 7 (offline and update).
6. Section 9 (documentation), then the checklist in section 10.

## 12. What not to do

- Do not rewrite the app into a framework. It works, and the tests depend on its structure.
- Do not change storage keys or the backup format.
- Do not remove the Night theme or the visual garden planner.
- Do not add analytics, accounts or a server.
- Do not invent app-store screenshots or reviews.
