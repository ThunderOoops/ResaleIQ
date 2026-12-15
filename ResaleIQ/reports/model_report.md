# Model Evaluation Report

- Selected model: **Random Forest Regressor**, chosen by lowest validation RMSE after training-fold cross-validation and hyperparameter search.
- Target: `normalized_used_price` in source normalized units; no INR conversion is available.
- Held-out test MAE: 0.2023; MSE: 0.0636; RMSE: 0.2521; R²: 0.8028.
- Split counts: 2417 training, 518 validation, 519 test. The test set was not used for model selection.
- The serialized artifact contains imputers, scalers, category encoder, and estimator in a single scikit-learn pipeline.

## Model comparison

| model | cv_rmse | train_rmse | validation_rmse | validation_r2 | best_parameters |
| --- | --- | --- | --- | --- | --- |
| Random Forest Regressor | 0.2658537437927627 | 0.13955978354061352 | 0.2659838366938051 | 0.8028285185922108 | {"regressor__max_depth": 16, "regressor__min_samples_leaf": 2, "regressor__n_estimators": 100} |
| Ridge Regression | 0.28750454484442034 | 0.2803197290782388 | 0.2980123187455731 | 0.7524847054411765 | {"regressor__alpha": 10.0} |
| Multiple Linear Regression | 0.28781355667225156 | 0.2793592405517808 | 0.2981932903459968 | 0.7521840008273974 | {} |
| Lasso Regression | 0.2892398880323455 | 0.28267023004284403 | 0.2997016630569263 | 0.7496705687039249 | {"regressor__alpha": 0.001} |
| Decision Tree Regressor | 0.2935638587129481 | 0.22727095426493296 | 0.302758441943731 | 0.7445381045465541 | {"regressor__max_depth": 8, "regressor__min_samples_leaf": 5} |
| Linear Regression (days used baseline) | 0.5554747622075503 | 0.5550738727461126 | 0.5467891882482636 | 0.1667536034429543 | {} |

## Overfit and underfit checks

Compare train RMSE with validation RMSE in `model_comparison.csv`. A large gap is a warning for overfitting; similarly poor train and validation errors indicate underfitting. Selection uses validation, never training error.

## Limitations

- The source target is normalized and has no documented INR conversion.
- No phone model name, condition grade, location, or transaction date is supplied for the used-device records.
- Predictions estimate the source dataset's normalized target, not a guaranteed current market transaction price.
