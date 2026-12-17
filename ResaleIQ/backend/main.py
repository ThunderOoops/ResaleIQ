from __future__ import annotations

import json
import os
import sys
from pathlib import Path as _Path

# Make the project root importable no matter where the server is started from (e.g. Render).
sys.path.insert(0, str(_Path(__file__).resolve().parents[1]))
from functools import lru_cache
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from backend.schemas.prediction import PredictionRequest, PredictionResponse
from resaleiq.inference import predict_price
from resaleiq.paths import MODELS_DIR, PROCESSED_DIR, ROOT, TARGET


APP_TITLE = "ResaleIQ API"
app = FastAPI(
    title=APP_TITLE,
    description="Local analytics and normalized used-smartphone price estimation. Predictions are not INR quotes.",
    version="1.0.0",
)

def _origins() -> list[str]:
    """Allowed browser origins. Set ALLOWED_ORIGINS (comma-separated) in production."""
    default = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174,http://localhost:4173,http://127.0.0.1:4173"
    return [origin.strip().rstrip("/") for origin in os.getenv("ALLOWED_ORIGINS", default).split(",") if origin.strip()]


app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins(),
    # Optional regex so Vercel preview URLs work, e.g. https://resaleiq-.*\.vercel\.app
    allow_origin_regex=os.getenv("ALLOWED_ORIGIN_REGEX") or None,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@lru_cache(maxsize=1)
def _load_used() -> pd.DataFrame:
    path = PROCESSED_DIR / "cleaned_used_phones.csv"
    if not path.exists():
        raise FileNotFoundError("Processed dataset is missing. Run the data pipeline first.")
    return pd.read_csv(path)


@lru_cache(maxsize=1)
def _load_specs() -> pd.DataFrame:
    path = PROCESSED_DIR / "cleaned_smartphone_specs.csv"
    if not path.exists():
        raise FileNotFoundError("Processed smartphone catalog is missing. Run the data pipeline first.")
    return pd.read_csv(path)


def _used_data() -> pd.DataFrame:
    # The cached frame is shared; callers only filter/sort (which copy), never mutate in place.
    try:
        return _load_used()
    except FileNotFoundError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


def _spec_data() -> pd.DataFrame:
    try:
        return _load_specs()
    except FileNotFoundError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


@lru_cache(maxsize=1)
def _load_metrics() -> dict[str, Any]:
    path = MODELS_DIR / "model_metrics.json"
    if not path.exists():
        raise FileNotFoundError("Model metrics are missing. Run the training pipeline first.")
    return json.loads(path.read_text(encoding="utf-8"))


def _metrics() -> dict[str, Any]:
    try:
        return _load_metrics()
    except FileNotFoundError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


# Ranges the model was trained on, used to warn about out-of-range inputs.
OBSERVED_RANGES = {
    "release_year": (2013, 2020),
    "days_used": (91, 1094),
    "ram": (0.02, 12),
    "internal_memory": (0.01, 1024),
}
TIER_CUTOFFS = (40.0, 80.0)  # percentile cutoffs: Budget < 40 <= Mid-range < 80 <= Premium


def _percentile(value: float) -> float:
    values = _used_data()[TARGET].dropna().to_numpy()
    return float(np.mean(values < value) * 100)


def _tier(percentile: float) -> str:
    if percentile < TIER_CUTOFFS[0]:
        return "Budget"
    if percentile < TIER_CUTOFFS[1]:
        return "Mid-range"
    return "Premium"


def _input_warnings(specifications: dict[str, Any]) -> list[str]:
    notes: list[str] = []
    year = specifications.get("release_year")
    if year is not None and year > OBSERVED_RANGES["release_year"][1]:
        notes.append(f"The training data only covers phones released 2013-2020, so a {year} phone is outside what the model has seen. Treat this as a rough guide.")
    days = specifications.get("days_used")
    low, high = OBSERVED_RANGES["days_used"]
    if days is not None and not low <= days <= high:
        notes.append("The usage time is outside the 3 months to 3 years range seen in the training data.")
    for field, label in (("ram", "RAM"), ("internal_memory", "storage")):
        value = specifications.get(field)
        low, high = OBSERVED_RANGES[field]
        if value is not None and value > high:
            notes.append(f"{label.capitalize()} above {high:g} GB is beyond the training data.")
    screen = specifications.get("screen_size")
    if screen is not None and screen < 9:
        notes.append("Screen size looks like inches; the model expects centimetres (inches x 2.54).")
    return notes


