# Day planner

Plan a driving day, see when to leave, and replan when you fall behind.

The app runs fully with the fake travel provider and no Google API keys. Sign in with a real email and password, a magic link, Google, or GitHub. The demo account is `demo@dayplanner.local` / `planner-demo`.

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

Open `http://localhost:5173`. You can plan while signed out. Use Sign in in the header to save the day to an account. Without a browser maps key, choose sample places or enter latitude and longitude. The API stores accounts and the saved day in `backend/data/day_planner.db`.

Use Day setup to add the start point and stops, Plan my day to review the order, then Start day for Navigate, Done, and Replan from now.

## Tests

```bash
cd backend
source .venv/bin/activate
pytest
mypy --strict app tests
```

## Sign-in methods

Email and password work with any real address, including Gmail. Magic links also work: without SMTP, the local sign-in link is shown in the app.

Continue with Google is always in the Sign in panel. It starts Google OAuth after these keys are set in `.env`:

- `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET`
- redirect URI `http://127.0.0.1:5173/api/auth/google/callback`
- Enable the Google Calendar API on that OAuth client
- `GITHUB_OAUTH_CLIENT_ID` / `GITHUB_OAUTH_CLIENT_SECRET`
- callback URL `http://127.0.0.1:5173/api/auth/github/callback`

After Google sign-in, Day setup can add today’s calendar events as fixed stops.

Maps keys are separate from sign-in keys. With `VITE_GOOGLE_MAPS_BROWSER_KEY`, the planner uses Google Maps in the app.

## Google keys

Copy `.env.example` and `frontend/.env.example`. Keep the server key on the backend (`GOOGLE_MAPS_SERVER_KEY`) and use a separate referrer-restricted browser key (`VITE_GOOGLE_MAPS_BROWSER_KEY`). The browser key turns on the in-app Google map. The server key can geocode calendar addresses.

Before using real keys:

1. Set a daily quota and budget alert in Google Cloud.
2. Check the Maps Platform terms on storing route data.
3. Version 1 uses traffic-unaware Compute Route Matrix requests and reuses a matrix when locations have not changed.

Never commit keys.
