# Day planner

Plan a driving day, see when to leave, and replan when you fall behind.

The app runs fully with the fake travel provider and no Google API keys.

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

Open `http://localhost:5173`. Without a browser maps key, choose sample places or enter latitude and longitude.

Use Day setup to add the start point and stops, Plan my day to review the order, then Start day for Navigate, Done, and Replan from now.

## Tests

```bash
cd backend
source .venv/bin/activate
pytest
mypy --strict app tests
```

## Google keys

Copy `.env.example` and `frontend/.env.example`. Keep the server key on the backend (`GOOGLE_MAPS_SERVER_KEY`) and use a separate referrer-restricted browser key (`VITE_GOOGLE_MAPS_BROWSER_KEY`).

Before using real keys:

1. Set a daily quota and budget alert in Google Cloud.
2. Check the Maps Platform terms on storing route data.
3. Version 1 uses traffic-unaware Compute Route Matrix requests and reuses a matrix when locations have not changed.

Never commit keys.
