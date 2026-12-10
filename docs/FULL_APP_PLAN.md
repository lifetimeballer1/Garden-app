# Garden AI — full app plan, top to bottom

Audience: whoever picks this up next, agent or owner. Read this with
`docs/RELEASE_PLAN.md` (release gaps, in detail) and `VIRTUAL_GARDEN_2.0_PLAN.md`
(product direction and milestones). This file is the single ordered path through
both: what the app is, what is already done, the order of work, and how each step
is verified. Where the two older files disagree, this file says so and the older
detail wins.

The repo is `lifetimeballer1/Garden-app`: a static, offline-first PWA with **no
build step and no server**. One `index.html` holds the shell and inline logic;
feature modules (`garden-*.js`, `plant-picker.js`) register into it through
`window.GardenSections`, `window.gardenModalOpen`, `window.goTab` and friends.

## 1. Where the app stands

Verified on 2026-12-10 against `main` at `a631421`: the workflow
`.github/workflows/garden-quality.yml` is **green** — `static-checks` (18 s) and
`browser-tests` (2 m 7 s) both pass, and both Vercel deployments completed.

Already in place, and not to be rebuilt:

- Navigation Today / Garden / Soil / Water / More, with Weather, Journal, Plant
  library and calendar behind More.
- Weather from Open-Meteo (no key), cached, refreshing on open and on return after
  30 minutes, with the last forecast readable offline.
- Crops, plants, watering guidance and score, journal, soil tests, beds, compost,
  manure safety, seed kit, planting calendar, harvests, backup/restore, and the 2D
  virtual bed planner (12-inch grid, spacing and companion rules, persistent
  placements).
- CI gating that `docs/RELEASE_PLAN.md` §2 asks for: `node tests/smoke-checks.js`,
  then `node --check` on every root `*.js`, then `node --test tests/unit/*.test.js`,
  then the Playwright suite, which also boots a `main`-branch copy as a baseline
  server.
- A working service worker with an app-shell cache, a navigations cache-first
  `page()` with a toolkit-loader guard, and an update banner.

Outstanding, in the order this plan takes them: the functional gaps of
`docs/RELEASE_PLAN.md` §3, the data-safety/privacy items of §8, the accessibility
pass of §4, the visual polish of §5, icons/metadata of §6, offline/update work of
§7, documentation of §9, then the Virtual Garden 2.0 milestones M1–M6.

One documentation disagreement to fix while passing: `README.md` says the
service-worker cache is at **v20** (§"Adaptive weekly winter priorities") while
`docs/RELEASE_PLAN.md` §0 says it is currently **`garden-ai-v76`**. Check the real
value in `sw.js` and make both documents agree; never lower it.

## 2. Ground rules (they hold for every step below)

1. Keep the architecture. No framework, bundler, package manager or dependency
   unless a step below names one. No new server.
2. Storage keys are a contract with existing users' data: never rename
   `garden-ai-v6`, `garden-ai-soil-v1`, `garden-ai-enhancements-v1`, or any field
   in them. Add fields only, and default a missing one rather than failing.
3. Every change that touches `sw.js` bumps `CACHE`, and every new file the app
   loads is added to `SHELL`.
4. Dialogs use `open()` / `closeSheet()`; never `window.open`, `window.close`, or
   an inline `onclick="closeSheet()"` in a module (`tests/smoke-checks.js` enforces
   this).
5. Never claim device, browser or performance results that were not observed. The
   machine this plan was written on has no shell: `node` and Playwright run only in
   GitHub Actions, so every Verify line below means **CI on the branch first**, then
   the deployed build, then (where it says so) an owner pass on a real phone.
6. Work on `chat-gbt`, small focused commits, one step at a time. `main` is
   production: PRs into it only after `static-checks` and `browser-tests` are green
   and the owner has had the preview. Never force-push, reset, or rewrite either
   branch.
7. Do not edit generated or vendored output (`fonts/` binaries, icons,
   `test-results/`).

## 3. The order of work

### P0 — Baseline and branch hygiene (do first)

- Confirm the branch (`chat-gbt`) and `main` divergence with `git compare`; the
  audit recorded `chat-gbt` 29 ahead and 2 behind `main` at one point. Reconcile by
  merging `main` into `chat-gbt` (never the reverse and never by rewrite), then
  re-run CI.
- Record the baseline in the PR description: pass/fail counts for smoke checks,
  unit tests and the browser suite on `chat-gbt` **before** the feature work, so a
  later failure is attributable.

Verify: `static-checks` and `browser-tests` are green on `chat-gbt`, and the PR
body carries the counts.

### P1 — Functional gaps (`docs/RELEASE_PLAN.md` §3, one item per commit)

