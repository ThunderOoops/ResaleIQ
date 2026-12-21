# ResaleIQ

**A Machine Learning Approach to Fair Price Estimation of Used Smartphones**

ResaleIQ is an end-to-end academic project: dataset inspection, preprocessing, exploratory analysis, regression model comparison, local FastAPI inference, and a React analytics dashboard.

## Verified data scope

The primary `used_device_data.csv` contains 3,454 rows and 15 columns, including `normalized_used_price`. The supporting `smartphones.csv` contains 758 rows and 27 columns, including catalog `price_inr`. Fourteen brand labels overlap, but the used dataset has no model-name field; brand-only matches are not a safe row key, so the sources are analyzed separately.

The normalized used target has no supplied INR conversion documentation. Training and predictions therefore use **normalized used-price units**, never INR. See `reports/preprocessing_report.md`, `reports/eda_findings.md`, `reports/model_report.md`, and `reports/final_project_report.md` for evidence and limitations.

Both untouched source files are preserved at the dataset root and byte-identical copies are staged under `datasets/raw/`.

## Run locally

From the ResaleIQ project root, install Python dependencies and build all generated outputs:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
python -m resaleiq.pipeline --stage full
```

Start the API in one terminal:

```powershell
python -m uvicorn backend.main:app --reload
```

The API is at `http://127.0.0.1:8000`; interactive docs are at `http://127.0.0.1:8000/docs`.

Start the frontend in another terminal:

```powershell
Set-Location frontend
npm install
npm run dev
```

Vite prints the local URL (normally `http://127.0.0.1:5173`). Configure `VITE_API_URL` only when the API is hosted at a different origin; its default is `http://127.0.0.1:8000`.

Run the API integration suite from the project root with `python -m unittest backend.tests.test_api`.

## Generated outputs

- `datasets/processed/cleaned_used_phones.csv` and `cleaned_smartphone_specs.csv`
- `datasets/processed/statistical_summary.csv`, `correlation_matrix.csv`, and data-quality/frequency tables
- `models/resaleiq_model.pkl`, `model_metrics.json`, `model_comparison.csv`, and feature importance
- `visualizations/` EDA, dimensionality-reduction, and evaluation figures
- `notebooks/` seven runnable Jupyter notebooks for the course workflow

The deployed scikit-learn pipeline contains imputers, scaling, one-hot encoding, and the selected estimator. Candidate selection uses validation performance; the held-out test split is reported only after model selection. No external paid service is required.

## Deploy

Render runs the AI service (`server/`), Vercel serves the website. See [DEPLOY.md](DEPLOY.md).

## How the ₹ estimate works

1. **Data model (in the browser):** resale value = launch price × share of launch price that used phones keep. Launch prices come from `cleaned_smartphone_specs.csv`; the share kept is learned from `cleaned_used_phones.csv`. `scripts/export_static_data.py` trains and exports it.
2. **AI market check (Render, Cerebras):** an LLM receives the phone, launch price and the data model's estimate, and returns a market-aware value, range and short read. The server validates and range-checks it, caches it, and the site falls back to the data estimate if the AI is unavailable.