@lru_cache(maxsize=1)
def _model():
    path = MODELS_DIR / "resaleiq_model.pkl"
    if not path.exists():
        raise FileNotFoundError(f"Trained model not found: {path}")
    return joblib.load(path)


def _filtered_data(
    brand: str | None = None,
    min_price: float | None = None,
    max_price: float | None = None,
    min_ram: float | None = None,
    max_ram: float | None = None,
    min_storage: float | None = None,
    max_storage: float | None = None,
) -> pd.DataFrame:
    frame = _used_data()
    if brand:
        frame = frame.loc[frame["device_brand"].astype(str).str.casefold() == brand.casefold()]
    for column, lower, upper in [(TARGET, min_price, max_price), ("ram", min_ram, max_ram), ("internal_memory", min_storage, max_storage)]:
        if lower is not None and column in frame:
            frame = frame.loc[frame[column] >= lower]
        if upper is not None and column in frame:
            frame = frame.loc[frame[column] <= upper]
    return frame


def _records(frame: pd.DataFrame) -> list[dict[str, Any]]:
    return json.loads(frame.to_json(orient="records"))


@app.get("/")
def root() -> dict[str, str]:
    return {"service": APP_TITLE, "docs": "/docs", "health": "/api/health"}


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "model_available": (MODELS_DIR / "resaleiq_model.pkl").exists(),
        "processed_data_available": (PROCESSED_DIR / "cleaned_used_phones.csv").exists(),
    }


@app.get("/api/brands")
def brands() -> dict[str, Any]:
    frame = _used_data()
    return {"brands": sorted(frame["device_brand"].dropna().astype(str).unique().tolist()), "count": int(frame["device_brand"].nunique())}


@app.get("/api/models")
def models(brand: str | None = None, limit: int = Query(default=50, ge=1, le=200), offset: int = Query(default=0, ge=0)) -> dict[str, Any]:
    frame = _spec_data()
    if brand:
        frame = frame.loc[frame["smartphone_brand"].astype(str).str.casefold() == brand.casefold()]
    frame = frame.drop_duplicates(subset=["smartphone_brand", "model"]).sort_values(["smartphone_brand", "model"])
    return {
        "source": "supporting smartphone catalog",
        "prediction_linkage": False,
        "note": "These catalog models have no reliable model-level match to used-device target rows.",
        "total": int(len(frame)),
        "models": _records(frame.iloc[offset : offset + limit][["smartphone_brand", "model", "price_inr"]]),
    }


@app.get("/api/analytics")
def analytics(
    brand: str | None = None,
    min_price: float | None = None,
    max_price: float | None = None,
    min_ram: float | None = None,
    max_ram: float | None = None,
    min_storage: float | None = None,
    max_storage: float | None = None,
) -> dict[str, Any]:
    frame = _filtered_data(brand, min_price, max_price, min_ram, max_ram, min_storage, max_storage)
    if frame.empty:
        return {"total_records": 0, "average_price": None, "median_price": None, "highest_price": None, "lowest_price": None, "brand_count": 0, "unit": "normalized used-price units", "filters_applied": True}
    target = frame[TARGET]
    return {
        "total_records": int(len(frame)),
        "average_price": float(target.mean()),
        "median_price": float(target.median()),
        "highest_price": float(target.max()),
        "lowest_price": float(target.min()),
        "brand_count": int(frame["device_brand"].nunique()),
        "unit": "normalized used-price units (not INR)",
        "filters_applied": any(value is not None for value in [brand, min_price, max_price, min_ram, max_ram, min_storage, max_storage]),
    }


@app.get("/api/analytics/brands")
def brand_analytics(min_records: int = Query(default=1, ge=1, le=10000)) -> dict[str, Any]:
    grouped = _used_data().groupby("device_brand")[TARGET].agg(records="count", average="mean", median="median", minimum="min", maximum="max")
    grouped = grouped.loc[grouped["records"] >= min_records].sort_values("average", ascending=False).reset_index()
    return {"unit": "normalized used-price units (not INR)", "brands": _records(grouped)}


@app.get("/api/analytics/distributions")
def price_distributions(bins: int = Query(default=20, ge=5, le=60)) -> dict[str, Any]:
    values = _used_data()[TARGET].dropna().to_numpy()
    counts, edges = np.histogram(values, bins=bins)
    distribution = [
        {"lower": float(edges[index]), "upper": float(edges[index + 1]), "count": int(counts[index])}
        for index in range(len(counts))
    ]
    return {"unit": "normalized used-price units (not INR)", "distribution": distribution}


