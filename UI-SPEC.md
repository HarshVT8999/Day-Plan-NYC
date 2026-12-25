# NYC Day — UI, UX and onboarding spec

The product is New York only. People choose Drive, Walk, or Bike. Place search stays inside the city. Travel copy uses minutes and the selected mode.

Dec 24, 2026 · @Harshv

Reviewed HarshVT8999/day-planner at commit 6a3c395. The planning engine is good — `search.py` is branch-and-bound with dominance pruning, better than the original spec asked for. The interface is a form bolted onto it. This is a ground-up rebuild of `frontend/src`.

`UI-SPEC.md` is the source of truth for the frontend. Where it contradicts `SPEC.md`, `UI-SPEC.md` wins.

## Fix first

`npm run build` currently fails, so none of the redesign can ship until these are cleared.

### Build-breaking (4 TypeScript errors, tsc -b exits 2)

| File | Line | Error |
| --- | --- | --- |
| `components/PlanMap.tsx` | 258 | `directionsRenderer.setDirections` is of type unknown |
| `components/PlanMap.tsx` | 261 | `window.google` is possibly undefined |
| `features/AccountMenu.tsx` | 1 | `FormEvent` needs `import type` under `verbatimModuleSyntax` |
| `features/AuthScreen.tsx` | 1 | same |

Give the Google Maps globals a real type instead of casting to unknown: declare a minimal interface for the DirectionsRenderer and DirectionsService members actually used, and guard `window.google` once at the top of the function rather than at each call site.

### Dead and broken code

- `features/AuthScreen.tsx` (157 lines) is imported nowhere. `AccountMenu.tsx` duplicates its sign-in logic. Delete `AuthScreen.tsx`.
- `navigateUrl()` in `features/defaults.ts` is imported nowhere. The Navigate button in `NowScreen.tsx` only sets `navigating = true`, which draws a polyline. It must open `navigateUrl(stop.location)` in a new tab. This is the one thing a driver actually presses.
- `handleDone` in `App.tsx` marks a stop done but never recalculates, so every later `leave_by` stays stale. After marking done, either replan or mark the remaining items visibly stale.
- Three oxlint `set-state-in-effect` warnings (`AccountMenu.tsx:53`, `AccountMenu.tsx:64`, `AuthScreen.tsx:37`). Deleting AuthScreen clears one; derive the other two during render.

### Accessibility baseline

`SetupScreen.tsx`, `NowScreen.tsx` and `LocationFields.tsx` contain zero `aria-*`, `role` or `alt` attributes. Every icon-only button needs an `aria-label`, every decorative SVG needs `aria-hidden="true"`, and the error banner needs `role="alert"` so it is announced when planning fails.

## Design tokens

Replace the 12 ad-hoc variables in `index.css` with role-named tokens. The current cream-and-serif look reads as editorial; this app is glanced at for two seconds in a car, often in sunlight, so it needs high contrast and big numerals.

Direction: dark map, light sheet, one action colour, oversized tabular numerals. Keep copper as the brand mark only.

### Colour

| Token | Value | Use |
| --- | --- | --- |
| `--map` | `#0E131A` | Map base and chrome |
| `--surface` | `#FFFFFF` | Sheets, cards |
| `--surface-sunken` | `#F5F6F8` | Input fields, inset rows |
| `--line` | `#E3E6EB` | Hairlines |
| `--line-strong` | `#CDD3DB` | Input borders |
| `--text` | `#10151C` | Primary text |
| `--text-2` | `#4A5361` | Secondary text |
| `--text-3` | `#667180` | 13px labels, still 5:1 on white |
| `--icon-faint` | `#9AA3B0` | Icons and dividers, never text |
| `--action` | `#0B4FD0` | Primary buttons, route line |
| `--ontime` | `#0B6B4F` | On-time status |
| `--soon` | `#8A5300` | Leave now, tight |
| `--late` | `#B3261E` | Late, dropped, errors |
| `--brand` | `#C2410C` | Wordmark and selected pin only |

Each status token needs a tint for backgrounds: `--ontime-tint` `#E7F4EF`, `--soon-tint` `#FBF0DD`, `--late-tint` `#FBEAE8`. Status is never carried by colour alone: always pair it with an icon and a word (“On time”, “Leave now”, “12 min late”).

