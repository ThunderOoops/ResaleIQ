# Deploying ResaleIQ (Render + Vercel)

- **Render** runs the AI service in `server/` (calls Cerebras; your API key lives only here).
- **Vercel** serves the website in `frontend/` (the data model runs in the browser, so it works even if the AI service is down).

## 1. Render (AI service)
Update the existing `resaleiq-api` service (Settings) or create a new Web Service from this repo:

| Setting | Value |
|---|---|
| Root Directory | `ResaleIQ` |
| Build Command | `pip install -r server/requirements.txt` |
| Start Command | `python -m uvicorn server.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="*"` |
| Health Check Path | `/api/health` |

Environment variables (Environment tab):

| Name | Value |
|---|---|
| `PYTHON_VERSION` | `3.12.8` |
| `CEREBRAS_API_KEY` | your Cerebras key |
| `CEREBRAS_MODEL` | `gpt-oss-120b` |
| `CEREBRAS_FALLBACK_MODELS` | `qwen-3.8-27b` |
| `ALLOWED_ORIGINS` | your Vercel URL, no trailing slash |
| `ALLOWED_ORIGIN_REGEX` | `https://resaleiq.*\.vercel\.app` (only if your project is named resaleiq) |

Check: open `https://<your-service>.onrender.com/api/health` → `{"status":"ok","ai_configured":true}`.

## 2. Vercel (website)
Project Settings → Environment Variables: `VITE_API_URL` = your Render URL (no trailing slash). Then **Redeploy** (Vercel bakes it in at build time).

## 3. Test the real AI call
PowerShell:
```
Invoke-RestMethod -Method Post -Uri "https://<your-service>.onrender.com/api/ai-estimate" -ContentType "application/json" -Body '{"brand":"samsung","model":"Samsung Galaxy S24 5G","ram":8,"storage":256,"launch_price":46999,"launch_source":"catalog","launch_year":2024,"usage_days":540,"is_ios":false,"g5":true,"baseline":{"value":14800,"low":9800,"high":21000,"retention":0.31}}'
```
You should get `value`, `low`, `high`, `confidence`, `summary`, `factors`, `tip`. If you get a 503, read the message and the Render Logs.

## Launch-day checklist
- Render plan: use **Starter** for the day (no sleeping). On Free, add an UptimeRobot monitor on `/api/health` every 5 minutes.
- Cerebras: check your plan's rate limits in the Cerebras console. The server already caches repeated questions for 6 hours, merges identical simultaneous requests, and caps upstream calls at `GLOBAL_PER_MINUTE` (default 40). Raise it only if your Cerebras limit allows.
- If the AI is slow, busy or down, the website automatically shows the data estimate with a notice. Nothing breaks.
- Feedback from testers is written to the Render logs. Search for `FEEDBACK` to read it.
- Rotate the Cerebras key after the event if it was ever pasted anywhere public or in a chat.

## Local development
```
pip install -r server/requirements.txt
set CEREBRAS_API_KEY=...        (PowerShell: $env:CEREBRAS_API_KEY="...")
python -m uvicorn server.main:app --reload
cd frontend && copy .env.example .env.local   # set VITE_API_URL=http://127.0.0.1:8000
npm install && npm run dev
```
Tests: `python -m unittest server.tests.test_server` and `cd frontend && npm test`.

## Rebuilding the data model (only if the datasets change)
`python scripts/export_static_data.py` regenerates `frontend/public/data/*.json`.
