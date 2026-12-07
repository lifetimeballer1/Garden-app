# Automatic Rain Tracking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Yesterday's rain tracks itself — a separate past-days Open-Meteo fetch upserts `auto` entries into the rain log on every weather refresh, manual entries always winning — PR into main.

**Architecture:** `index.html` only: `mergeAutoRain(existing, past, todayStr)` pure helper + `syncAutoRain()` fetch inside `weather()` success path; `rainSave` dedupe; `rainHistory` auto tag. SW → `garden-ai-v65` in Task 2.

**Tech Stack:** Vanilla JS, Open-Meteo forecast API (`past_days=14`), Playwright route interception.

**Spec:** `docs/superpowers/specs/2026-12-07-auto-rain-tracking-design.md`

## Global Constraints

- Main forecast/hourly requests and stored `S.weather` shape unchanged (no `past_days` on the main request — index assumptions preserved).
- Manual entries (`auto` falsy) never overwritten/pruned; today excluded; zero-rain (<0.01) days produce no entry.
- Sync failure is silent-isolated: weather update still succeeds, rain log unchanged, no page errors.
- One entry per date invariant maintained by both merge and `rainSave`.

---

### Task 1: Auto-rain sync + dedupe + history tag

**Files:**
- Modify: `index.html` — `mergeAutoRain`, `syncAutoRain`, call in `weather()` after `save()` of main forecast, `rainSave` dedupe, `rainHistory` tag
- Test: `tests/e2e/auto-rain.spec.js` (new)

**Interfaces:**
- Produces: `mergeAutoRain(existing, past, todayStr)` → new sorted array (pure; `past` = `[{date, amount}]`).
- Produces: `syncAutoRain(lat, lon, todayStr)` → Promise (never rejects; resolves after save-if-changed).
- `todayStr` derivation: main response `x.current.time.slice(0,10)` if valid `YYYY-MM-DD`, else `key()`.

- [ ] **Step 1:** Failing e2e first (route interception per spec §4): seed manual entry for one past date (0.77), route past_days payload (yesterday 1.20, zero day, manual date 9.99 model value, today 5.00) + minimal main forecast → after refresh assert S.rain: yesterday `{amount:1.2, auto:true}`, manual date still 0.77 single entry, no zero entry, no today entry. Manual-log-over-auto case: save manual for yesterday → single manual entry. Past-route failure case: abort past route only → weather ok, rain unchanged, zero pageerrors.
- [ ] **Step 2:** Implement per Interfaces: merge rules (manual-wins, upsert auto, prune auto >60d before todayStr, sort, round 2dp, threshold ≥0.01); fetch URL exactly `daily=rain_sum&past_days=14&forecast_days=1&precipitation_unit=inch&timezone=auto` with lat/lon from settings + timeout abort like main fetch; `rainSave` removes same-date auto; `rainHistory` appends `<span class="tag">auto</span>` for auto rows.
- [ ] **Step 3:** Green: new spec + today-reliability + data-and-backup + smoke + unit watering.
- [ ] **Step 4:** Commit — `feat: automatically track past rain from weather data`

### Task 2: SW v65 + full verification + PR

**Files:**
- Modify: `sw.js` (cache → `garden-ai-v65`)

- [ ] **Step 1:** Bump; grep tracked JS for `garden-ai-v64` remnants (none expected outside docs).
- [ ] **Step 2:** Full suites: unit, smoke, Playwright full `--workers=1` (temp-copy Edge, hash-verified). Port-caused failures → STOP/BLOCKED.
- [ ] **Step 3:** Green → commit `chore: bump SW cache to v65 for auto rain tracking`, push, `gh pr create --base main`: body = problem (manual-only rain), source/precedence rules, today-excluded + prune notes, test evidence counts, local-vs-CI caveat. Do NOT merge.
- [ ] **Step 4:** Append evidence + PR URL to sdd report; return status/PR URL only.

## Self-Review

**Spec coverage:** §3 source/fetch → T1; merge rules → T1 Interfaces + Step 1 cases; manual-wins/rainSave dedupe/tag → T1; §4 SW/tests → T1 spec + T2. §5 out-of-scope respected (main request untouched — verify in diff review).

**Risks:** `x.current.time` format variance — fallback to `key()` covers; route-fixture daily arrays must satisfy main weather() validation (daily.time present) — reuse minimal fixture from existing specs' seeding patterns where possible.
