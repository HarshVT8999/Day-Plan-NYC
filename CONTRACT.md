# NYC Day contract

Product intent lives in `SPEC.md`. This file freezes the engineering contract used by the API, domain, and frontend. If this file and `SPEC.md` disagree, stop and ask.

## Scope

In scope: one local New York day, one person, travel by drive, walk, or bike. Start point, fixed appointments, flexible errands, leave-by times, unscheduled reasons, replan from now, in-app guidance to the next stop.

Out of scope: public transit, push alerts, live traffic, weather, multi-day planning, chat or voice input.

The app must run with `TRAVEL_PROVIDER=fake` and no API keys.

## Domain model

All instants are timezone-aware ISO 8601 strings with offset, for example `2026-12-23T08:00:00-05:00`. API durations are integer minutes. The travel matrix is integer seconds.

### Location

- `label`: 1-80 chars
- `address`: 1-200 chars
- `lat`: `-90..90`, required for planning
- `lng`: `-180..180`, required for planning

`lat` and `lng` may be omitted only on input that the API rejects with `MISSING_COORDINATES`. Same location means identical `lat` and `lng` after rounding to 6 decimal places. Drive time is then 0.

### Stop

- `id`: client-generated UUID, unique within the day
- `title`: 1-80 chars
- `location`: `Location`
- `duration_min`: integer `>= 1`
- `kind`: `fixed` | `flexible`
- `priority`: `must` | `optional`
- `fixed_start`: required if `kind=fixed`, otherwise null
- `window_start`, `window_end`: optional
- `status`: `pending` | `done`

Fixed stops require `fixed_start` and must have null windows. Flexible stops must have null `fixed_start`. If both window bounds exist, `window_start < window_end`. A window shorter than `duration_min` is valid input and unschedulable with reason `WINDOW_SHORTER_THAN_DURATION`.

`POST /api/plan` ignores `status=done`.

### DayRequest

- `date`: `YYYY-MM-DD`
- `timezone`: IANA name
- `start_location`: `Location`
- `start_time`, `end_time`: instants
- `return_to_start`: boolean, default false
- `return_deadline`: boolean, default true. When false and `return_to_start` is true, the return leg is still scheduled even if it finishes after `end_time`, as long as it stays on the same local date.
- `buffer_min`: integer `>= 0`, default 5
- `travel_mode`: `drive` | `walk` | `bike`, default `drive`
- `stops`: list of `Stop`

`start_time < end_time`. Every input instant must fall on `date` in `timezone`. Any input or computed instant on another local date is `MIDNIGHT_CROSSING`. At most 12 stops and at most 8 flexible stops (`LIMIT_EXCEEDED`). Duplicate stop ids are `VALIDATION_ERROR`.

### PlanItem

- `stop_id`
- `leave_by`, `arrive_at`, `start_at`, `end_at`
- `drive_min`: ceiling of matrix seconds to minutes for the day’s `travel_mode`
- `late_min`: integer `>= 0`

### ReturnLeg

Present only when `return_to_start=true`. Fields: `leave_by`, `arrive_at`, `drive_min`. When `return_deadline=true`, return `arrive_at` must be `<= end_time`.

### UnscheduledStop

- `stop_id`
- `reason`: `WINDOW_SHORTER_THAN_DURATION` | `DOES_NOT_FIT` | `CONFLICTS_WITH_FIXED` | `UNREACHABLE` | `DROPPED_ON_REPLAN`
- `message`

### Warning

- `code`: `FIXED_OVERLAP` | `FIXED_UNREACHABLE` | `FIXED_LATE` | `WAIT_BEFORE_FIXED` | `RETURN_TIGHT`
- `message`
- `stop_ids`

### Plan

- `items`, `return_leg`, `unscheduled`, `warnings`, `total_drive_min`, `finish_at`

Planning conflicts return HTTP 200 with `unscheduled` and `warnings`. They are not HTTP errors.

### ReplanRequest

- `day`: `DayRequest`
- `current_location`: `Location`
- `now`: instant
- `previous_plan`: `Plan`

### ChangeSet