Dark mode (add `@media (prefers-color-scheme: dark)`; the app currently hard-codes `color-scheme: light`): `--surface` `#161A21`, `--surface-sunken` `#0E131A`, `--line` `#262C36`, `--text` `#F2F4F7`, `--text-2` `#AEB6C2`, `--text-3` `#8C95A3`. Lighten `--action` to `#5C93FF` and each status by roughly the same amount so contrast holds.

### Type

Drop Fraunces. A serif display face makes timetable numbers harder to scan and sets the wrong tone for a tool. Use one family — Inter, or keep Source Sans 3 since it already loads — and set `font-variant-numeric: tabular-nums` on every element that shows a time, so digits do not jitter as the clock ticks.

| Role | Size / line / weight | Notes |
| --- | --- | --- |
| `--t-hero` | 56 / 1.0 / 700 | The leave-by time; -0.02em |
| `--t-time` | 32 / 1.1 / 700 | Stop times in the timeline |
| `--t-title` | 24 / 1.25 / 650 | Screen titles |
| `--t-section` | 17 / 1.3 / 600 | Section heads |
| `--t-body` | 15 / 1.45 / 400 | Body |
| `--t-label` | 13 / 1.35 / 500 | Field labels |
| `--t-micro` | 11 / 1.3 / 600 | Uppercase, 0.06em |

### Spacing, radius, elevation

- Space scale on a 4px base: 4, 8, 12, 16, 20, 24, 32, 40, 48. No other values.
- Radius: control 10, card 14, sheet 20 (top corners only), pill 999.
- Shadow: sheet `0 -8px 32px rgba(10,15,22,.18)`, popover `0 8px 24px rgba(10,15,22,.14)`, map pin `0 2px 6px rgba(10,15,22,.30)`. Three shadows total, no others.
- Touch targets stay at 44px minimum, which the current 2.85rem buttons already meet.

Motion: 150ms ease-out for state changes, 240ms `cubic-bezier(.32,.72,0,1)` for the sheet. End every animation inside `@media (prefers-reduced-motion: reduce)`.

### Button hierarchy

The app has seven elements with `className="primary"`, and NowScreen has two side by side, so nothing reads as the main action. Define four classes and enforce one rule.

1. `.btn-primary` — filled `--action`. Exactly one per screen.
2. `.btn-secondary` — `--surface` with a `--line-strong` border.
3. `.btn-quiet` — text only, no background.
4. `.btn-danger` — for delete and discard.

On the Now screen the single primary is Navigate. Replan and Arrived are secondary.

## Stop entry: the one thing to fix

This is the biggest problem in the app and worth more than every other change combined.

**What it does now.** `components/LocationFields.tsx` renders Label, Address, Latitude and Longitude for every stop. `SetupScreen.tsx` wraps that in a card with Title, Kind, Priority, Duration, and either Fixed start or Window start plus Window end. That is nine or ten inputs per stop, so five stops means about fifty fields. Nobody knows their own latitude. Worse, without `VITE_GOOGLE_MAPS_BROWSER_KEY` the address field is replaced by a dropdown of eight hard-coded Manhattan places from `features/places.ts`, and `createDefaultDay()` seeds every new user’s start point to 12 Oak Street, New York.

The original target was five stops entered in under two minutes. As built, it cannot be met.

**What replaces it.** One search field, with everything else defaulted and revealed only on request.

1. A persistent Add a stop field sits at the top of the stop list.
2. Typing shows place suggestions after 250ms of quiet: name in `--text`, address in `--text-3`, keyboard navigable with arrow keys and Enter.
3. Picking one adds the stop immediately with defaults: flexible, 15 minutes, must-do, title taken from the place name. The field clears and keeps focus so the next stop can be typed straight away.
4. The new row animates in and shows an inline Undo for a few seconds.

Latitude and longitude are never shown. They are carried on the object and resolved by the server.

### Server-side geocoding (new work)

Move place lookup to the back end so the browser key stops being a requirement and the fake-places fallback disappears.

