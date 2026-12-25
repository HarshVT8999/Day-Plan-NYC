# NYC Day

Plan a day across New York by driving, walking, or biking. Add each place, how long you will stay, and any time you have to be there. The app orders the stops, shows arrival and leave times, and tells you when to head home.

Example: spend 20 minutes at the Rockefeller Center tree, then be at House of Yes in Brooklyn at 10:00 PM. NYC Day works out when to leave, when you arrive, how long the wait is before the appointment, and when you get back.

The map stays on screen the whole time. After you start the day, guidance stays in the app. Location confirms when you arrive. If you fall behind, replan from where you are.

You can plan signed out. Sign in to save the day to an account.

Demo account: `demo@dayplanner.local` / `planner-demo`.

## What it does

- Start from your current location, last start, or a searched New York place
- Drive, Walk, or Bike, each with its own travel times and route
- Flexible stops with a stay time, or **Be there at** for a fixed appointment
- A scheduled timeline: arrive, stay, leave, travel, and wait
- Optional trip home, with **Back by** or **No deadline for coming back**
- In-app guidance, arrival checks, and **Running late? Replan**
- Google Maps when a browser key is set, otherwise a muted OpenStreetMap fallback

Place search is limited to New York City. Public transit is not included.

## Plan a day

1. Start from your location, or search for a starting place. If GPS times out, use **Use last start** or search.
2. Choose Drive, Walk, or Bike.
3. Search for each stop. Set **Time at this stop**, and switch to **Be there at** when you have a fixed arrival.
4. Leave **Come back home** on if you want the trip back. Set **Back by**, or check **No deadline for coming back**.
5. Tap **Plan my day**. The sheet shows leave-by time, stop order, stay blocks, and when you get home.
6. Tap **Start day**. Follow the route in the app. Location confirms arrival. Use **Running late? Replan** if the day slips.

**See a sample day** on the first screen loads a short Manhattan example. If you plan today after the listed start time, planning uses the current time. After 6pm, or when fewer than three hours remain before 6pm, the day runs until 11:45pm.

## Run locally

Backend:

```bash
cd backend
/opt/homebrew/bin/python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
TRAVEL_PROVIDER=fake uvicorn app.main:app --reload
```

Frontend:

```bash
cd frontend
export PATH="/opt/homebrew/bin:$PATH"
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. With `TRAVEL_PROVIDER=fake`, the app runs with no Google keys and uses built-in sample places.

Health check: `GET /api/health` returns status and the active travel provider.

Accounts and the signed-in saved day live in SQLite. The default path is `backend/data/day_planner.db`. If `DAY_PLANNER_DB` is a relative path, it is resolved from the backend process working directory.

## Tests

```bash
cd backend
source .venv/bin/activate
pytest
mypy --strict app tests
```

```bash
cd frontend
export PATH="/opt/homebrew/bin:$PATH"
npm run build
npx oxlint --deny-warnings
```

## Sign-in

Email and password work with any real address. Magic links also work: without SMTP, the local sign-in link is shown in the Sign in panel.

Continue with Google starts OAuth after these keys are set in `.env`:

- `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET`
- redirect URI `http://127.0.0.1:5173/api/auth/google/callback`
- Enable the Google Calendar API on that OAuth client

GitHub sign-in appears when `GITHUB_OAUTH_CLIENT_ID` and `GITHUB_OAUTH_CLIENT_SECRET` are set. Callback URL: `http://127.0.0.1:5173/api/auth/github/callback`.

After Google sign-in, you can add today’s calendar events as fixed stops. Existing stops stay on the day.

## Maps and keys

Copy `.env.example` to `.env` and `frontend/.env.example` to `frontend/.env`.

- `TRAVEL_PROVIDER=google` uses Google travel times and place search. Set `GOOGLE_MAPS_SERVER_KEY` on the backend.
- `VITE_GOOGLE_MAPS_BROWSER_KEY` in `frontend/.env` turns on the in-app Google map. Enable Maps JavaScript API and Directions API, and restrict the key to `http://127.0.0.1:5173`.
- If the browser key is missing or Google Maps fails to load, the app falls back to OpenStreetMap.

Drive, walk, and bike each use their own travel times and route. Guidance stays in the app.

Before using real keys:

1. Set a daily quota and budget alert in Google Cloud.
2. Check the Maps Platform terms on storing route data.
3. Version 1 uses traffic-unaware Compute Route Matrix requests and reuses a matrix when locations have not changed.

Never commit keys. `.env` and `frontend/.env` stay local.
