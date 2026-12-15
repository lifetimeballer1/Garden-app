# Documentation

- [RELEASE_PLAN.md](RELEASE_PLAN.md): historical release plan (largely landed; status claims are dated).
- [../README.md](../README.md): install, use, backup and honest limits for gardeners.
- [../PRIVACY.md](../PRIVACY.md): what the app stores and what leaves the device.
- [../CHANGELOG.md](../CHANGELOG.md): changes by release.
- [../QUALITY_OVERHAUL.md](../QUALITY_OVERHAUL.md), [../DATA_ARCHITECTURE_AUDIT.md](../DATA_ARCHITECTURE_AUDIT.md), [../VIRTUAL_GARDEN_2.0_PLAN.md](../VIRTUAL_GARDEN_2.0_PLAN.md): history and design notes from earlier work.
- `superpowers/`: the feature plans and specs for each module.

## Running the tests

- `npm test`: static smoke checks plus unit tests (no install needed).
- `node tests/smoke-checks.js` / `node --test tests/unit/*.test.js`: the two halves separately.
- `npm install && npx playwright install --with-deps chromium && npm run test:e2e`: browser tests.