Each item names the test that proves it. Do them in the order written there:

- 3a Watering-signal and profile correctness — a plant with no watering history
  shows `—`, never `null`; test added to `tests/e2e/garden-workflows.spec.js`.
- 3b Rain logging — keep the same-date warning; a test proves a manual reading is
  never overwritten by the automatic sync while an automatic reading is replaced; the
  validation toast names the range ("between 0 and 20 inches").
- 3c Backup and restore — round-trip test in `tests/e2e/data-and-backup.spec.js`
  for garden, soil and enhancements stores; the backup format does not change.
- 3d Soil tab — monthly count under the title (or `nowrap`), progress track/fill
  contrast ≥ 3:1 in both themes, disclosure affordance on "More seasonal jobs" /
  "Latest soil intelligence" / "Recent activity", no empty space under "Can I work
  the beds?".
- 3e More tab — remove the duplicate "Soil-first organic growing" card from
  `garden-soil.js` and confirm nothing else refers to it; `nowrap` on "Open
  center"; Settings says which changes apply immediately and which need Save; the two
  crop counts read from one list.
- 3f Add-a-plant sheet — shorter top band, opaque footer gradient, "Add a crop" in
  both places, search field with a result count and a clear control.
- 3g Weather tab — a cue on the 7-day strip for the clipped fifth card, a unit on
  the ET₀ card (`in/day`), one temperature unit style across hero and day cards.
- 3h Journal — reword the empty state so it does not point above itself; the
  observation placeholder fits one line.
- 3i Sheets — reduce the header band, and make Save/Cancel equal width, pinned and
  at least 44 px tall.
- 3j Virtual bed — remaining items only: decide and record the sticky column ruler;
  keep the planner's hard rejection of spacing conflicts and make the checks line say
  so; time a 12×20 ft bed seeded with 40 plants on the phone and cache the SVG
  string if a tap exceeds 100 ms.

Verify per item: the named test passes in CI, and `tests/e2e/visual-screens.spec.js`
shows no horizontal overflow at 375 and 390 px in both themes.

### P2 — Data safety and privacy (`docs/RELEASE_PLAN.md` §8, before any release)

- Search `fetch(` and `XMLHttpRequest`: only the Open-Meteo calls may appear.
  State in More → Settings and in the store listing that coordinates go to that
  service and nothing else leaves the device, with no accounts and no analytics.
- `PRIVACY.md` exists at the repo root: link it from More, and keep the text equal
  to the behaviour above.
- Reset local data clears every key the app writes: compare `resetAll()` with a
  search for `localStorage.setItem` and `garden-ai-`.
- The export sheet warns that a backup file is not encrypted.

Verify: the two searches return the expected lists, the reset list matches every
key, and the warning is visible in the export sheet.

### P3 — Accessibility (`docs/RELEASE_PLAN.md` §4)

- Contrast: body text ≥ 4.5:1, large text and UI ≥ 3:1, both themes. The small
  uppercase labels and the "Weather updated" line were the dimmest; the muted token
  now measures ≈ 6.3:1 on the light panel (`#56624F` on `#FFFCF4`) and ≈ 6.7:1 in
  night (`#A6B0A2` on `#18231B`), so re-check the *other* uses of `--muted` and
  any text on gradient or photo backgrounds rather than re-raising the token blindly.
- Touch targets: every button, chip and link at least 44×44, including
  `plant-picker` chips and Details/Add, and the Soil chips.
- Focus: every dialog returns focus to its opener; extend
  `tests/e2e/navigation-and-dialogs.spec.js` to the Add-a-crop and Log-rain sheets.
- Labels: every input has a visible `<label>`; align the Log-rain date value and
  amount.
- Reduced motion: the update banner and sheet animations respect
  `prefers-reduced-motion`.

Verify: no new dependency for axe; a manual checklist in the PR, each line ticked,
plus the extended dialog spec in CI.

### P4 — Visual polish (`docs/RELEASE_PLAN.md` §5), only after P1–P3

One button scale (primary/secondary/danger, 44 px min, one radius, one padding),
one radius scale (`--r-sm/-md/-lg/-xl`) applied to cards, buttons and sheets, one
four-level heading scale instead of Bitter at one size everywhere, an 8 px
icon-plus-label gap on every screen, and a visible edge on night-theme cards.

Verify: screenshots at 390 px in both themes for Today, Garden, Soil, Water, Weather,
Journal and More, compared with the baseline in `test-results/visual/`.

### P5 — Offline and update behaviour (`docs/RELEASE_PLAN.md` §7)

- Reconcile `SHELL` in `sw.js` with every `<script src>` in `index.html` and every
  file a module loads; add what is missing and bump `CACHE` once.
