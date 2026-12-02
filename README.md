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
| `garden-enhancements*.js` | Advanced garden toolkit: growth, pests, harvest, seeds, alerts and backups |
| `garden-soil.js` | Soil workspace: soil tests, bed profiles, amendment volume calculator, organic inputs, compost batches, manure safety, and location-aware fall/winter/early-spring soil-preparation checklists |
| `manifest.json` | PWA identity + icons |
| `sw.js` | Offline shell + cache management |
| `icon-192.png` / `icon-512.png` / `icon.svg` | Install + home-screen icons |

## Manual test

1. `node -e "JSON.parse(require('fs').readFileSync('manifest.json','utf8'));console.log('manifest OK')"` — manifest parses.
2. `node --check sw.js && echo "sw.js OK"` — worker syntax valid.
3. Open `index.html` from disk — Today/Garden/Water/Weather/Journal/More/Soil tabs render, no console errors.
4. In Soil, add a bed, calculate a material volume, save a soil test, log an organic input, create/update a compost batch, and record a raw-manure application. Reload and confirm records persist.
5. Confirm the seasonal soil plan changes with the device date (fall, early/late winter, early spring, growing season), reads the saved garden location and USDA zone, and remembers completed tasks by month.
6. Confirm the wood-chip compost coach distinguishes fish liquid products from fish scraps, flags manure herbicide carryover, and keeps fresh wood chips out of the vegetable bed.
7. Confirm the amendment calculator reports volume only and does not invent fertilizer rates; confirm raw-manure intervals display 120 days for soil-contact crops and 90 days for crops not contacting soil.
8. Serve over HTTP, open DevTools → Application → Manifest + Service Workers — no errors, icons listed, app installable.
9. Go offline (DevTools → Network → Offline) and reload — shell and Soil workspace load from cache.