| Endpoint | Input | Output |
| --- | --- | --- |
| `GET /api/places/search` | `q`, optional `near=lat,lng`, session | `[{ place_id, name, address, lat, lng }]` |

- Back it with Google Places Autocomplete plus Place Details, using the existing server key. Pass a session token per typing session so autocomplete bills as one request rather than per keystroke.
- The fake provider returns the eight sample places filtered by substring, so development with no key still works and still looks like real search.
- Debounce at 250ms, cap at 5 suggestions, and abort superseded requests so a slow response cannot overwrite a newer query.

### Editing a stop

Tapping a row opens a sheet, not an inline card:

- Duration as chips: 15m / 30m / 1h / 2h, plus a stepper for anything else. No number input as the default path.
- Timing as two segments, Anytime and Fixed time. Choosing Fixed time reveals one time picker. The window start and window end fields appear only under a Set a window disclosure, which most users will never open.
- Priority under a More disclosure, since must-do is right almost always.
- Delete as `.btn-danger` at the bottom, with undo.

### Start point

Ask for home once, on first run, then remember it per account. Offer Use my current location beside the field. Never default a new user to a sample address in another city.

### The collapsed stop row

Reorder handle, index badge, title, then a right-aligned time or duration, with a small amber dot when the stop is fixed. Minimum height 56px. The whole row is one `<button>` so keyboard and screen-reader users reach it, which the current `.stop-row` already gets right.

## Information architecture

The current app is a three-step wizard: type `Screen = "setup" | "plan" | "now"`, switched by `setScreen()`. Going back to change one stop throws the user from the plan into a 255-line form and loses the map. That structure is the root of most of the interface problems, so the revamp replaces it rather than restyling it.

**One surface, three modes.** The map mounts once and never unmounts. A single sheet sits over it and changes content.

| Mode | The sheet holds | Entered by |
| --- | --- | --- |
| compose | Day list, quick-add field, day window | First run, or Edit day |
| review | Hero leave-by, timeline, what doesn’t fit | A plan returning |
| drive | Next stop, status band, Navigate | Start day |

These are sheet contents, not screens. There are no full-screen transitions anywhere in the app.

**Why it matters beyond tidiness.** `PlanScreen` and `NowScreen` each render their own `<PlanMap>`, so moving between them unmounts Leaflet and builds it again, discarding camera position and refetching tiles. A persistent map removes that whole class of flicker and makes the mode change feel like one app instead of three.

**Editing never navigates.** Tapping a stop in review opens a stop sheet over the plan, applies the change, and replans in place. The user keeps their position in the day. This one change does more for the feel of the app than any amount of restyling.

**Add routing.** There is none today; `window.history.replaceState` appears only to strip auth query parameters. Give each mode a path (`/`, `/plan`, `/drive`) so the back button works, a reload returns to the same place, and a plan can be linked. The stop sheet is a modal route (`/plan/stop/:id`) so back closes it.

## Component inventory

Build these as the complete set. Do not invent a parallel structure.

| Component | Purpose | Key props |
| --- | --- | --- |
| `AppShell` | Map, header and sheet; owns mode | `mode`, `day`, `plan` |
| `MapCanvas` | The one persistent map | `pins`, `route`, `selectedId`, `focus` |
| `Sheet` | Snap points, drag handle, scroll lock | `snap`, `onSnapChange` |
| `DayList` | Compose mode body | `day`, `onChange` |
| `QuickAdd` | Search field and suggestions | `onPick`, `near` |
| `StopRow` | One collapsed stop | `stop`, `index`, `selected` |
| `StopSheet` | Edit or add one stop | `stop`, `onSave`, `onDelete` |
| `DurationChips` | 15m / 30m / 1h / 2h plus stepper | `value`, `onChange` |
| `TimingSegment` | Anytime vs Fixed, reveals pickers | `stop`, `onChange` |
| `Timeline` | Shared stop and leg list | `day`, `plan`, `selectedId` |
| `DriveChip` | One leg between two stops | `driveMin`, `leaveBy`, `late` |
| `HeroTime` | The oversized leave-by | `time`, `timezone`, `status` |
| `StatusBand` | On time / Leave now / Late | `status`, `detail` |
| `NextStopCard` | Drive mode body | `item`, `stop`, `onNavigate`, `onArrived` |
| `ReplanDiff` | Moved, dropped, late | `changes`, `onAccept`, `onReject` |
| `UnscheduledList` | What doesn’t fit, collapsed | `items`, `onEditStop` |
| `EmptyState` | Headline, line, one action | `title`, `body`, `action` |
| `Banner` | Network and server failures only | `tone`, `message` |
| `AccountSheet` | Sign in, calendar, sign out | `user`, `calendarConnected` |
| `Button` | Four variants from the token section | `variant`, `size` |
| `Field` | Label, control, inline error | `label`, `error` |
| `Skeleton` | Loading rows | `rows` |

