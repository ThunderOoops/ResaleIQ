# EDA Findings

All price insights below refer to `normalized_used_price` unless explicitly labeled INR. Results are descriptive, not causal.

## Dataset-backed insights

1. The primary dataset contains 3,454 usable rows across 34 brand labels; it is the only source with observed used-device prices.
2. The target median is 4.405 normalized units (mean 4.365); these are not identified as INR.
3. Target interquartile range is 0.722 normalized units (Q1 4.034, Q3 4.756).
4. others is the most represented brand (502 records).
5. Among brands with at least 20 records, oneplus has the highest observed average target (5.152 normalized units).
6. The strongest absolute numeric correlation with target is normalized_new_price (Pearson r=0.834).
7. The Pearson correlation between reported days used and target is -0.358.
8. The Pearson correlation between RAM and target is 0.520.
9. The Pearson correlation between internal memory and target is 0.191.
10. The Pearson correlation between release year and target is 0.510; this uses release year directly, not an assumed device age.
11. The source normalized new-price and used-price fields have Pearson r=0.834; this is an association between normalized values, not an INR or retained-value percentage.
12. The used-device source has 179 missing rear-camera values and 202 missing cells overall; pipeline imputation handles missing inputs.
13. The supporting catalog has 758 rows, a median listed price of INR 18,999, and 26 brands; its price cannot be converted into a used price without a matching model key.
14. The numeric pair screen_size and battery has the largest absolute pairwise correlation above 0.75 (r=0.814).

## Interpretation and limitations

- The available used-device file has no model names, transaction dates, condition grades, or documented currency mapping; model-level retention and actual market-price claims are not supportable.
- Correlation and group averages are exploratory. Small brand groups are shown for counts but excluded from the minimum-20 brand mean comparison.
- PCA/t-SNE are exploratory projections of a standardized, one-hot-encoded 600-record sample; they are not used in the production regression pipeline.
- Feature selection and preprocessing are fitted within training folds in the supervised pipeline to avoid test leakage.
