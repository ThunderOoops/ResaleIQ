"""Reproducible ResaleIQ data preparation, EDA, and model training."""

from __future__ import annotations

import argparse
import json
import re
import shutil
import warnings
from pathlib import Path
from typing import Any

import joblib
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from sklearn.compose import ColumnTransformer
from sklearn.decomposition import PCA
from sklearn.ensemble import RandomForestRegressor
from sklearn.feature_selection import SelectKBest, f_regression
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Lasso, LinearRegression, Ridge
from sklearn.manifold import TSNE
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GridSearchCV, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeRegressor


from resaleiq.paths import (  # noqa: E402,F401
    MODELS_DIR, PROCESSED_DIR, RAW_DIR, REPORTS_DIR, ROOT, TARGET, VISUALIZATIONS_DIR,
)
CATEGORICAL_FEATURES = ["device_brand", "os", "4g", "5g"]
NUMERIC_FEATURES = [
    "screen_size",
    "rear_camera_mp",
    "front_camera_mp",
    "internal_memory",
    "ram",
    "battery",
    "weight",
    "release_year",
    "days_used",
]
FEATURES = CATEGORICAL_FEATURES + NUMERIC_FEATURES
FEATURE_DESCRIPTIONS = {
    "device_brand": "Manufacturer label as supplied by the used-device dataset.",
    "os": "Operating-system family.",
    "screen_size": "Screen-size measurement in the source dataset; its unusually high values are retained and flagged for review.",
    "4g": "Whether 4G support is recorded (yes/no).",
    "5g": "Whether 5G support is recorded (yes/no).",
    "rear_camera_mp": "Rear-camera resolution in megapixels.",
    "front_camera_mp": "Front-camera resolution in megapixels.",
    "internal_memory": "Internal storage capacity as recorded by the source.",
    "ram": "RAM capacity as recorded by the source.",
    "battery": "Battery capacity as recorded by the source.",
    "weight": "Device weight as recorded by the source.",
    "release_year": "Device release year.",
    "days_used": "Reported days of use.",
    TARGET: "Source-provided normalized used price. It is not identified as INR or converted to a currency.",
    "normalized_new_price": "Source-provided normalized new price; retained for analysis, excluded from prediction inputs.",
    "price_inr": "Catalog price explicitly labeled INR in the supporting smartphone specifications dataset; not joined to used-device rows.",
}


def _source_path(filename: str) -> Path:
    raw_path = RAW_DIR / filename
    fallback_path = ROOT / "datasets" / filename
    if raw_path.exists():
        return raw_path
    if fallback_path.exists():
        return fallback_path
    raise FileNotFoundError(f"Expected {filename} in {RAW_DIR} or {fallback_path}")


def _standardize_columns(frame: pd.DataFrame) -> pd.DataFrame:
    result = frame.copy()
    result.columns = [
        re.sub(r"[^a-z0-9]+", "_", str(column).strip().lower()).strip("_")
        for column in result.columns
    ]
    return result


def load_sources() -> tuple[pd.DataFrame, pd.DataFrame]:
    used = _standardize_columns(pd.read_csv(_source_path("used_device_data.csv")))
    specs = _standardize_columns(pd.read_csv(_source_path("smartphones.csv")))
    return used, specs


def _clean_used(frame: pd.DataFrame) -> tuple[pd.DataFrame, int]:
    cleaned = frame.copy()
    for column in CATEGORICAL_FEATURES:
        cleaned[column] = cleaned[column].astype("string").str.strip().str.lower()
        cleaned[column] = cleaned[column].replace({"": pd.NA, "nan": pd.NA})
    for column in [*NUMERIC_FEATURES, TARGET, "normalized_new_price"]:
        cleaned[column] = pd.to_numeric(cleaned[column], errors="coerce")
    before = len(cleaned)
    cleaned = cleaned.drop_duplicates()
    cleaned = cleaned.loc[
        cleaned[TARGET].notna()
        & np.isfinite(cleaned[TARGET])
        & cleaned[TARGET].gt(0)
    ].copy()
    return cleaned, before - len(cleaned)