`LocationFields.tsx`, `SetupScreen.tsx` and `AuthScreen.tsx` are all deleted. `PlanScreen.tsx` and `NowScreen.tsx` become thin mode bodies that compose `Timeline` and `NextStopCard`.

## Screen specs

### The shared shell

The map is always behind; content sits in a panel over it. On desktop that panel is a 400px rail inset 24px from the left. On phones it is a bottom sheet. The 56px dark header stays, but carries only the wordmark and the account button.

### The bottom sheet

`.planner-panel` is currently a fixed box pinned at `bottom: 12px` with `max-height: 54vh`, which leaves the map a sliver and gives no way to resize. Replace it with a draggable sheet:

- Three snap points: peek 136px, half 52vh, full 88vh.
- A 36 × 4px handle in `--icon-faint`, 12px of padding above and below, as the drag affordance.
- Top corners at radius 20, `--surface` background, sheet shadow.
- Inner content scrolls only at full height; at peek and half, dragging moves the sheet.
- Under `prefers-reduced-motion: reduce` the sheet snaps without the spring.

### The timeline

This is the heart of the plan and the Now screens, so build it once as a shared component.

- A 2px `--line` rail runs vertically through the centre of the index badges.
- Index badge: 28px square, radius 8, `--surface-sunken`, `--text`. Selected becomes `--brand` with white text. Completed becomes a check on `--ontime-tint`.
- Between two stops sits a drive chip, inset 44px from the left so it aligns past the rail: a car icon, then `12 min`, then `· leave 9:35`. 13px, `--text-3`, no background.
- When a leg runs late the chip turns `--late` and gains the reason inline, rather than pushing a separate banner to the top of the panel.
- No rail segment below the final item.

### Plan screen

Today the thing a driver needs most, the leave-by time, is 0.82rem text inside `.drive-leg`, while the screen title says “Driving order”. Invert that.

1. Summary strip at the top: `5 stops · 1h 12m travel · done by 4:15pm`, 13px `--text-2`.
2. Hero: `Leave by 8:40` in `--t-hero` with tabular numerals, and a status dot. This is the first thing the eye lands on.
3. Timeline as above, start point through return leg.
4. Doesn’t fit, collapsed, showing a count: `2 stops don't fit`. Expanding lists each with its reason from the existing UnscheduledReason codes, and an Edit action that opens that stop’s sheet directly instead of throwing the user back to the whole form.
5. Sticky footer with one primary, Start day, and a quiet Edit day.

Warnings currently render as a stack of `.banner warn` blocks above the list. Attach each to the stop or leg it concerns instead, and keep only day-level warnings such as `RETURN_TIGHT` at the top.

### Now screen

The money screen. One job: tell a driver what to do in the next thirty seconds.

1. Status band, full width, radius 8, tinted: an icon, a word and a detail. `On time · arrive 9:52`, `Leave now`, or `12 min late`.
2. Destination: name at `--t-title`, address at 13px `--text-3`.
3. Hero: `Leave by 9:35` at `--t-hero`. Below it, `Arrive 9:52 · 18 min` at 15px `--text-2`.
4. Primary: in-app guidance, full width, 56px tall. Turn-by-turn stays on the map so the driver does not leave the planner.
5. Arrival is confirmed from location when the driver is near the stop. Arrived still works farther away, with a distance warning.
6. Quiet: Running late? Replan, which is where replanning belongs — not as a second filled button competing with Navigate.

On arrival at the last stop, show a short completion state with the day’s totals and a Plan tomorrow action.

