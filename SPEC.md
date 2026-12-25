# NYC Day: product plan and build spec

Dec 23, 2026 · @Harshv

The live interface is the map-first compose / review / drive sheet in `UI-SPEC.md`. Where this document still describes Day setup, Plan, and Now as separate screens, `UI-SPEC.md` and `README.md` win.

## Product plan

Build a New York web app that puts your day in the best order, tells you when to leave, and replans when you fall behind. Travel can be driving, walking, or biking.

**Problem.** Calendars show appointments but not whether the day works once travel across the city and errands are included.

**First user (assumption to confirm).** Someone moving between several fixed appointments in New York who fits errands around them, on foot, by bike, or by car.

### In version 1

- Enter a start point in New York, fixed appointments and flexible errands
- Choose drive, walk, or bike
- Get the best order, with travel times and a leave-by time for each stop
- See what doesn’t fit and why
- Replan from now with one tap
- Follow in-app guidance to the next stop

**Not in version 1:** public transit, push alerts, live traffic, weather, multi-day planning, chat or voice input.

Accounts, email/password sign-in, and a local SQLite database were added after the first planner build so a signed-in user can keep one saved day.

### User flow

1. Add the day’s start point and start time.
2. Add stops, each with an address and duration.
3. Tap Plan my day and review the timeline and map.
4. Tap Navigate for the next stop, then Done.
5. If behind, tap Replan from now and review what changed.

### Success measures (proposed targets)

| Measure | Target |
| --- | --- |
| Time to enter 5 stops and get a plan | Under 2 minutes |
| Time to calculate a plan, excluding map requests | Under 1 second |
| Test users who plan a second real day | 3 of 5 |

## Build spec

The app is a stateless Python API plus a React front end, and it must run fully without a Google API key.

### Stack

- Backend: Python 3.12, FastAPI, Pydantic, pytest, mypy in strict mode
- Frontend: React, Vite, TypeScript, mobile-first
- Maps: Google Maps JavaScript API, Places autocomplete, Routes API (Compute Route Matrix)
- Storage: SQLite on the backend for accounts and the signed-in user's saved day, plus browser localStorage as a local cache

### Structure

```
backend/app/
  api/          # HTTP routes and request validation only
  domain/       # models and planning logic, no I/O
  providers/    # TravelTimeProvider: FakeProvider, GoogleRoutesProvider
  main.py       # wiring and dependency injection
backend/tests/
frontend/src/
  components/  features/  api/  storage/
```

### Design rules

- `domain/` imports nothing from FastAPI or Google.
- The planner depends on a TravelTimeProvider protocol: `matrix(locations) -> seconds[origin][destination]`.
- `TRAVEL_PROVIDER=fake|google` selects the provider. `fake` is the default and is deterministic.
- The server API key stays on the backend. The browser uses a separate key restricted by referrer.

### Data model

| Model | Fields |
| --- | --- |
| Location | label, lat, lng |
| Stop | id, title, location, duration_min, kind (fixed or flexible), priority (must or optional), fixed_start, window_start, window_end, status (pending or done) |
| DayRequest | date, timezone, start_location, start_time, end_time, return_to_start, buffer_min (default 5), stops |
| PlanItem | stop_id, leave_by, arrive_at, start_at, end_at, drive_min |
| Plan | items, unscheduled (stop_id, reason), warnings, total_drive_min, finish_at |

Times are ISO 8601 with an offset. `fixed_start` is required for fixed stops.

### API

| Endpoint | Input | Output |
| --- | --- | --- |
| POST /api/plan | DayRequest | Plan |
| POST /api/replan | DayRequest, current_location, now, previous Plan | Plan plus changes (moved, dropped, late) |
| GET /api/health | none | status and active provider |

### Screens

1. Day setup: start point, times and the stop list, with add, edit and delete.
2. Plan: timeline, numbered map pins, warnings and unscheduled stops.
3. Now: next stop, leave-by time, Navigate, Done and Replan from now.

Guidance stays in the app and follows the selected travel mode.

**Map cost.** Matrix requests bill per element (origins × destinations), so 10 locations is up to 100 elements. Traffic-aware routing falls in the Pro tier, with 5,000 free events a month against 10,000 for Essentials (Google billing page). Version 1 uses traffic-unaware requests and requests a matrix only when locations change.

### Planning rules

Fixed appointments never move, and the planner reports a conflict instead of hiding it.

Limits: at most 12 stops, of which at most 8 are flexible. Reject larger requests with a clear message.

#### Timing

- `arrive_at` = departure + drive time.
- `start_at` is the later of `arrive_at` + buffer and the fixed start or window opening.
- `end_at` = `start_at` + duration, and must not pass the window end or day end.
- Before a fixed stop, `leave_by` = fixed start − buffer − drive time. Before a flexible stop, it is the planned departure.
- If `return_to_start` is true, the plan includes the trip home. When `return_deadline` is true, that trip must finish by `end_time`.

#### Search

Try every order of the flexible stops around the fixed ones, pruning invalid partial plans. If nothing fits them all, try subsets. Rank valid plans by:

1. Fewest must stops left out
2. Fewest optional stops left out
3. Earliest finish
4. Least total travel time
5. Original input order, so results are repeatable

### Replan

- Start from `current_location` and `now`, and ignore stops marked done.
- Keep fixed times. If one can no longer be reached on time, keep it, mark it late by N minutes and drop optional stops first.
- Return what moved, what was dropped and what is now late.

**Edge cases:** overlapping fixed stops, an unreachable first appointment, a window shorter than the duration, an address with no coordinates, a failed map request, and a day that crosses midnight (reject in version 1).

### Acceptance test

The fake matrix gives 20 minutes between any two different locations. Start at home at 08:00 with a 5-minute buffer and no return home. There is a fixed client visit at 10:00 for 60 minutes and a flexible pharmacy stop of 15 minutes.

| Step | Expected |
| --- | --- |
| Leave home | 08:00 |
| Pharmacy | arrive 08:20, 08:25 to 08:40 |
| Leave for client | 09:35 |
| Client visit | arrive 09:55, 10:00 to 11:00 |

Also test each edge case, each ranking rule and replanning when 45 minutes late.

## Build with Grok Build

Export this doc as Markdown, save it as SPEC.md in an empty repository, and start Grok Build in plan mode. Grok Build reads AGENTS.md and offers plan mode.

### Milestones

1. Project setup, domain models and FakeProvider, with tests passing
2. Planner and the acceptance test
3. Replan logic and the API
4. Day setup and plan screens using fake data
5. Google provider, address autocomplete, map and Navigate link
6. Now screen, error states, mobile polish and README

### Prompt to paste

Read SPEC.md fully. It is the source of truth.

First create AGENTS.md with the stack, design rules, and test and lint commands.

Then propose a plan that follows the six milestones. Wait for my approval.

While building:

- Work one milestone at a time and stop after each with a short summary.
- Write tests before the planner and replan logic.
- Use type hints, SOLID principles and small modules. No I/O in domain/.
- The app must run with TRAVEL_PROVIDER=fake and no API keys.
- Never commit keys. Provide .env.example.
- Do not add anything listed as out of scope.
- If the spec is unclear or contradicts itself, ask before choosing.

Before using real keys: set a daily quota and budget alert in Google Cloud, and check the Maps Platform terms on storing route data.
