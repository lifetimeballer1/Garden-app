# Garden AI documentation

Start here, then follow the one you need.

| Document | What it is for |
|---|---|
| [`FULL_APP_PLAN.md`](FULL_APP_PLAN.md) | The single ordered path: where the app stands, ground rules, the work order (P0–P8) and how each step is verified. Read this first. |
| [`RELEASE_PLAN.md`](RELEASE_PLAN.md) | The detailed release gaps and their verify lines (§0–§12). The detail behind the plan's P1–P7. |
| [`../VIRTUAL_GARDEN_2.0_PLAN.md`](../VIRTUAL_GARDEN_2.0_PLAN.md) | Fixed product direction and the milestones M0–M6 behind the plan's P8. |
| [`../PRIVACY.md`](../PRIVACY.md) | What the app stores and what leaves the device. |
| [`../CHANGELOG.md`](../CHANGELOG.md) | Changes by release. |
| [`../QUALITY_OVERHAUL.md`](../QUALITY_OVERHAUL.md) | History: the quality-overhaul pass, kept as written. |
| [`../DATA_ARCHITECTURE_AUDIT.md`](../DATA_ARCHITECTURE_AUDIT.md) | History: the data-store and backup audit behind milestone M1. |
| [`ADVICE_AUDIT.md`](ADVICE_AUDIT.md) | History: the audit of advice and recommendation text. |
| [`superpowers/`](superpowers/) | Per-change plans and specs, newest last. |

## Running the tests

- `node tests/smoke-checks.js`: static checks on the app's files.
- `node --test tests/unit/`: unit tests for the watering and to-do engines.
- `npm install && npx playwright install --with-deps chromium && npm run test:e2e`: browser tests.

The app's own run, test and install steps are in [`../README.md`](../README.md).