### Replan result

The current panel prints `Moved: a, b`, `Dropped:` and `Late:` as comma-joined lists with a `none` fallback, which is unreadable. Show a real diff:

- Moved: stop name, then `9:15 → 9:45` with the old time struck through in `--text-3`.
- Dropped: stop name, the reason in plain words, and a Keep it anyway action.
- Late: stop name and `late by 12 min` in `--late`.
- Footer: Use this plan as primary, Keep the old one as secondary.

Until one is chosen, the replan is a proposal and the accepted plan does not change. That matches how the back end already returns `ReplanResponse` with both a plan and a change set.

## Map design

The map is the product’s main surface and currently gets the least design attention: default OpenStreetMap raster tiles, 30px square pins with a 2px border, and a dark SVG grid as a keyless fallback.

**Collapse three maps into one.** `PlanMap.tsx` is 343 lines carrying three render paths: a Google path, a Leaflet path, and `.keyless-map`, an SVG grid shown when no browser key exists. Once place lookup moves server-side there is no keyless state left for the map, because Leaflet with raster tiles needs no key at all. Delete `GooglePlanMap` and the grid fallback and keep one Leaflet map. Google then stays strictly server-side, for routes and places.

**Basemap.** Default OSM tiles render every road label and shop pin at full saturation, which fights the plan drawn on top. Switch to a basemap designed to sit under data:

- Light: CARTO Positron. Dark: CARTO Dark Matter. Both are free with attribution and drop straight into Leaflet’s TileLayer.
- Follow `prefers-color-scheme` to pick between them, matching the token set.
- If more mute is wanted, apply `filter: saturate(0.8)` to `.leaflet-tile-pane` only — never the map root, or the pins desaturate with it.

**Pins.** Shape carries the stop kind, so colour is never the only signal:

| Pin | Shape and fill |
| --- | --- |
| Flexible stop | 28px circle, `--text` fill, white number, 2px white ring |
| Fixed appointment | 28px rounded square, radius 8, same fill and ring |
| Selected | `--brand` fill, scales to 34px, 150ms ease-out |
| Done | `--ontime` fill with a check instead of a number |
| Start and end | 20px dot, `--text-2`, letter S |

All pins get the map-pin shadow from the token set. Keep `markerColors` and `stopMarkerSvg` as the single place pins are drawn.

**Route line.** Draw it as two stacked polylines, which is how map products keep a line legible over any tile colour: an 8px white casing underneath, then 5px `--action` on top, round caps and joins, 0.9 opacity. In drive mode the travelled portion turns `--icon-faint` so progress is visible at a glance.

**Fitting the view.** `.keyless-map` hard-codes `padding: ... 420px` for the desktop rail, which is wrong at every other size. Compute the fit padding from the live sheet height and rail width so a `fitBounds` never parks a pin behind the sheet. Re-fit on mode change and on snap change, never on a background plan refresh — the camera must not move under someone’s finger.

Attribution stays visible and legible. The current `.leaflet-control-attribution { font-size: 10px }` is below the readable floor; use 11px at `--text-3`.

## Interaction states and motion

Specify every state up front; this is where a redesign usually leaks.

| Component | States to build |
| --- | --- |
| Button | default, hover, focus-visible, active, disabled, loading |
| QuickAdd | empty, typing, suggestions open, no results, error, picked |
| StopRow | default, hover, selected, done, dragging, error |
| Sheet | peek, half, full, dragging |
| Timeline | loading skeleton, ready, empty, partially unscheduled |
| NextStopCard | on time, leave now, late, arrived, last stop done |
| MapCanvas | tiles loading, loaded, offline, no route available |

**Focus.** Every interactive element gets a visible `:focus-visible` ring: 2px `--action` at 2px offset. The app currently has none, so keyboard users cannot see where they are.

**Motion, in full.** Three durations and nothing else: 150ms for state changes, 240ms for the sheet, 200ms for pin selection.

- Sheet snap: transform only, `cubic-bezier(.32,.72,0,1)`.
- New stop row: height and opacity in, 150ms.
- Pin select: scale 1 to 1.21, 200ms ease-out.
- Replan diff: rows stagger in at 40ms intervals, capped at six rows.
- Hero time change: cross-fade the digits, 150ms. No odometer roll.

