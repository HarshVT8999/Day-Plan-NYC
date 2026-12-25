# AGENTS.md

NYC Day. `SPEC.md` is the product source. `CONTRACT.md` is the engineering contract. `UI-SPEC.md` is the source of truth for the frontend. If they disagree, `UI-SPEC.md` wins for interface work. If anything else is unclear, ask before choosing. The product is New York only, with drive, walk, and bike. Public transit is out of scope.

## Stack

- Backend: Python 3.12, FastAPI, Pydantic, pytest, mypy in strict mode
- Frontend: React, Vite, TypeScript, mobile-first
- Maps: Google Maps JavaScript API in the browser when `VITE_GOOGLE_MAPS_BROWSER_KEY` is set; Leaflet with OpenStreetMap tiles is the fallback. Places search and Routes API (Compute Route Matrix) stay on the backend
- Storage: SQLite for accounts and the signed-in saved day; localStorage is a local cache
- Travel times: `TRAVEL_PROVIDER=fake|google`. `fake` is the default, deterministic, and must run with no API keys.

## Structure

```
backend/app/
  api/          # HTTP routes and request validation only
  domain/       # models and planning logic, no I/O
  providers/    # TravelTimeProvider: FakeProvider, GoogleRoutesProvider
  main.py       # wiring and dependency injection
backend/tests/
frontend/src/
  app/  compose/  review/  drive/  map/  sheet/  ui/  copy/  features/  api/  storage/
```

## Design rules

- `domain/` imports nothing from FastAPI or Google.
- The planner depends on a TravelTimeProvider protocol: `matrix(locations) -> seconds[origin][destination]`.
- The server API key stays on the backend. The browser Maps key is only for the in-app map and must be restricted by referrer.
- Use type hints, SOLID principles, and small modules. No I/O in `domain/`.
- Never commit keys. Provide `.env.example`.
- Do not add anything listed as out of scope in `SPEC.md`.
- Work one milestone at a time and stop after each with a short summary.
- Write tests before the planner and replan logic.

## Commands

Python 3.12 is `/opt/homebrew/bin/python3.12` on this machine. Node from Homebrew is `/opt/homebrew/bin/node`.

From `backend/`:

```bash
/opt/homebrew/bin/python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
pytest
mypy --strict app tests
```

From `frontend/`:

```bash
export PATH="/opt/homebrew/bin:$PATH"
npm install
npm run dev
npm run build
npx tsc --noEmit
```

Run the API with the fake provider (no keys):

```bash
cd backend
TRAVEL_PROVIDER=fake .venv/bin/uvicorn app.main:app --reload
```

Health check: `GET /api/health` returns status and the active provider.
