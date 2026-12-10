# Automatic Rain Tracking — Design Spec

**Date:** 2026-12-07 · **Status:** Approved direction, pending spec review
**Base:** live `main` @ `367020d` (after PR #20)

## 1. Problem

Rain only enters the log when the owner remembers to log it manually (`rainModal`). Yesterday's storm — the single most watering-relevant fact — is invisible to insight/watering logic unless logged by hand.

## 2. Decisions (owner-approved)

| Item | Decision |
|---|---|
| Source | Open-Meteo **forecast API with `past_days=14`** (analyzed past days) — not the archive API, whose data lags ~5 days behind |
| Separate request | Dedicated lightweight fetch (`daily=rain_sum` only, `forecast_days=1`) so the main forecast/hourly arrays and their index assumptions (`today = [0]`) are untouched |
| Precedence | Manual gauge entries always win; auto entries never overwrite a manual entry for the same date |
| Today | Excluded (total not final until tomorrow) |
| Storage | Same `S.rain` log, entries `{date, amount, auto:true}`; manual entries unchanged shape |

## 3. Sync logic (`index.html`)

`syncAutoRain()` — called inside `weather()` success path (after main forecast stored+saved), own try/catch (failure never fails weather update):
- Fetch `https://api.open-meteo.com/v1/forecast?latitude&longitude&daily=rain_sum&past_days=14&forecast_days=1&precipitation_unit=inch&timezone=auto` (reuse lat/lon validation + abort timeout pattern; no-cache).
- `todayStr` = location-local today from the **main** response `x.current.time` date part when available, else device-local `key()`.
- `mergeAutoRain(existing, past, todayStr)` (pure, exported for tests):
  - Manual dates = dates of entries without `auto` flag.
  - For each past day with `date < todayStr` and `amount >= 0.01`: skip if manual date; else upsert auto entry (amount rounded 2dp) — updates amount if model revised it.
  - Prune auto entries with `date < todayStr − 60 days`. Manual entries never pruned.
  - Return sorted-by-date array; caller assigns `S.rain` + `save()` only if changed (deep-compare JSON).
- `rainSave`: on manual save, remove any `auto` entry with the same date (one entry per date invariant).
- `rainHistory()`: rows for auto entries append ` <span class="tag">auto</span>`.

Consumers unchanged: `loggedRain()` sums all entries; insight/watering restraint picks auto rain up automatically.

## 4. SW + testing

Cache bump `garden-ai-v64 → garden-ai-v65`.

Playwright (`tests/e2e/auto-rain.spec.js`, route interception):
- Main forecast route returns minimal valid payload; past_days route returns 14 past days incl. yesterday 1.20″, a 0.00 day, and a date with a pre-seeded manual entry (0.77″).
- After load/refresh: `S.rain` contains yesterday auto 1.2, manual date unchanged 0.77 (no auto dup), zero day absent, today absent.
- Manual log for an auto date → single manual entry remains (auto removed).
- Offline failure of the past-days route only → weather still updates, rain log unchanged, no page errors.
- Existing today/watering specs green (no-tap/no-history fallbacks untouched).

## 5. Out of scope

Rain gauges/devices; hourly rain accumulation into today's total; changing forecast request shape; pruning manual entries; UI beyond the `auto` tag.

## 6. Risks

- Model rain ≠ gauge rain at the exact garden — mitigated by manual-wins precedence and the `auto` tag transparency.
- Extra request per 30-min refresh — negligible; failure isolated in own try/catch.
- Location change: auto amounts for overlapping dates update to the new location on next sync (manual still wins).