Everything above ends inside `@media (prefers-reduced-motion: reduce)`, where transforms become instant and the stagger drops to zero. Nothing may start hidden and depend on an animation to become visible.

## Onboarding

There is none today. `createDefaultDay()` returns `stops: []`, so a first-time user lands on a title, two identical grey buttons and an empty Stops heading. Load sample day and Connect Google Calendar are both `.ghost`, so nothing suggests where to begin, and the only primary sits at the bottom of a long scroll.

Two rules for all of it: one screen, one action, and ask for a permission only at the moment it is needed, with the reason beside it. No multi-step tour, no progress dots.

### First run

Map dimmed behind a sheet at half height:

- Headline: Your day, in the right order.
- One line under it: Add where you need to be. We work out the order, the drive times and when to leave.
- Primary: Add your first stop, which focuses the search field.
- Secondary: Use today’s calendar.
- Quiet link: See a sample day, which loads `createSampleDay()`.

The sample is the escape hatch, not a peer of the real action. Today it sits above everything else as the first button on the screen.

### Then, in order

1. **Home.** The first time a stop is added, ask once: Where do you start from?, with Use my current location beside the field. Save it to the account and never ask again. This replaces the Manhattan default.
2. **First stop added.** The sheet becomes the day list. The footer appears with Plan my day now enabled. With zero stops it stays disabled and reads Add a stop to plan your day — better than letting someone plan an empty day.
3. **After the first plan.** Show the plan screen with a single pointer at the hero: This is when to leave. Tap Start day when you head out. Dismissed permanently on tap.
4. **Location permission.** Request it when Start day is pressed, never on load, and precede it with one line: We use your location to tell you when to leave and to replan if you fall behind. If it is denied, the day still works: fall back to the start point, and show Set where I am instead of a dead replan.
5. **Calendar.** Offer it contextually, after the first successful plan: Pull tomorrow’s appointments in automatically? Right now `handleCalendar` sets `"Sign in with Google to use your calendar."` into the red error banner when the user is signed out, which treats a reasonable action as a failure. Make it a prompt with a Sign in button.

## Empty and error states

Every one of these is currently either blank or a red banner.

| State | What to show |
| --- | --- |
| No stops yet | The first-run sheet above |
| Calendar connected, no events today | Nothing scheduled today. plus Add a stop |
| Plan returned nothing schedulable | None of these fit the day window. plus Extend the day and Edit stops |
| Geocoding failed for one stop | Inline on that row, with Try another address, not a banner at the top |
| Offline | A strip in the header: Offline — showing your last saved plan |
| Replan outside the planned date | Today this is the error `Replan only works on the planned date.` Make it an offer: Plan today instead |

**Error placement.** `App.tsx` keeps one error string for the whole application and renders it as a banner at the top of whichever screen is open. A coordinate problem on stop three should appear on stop three. Keep the global banner only for network and server failures, and give field-level problems to their fields.

## Loading

The only feedback now is the word `Planning…` on a button and a muted `Loading…` on boot. Add a skeleton timeline, three grey rows at the real row height, while a plan is calculating, and keep the map visible throughout so the screen never goes blank.

## Copy deck

The app currently mixes registers: Plan the driving day, Day setup, Driving order, Now. Pick one voice and write every string once, in a single module, so it stays consistent and can be translated later.

Voice: second person, present tense, sentence case everywhere. Leave by is the unit of guidance, never departs at. No exclamation marks. An error says what to do next, not what failed internally.

### First run

- Title: Where are you starting in New York?
- Body: We’ll use that as home base, then you add the places you need to be across the city.
- Actions: Start from my location / Search for a starting place / See a sample day

### Compose

- Travel mode: Drive / Walk / Bike
- Quick add placeholder: Add a stop — place or address
- Day window: Out from and Back by
- Return toggle: End the day where it started
- Footer, no stops yet: Add a stop to plan your day
- Footer, ready: Plan my day

### Review

- Summary: `{n} stops · {h}h {m}m travel · done by {time}`
- Hero label: Leave by
- Leg: `{n} min`, and `Wait {n} min` when there is slack before a fixed stop
- Unscheduled, collapsed: `{n} stops don’t fit`
- Footer: Start day and Edit day

