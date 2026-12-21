"""Build the browser-ready data for ResaleIQ from the two project datasets.

Inputs  (the repo's own data, nothing else):
  datasets/processed/cleaned_used_phones.csv      3,454 used-phone listings (log-scale prices)
  datasets/processed/cleaned_smartphone_specs.csv 758 phones with real INR launch prices

Outputs (frontend/public/data/*.json):
  retention.json  forest predicting how much of its launch price a used phone keeps (log scale)
  launch.json     forest predicting INR launch price from specs (only for phones not in the catalog)
  catalog.json    the 758 catalog phones
  listings.json   the used-phone listings (for similar-listing evidence and the data browser)
  insights.json   aggregates for the Insights page
  meta.json       counts, accuracy metrics and assumptions
Run:  python scripts/export_static_data.py
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "frontend" / "public" / "data"
TESTS = ROOT / "frontend" / "tests"
OUT.mkdir(parents=True, exist_ok=True)
SEED = 42
REFERENCE_YEAR = 2021  # newest release year (2020) + 1: the used-phone data was listed around then

used = pd.read_csv(ROOT / "datasets/processed/cleaned_used_phones.csv")
cat = pd.read_csv(ROOT / "datasets/processed/cleaned_smartphone_specs.csv")

# normalized prices are treated as natural-log prices, so exp(used - new) = share of launch price kept
used["retention"] = np.exp(used.normalized_used_price - used.normalized_new_price)
used["age"] = REFERENCE_YEAR - used.release_year
used["is_5g"] = (used["5g"] == "yes").astype(int)
used["is_ios"] = (used.os == "ios").astype(int)
used["screen_cm"] = used.screen_size

RET_BRANDS = sorted(b for b, n in used.device_brand.value_counts().items() if n >= 15 and b != "others") + ["others"]
RET_NUM = ["is_ios", "is_5g", "screen_cm", "rear_camera_mp", "front_camera_mp", "internal_memory", "ram", "battery", "age", "days_used"]
RET_FEATURES = [f"brand_{b}" for b in RET_BRANDS] + RET_NUM
medians = {c: float(used[c].median()) for c in ["screen_cm", "rear_camera_mp", "front_camera_mp", "internal_memory", "ram", "battery"]}


def brand_key(b, allowed):
    return b if b in allowed else "others"


def ret_matrix(df):
    x = pd.DataFrame(index=df.index)
    for b in RET_BRANDS:
        x[f"brand_{b}"] = (df.device_brand.map(lambda v: brand_key(v, RET_BRANDS)) == b).astype(int)
    for c in RET_NUM:
        x[c] = df[c]
    for c, m in medians.items():
        x[c] = x[c].fillna(m)
    return x[RET_FEATURES].astype(float)


def export_tree(t, scale=1.0):
    tr = t.tree_
    leaf = tr.feature < 0
    return {
        "f": tr.feature.tolist(),
        "t": [0 if l else round(float(v), 4) for v, l in zip(tr.threshold, leaf)],
        "l": tr.children_left.tolist(),
        "r": tr.children_right.tolist(),
        "v": [round(float(v) * scale, 5) if l else 0 for v, l in zip(tr.value[:, 0, 0], leaf)],
    }


def fit_best(X, y, name):
    """Pick the better model by 5-fold cross-validation, report out-of-fold accuracy, export a model fit on all rows."""
    from sklearn.dummy import DummyRegressor
    from sklearn.model_selection import KFold, cross_val_predict

    folds = KFold(5, shuffle=True, random_state=SEED)
    candidates = {
        "Random Forest": lambda: RandomForestRegressor(n_estimators=70, min_samples_leaf=4, max_features=0.5, random_state=SEED, n_jobs=-1),
        "Gradient Boosting": lambda: GradientBoostingRegressor(n_estimators=220, max_depth=3, learning_rate=0.05, subsample=0.8, random_state=SEED),
    }
    oof = {k: cross_val_predict(make(), X, y, cv=folds) for k, make in candidates.items()}
    scores = {k: float(mean_absolute_error(y, v)) for k, v in oof.items()}
    best = min(scores, key=scores.get)
    resid = np.asarray(y) - oof[best]
    q = {k: round(float(np.quantile(resid, v)), 4) for k, v in {"q05": .05, "q10": .10, "q25": .25, "q75": .75, "q90": .90, "q95": .95}.items()}
    base = cross_val_predict(DummyRegressor(), X, y, cv=folds)
    metrics = {"model": best, "validation": "5-fold cross-validation", "candidates_mae": {k: round(v, 4) for k, v in scores.items()},
               "mae_log": round(scores[best], 4), "r2": round(float(r2_score(y, oof[best])), 4),
               "baseline_mae_log": round(float(mean_absolute_error(y, base)), 4), "n_rows": int(len(y)), "residual_quantiles": q}
    model = candidates[best]().fit(X, y)
    if best == "Random Forest":
        payload = {"kind": "mean", "init": 0, "trees": [export_tree(t, 1 / len(model.estimators_)) for t in model.estimators_]}
    else:
        payload = {"kind": "sum", "init": round(float(np.ravel(model.init_.constant_)[0]), 5), "trees": [export_tree(t[0], model.learning_rate) for t in model.estimators_]}
    payload["features"] = list(X.columns)
    (OUT / f"{name}.json").write_text(json.dumps(payload, separators=(",", ":")))
    idx = np.random.RandomState(1).choice(len(X), 120, replace=False)  # parity sample for the JS check
    parity = {"X": X.iloc[idx].values.tolist(), "y": [round(float(v), 6) for v in model.predict(X.iloc[idx])]}
    (TESTS / f"parity_{name}.json").write_text(json.dumps(parity, separators=(",", ":")))
    return metrics


# ---------------- retention model ----------------
X = ret_matrix(used)
y = np.log(used.retention)
ret_metrics = fit_best(X, y, "retention")

# ---------------- launch-price model (catalog, INR) ----------------
CAT_BRANDS = sorted(b for b, n in cat.smartphone_brand.value_counts().items() if n >= 5) + ["others"]
cat = cat.copy()
cat["is_ios"] = (cat.os_name == "ios").astype(int)
cat["is_5g"] = cat.has_5g.astype(int)
cat["front"] = cat.front_camera_main_mp.fillna(cat.front_camera_main_mp.median())
LAUNCH_NUM = ["is_ios", "is_5g", "ram_gb", "storage_gb", "display_inches", "battery_mah", "rear_camera_main_mp", "front"]
LAUNCH_FEATURES = [f"brand_{b}" for b in CAT_BRANDS] + LAUNCH_NUM


def launch_matrix(df):
    x = pd.DataFrame(index=df.index)
    for b in CAT_BRANDS:
        x[f"brand_{b}"] = (df.smartphone_brand.map(lambda v: brand_key(v, CAT_BRANDS)) == b).astype(int)
    for c in LAUNCH_NUM:
        x[c] = df[c]
    return x[LAUNCH_FEATURES].astype(float)


launch_metrics = fit_best(launch_matrix(cat), np.log(cat.price_inr), "launch")

# ---------------- catalog + listings ----------------
cat_cols = ["brand", "model", "price", "ram", "storage", "g5", "inches", "battery", "rear", "front", "ios", "refresh"]
cat_rows = [[r.smartphone_brand, r.model, int(r.price_inr), float(r.ram_gb), float(r.storage_gb), int(r.is_5g), float(r.display_inches),
             float(r.battery_mah), float(r.rear_camera_main_mp), None if pd.isna(r.front_camera_main_mp) else float(r.front_camera_main_mp),
             int(r.is_ios), None if pd.isna(r.refresh_rate_hz) else float(r.refresh_rate_hz)] for r in cat.itertuples()]
(OUT / "catalog.json").write_text(json.dumps({"cols": cat_cols, "rows": cat_rows}, separators=(",", ":")))

brands_used = sorted(used.device_brand.unique())
nn = lambda v, d=1: None if pd.isna(v) else round(float(v), d)
lst_cols = ["brand", "os", "g5", "screen", "rear", "front", "storage", "ram", "battery", "year", "days", "retention"]
lst_rows = [[brands_used.index(r.device_brand), r.os, r.is_5g, nn(r.screen_cm, 1), nn(r.rear_camera_mp), nn(r.front_camera_mp), nn(r.internal_memory, 2),
             nn(r.ram, 2), nn(r.battery, 0), int(r.release_year), int(r.days_used), round(float(r.retention), 3)] for r in used.itertuples()]
(OUT / "listings.json").write_text(json.dumps({"brands": brands_used, "cols": lst_cols, "rows": lst_rows}, separators=(",", ":")))

# ---------------- insights ----------------
def grp(col, minimum, key=None):
    g = used.groupby(col).retention.agg(["mean", "count"]).reset_index()
    g = g[g["count"] >= minimum]
    return [{"key": (k if key is None else key(k)), "retention": round(float(m), 4), "n": int(c)} for k, m, c in zip(g[col], g["mean"], g["count"])]

brand_rank = sorted(grp("device_brand", 20), key=lambda d: -d["retention"])
usage_bins = pd.cut(used.days_used, [0, 180, 365, 540, 730, 1095], labels=["under 6 mo", "6-12 mo", "12-18 mo", "18-24 mo", "2-3 yrs"])
usage = used.groupby(usage_bins, observed=True).retention.agg(["mean", "count"]).reset_index()
hist, edges = np.histogram(used.retention, bins=np.arange(0.1, 1.01, 0.05))
insights = {
    "brands": brand_rank,
    "age": grp("age", 10),
    "usage": [{"key": str(k), "retention": round(float(m), 4), "n": int(c)} for k, m, c in zip(usage.iloc[:, 0], usage["mean"], usage["count"])],
    "ram": grp("ram", 30),
    "storage": grp("internal_memory", 30),
    "fiveg": [{"key": "5G" if k else "No 5G", "retention": round(float(m), 4), "n": int(c)} for k, m, c in
              used.groupby("is_5g").retention.agg(["mean", "count"]).reset_index().itertuples(index=False)],
    "distribution": [{"from": round(float(a), 2), "count": int(c)} for a, c in zip(edges[:-1], hist)],
}
(OUT / "insights.json").write_text(json.dumps(insights, separators=(",", ":")))

# average yearly decline in the share of price kept, from a least-squares fit of log(share kept) on phone age
_slope = float(np.polyfit(used.age, np.log(used.retention), 1)[0])
meta = {
    "decay_per_year": round(float(np.exp(_slope)), 4),
    "reference_year": REFERENCE_YEAR,
    "counts": {"used_listings": int(len(used)), "catalog_phones": int(len(cat)), "used_brands": int(used.device_brand.nunique()), "catalog_brands": int(cat.smartphone_brand.nunique())},
    "ranges": {"age": [int(used.age.min()), int(used.age.max())], "days_used": [int(used.days_used.min()), int(used.days_used.max())],
               "release_year": [int(used.release_year.min()), int(used.release_year.max())], "ram": [float(used.ram.min()), float(used.ram.max())]},
    "price_range_inr": [int(cat.price_inr.min()), int(cat.price_inr.max())],
    "median_retention": round(float(used.retention.median()), 4),
    "retention_brands": RET_BRANDS,
    "launch_brands": CAT_BRANDS,
    "medians": medians,
    "retention_metrics": ret_metrics,
    "launch_metrics": launch_metrics,
}
(OUT / "meta.json").write_text(json.dumps(meta, indent=1))
print(json.dumps({"retention": ret_metrics, "launch": launch_metrics}, indent=1))