def _clean_specs(frame: pd.DataFrame) -> pd.DataFrame:
    cleaned = frame.copy()
    for column in ["smartphone_brand", "processor_name", "processor_brand", "os_name", "model"]:
        cleaned[column] = cleaned[column].astype("string").str.strip()
        cleaned[column] = cleaned[column].replace({"": pd.NA, "nan": pd.NA})
    for column in cleaned.columns:
        if cleaned[column].dtype == "object":
            unique_values = set(cleaned[column].dropna().astype(str).str.lower().unique())
            if unique_values and unique_values <= {"true", "false"}:
                cleaned[column] = cleaned[column].astype("boolean")
    for column in ["price_inr", "rating_score", "ram_gb", "storage_gb", "battery_mah"]:
        if column in cleaned:
            cleaned[column] = pd.to_numeric(cleaned[column], errors="coerce")
    cleaned = cleaned.drop_duplicates()
    if "price_inr" in cleaned:
        cleaned = cleaned.loc[cleaned["price_inr"].gt(0)].copy()
    return cleaned


def _iqr_outlier_count(series: pd.Series) -> int:
    values = pd.to_numeric(series, errors="coerce").dropna().astype(float)
    if values.empty:
        return 0
    q1, q3 = values.quantile([0.25, 0.75])
    spread = q3 - q1
    return int(((values < q1 - 1.5 * spread) | (values > q3 + 1.5 * spread)).sum())


def _quality_table(frame: pd.DataFrame) -> pd.DataFrame:
    return pd.DataFrame(
        {
            "dtype": frame.dtypes.astype(str),
            "missing_count": frame.isna().sum(),
            "missing_percent": (frame.isna().mean() * 100).round(2),
            "distinct_count": frame.nunique(dropna=True),
            "iqr_outlier_count": {
                column: _iqr_outlier_count(frame[column])
                if pd.api.types.is_numeric_dtype(frame[column])
                else np.nan
                for column in frame.columns
            },
        }
    )


def _markdown_table(frame: pd.DataFrame, include_index: bool = False) -> str:
    columns = ([frame.index.name or "column"] if include_index else []) + [str(column) for column in frame.columns]
    rows = []
    for index, row in frame.iterrows():
        values = ([index] if include_index else []) + list(row)
        rows.append([str(value).replace("|", "\\|") for value in values])
    divider = ["---"] * len(columns)
    lines = ["| " + " | ".join(columns) + " |", "| " + " | ".join(divider) + " |"]
    lines.extend("| " + " | ".join(row) + " |" for row in rows)
    return "\n".join(lines)


