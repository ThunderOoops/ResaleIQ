"""Reusable inference helper for the trained ResaleIQ scikit-learn pipeline."""

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
import pandas as pd


def predict_price(
    specifications: Mapping[str, Any],
    model: Any,
    feature_names: Sequence[str],
) -> float:
    """Return a prediction on the source normalized target scale."""
    aliases = {"four_g": "4g", "five_g": "5g"}
    row = {feature: np.nan for feature in feature_names}
    for key, value in specifications.items():
        row[aliases.get(key, key)] = value
    prediction = float(model.predict(pd.DataFrame([row], columns=feature_names))[0])
    if not np.isfinite(prediction):
        raise ValueError("Model returned a non-finite value")
    return prediction