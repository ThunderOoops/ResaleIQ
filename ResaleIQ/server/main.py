"""ResaleIQ AI service.

Takes a phone, its real launch price and the data model's estimate, asks a Cerebras-hosted LLM for a market-aware
resale value in INR, validates and range-checks the answer, and returns it. The website falls back to the data-only
estimate whenever this service is unavailable, so nothing here is a single point of failure.

Environment variables (set them in Render, never in code):
  CEREBRAS_API_KEY        required for AI estimates
  CEREBRAS_MODEL          default gpt-oss-120b
  CEREBRAS_FALLBACK_MODELS comma-separated, tried if the main model is unavailable (default qwen-3.8-27b)
  ALLOWED_ORIGINS         comma-separated site URLs allowed to call this API (your Vercel URL)
  ALLOWED_ORIGIN_REGEX    optional regex, e.g. for Vercel preview URLs
  RATE_LIMIT_PER_10MIN    per-IP cap on uncached AI calls (default 150, campus Wi-Fi shares IPs)
  GLOBAL_PER_MINUTE       cap on all upstream calls per minute (default 40)
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import re
import time
from collections import OrderedDict, defaultdict, deque
from datetime import datetime, timezone
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("resaleiq")

CEREBRAS_URL = os.getenv("CEREBRAS_BASE_URL", "https://api.cerebras.ai/v1").rstrip("/")
CACHE_TTL = 6 * 3600
CACHE_MAX = 3000

app = FastAPI(title="ResaleIQ AI service", version="2.0.0")


def _origins() -> list[str]:
    default = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
    return [o.strip().rstrip("/") for o in os.getenv("ALLOWED_ORIGINS", default).split(",") if o.strip()]


app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins(),
    allow_origin_regex=os.getenv("ALLOWED_ORIGIN_REGEX") or None,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
    max_age=600,
)


@app.middleware("http")
async def guard(request: Request, call_next):
    if int(request.headers.get("content-length") or 0) > 20_000:
        return JSONResponse({"detail": "Request too large."}, status_code=413)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Cache-Control"] = "no-store"
    return response


# ------------------------------------------------------------------ schemas
class Baseline(BaseModel):
    value: float = Field(gt=0, le=1_000_000)
    low: float = Field(gt=0, le=1_000_000)
    high: float = Field(gt=0, le=1_000_000)
    retention: float = Field(gt=0, le=1.5)


class AIRequest(BaseModel):
    brand: str = Field(min_length=1, max_length=40)
    model: str | None = Field(default=None, max_length=90)
    ram: float = Field(ge=0, le=64)
    storage: float = Field(ge=1, le=4096)
    launch_price: float = Field(ge=1000, le=600_000)
    launch_source: Literal["catalog", "entered", "predicted"]
    launch_year: int = Field(ge=2008, le=2100)
    usage_days: int = Field(ge=0, le=3650)
    is_ios: bool = False
    g5: bool | None = None
    baseline: Baseline


class Feedback(BaseModel):
    rating: Literal["up", "down"]
    phone: str = Field(max_length=120)
    shown_value: float = Field(ge=0, le=1_000_000)
    from_ai: bool = False
    actual_price: float | None = Field(default=None, ge=0, le=1_000_000)
    comment: str | None = Field(default=None, max_length=300)


_SAFE = re.compile(r"[^A-Za-z0-9 .+()\-_/&',]")


def clean(text: str | None) -> str:
    """Strip anything that is not plain product-name text (guards the prompt against injected instructions)."""
    return _SAFE.sub("", text or "").strip()[:90]


def round_price(value: float) -> int:
    step = 1000 if value >= 60000 else 500 if value >= 15000 else 100
    return int(max(step, round(value / step) * step))


# ------------------------------------------------------------ limits + cache
class Window:
    def __init__(self, limit: int, seconds: float):
        self.limit, self.seconds, self.hits = limit, seconds, defaultdict(deque)

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        queue = self.hits[key]
        while queue and now - queue[0] > self.seconds:
            queue.popleft()
        if len(queue) >= self.limit:
            return False
        queue.append(now)
        if len(self.hits) > 5000:
            for stale in [k for k, q in self.hits.items() if not q]:
                del self.hits[stale]
        return True


per_ip = Window(int(os.getenv("RATE_LIMIT_PER_10MIN", "150")), 600)
global_window = Window(int(os.getenv("GLOBAL_PER_MINUTE", "40")), 60)
feedback_window = Window(30, 600)
cache: OrderedDict[str, tuple[float, dict]] = OrderedDict()
inflight: dict[str, asyncio.Future] = {}
upstream_slots = asyncio.Semaphore(6)
_client: httpx.AsyncClient | None = None


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def cache_key(req: AIRequest) -> str:
    material = req.model_dump()
    material["baseline"] = {k: round(v, 2 if k == "retention" else -2) for k, v in material["baseline"].items()}
    material["launch_price"] = round(material["launch_price"], -2)
    return hashlib.sha256(json.dumps(material, sort_keys=True).encode()).hexdigest()


def cache_get(key: str) -> dict | None:
    item = cache.get(key)
    if not item or time.time() - item[0] > CACHE_TTL:
        cache.pop(key, None)
        return None
    cache.move_to_end(key)
    return item[1]


def cache_put(key: str, value: dict) -> None:
    cache[key] = (time.time(), value)
    while len(cache) > CACHE_MAX:
        cache.popitem(last=False)


# --------------------------------------------------------------- AI call
SYSTEM = """You are the pricing analyst behind ResaleIQ, an app that estimates what a used smartphone will sell for in India, in Indian rupees.
You get the phone, its real launch price, its age, how long it has been used, and a statistical estimate from a model trained on 2013-2020 refurbished-phone listings. That model is old and tends to ignore brand strength and recent market behaviour, so treat it as one input, not the answer.
Use what you know about the Indian second-hand market (OLX, Cashify, Amazon Renewed, brand buyback and trade-in programs, typical depreciation by brand and price tier, and how a newer successor model affects the price). Estimate a normal private sale or buyback of a working phone in good condition with its original charger.
Rules:
- Never claim to have looked at live listings. You are estimating from general knowledge.
- Be realistic: used value is always below launch price. Flagship iPhones and Samsung flagships usually hold value better than budget phones, and budget Android phones lose value quickly.
- If you are unsure about a model, lower the confidence and widen the range.
- Reply with ONLY a JSON object, no markdown, in exactly this shape:
{"value_inr": <integer>, "low_inr": <integer>, "high_inr": <integer>, "value_in_12_months_inr": <integer, what the same phone would sell for one year from now>, "confidence": "low" or "medium" or "high", "summary": "<max 35 words on market context for this phone>", "factors": ["<up to 3 short strings, each max 12 words>"], "tip": "<max 25 words of practical advice on selling time or negotiating>"}
low_inr and high_inr bracket the typical range for a good-condition phone (roughly the 20th to 80th percentile of sale prices)."""


def build_messages(req: AIRequest) -> list[dict]:
    now = datetime.now(timezone.utc)
    facts = {
        "today": now.strftime("%B %Y"),
        "market": "India (INR)",
        "brand": clean(req.brand),
        "model": clean(req.model) or None,
        "ram_gb": req.ram,
        "storage_gb": req.storage,
        "os": "iOS" if req.is_ios else "Android",
        "has_5g": req.g5,
        "launch_year": req.launch_year,
        "age_years": max(0, now.year - req.launch_year),
        "months_used": round(req.usage_days / 30.4),
        "launch_price_inr": round(req.launch_price),
        "launch_price_source": {"catalog": "real listed launch price", "entered": "entered by the user", "predicted": "estimated from specs"}[req.launch_source],
        "statistical_model_estimate_inr": {"value": round(req.baseline.value), "range": [round(req.baseline.low), round(req.baseline.high)], "share_of_launch_price_kept": round(req.baseline.retention, 2)},
    }
    return [{"role": "system", "content": SYSTEM}, {"role": "user", "content": json.dumps(facts, ensure_ascii=False)}]


class AIUnavailable(Exception):
    def __init__(self, message: str, status: int = 503):
        super().__init__(message)
        self.status = status


def get_client() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(timeout=httpx.Timeout(25.0, connect=6.0))
    return _client


async def cerebras_chat(messages: list[dict]) -> tuple[str, str]:
    """Return (text, model). Tries the main model, then fallbacks if a model is retired or missing."""
    key = os.getenv("CEREBRAS_API_KEY", "").strip()
    if not key:
        raise AIUnavailable("AI is not configured on the server.")
    models = [os.getenv("CEREBRAS_MODEL", "gpt-oss-120b").strip()] + [m.strip() for m in os.getenv("CEREBRAS_FALLBACK_MODELS", "qwen-3.8-27b").split(",") if m.strip()]
    last = "AI is unavailable right now."
    for model in models:
        body = {"model": model, "messages": messages, "temperature": 0.2, "max_completion_tokens": 1800}
        if model.startswith("gpt-oss"):
            body["reasoning_effort"] = "low"
        for attempt in range(2):
            try:
                response = await get_client().post(f"{CEREBRAS_URL}/chat/completions", json=body, headers={"Authorization": f"Bearer {key}"})
            except httpx.HTTPError as error:
                log.warning("cerebras network error model=%s: %s", model, type(error).__name__)
                last = "Could not reach the AI service."
                await asyncio.sleep(0.6)
                continue
            if response.status_code == 200:
                try:
                    text = response.json()["choices"][0]["message"].get("content") or ""
                except (KeyError, IndexError, ValueError):
                    text = ""
                if text.strip():
                    return text, model
                last = "AI returned an empty answer."
                break
            log.warning("cerebras status=%s model=%s body=%s", response.status_code, model, response.text[:160])
            if response.status_code in (401, 403):
                raise AIUnavailable("AI credentials were rejected by the provider.")
            if response.status_code == 429:
                last = "AI is busy right now."
                await asyncio.sleep(1.0)
                continue
            if response.status_code in (400, 404):
                last = "AI model is unavailable."
                break  # try the next model
            last = "AI service error."
            await asyncio.sleep(0.6)
    raise AIUnavailable(last)


def parse_answer(text: str) -> dict:
    text = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.M).strip()
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("no JSON object")
    return json.loads(text[start:end + 1])


def validate(raw: dict, req: AIRequest) -> dict:
    """Turn the model's answer into safe numbers: realistic bounds, ordered, rounded."""
    try:
        value, low, high = float(raw["value_inr"]), float(raw["low_inr"]), float(raw["high_inr"])
    except (KeyError, TypeError, ValueError) as error:
        raise ValueError("missing numbers") from error
    if not all(map(lambda n: n == n and n > 0, (value, low, high))):
        raise ValueError("bad numbers")
    floor = max(500.0, req.launch_price * 0.05, req.baseline.value * 0.4)
    ceiling = min(req.launch_price * 0.92, req.baseline.value * 3.0)
    ceiling = max(ceiling, floor)
    clamped_value = min(max(value, floor), ceiling)
    clamped = abs(clamped_value - value) > 1
    value = clamped_value
    low, high = sorted((min(max(low, floor * 0.8), ceiling), min(max(high, floor), ceiling * 1.1)))
    low, high = min(low, value), max(high, value)
    next_year = None
    try:
        guess = float(raw.get("value_in_12_months_inr"))
        if guess == guess and guess > 0:
            next_year = round_price(min(max(guess, value * 0.55), value * 0.995))
    except (TypeError, ValueError):
        pass
    confidence = raw.get("confidence") if raw.get("confidence") in ("low", "medium", "high") else "low"
    if clamped:
        confidence = "low"
    factors = [clean(str(f))[:90] for f in (raw.get("factors") or [])[:3] if isinstance(f, str)]
    return {
        "value": round_price(value), "low": round_price(low), "high": round_price(high), "next_year": next_year,
        "confidence": confidence,
        "summary": clean(str(raw.get("summary") or ""))[:260] or None,
        "factors": [f for f in factors if f],
        "tip": clean(str(raw.get("tip") or ""))[:200] or None,
        "clamped": clamped,
    }