### Drive

- Status: On time / Leave now / `{n} min late`, with `Arrive {time}` as the detail
- Actions: Navigate / Arrived / Running late? Replan
- Finished: That’s the day. and `{n} stops, {h}h {m}m travel.`

### Replan

- Title: Here’s an updated plan
- Lines: `{title} moves to {time}` / `{title} won’t fit` / `{title} is {n} min late`
- Actions: Use this plan / Keep the old one

### Reason codes

The back end already emits these; map each to a sentence on the client rather than printing the server’s message field, so the voice holds.

| Code | String |
| --- | --- |
| `WINDOW_SHORTER_THAN_DURATION` | The window is shorter than the visit. |
| `DOES_NOT_FIT` | No room left in the day. |
| `CONFLICTS_WITH_FIXED` | Clashes with a fixed appointment. |
| `UNREACHABLE` | Too far to reach in time. |
| `DROPPED_ON_REPLAN` | Dropped to keep the rest on time. |
| `FIXED_OVERLAP` | Two appointments overlap. |
| `FIXED_UNREACHABLE` | You can’t reach {title} in time. |
| `FIXED_LATE` | {title} starts before you can arrive. |
| `WAIT_BEFORE_FIXED` | {n} min of waiting before {title}. |
| `RETURN_TIGHT` | Getting back is tight. |

### Errors, rewritten

Every string on the left is in the code today.

| Now | Instead |
| --- | --- |
| Could not plan the day. | Couldn’t build a plan. Check your connection and try again. |
| Sign in with Google to use your calendar. | Not an error — a prompt with a Sign in button |
| Replan only works on the planned date. | This plan is for {date}. Plan today instead? |
| The day window has ended. Extend the end time to replan. | Your day ended at {time}. Extend it to keep going. |
| {title} needs latitude and longitude. | {title} needs a place. Search for one. |
| No timed calendar events for this date. | Nothing scheduled today. |
| Could not save the day to your account. | Not saved. We’ll keep trying. |

## What to borrow, and from where

One specific mechanic each, rather than a general mood.

| App | Take this | Applies to |
| --- | --- | --- |
| Google Maps | The bottom sheet: drag handle, three snap points, map never fully covered | The shell on phones |
| Things 3 | Quick entry — one field, type, it is in the list, refine later | Stop entry |
| Flighty | One oversized tabular number as the hero, with a tinted status band above it | Plan and Now screens |
| Citymapper | The leg chip between stops carrying mode, duration and when to leave | The timeline |
| Uber Driver | A single enormous next-action card with nothing competing beside it | Now screen |
| Linear | A restrained palette: one action colour, status colours used only for status | Tokens |
| Raycast | Search as the primary input, fully keyboard navigable | Stop entry, place search |
| Apple Maps | “Leave by” phrasing as the unit of guidance rather than “departs at” | Copy throughout |

**What not to borrow.** Skip the onboarding carousel, the progress dots, the confetti and the illustrated empty states. This is a tool someone opens in a parked car; every screen it shows before the first useful answer is a cost.

**On the current look.** The cream and serif direction is well executed and the restraint in the existing CSS is good — real `<button>` elements, sensible 44px targets, no gradient soup. It is simply tuned for reading rather than glancing. Keep the warmth in the brand mark and the map’s styling; make the data itself cold, high-contrast and large.

Keyboard shortcuts are worth adding once the layout settles, since this is a repeat-use tool: `A` to add a stop, `P` to plan, Enter on a row to edit it, `⌘K` for place search. Do not add a global keydown handler inside an artboard-style preview; wire it at the app root.

## New file structure

The front end is rebuilt, not patched. This is the target tree.