- `moved`: `{ stop_id, previous_leave_by, new_leave_by, previous_start_at, new_start_at }`
- `dropped`: `{ stop_id, reason, message }`
- `late`: `{ stop_id, late_min, fixed_start, start_at }`

### ReplanResponse

- `plan`: `Plan`
- `changes`: `ChangeSet`

## Timing

- `arrive_at = departure + drive`
- `start_at` is the later of `arrive_at + buffer_min` and `fixed_start` or `window_start`
- `end_at = start_at + duration_min` and must not pass `window_end` or `end_time`
- Flexible `leave_by` is the planned departure
- Fixed `leave_by = fixed_start - buffer_min - drive`, unless replan makes that time already past
- Buffer applies at every stop, including the first

Acceptance timeline with the fake 20-minute matrix, start 08:00, buffer 5, no return:

- Leave home 08:00
- Pharmacy arrive 08:20, 08:25-08:40
- Leave for client 09:35
- Client arrive 09:55, 10:00-11:00

## Search and ranking

Fixed pending stops stay in `fixed_start` order. Search interleaves flexible stops around them and prunes invalid partial plans. If nothing fits every remaining stop, search subsets. Rank by fewest must left out, fewest optional left out, earliest finish, least travel time, original input order.

`FakeProvider` returns 0 seconds for the same rounded coordinates. Otherwise it returns 1200 seconds for drive, 720 seconds for bike, and 2400 seconds for walk. Ranking tests use a test-only matrix provider. Google Route Matrix uses `DRIVE`, `WALK`, or `BICYCLE`. `routingPreference` is sent only for drive.

## Replan

Ignore done stops. Start from `current_location` and `now`. Keep remaining fixed stops. If a fixed stop cannot be reached on time, keep it, set `late_min`, and add `FIXED_LATE`. Drop optional stops before must stops. Diff against `previous_plan`.

45-minutes-late fixture: pharmacy done, still at pharmacy at 10:20. Client leave 10:20, arrive 10:40, start 10:45, `late_min=45`.

## HTTP API

JSON only. Planner routes require a signed-in session cookie.

Auth:

- `POST /api/auth/register` `{ email, password }` creates an account and sets `day_planner_session`
- `POST /api/auth/login` `{ email, password }` sets the session cookie
- `POST /api/auth/logout` clears the session
- `GET /api/auth/me` returns `{ id, email }`
- `GET /api/auth/methods` reports password, Google, GitHub, and magic-link availability
- `POST /api/auth/magic-link` `{ email }` sends or returns a sign-in link
- `GET /api/auth/magic-link/consume?token=` signs in from that link
- `GET /api/auth/google` and `/api/auth/google/callback` run Google OAuth
- `GET /api/auth/github` and `/api/auth/github/callback` run GitHub OAuth
- `GET /api/day` and `PUT /api/day` load or save `{ day, plan, last_replan }`

Passwords are stored as PBKDF2 hashes. Google and GitHub accounts can be created without a password. The demo account is `demo@dayplanner.local` / `planner-demo`.

Error body:

```json
{
  "error": {
    "code": "LIMIT_EXCEEDED",
    "message": "A day can have at most 12 stops.",
    "details": []
  }
}
```

- `VALIDATION_ERROR` 422
- `MISSING_COORDINATES` 422
- `LIMIT_EXCEEDED` 422
- `MIDNIGHT_CROSSING` 422
- `UNAUTHENTICATED` 401
- `CONFLICT` 409
- `PROVIDER_FAILURE` 502

`GET /api/health` returns `{ "status": "ok", "provider": "fake" | "google" }`.

`POST /api/plan` takes `DayRequest` and returns `Plan`.

`POST /api/replan` takes `ReplanRequest` and returns `ReplanResponse`.

## Frontend

`localStorage` key `day-planner.v1` stores `day`, `plan`, and `last_replan` as a local cache. The signed-in copy lives in SQLite.

No-key location entry uses a built-in fake place list plus optional manual lat/lng. Replan uses browser geolocation, then the last completed stop, then the start point.

Guidance stays in the app. Google Directions uses `DRIVING`, `WALKING`, or `BICYCLING`. The OpenStreetMap fallback uses OSRM `driving`, `foot`, or `bike`. Place search is biased to New York City and drops hits outside the city bounds.