- Keep the cache-first `page()` behaviour and the update banner; document the
  "old app until the banner is used" risk in the release notes.
- Extend `tests/e2e/pwa-offline.spec.js` to confirm Today, Garden, Soil, Water and
  More render from cache offline, and that the banner appears after a `CACHE` change
  and leaves only the new cache in `caches.keys()`.

Verify: the offline spec passes in CI; the install/update checklist is run on a real
phone by the owner (this cannot be done from here).

### P6 — Icons, metadata, store readiness (`docs/RELEASE_PLAN.md` §6)

Check the 512 maskable icon keeps its content inside the central 80 % and give
maskable its own file if not; align `theme_color` in the manifest with the page
`meta[name=theme-color]` in both themes; add `screenshots` only with real phone
screenshots. Version `package.json` and the release tag to the same number.

Verify: the manifest inspected in DevTools → Application, and a Lighthouse-style
pass recorded; the PWA installs from a static host.

### P7 — Documentation (`docs/RELEASE_PLAN.md` §9)

Restructure `README.md` into intro, run, test, install, and a release-notes summary
that points at `CHANGELOG.md`; drop the iOS-only manual steps that are not in the
app; add `docs/README.md` linking `DATA_ARCHITECTURE_AUDIT.md`,
`QUALITY_OVERHAUL.md` and `VIRTUAL_GARDEN_2.0_PLAN.md` as history without
deleting them.

Verify: a new reader can run the app, run the tests and find the privacy note from
the README in under two minutes.

### P8 — Virtual Garden 2.0 (product milestones, after release readiness)

Direction is fixed in `VIRTUAL_GARDEN_2.0_PLAN.md`: mobile-first, local-first,
expert advisor depth, 2D overhead map only, existing storage and stack kept,
recommendations that always say action, reason, evidence, confidence, timing and
outcome, and never invent measurements.

- M1 Repository and data foundation — audit every store, read/write path, backup
  payload, script load order and cache entry; document canonical records and
  relationships without duplicating stores; add compatibility tests **before** any
  schema change.
- M2 Shared garden intelligence — a context assembler that retrieves only relevant
  garden, soil, crop, compost, weather and history records; evidence-aware
  recommendation contracts with confidence, priority and explanation; recommendations
  offer work on Today without silently creating or completing records.
- M3 Soil, compost and resource integration — connect bed-specific soil tests,
  amendments, compost maturity and inventory; add quantities only where the model
  cannot already express them; keep units and history exact.
- M4 2D map refinement — property overview, multiple beds, crop/soil/task overlays,
  seasonal planning and accessible touch controls, all linked to canonical plant and
  bed records; a map change must persist and agree with Garden/Soil/Water.
- M5 Crop, weather and adaptive planning — lifecycle, diagnosis with uncertainty and
  a request for more observations, weather-aware watering and planting, adaptive
  calendar dependencies.
- M6 Homestead production and analytics — seed/supply inventory, harvests,
  preservation and consumption; bed/crop/season comparisons in explicit units only;
  totals reconcile to source records and estimates are labelled as estimates.

M2–M4 are coordinated workstreams after M0/M1: shared interfaces, frequent
integration, no isolated subsystem with a duplicate record store.

Verify per milestone: automated tests for the changed behaviour, plus the manual QA
recorded in the PR — fixtures are not evidence of real garden data.

## 4. Risk register

- **Service worker serves a stale app** (`page()` is cache-first). Mitigated by the
  update banner; the risk stays and is documented in the release notes. A user who
  ignores the banner sees the old build.
- **Storage-key contract.** Any rename silently loses a user's garden. Review every
  write path before a schema change, and add compatibility tests first.
- **`index.html` is the app.** Inline logic grows with every feature; there is no
  build step to catch a mistake, so `node --check` and the smoke checks are the only
  static net. Keep new logic in modules and register them through the existing hooks.
- **`garden-plot.js` is 2,095 lines** — the densest module and the hardest to
  review. Changes there need the virtual-bed spec plus a timing check on a large bed.
- **No local execution.** Every verification costs a CI run and a deploy; batch
  related changes per commit and read the failing job's log rather than guessing.
- **Device-only checks** (Home Screen install, real Safari, filed backup from the
  device, big-garden timing, VoiceOver) cannot be done from this machine. They stay
  owner actions and must be recorded as such, never claimed.

## 5. Definition of done for this plan

`docs/RELEASE_PLAN.md` §10 holds the release checklist; it is the gate. This plan
is done when that list is fully ticked with CI evidence, the device-only lines are
recorded from a real phone, `PRIVACY.md` matches the app's behaviour, and the
Virtual Garden 2.0 milestones M0–M4 have their tests and manual QA recorded.
