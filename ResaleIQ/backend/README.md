# ResaleIQ API

Run the backend from the ResaleIQ project root after installing `backend/requirements.txt` and running `python -m resaleiq.pipeline --stage full`:

```powershell
python -m uvicorn backend.main:app --reload
```

Open `http://127.0.0.1:8000/docs` for the interactive API documentation. The API reads local processed CSVs and the Joblib pipeline; it does not call external services.

`POST /api/predict` returns a value in the source dataset's normalized target scale. The source does not provide a valid INR conversion, so this API never labels that prediction as INR. Catalog prices in INR are from a separate dataset and are not merged into used-device observations.