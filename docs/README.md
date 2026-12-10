# Documentation

- [RELEASE_PLAN.md](RELEASE_PLAN.md): the work still needed before release, with checks for each step.
- [../PRIVACY.md](../PRIVACY.md): what the app stores and what leaves the device.
- [../CHANGELOG.md](../CHANGELOG.md): changes by release.
- [../QUALITY_OVERHAUL.md](../QUALITY_OVERHAUL.md), [../DATA_ARCHITECTURE_AUDIT.md](../DATA_ARCHITECTURE_AUDIT.md), [../VIRTUAL_GARDEN_2.0_PLAN.md](../VIRTUAL_GARDEN_2.0_PLAN.md): history and design notes from earlier work.
- `superpowers/`: the feature plans and specs for each module.

## Running the tests

- `node tests/smoke-checks.js`: static checks on the app's files.
- `node --test tests/unit/`: unit tests for the watering and to-do engines.
- `npm install && npx playwright install --with-deps chromium && npm run test:e2e`: browser tests.