async def run_ai(req: AIRequest) -> dict:
    if not global_window.allow("all"):
        raise AIUnavailable("AI is busy right now. Showing the data estimate.")
    try:
        await asyncio.wait_for(upstream_slots.acquire(), timeout=8)
    except asyncio.TimeoutError as error:
        raise AIUnavailable("AI is busy right now.") from error
    try:
        text, model = await cerebras_chat(build_messages(req))
    finally:
        upstream_slots.release()
    try:
        result = validate(parse_answer(text), req)
    except (ValueError, json.JSONDecodeError) as error:
        log.warning("unusable AI answer: %s", error)
        raise AIUnavailable("AI gave an unusable answer.") from error
    result["model"] = model
    return result


# ----------------------------------------------------------------- routes
@app.get("/")
def root() -> dict:
    return {"service": "ResaleIQ AI service", "health": "/api/health"}


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "ai_configured": bool(os.getenv("CEREBRAS_API_KEY", "").strip())}


@app.post("/api/ai-estimate")
async def ai_estimate(req: AIRequest, request: Request) -> dict:
    key = cache_key(req)
    hit = cache_get(key)
    if hit:
        return {**hit, "cached": True}
    if not per_ip.allow(client_ip(request)):
        raise HTTPException(status_code=429, detail="Too many AI checks from your network. Try again in a few minutes.")
    pending = inflight.get(key)
    if pending:  # many people checking the same phone at once share one AI call
        try:
            return {**await asyncio.shield(pending), "cached": True}
        except AIUnavailable as error:
            raise HTTPException(status_code=error.status, detail=str(error)) from error
    future: asyncio.Future = asyncio.get_running_loop().create_future()
    inflight[key] = future
    try:
        result = await run_ai(req)
        cache_put(key, result)
        future.set_result(result)
        return {**result, "cached": False}
    except AIUnavailable as error:
        future.set_exception(error)
        future.exception()  # mark retrieved so no "never retrieved" warning
        raise HTTPException(status_code=error.status, detail=str(error)) from error
    finally:
        inflight.pop(key, None)


@app.post("/api/feedback")
def feedback(item: Feedback, request: Request) -> dict:
    if not feedback_window.allow(client_ip(request)):
        raise HTTPException(status_code=429, detail="Too many submissions.")
    # Logged as one JSON line; export it from the Render logs to see how accurate the estimates felt.
    log.info("FEEDBACK %s", json.dumps({**item.model_dump(), "phone": clean(item.phone), "comment": clean(item.comment), "at": datetime.now(timezone.utc).isoformat()}))
    return {"ok": True}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("server.main:app", host="127.0.0.1", port=int(os.getenv("PORT", "8000")), reload=True)