@app.get("/api/analytics/correlation")
def correlation_analysis() -> dict[str, Any]:
    path = PROCESSED_DIR / "correlation_matrix.csv"
    if not path.exists():
        raise HTTPException(status_code=503, detail="Correlation matrix is missing. Run the EDA pipeline first.")
    matrix = pd.read_csv(path, index_col=0)
    values = matrix.to_numpy(dtype=float)
    return {"features": matrix.columns.tolist(), "values": values.tolist()}


@app.get("/api/model-info")
def model_info() -> dict[str, Any]:
    metrics = _metrics()
    importance_path = MODELS_DIR / "feature_importance.csv"
    importance = pd.read_csv(importance_path, index_col=0).head(15).reset_index() if importance_path.exists() else pd.DataFrame(columns=["feature", "importance"])
    if not importance.empty:
        importance.columns = ["feature", "importance"]
    return {
        "model_name": metrics["selected_model"],
        "features": metrics["features"],
        "target": metrics["target"],
        "unit": metrics["target_unit"],
        "test_metrics": metrics["test_metrics"],
        "evaluation_points": metrics["evaluation_points"],
        "validation_rmse": metrics["validation_rmse"],
        "cross_validation_folds": metrics["cross_validation_folds"],
        "model_comparison": metrics["model_comparison"],
        "feature_importance": _records(importance),
        "limitations": metrics["prediction_limitations"],
    }


@app.get("/api/dataset")
def dataset_records(
    search: str | None = None,
    brand: str | None = None,
    min_price: float | None = None,
    max_price: float | None = None,
    min_ram: float | None = None,
    max_ram: float | None = None,
    min_storage: float | None = None,
    max_storage: float | None = None,
    sort: str = Query(default="normalized_used_price", pattern="^(normalized_used_price|days_used|ram|internal_memory|release_year)$"),
    order: str = Query(default="desc", pattern="^(asc|desc)$"),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    frame = _filtered_data(brand, min_price, max_price, min_ram, max_ram, min_storage, max_storage)
    if search:
        brand_match = frame["device_brand"].astype(str).str.contains(search, case=False, regex=False)
        os_match = frame["os"].astype(str).str.contains(search, case=False, regex=False)
        frame = frame.loc[brand_match | os_match]
    total = int(len(frame))
    frame = frame.sort_values(sort, ascending=order == "asc", na_position="last")
    columns = ["device_brand", "os", "screen_size", "4g", "5g", "rear_camera_mp", "front_camera_mp", "internal_memory", "ram", "battery", "weight", "release_year", "days_used", TARGET, "normalized_new_price"]
    available = [column for column in columns if column in frame.columns]
    return {"total": total, "limit": limit, "offset": offset, "columns": available, "records": _records(frame.iloc[offset : offset + limit][available])}


@app.post("/api/predict", response_model=PredictionResponse)
def predict(request: PredictionRequest) -> PredictionResponse:
    try:
        model = _model()
        metrics = _metrics()
        specifications = request.model_dump(exclude_none=True)
        prediction = predict_price(specifications, model, metrics["features"])
        mae = float(metrics["test_metrics"]["mae"])
        percentile = _percentile(prediction)
        return PredictionResponse(
            predicted_value=prediction,
            unit=metrics["target_unit"],
            input_specifications=specifications,
            model_name=metrics["selected_model"],
            limitations=metrics["prediction_limitations"],
            percentile=round(percentile, 1),
            tier=_tier(percentile),
            band_low_percentile=round(_percentile(prediction - mae), 1),
            band_high_percentile=round(_percentile(prediction + mae), 1),
            typical_error=round(mae, 3),
            warnings=_input_warnings(specifications),
        )
    except FileNotFoundError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except (ValueError, KeyError) as error:
        raise HTTPException(status_code=422, detail=f"Unable to produce a prediction: {error}") from error
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail="Prediction failed; check the server logs.") from error


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("backend.main:app", host="127.0.0.1", port=int(os.getenv("PORT", "8000")), reload=True)
if __name__ == "__main__":
    import uvicorn

    uvicorn.run("backend.main:app", host="127.0.0.1", port=8000, reload=True)