```
frontend/src/
  tokens.css              # every token from this spec, light and dark
  app/
    AppShell.tsx          # map + header + sheet, owns mode
    routes.tsx            # /, /plan, /drive, /plan/stop/:id
    useDay.ts             # day state and persistence
    usePlan.ts            # plan, replan, proposal handling
  map/
    MapCanvas.tsx         # the one Leaflet map
    pins.ts               # pin SVG by kind and state
    routeLine.ts          # casing + line, travelled split
  sheet/
    Sheet.tsx             # snap points, handle, scroll lock
    useSnap.ts
  compose/
    DayList.tsx  QuickAdd.tsx  StopRow.tsx  StopSheet.tsx
    DurationChips.tsx  TimingSegment.tsx
  review/
    Timeline.tsx  DriveChip.tsx  HeroTime.tsx  UnscheduledList.tsx
  drive/
    NextStopCard.tsx  StatusBand.tsx  ReplanDiff.tsx
  ui/
    Button.tsx  Field.tsx  Banner.tsx  Skeleton.tsx  EmptyState.tsx
  copy/
    strings.ts            # the copy deck above
    codes.ts              # reason and warning code -> sentence
  api/
    client.ts  types.ts
  storage/
    dayStore.ts
```

Deleted: `features/SetupScreen.tsx`, `features/AuthScreen.tsx`, `features/PlanScreen.tsx`, `features/NowScreen.tsx`, `components/LocationFields.tsx`, `components/PlanMap.tsx`, `App.css`, and the `FAKE_PLACES` array in `features/places.ts`.

Kept as is: `api/types.ts` (the contract is sound), `features/time.ts`, `storage/dayStore.ts`, and the whole of `backend/app/domain/` apart from the engineering fixes listed separately.

## Build order

Six phases. Each one leaves the app working and shippable, so you can stop after any of them, but phases 1 and 2 are the ones that change what the app is — don’t stop before 2.

| Phase | Work | Done when |
| --- | --- | --- |
| 0 | Clear the ground: 4 TypeScript errors, delete `AuthScreen.tsx`, wire Navigate to `navigateUrl` | `npm run build` and `oxlint` are clean |
| 1 | `tokens.css` and the `ui/` primitives. Delete `App.css`. | Nothing renders a hard-coded hex |
| 2 | `AppShell`, one `MapCanvas`, `Sheet` with snap points, routing | The three screens are gone; the map never unmounts |
| 3 | `GET /api/places/search`, `QuickAdd`, `StopRow`, `StopSheet` | Five stops entered in under two minutes, no lat/lng visible |
| 4 | `Timeline`, `DriveChip`, `HeroTime`, `UnscheduledList` | Leave-by is the largest thing on the plan |
| 5 | `NextStopCard`, `StatusBand`, `ReplanDiff` | One primary on drive mode; replan is a proposal |
| 6 | `EmptyState`, first run, permission priming, `copy/`, dark mode, accessibility | Keyboard-only pass through a whole day works |

Re-time after phase 3. Enter five stops with a stopwatch. The original target was under two minutes. If it misses, fix entry before starting phase 4, because nothing later matters if people cannot get their day in.

## Working rules

- One phase at a time. Stop after each with a summary and what to look at.
- The app runs and is usable at the end of every phase.
- Every colour, size, spacing and duration comes from `tokens.css`. No hard-coded hex values and no one-off px values outside the 4px scale.
- Exactly one primary button per mode. If a mode seems to need two, stop and ask.
- Latitude and longitude never appear in the interface.
- All user-facing text comes from `copy/strings.ts`. No string literals in components.
- The app runs with `TRAVEL_PROVIDER=fake` and no API keys, place search included.
- Real `<button>`, `<a href>` and `<label>` elements. No click handlers on divs. `aria-label` on every icon-only control. A visible `:focus-visible` ring on everything focusable.
- Every CSS animation ends inside `@media (prefers-reduced-motion: reduce)`, and nothing starts hidden waiting on an animation to reveal it.
- No component library, CSS framework, animation library or state library. Plain CSS, React, and a router.
- `tsc -b` and `oxlint` stay clean at the end of every phase.
- If the spec is unclear or contradicts the code, ask before choosing.

## Judgement call before phase 1

This spec drops Fraunces and the cream palette for a high-contrast, map-first look, because the app is read at a glance in a car. That is a real change of character. To keep the warm direction, keep `--paper` and `--brand` and take only the type scale, the button hierarchy and the status colours — those carry most of the benefit on their own. Decide before phase 1 starts; it is cheap now and expensive once every component is built against the tokens.
