# Preprocessing Report

## Source inspection

- Used-device source: `used_device_data.csv`, 3,454 rows and 15 columns.
- Supporting catalog: `smartphones.csv`, 758 rows and 27 columns.
- Exact brand-label overlap after case/whitespace normalization: 14 brands.
- Used-data brand labels: 34 distinct raw and 34 after case/whitespace normalization; catalog brands: 26 raw and 26 normalized.
- Catalog model strings: 758 raw and 758 after normalization. Configuration-suffixed model labels occur in 421 records; these variants are not mapped to used-device rows.
- Dataset 1 has no model-name field; brand-only matches are not sufficient for a reliable row-level merge. The datasets remain separate.
- `normalized_used_price` has no documented currency conversion in the supplied files. It is preserved on its source scale and never labeled INR.

## Cleaning decisions

- Standardized column names to lowercase snake_case; trimmed categorical whitespace and normalized used-device categorical labels to lowercase.
- Coerced known used-device measurement and price columns to numeric values.
- Removed exact duplicates and rows with missing, non-finite, or non-positive target values only. No such deletion is silently applied to plausible feature outliers.
- Feature missing values are retained in clean exports and handled by training-pipeline imputers (median for numeric, most frequent for categorical).
- IQR outlier counts are diagnostic flags, not automatic deletion; unusual measurement units/ranges require source documentation before correction.
- Used-device rows removed for duplicate/invalid target: 0; catalog rows after exact-deduplication/positive-price validation: 758 -> 758.
- The trained model excludes `normalized_new_price` to keep the estimator usable with the actual smartphone specifications rather than requiring an undocumented normalized input.

## Missingness and outlier audit

### Used-device source

| column | dtype | missing_count | missing_percent | distinct_count | iqr_outlier_count |
| --- | --- | --- | --- | --- | --- |
| device_brand | str | 0 | 0.0 | 34 | nan |
| os | str | 0 | 0.0 | 4 | nan |
| screen_size | float64 | 0 | 0.0 | 142 | 450.0 |
| 4g | str | 0 | 0.0 | 2 | nan |
| 5g | str | 0 | 0.0 | 2 | nan |
| rear_camera_mp | float64 | 179 | 5.18 | 41 | 5.0 |
| front_camera_mp | float64 | 2 | 0.06 | 37 | 221.0 |
| internal_memory | float64 | 4 | 0.12 | 15 | 138.0 |
| ram | float64 | 4 | 0.12 | 12 | 635.0 |
| battery | float64 | 6 | 0.17 | 324 | 77.0 |
| weight | float64 | 7 | 0.2 | 555 | 368.0 |
| release_year | int64 | 0 | 0.0 | 8 | 0.0 |
| days_used | int64 | 0 | 0.0 | 924 | 0.0 |
| normalized_used_price | float64 | 0 | 0.0 | 3094 | 85.0 |
| normalized_new_price | float64 | 0 | 0.0 | 2988 | 66.0 |

### Smartphone catalog source

| column | dtype | missing_count | missing_percent | distinct_count | iqr_outlier_count |
| --- | --- | --- | --- | --- | --- |
| smartphone_brand | str | 0 | 0.0 | 26 | nan |
| model | str | 0 | 0.0 | 758 | nan |
| price_inr | int64 | 0 | 0.0 | 418 | 80.0 |
| rating_score | int64 | 0 | 0.0 | 50 | 23.0 |
| processor_name | str | 0 | 0.0 | 125 | nan |
| processor_brand | str | 0 | 0.0 | 6 | nan |
| core_count | int64 | 0 | 0.0 | 6 | 44.0 |
| clock_speed_ghz | float64 | 0 | 0.0 | 36 | 59.0 |
| ram_gb | int64 | 0 | 0.0 | 8 | 177.0 |
| storage_gb | int64 | 0 | 0.0 | 7 | 89.0 |
| has_5g | bool | 0 | 0.0 | 2 | 101.0 |
| has_nfc | bool | 0 | 0.0 | 2 | 0.0 |
| has_ir_blaster | bool | 0 | 0.0 | 2 | 0.0 |
| display_inches | float64 | 0 | 0.0 | 41 | 74.0 |
| res_width_px | int64 | 0 | 0.0 | 33 | 10.0 |
| res_height_px | int64 | 0 | 0.0 | 54 | 1.0 |
| refresh_rate_hz | int64 | 0 | 0.0 | 5 | 229.0 |
| battery_mah | int64 | 0 | 0.0 | 66 | 14.0 |
| fast_charging | bool | 0 | 0.0 | 2 | 12.0 |
| charging_watt | float64 | 0 | 0.0 | 26 | 0.0 |
| rear_camera_count | int64 | 0 | 0.0 | 3 | 0.0 |
| front_camera_count | int64 | 0 | 0.0 | 3 | 22.0 |
| rear_camera_main_mp | float64 | 0 | 0.0 | 12 | 224.0 |
| front_camera_main_mp | float64 | 5 | 0.66 | 12 | 0.0 |
| os_name | str | 0 | 0.0 | 2 | nan |
| memory_card_supported | object | 207 | 27.31 | 2 | nan |
| memory_card_type | str | 207 | 27.31 | 2 | nan |

## Artifacts

- Clean exports: `datasets/processed/cleaned_used_phones.csv` and `cleaned_smartphone_specs.csv`.
- Column-level audit tables are saved under `datasets/processed/`.
- Fitted imputers and encoders are part of the serialized model pipeline.
