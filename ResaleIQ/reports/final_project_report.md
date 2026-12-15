# ResaleIQ Final Project Report

## Abstract

ResaleIQ is an end-to-end academic application for exploring used-smartphone data and estimating the source dataset's normalized used-price target. It combines reproducible preprocessing, exploratory analysis, regression evaluation, a local FastAPI service, and a React dashboard. It does not claim to produce INR appraisals or guaranteed transaction prices.

## Dataset inspection and suitability

| Dataset | Rows × columns | Target/price meaning | Role |
|---|---:|---|---|
| `used_device_data.csv` | 3,454 × 15 | `normalized_used_price`; source scale and currency conversion are undocumented | Primary supervised-regression data |
| `smartphones.csv` | 758 × 27 | `price_inr` explicitly labeled INR in the catalog | Separate specification and catalog-price analysis |

Fourteen brand labels overlap after case/whitespace normalization. The primary file contains no model field, so brand overlap cannot establish device identity. The two tables are not row-merged. No dataset-specific conversion documentation was supplied. Consequently, the model target and every prediction are labeled in normalized used-price units, never INR.

The used-device file has missing rear-camera, front-camera, memory, RAM, battery, and weight values, no exact duplicate rows, and no known device condition, location, transaction date, or model name. The catalog has five missing front-camera values and 207 missing memory-card attributes in each of two columns. IQR values are reported as review flags; plausible extremes are not removed automatically.

## Methods

Column names are standardized and categorical strings are trimmed. Exact duplicates and records with invalid target values are excluded. Remaining feature nulls are handled within a scikit-learn `Pipeline` using median numeric imputation, standardization, most-frequent categorical imputation, and one-hot encoding. Dataset splitting is performed before fitting preprocessing. Five-fold cross-validation and grid search operate on the training partition; the winner is selected by validation RMSE; the test partition is held out for final evaluation.

Six candidates are evaluated: a days-used linear baseline, multiple linear regression, Ridge, Lasso, Decision Tree, and Random Forest. PCA and t-SNE are exploratory projections, not production prediction inputs. Feature selection and pairwise interaction expansion are demonstrated in a course notebook without silently changing the deployed model.

## Results

The current reproducible run selected **Random Forest Regressor** using validation RMSE. On the held-out test partition, MAE is **0.2023**, MSE **0.0636**, RMSE **0.2521**, and R² **0.8028**, all measured in normalized target units. These metrics describe one split from this dataset; they do not establish future market-price accuracy.

See `models/model_comparison.csv`, `models/model_metrics.json`, `reports/model_report.md`, and the saved actual-versus-predicted, residual, comparison, and feature-importance plots for run artifacts.

## Application and reproducibility

The FastAPI API loads the saved local Joblib pipeline and processed CSVs. The React frontend consumes the API for analytics, filtering, model metrics, record exploration, and predictions. No paid API or external prediction service is used. Seven notebooks document source inspection, preprocessing, EDA, feature engineering, training, and evaluation.

Run `python -m resaleiq.pipeline --stage full` from the project root to regenerate processed data, reports, visualizations, and model artifacts. See the root README for backend and frontend launch instructions.

## Ethics and limitations

Dataset ownership, original publisher, and license are not established by the supplied files; verify attribution and permitted reuse before publishing. The tables contain device and price attributes but no personal identifiers, and API prediction inputs are not persisted. Brand groups and price levels may be imbalanced. Predictions should be treated as educational estimates on the source scale, not a buyer/seller guarantee. Recommendation systems are an optional future extension; collaborative filtering is not appropriate to this supervised price-estimation target without user-item interaction data.