def _write_preprocessing_outputs(used_raw: pd.DataFrame, specs_raw: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    used, dropped_used = _clean_used(used_raw)
    specs = _clean_specs(specs_raw)
    used.to_csv(PROCESSED_DIR / "cleaned_used_phones.csv", index=False)
    specs.to_csv(PROCESSED_DIR / "cleaned_smartphone_specs.csv", index=False)
    _quality_table(used_raw).to_csv(PROCESSED_DIR / "used_data_quality.csv")
    _quality_table(specs_raw).to_csv(PROCESSED_DIR / "specs_data_quality.csv")

    dictionary_lines = [
        "# ResaleIQ Data Dictionary",
        "",
        "The used-device dataset and the smartphone catalog are intentionally kept separate. The catalog's `price_inr` is not a conversion key for the normalized used-price target.",
        "",
        "## Used-device dataset",
        "",
        "| Column | Type | Meaning |",
        "|---|---|---|",
    ]
    for column in used.columns:
        dictionary_lines.append(
            f"| `{column}` | {used[column].dtype} | {FEATURE_DESCRIPTIONS.get(column, 'Source field; meaning and units are not further documented in the supplied file.')} |"
        )
    dictionary_lines.extend(["", "## Supporting smartphone catalog", "", "| Column | Type | Meaning |", "|---|---|---|"])
    for column in specs.columns:
        dictionary_lines.append(
            f"| `{column}` | {specs[column].dtype} | {FEATURE_DESCRIPTIONS.get(column, 'Smartphone specification or catalog field; see the original dataset documentation for exact semantics.')} |"
        )
    (REPORTS_DIR / "data_dictionary.md").write_text("\n".join(dictionary_lines) + "\n", encoding="utf-8")

    used_quality = _quality_table(used_raw)
    specs_quality = _quality_table(specs_raw)
    report = [
        "# Preprocessing Report",
        "",
        "## Source inspection",
        "",
        f"- Used-device source: `{_source_path('used_device_data.csv').name}`, {len(used_raw):,} rows and {used_raw.shape[1]} columns.",
        f"- Supporting catalog: `{_source_path('smartphones.csv').name}`, {len(specs_raw):,} rows and {specs_raw.shape[1]} columns.",
        f"- Exact brand-label overlap after case/whitespace normalization: {len(set(used_raw['device_brand'].astype(str).str.strip().str.casefold()) & set(specs_raw['smartphone_brand'].astype(str).str.strip().str.casefold()))} brands.",
        f"- Used-data brand labels: {used_raw['device_brand'].nunique()} distinct raw and {used_raw['device_brand'].astype(str).str.strip().str.casefold().nunique()} after case/whitespace normalization; catalog brands: {specs_raw['smartphone_brand'].nunique()} raw and {specs_raw['smartphone_brand'].astype(str).str.strip().str.casefold().nunique()} normalized.",
        f"- Catalog model strings: {specs_raw['model'].nunique()} raw and {specs_raw['model'].dropna().astype(str).str.strip().str.casefold().nunique()} after normalization. Configuration-suffixed model labels occur in {int((specs_raw['model'].astype(str).str.contains('(', regex=False) & specs_raw['model'].astype(str).str.contains('gb', case=False, regex=False)).sum())} records; these variants are not mapped to used-device rows.",
        "- Dataset 1 has no model-name field; brand-only matches are not sufficient for a reliable row-level merge. The datasets remain separate.",
        "- `normalized_used_price` has no documented currency conversion in the supplied files. It is preserved on its source scale and never labeled INR.",
        "",
        "## Cleaning decisions",
        "",
        "- Standardized column names to lowercase snake_case; trimmed categorical whitespace and normalized used-device categorical labels to lowercase.",
        "- Coerced known used-device measurement and price columns to numeric values.",
        "- Removed exact duplicates and rows with missing, non-finite, or non-positive target values only. No such deletion is silently applied to plausible feature outliers.",
        "- Feature missing values are retained in clean exports and handled by training-pipeline imputers (median for numeric, most frequent for categorical).",
        "- IQR outlier counts are diagnostic flags, not automatic deletion; unusual measurement units/ranges require source documentation before correction.",
        f"- Used-device rows removed for duplicate/invalid target: {dropped_used}; catalog rows after exact-deduplication/positive-price validation: {len(specs_raw):,} -> {len(specs):,}.",
        "- The trained model excludes `normalized_new_price` to keep the estimator usable with the actual smartphone specifications rather than requiring an undocumented normalized input.",
        "",
        "## Missingness and outlier audit",
        "",
        "### Used-device source",
        "",
        _markdown_table(used_quality, include_index=True),
        "",
        "### Smartphone catalog source",
        "",
        _markdown_table(specs_quality, include_index=True),
        "",
        "## Artifacts",
        "",
        "- Clean exports: `datasets/processed/cleaned_used_phones.csv` and `cleaned_smartphone_specs.csv`.",
        "- Column-level audit tables are saved under `datasets/processed/`.",
        "- Fitted imputers and encoders are part of the serialized model pipeline.",
    ]
    (REPORTS_DIR / "preprocessing_report.md").write_text("\n".join(report) + "\n", encoding="utf-8")
    return used, specs


def _save_eda(used: pd.DataFrame, specs: pd.DataFrame) -> dict[str, Any]:
    VISUALIZATIONS_DIR.mkdir(parents=True, exist_ok=True)
    price = used[TARGET]
    numeric_data = used.select_dtypes(include=np.number)
    stats = pd.DataFrame(index=numeric_data.columns)
    stats["mean"] = numeric_data.mean()
    stats["median"] = numeric_data.median()
    stats["mode"] = numeric_data.apply(lambda column: column.mode().iloc[0] if not column.mode().empty else np.nan)
    stats["minimum"] = numeric_data.min()
    stats["maximum"] = numeric_data.max()
    stats["variance"] = numeric_data.var()
    stats["standard_deviation"] = numeric_data.std()
    for label, quantile in [("q1", 0.25), ("q2", 0.5), ("q3", 0.75), ("p05", 0.05), ("p95", 0.95), ("p99", 0.99)]:
        stats[label] = numeric_data.quantile(quantile)
    stats.to_csv(PROCESSED_DIR / "statistical_summary.csv")
    frequency_frames = []
    for column in [*CATEGORICAL_FEATURES, "normalized_used_price"]:
        values = used[column].astype("string").fillna("missing") if column in CATEGORICAL_FEATURES else pd.cut(used[column], bins=10, include_lowest=True).astype("string")
        counts = values.value_counts(dropna=False, sort=False).rename_axis("value").reset_index(name="count")
        counts["feature"] = column
        counts["percentage"] = counts["count"] / len(used) * 100
        frequency_frames.append(counts[["feature", "value", "count", "percentage"]])
    pd.concat(frequency_frames, ignore_index=True).to_csv(PROCESSED_DIR / "frequency_distributions.csv", index=False)
    numeric = used.select_dtypes(include=np.number)
    correlation = numeric.corr(numeric_only=True)
    correlation.to_csv(PROCESSED_DIR / "correlation_matrix.csv")

    sns.set_theme(style="whitegrid", context="notebook")
    fig, axis = plt.subplots(figsize=(9, 5))
    sns.histplot(price, bins=32, kde=True, ax=axis, color="#087f8c")
    axis.set(title="Normalized used-price distribution", xlabel="Normalized used-price units")
    fig.tight_layout()
    fig.savefig(VISUALIZATIONS_DIR / "price_distribution.png", dpi=150)
    plt.close(fig)

    brand = used.groupby("device_brand")[TARGET].agg(["mean", "median", "count"]).query("count >= 20").sort_values("mean", ascending=False)
    fig, axis = plt.subplots(figsize=(11, 6))
    brand.head(15).sort_values("mean")["mean"].plot.barh(ax=axis, color="#e76f51")
    axis.set(title="Average normalized used price by brand (at least 20 records)", xlabel="Normalized used-price units", ylabel="Brand")
    fig.tight_layout()
    fig.savefig(VISUALIZATIONS_DIR / "brand_price_comparison.png", dpi=150)
    plt.close(fig)

    top_brands = used["device_brand"].value_counts().head(10).index
    fig, axis = plt.subplots(figsize=(12, 6))
    sns.boxplot(data=used[used["device_brand"].isin(top_brands)], x="device_brand", y=TARGET, ax=axis, color="#83c5be")
    axis.tick_params(axis="x", rotation=35)
    axis.set(title="Price spread for the ten most represented brands", xlabel="Brand", ylabel="Normalized used-price units")
    fig.tight_layout()
    fig.savefig(VISUALIZATIONS_DIR / "brand_price_boxplot.png", dpi=150)
    plt.close(fig)

    plot_specs = [
        ("days_used", "Days used", "usage_vs_price.png"),
        ("ram", "RAM (source units)", "ram_vs_price.png"),
        ("internal_memory", "Internal memory (source units)", "storage_vs_price.png"),
        ("battery", "Battery capacity (source units)", "battery_vs_price.png"),
        ("screen_size", "Screen size (source units)", "screen_size_vs_price.png"),
        ("release_year", "Release year", "release_year_vs_price.png"),
    ]
    for feature, label, filename in plot_specs:
        fig, axis = plt.subplots(figsize=(8, 5))
        sns.regplot(data=used, x=feature, y=TARGET, lowess=False, scatter_kws={"alpha": 0.25, "s": 14}, line_kws={"color": "#e76f51"}, ax=axis)
        axis.set(title=f"{label} versus normalized used price", xlabel=label, ylabel="Normalized used-price units")
        fig.tight_layout()
        fig.savefig(VISUALIZATIONS_DIR / filename, dpi=150)
        plt.close(fig)

    paired_prices = used[["normalized_new_price", TARGET]].dropna()
    fig, axis = plt.subplots(figsize=(8, 5))
    sns.regplot(data=paired_prices, x="normalized_new_price", y=TARGET, scatter_kws={"alpha": 0.3, "s": 14}, line_kws={"color": "#e76f51"}, ax=axis)
    axis.set(title="Source normalized new price versus used price", xlabel="Normalized new-price units", ylabel="Normalized used-price units")
    fig.tight_layout()
    fig.savefig(VISUALIZATIONS_DIR / "normalized_new_vs_used_price.png", dpi=150)
    plt.close(fig)

    fig, axis = plt.subplots(figsize=(11, 8))
    sns.heatmap(correlation, cmap="vlag", center=0, annot=True, fmt=".2f", square=True, ax=axis)
    axis.set_title("Numeric feature correlation")
    fig.tight_layout()
    fig.savefig(VISUALIZATIONS_DIR / "correlation_heatmap.png", dpi=150)
    plt.close(fig)

    fig, axis = plt.subplots(figsize=(9, 5))
    sns.histplot(specs["price_inr"], bins=30, kde=True, ax=axis, color="#457b9d")
    axis.set(title="Supporting catalog price distribution (INR as labeled in source)", xlabel="Catalog price (INR)")
    fig.tight_layout()
    fig.savefig(VISUALIZATIONS_DIR / "catalog_price_inr_distribution.png", dpi=150)
    plt.close(fig)

    complete = used[FEATURES].copy()
    for column in CATEGORICAL_FEATURES:
        complete[column] = complete[column].fillna("unknown").astype(str)
    for column in NUMERIC_FEATURES:
        complete[column] = complete[column].fillna(complete[column].median())
    encoded = pd.get_dummies(complete, columns=CATEGORICAL_FEATURES, drop_first=False)
    encoded = StandardScaler().fit_transform(encoded)
    sample_count = min(600, len(encoded))
    sample_index = np.random.default_rng(42).choice(len(encoded), size=sample_count, replace=False)
    sample_x = encoded[sample_index]
    sample_y = price.iloc[sample_index]
    pca = PCA(n_components=2, random_state=42)
    pca_coords = pca.fit_transform(sample_x)
    fig, axis = plt.subplots(figsize=(8, 5))
    scatter = axis.scatter(pca_coords[:, 0], pca_coords[:, 1], c=sample_y, cmap="viridis", s=20, alpha=0.75)
    fig.colorbar(scatter, ax=axis, label="Normalized used-price units")
    axis.set(title=f"PCA projection (2 components explain {pca.explained_variance_ratio_.sum():.1%})", xlabel="PC1", ylabel="PC2")
    fig.tight_layout()
    fig.savefig(VISUALIZATIONS_DIR / "pca_projection.png", dpi=150)
    plt.close(fig)

    if sample_count > 10:
        tsne = TSNE(n_components=2, init="pca", learning_rate="auto", perplexity=min(30, sample_count - 1), random_state=42)
        tsne_coords = tsne.fit_transform(sample_x)
        fig, axis = plt.subplots(figsize=(8, 5))
        scatter = axis.scatter(tsne_coords[:, 0], tsne_coords[:, 1], c=sample_y, cmap="viridis", s=18, alpha=0.75)
        fig.colorbar(scatter, ax=axis, label="Normalized used-price units")
        axis.set(title="t-SNE projection (600-row sample)", xlabel="t-SNE 1", ylabel="t-SNE 2")
        fig.tight_layout()
        fig.savefig(VISUALIZATIONS_DIR / "tsne_projection.png", dpi=150)
        plt.close(fig)

    brand_stats = used.groupby("device_brand")[TARGET].agg(["count", "mean", "median"]).sort_values("count", ascending=False)
    correlations = numeric.corr(numeric_only=True)[TARGET].drop(TARGET).sort_values(key=lambda values: values.abs(), ascending=False)
    high_pairs = []
    cols = list(correlation.columns)
    for left_index, left in enumerate(cols):
        for right in cols[left_index + 1:]:
            value = correlation.loc[left, right]
            if abs(value) >= 0.75:
                high_pairs.append((left, right, float(value)))
    insights = [
        f"The primary dataset contains {len(used):,} usable rows across {used['device_brand'].nunique()} brand labels; it is the only source with observed used-device prices.",
        f"The target median is {price.median():.3f} normalized units (mean {price.mean():.3f}); these are not identified as INR.",
        f"Target interquartile range is {price.quantile(.75) - price.quantile(.25):.3f} normalized units (Q1 {price.quantile(.25):.3f}, Q3 {price.quantile(.75):.3f}).",
        f"{used['device_brand'].value_counts().index[0]} is the most represented brand ({used['device_brand'].value_counts().iloc[0]} records).",
        f"Among brands with at least 20 records, {brand.index[0]} has the highest observed average target ({brand['mean'].iloc[0]:.3f} normalized units)." if len(brand) else "No brand meets the minimum support threshold for brand-mean ranking.",
        f"The strongest absolute numeric correlation with target is {correlations.index[0]} (Pearson r={correlations.iloc[0]:.3f})." if len(correlations) else "No numeric feature correlation could be computed.",
        f"The Pearson correlation between reported days used and target is {numeric['days_used'].corr(price):.3f}.",
        f"The Pearson correlation between RAM and target is {numeric['ram'].corr(price):.3f}.",
        f"The Pearson correlation between internal memory and target is {numeric['internal_memory'].corr(price):.3f}.",
        f"The Pearson correlation between release year and target is {numeric['release_year'].corr(price):.3f}; this uses release year directly, not an assumed device age.",
        f"The source normalized new-price and used-price fields have Pearson r={paired_prices['normalized_new_price'].corr(paired_prices[TARGET]):.3f}; this is an association between normalized values, not an INR or retained-value percentage.",
        f"The used-device source has {int(used['rear_camera_mp'].isna().sum())} missing rear-camera values and {int(used.isna().sum().sum())} missing cells overall; pipeline imputation handles missing inputs.",
        f"The supporting catalog has {len(specs):,} rows, a median listed price of INR {specs['price_inr'].median():,.0f}, and {specs['smartphone_brand'].nunique()} brands; its price cannot be converted into a used price without a matching model key.",
        f"The numeric pair {high_pairs[0][0]} and {high_pairs[0][1]} has the largest absolute pairwise correlation above 0.75 (r={high_pairs[0][2]:.3f})." if high_pairs else "No numeric feature pair exceeded |r|=0.75, so this threshold did not flag multicollinearity.",
    ]
    findings = ["# EDA Findings", "", "All price insights below refer to `normalized_used_price` unless explicitly labeled INR. Results are descriptive, not causal.", "", "## Dataset-backed insights", ""]
    findings.extend(f"{index}. {insight}" for index, insight in enumerate(insights, start=1))
    findings.extend(["", "## Interpretation and limitations", "", "- The available used-device file has no model names, transaction dates, condition grades, or documented currency mapping; model-level retention and actual market-price claims are not supportable.", "- Correlation and group averages are exploratory. Small brand groups are shown for counts but excluded from the minimum-20 brand mean comparison.", "- PCA/t-SNE are exploratory projections of a standardized, one-hot-encoded 600-record sample; they are not used in the production regression pipeline.", "- Feature selection and preprocessing are fitted within training folds in the supervised pipeline to avoid test leakage."])
    (REPORTS_DIR / "eda_findings.md").write_text("\n".join(findings) + "\n", encoding="utf-8")
    return {"brand_stats": brand_stats, "insights": insights, "pca_variance": pca.explained_variance_ratio_.tolist()}


def _build_preprocessor(features: list[str]) -> ColumnTransformer:
    categorical = [column for column in CATEGORICAL_FEATURES if column in features]
    numeric = [column for column in NUMERIC_FEATURES if column in features]
    numeric_pipeline = Pipeline([("imputer", SimpleImputer(strategy="median")), ("scaler", StandardScaler())])
    categorical_pipeline = Pipeline(
        [
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", OneHotEncoder(handle_unknown="ignore", sparse_output=True)),
        ]
    )
    transformers = []
    if numeric:
        transformers.append(("numeric", numeric_pipeline, numeric))
    if categorical:
        transformers.append(("categorical", categorical_pipeline, categorical))
    return ColumnTransformer(transformers, remainder="drop")


def _metrics(actual: pd.Series, predicted: np.ndarray) -> dict[str, float]:
    return {
        "mae": float(mean_absolute_error(actual, predicted)),
        "mse": float(mean_squared_error(actual, predicted)),
        "rmse": float(np.sqrt(mean_squared_error(actual, predicted))),
        "r2": float(r2_score(actual, predicted)),
    }


def _train(used: pd.DataFrame) -> dict[str, Any]:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    VISUALIZATIONS_DIR.mkdir(parents=True, exist_ok=True)
    x = used[FEATURES].copy()
    y = used[TARGET].copy()
    x_train_all, x_holdout, y_train_all, y_holdout = train_test_split(x, y, test_size=0.30, random_state=42)
    x_validation, x_test, y_validation, y_test = train_test_split(x_holdout, y_holdout, test_size=0.50, random_state=42)

    candidates: list[tuple[str, list[str], Any, dict[str, list[Any]]]] = [
        ("Linear Regression (days used baseline)", ["days_used"], LinearRegression(), {}),
        ("Multiple Linear Regression", FEATURES, LinearRegression(), {}),
        ("Ridge Regression", FEATURES, Ridge(), {"regressor__alpha": [0.1, 1.0, 10.0]}),
        ("Lasso Regression", FEATURES, Lasso(max_iter=10000), {"regressor__alpha": [0.001, 0.01, 0.1]}),
        ("Decision Tree Regressor", FEATURES, DecisionTreeRegressor(random_state=42), {"regressor__max_depth": [None, 8, 16], "regressor__min_samples_leaf": [2, 5]}),
        ("Random Forest Regressor", FEATURES, RandomForestRegressor(random_state=42, n_jobs=-1), {"regressor__n_estimators": [100], "regressor__max_depth": [None, 16], "regressor__min_samples_leaf": [2]}),
    ]
    rows = []
    fitted: dict[str, Pipeline] = {}
    for name, feature_columns, regressor, grid in candidates:
        pipeline = Pipeline([("preprocessor", _build_preprocessor(feature_columns)), ("regressor", regressor)])
        if grid:
            search = GridSearchCV(pipeline, grid, scoring="neg_root_mean_squared_error", cv=5, n_jobs=-1, refit=True)
            search.fit(x_train_all[feature_columns], y_train_all)
            best_pipeline = search.best_estimator_
            cv_rmse = float(-search.best_score_)
            best_params = search.best_params_
        else:
            cv_scores = cross_val_score(
                pipeline,
                x_train_all[feature_columns],
                y_train_all,
                scoring="neg_root_mean_squared_error",
                cv=5,
                n_jobs=-1,
            )
            best_pipeline = pipeline.fit(x_train_all[feature_columns], y_train_all)
            cv_rmse = float(-cv_scores.mean())
            best_params = {}
        train_predictions = best_pipeline.predict(x_train_all[feature_columns])
        validation_predictions = best_pipeline.predict(x_validation[feature_columns])
        train_metrics = _metrics(y_train_all, train_predictions)
        validation_metrics = _metrics(y_validation, validation_predictions)
        rows.append(
            {
                "model": name,
                "cv_rmse": cv_rmse,
                "train_mae": train_metrics["mae"],
                "train_rmse": train_metrics["rmse"],
                "train_r2": train_metrics["r2"],
                "validation_mae": validation_metrics["mae"],
                "validation_rmse": validation_metrics["rmse"],
                "validation_r2": validation_metrics["r2"],
                "best_parameters": json.dumps(best_params, sort_keys=True),
            }
        )
        fitted[name] = best_pipeline

    comparison = pd.DataFrame(rows).sort_values("validation_rmse")
    comparison.to_csv(MODELS_DIR / "model_comparison.csv", index=False)
    selected_name = str(comparison.iloc[0]["model"])
    selected_pipeline = fitted[selected_name]
    selected_features = next(item[1] for item in candidates if item[0] == selected_name)
    combined_x = pd.concat([x_train_all[selected_features], x_validation[selected_features]])
    combined_y = pd.concat([y_train_all, y_validation])
    selected_pipeline.fit(combined_x, combined_y)
    test_predictions = selected_pipeline.predict(x_test[selected_features])
    test_metrics = _metrics(y_test, test_predictions)
    joblib.dump(selected_pipeline, MODELS_DIR / "resaleiq_model.pkl")

    figure, axis = plt.subplots(figsize=(7, 6))
    axis.scatter(y_test, test_predictions, alpha=0.55, color="#087f8c")
    lower = float(min(y_test.min(), test_predictions.min()))
    upper = float(max(y_test.max(), test_predictions.max()))
    axis.plot([lower, upper], [lower, upper], linestyle="--", color="#e76f51")
    axis.set(title=f"Actual versus predicted: {selected_name}", xlabel="Actual normalized used-price units", ylabel="Predicted normalized used-price units")
    figure.tight_layout()
    figure.savefig(VISUALIZATIONS_DIR / "actual_vs_predicted.png", dpi=150)
    plt.close(figure)

    residuals = y_test.to_numpy() - test_predictions
    figure, axis = plt.subplots(figsize=(8, 5))
    axis.scatter(test_predictions, residuals, alpha=0.55, color="#457b9d")
    axis.axhline(0, color="#e76f51", linestyle="--")
    axis.set(title="Test residuals", xlabel="Predicted normalized used-price units", ylabel="Actual - predicted")
    figure.tight_layout()
    figure.savefig(VISUALIZATIONS_DIR / "residual_plot.png", dpi=150)
    plt.close(figure)

    figure, axis = plt.subplots(figsize=(10, 5))
    comparison.sort_values("validation_rmse").plot.bar(x="model", y="validation_rmse", ax=axis, legend=False, color="#2a9d8f")
    axis.tick_params(axis="x", rotation=30)
    axis.set(title="Validation RMSE by model (lower is better)", ylabel="Normalized used-price units", xlabel="")
    figure.tight_layout()
    figure.savefig(VISUALIZATIONS_DIR / "model_comparison.png", dpi=150)
    plt.close(figure)

    importance_pipeline = selected_pipeline.named_steps["preprocessor"]
    transformed_test = importance_pipeline.transform(x_test[selected_features])
    feature_names = importance_pipeline.get_feature_names_out()
    regressor = selected_pipeline.named_steps["regressor"]
    if hasattr(regressor, "feature_importances_"):
        importance_values = regressor.feature_importances_
    elif hasattr(regressor, "coef_"):
        importance_values = np.abs(np.asarray(regressor.coef_)).ravel()
    else:
        selector = SelectKBest(score_func=f_regression, k=min(20, transformed_test.shape[1]))
        selector.fit(transformed_test, y_test)
        importance_values = selector.scores_
    importance = pd.Series(importance_values, index=feature_names).sort_values(ascending=False).head(15)
    importance.to_csv(MODELS_DIR / "feature_importance.csv", header=["importance"])
    figure, axis = plt.subplots(figsize=(10, 6))
    importance.sort_values().plot.barh(ax=axis, color="#e9c46a")
    axis.set(title=f"Top transformed-feature signals: {selected_name}", xlabel="Absolute coefficient / tree importance", ylabel="Encoded feature")
    figure.tight_layout()
    figure.savefig(VISUALIZATIONS_DIR / "feature_importance.png", dpi=150)
    plt.close(figure)

    evaluation_points = [
        {"actual": float(actual), "predicted": float(predicted)}
        for actual, predicted in zip(y_test.iloc[:200], test_predictions[:200])
    ]
    metrics = {
        "selected_model": selected_name,
        "features": selected_features,
        "target": TARGET,
        "target_unit": "normalized used-price units (source scale; currency conversion unavailable)",
        "test_metrics": test_metrics,
        "evaluation_points": evaluation_points,
        "cross_validation_folds": 5,
        "validation_model": selected_name,
        "validation_rmse": float(comparison.iloc[0]["validation_rmse"]),
        "split_sizes": {"train": len(x_train_all), "validation": len(x_validation), "test": len(x_test)},
        "prediction_limitations": [
            "The source target is normalized and has no documented INR conversion.",
            "No phone model name, condition grade, location, or transaction date is supplied for the used-device records.",
            "Predictions estimate the source dataset's normalized target, not a guaranteed current market transaction price.",
        ],
        "model_comparison": comparison.replace({np.nan: None}).to_dict(orient="records"),
    }
    (MODELS_DIR / "model_metrics.json").write_text(json.dumps(metrics, indent=2, allow_nan=False), encoding="utf-8")
    report = [
        "# Model Evaluation Report",
        "",
        f"- Selected model: **{selected_name}**, chosen by lowest validation RMSE after training-fold cross-validation and hyperparameter search.",
        "- Target: `normalized_used_price` in source normalized units; no INR conversion is available.",
        f"- Held-out test MAE: {test_metrics['mae']:.4f}; MSE: {test_metrics['mse']:.4f}; RMSE: {test_metrics['rmse']:.4f}; R²: {test_metrics['r2']:.4f}.",
        f"- Split counts: {len(x_train_all)} training, {len(x_validation)} validation, {len(x_test)} test. The test set was not used for model selection.",
        "- The serialized artifact contains imputers, scalers, category encoder, and estimator in a single scikit-learn pipeline.",
        "",
        "## Model comparison",
        "",
        _markdown_table(comparison[["model", "cv_rmse", "train_rmse", "validation_rmse", "validation_r2", "best_parameters"]]),
        "",
        "## Overfit and underfit checks",
        "",
        "Compare train RMSE with validation RMSE in `model_comparison.csv`. A large gap is a warning for overfitting; similarly poor train and validation errors indicate underfitting. Selection uses validation, never training error.",
        "",
        "## Limitations",
        "",
        *[f"- {limitation}" for limitation in metrics["prediction_limitations"]],
    ]
    (REPORTS_DIR / "model_report.md").write_text("\n".join(report) + "\n", encoding="utf-8")
    return metrics


def run(mode: str = "full") -> None:
    used_raw, specs_raw = load_sources()
    used, specs = _write_preprocessing_outputs(used_raw, specs_raw)
    print(f"Preprocessed used-device data: {used.shape}; supporting catalog: {specs.shape}")
    if mode == "preprocess":
        return
    _save_eda(used, specs)
    metrics = _train(used)
    print(f"Selected model: {metrics['selected_model']}; test metrics: {metrics['test_metrics']}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stage", choices=["preprocess", "full"], default="full")
    arguments = parser.parse_args()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", category=FutureWarning)
        run(arguments.stage)