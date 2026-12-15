# Deploying ResaleIQ (Vercel + Render)

Order matters: backend first, then frontend, then one CORS update.

## 1. Backend on Render (free)
1. Push this repo to GitHub.
2. Render → **New → Blueprint** → pick the repo (it reads `render.yaml` at the repo root). Or **New → Web Service** with: Root Directory `ResaleIQ`, Build `pip install -r backend/requirements.txt`, Start `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`, Health check `/api/health`, env `PYTHON_VERSION=3.12.8`.
3. Wait for deploy, then open `https://<your-service>.onrender.com/api/health` — it should return `{"status":"ok",...}`.

## 2. Frontend on Vercel
1. Vercel → **Add New → Project** → import the repo.
2. **Root Directory:** `ResaleIQ/frontend` (Vite is auto-detected).
3. **Environment variable:** `VITE_API_URL` = your Render URL (no trailing slash).
4. Deploy.

## 3. Allow the frontend to call the API
In Render → Environment, set `ALLOWED_ORIGINS` = your Vercel URL (e.g. `https://resaleiq.vercel.app`). Redeploy. If your Vercel project is not named `resaleiq`, edit `ALLOWED_ORIGIN_REGEX` accordingly (or delete it).

## Notes
- Render's free plan sleeps after ~15 min idle; the first visit takes up to a minute (the site shows a "waking up" banner). To keep it awake, ping `/api/health` every 10 min with UptimeRobot (free).
- Local dev: `pip install -r requirements-dev.txt`, `python -m uvicorn backend.main:app --reload`, then `cd frontend && npm install && npm run dev`.
- Tests: `python -m unittest backend.tests.test_api`.
