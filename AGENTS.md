# AGENTS.md

Day planner v1. `SPEC.md` is the product source. `CONTRACT.md` is the engineering contract. If they disagree, or if either is unclear, ask before choosing.

## Stack

- Backend: Python 3.12, FastAPI, Pydantic, pytest, mypy in strict mode
- Frontend: React, Vite, TypeScript, mobile-first
- Maps: Google Maps JavaScript API, Places autocomplete, Routes API (Compute Route Matrix)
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
  components/  features/  api/  storage/
```

## Design rules

- `domain/` imports nothing from FastAPI or Google.
- The planner depends on a TravelTimeProvider protocol: `matrix(locations) -> seconds[origin][destination]`.
- The server API key stays on the backend. The browser uses a separate key restricted by referrer.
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
