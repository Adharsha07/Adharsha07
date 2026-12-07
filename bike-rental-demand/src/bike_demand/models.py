"""The three forecasts, plus validation-based selection of forest settings.

1. weekly_naive  - predict the count from the same hour last week.
2. rf_demand     - random forest on calendar + past demand.
3. rf_weather    - the same forest, same settings, with the latest
                   completed hour's weather added.

Settings are chosen on January-June 2012 using rf_demand, then applied
unchanged to rf_weather, so the only difference between the two forests is
the weather block. July-December 2012 is never touched during selection.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from itertools import product

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error

from . import config as C

# Candidate forest settings. n_estimators is held fixed: more trees only
# stabilises the average, so it is not a quantity worth tuning against a
# validation split.
N_ESTIMATORS = 400
PARAM_GRID = {
    "max_depth": [None, 12, 20],
    "min_samples_leaf": [1, 2, 5],
    "max_features": ["sqrt", 0.5, 1.0],
}


def predict_weekly_naive(df: pd.DataFrame) -> np.ndarray:
    """The benchmark: this hour will look like the same hour last week."""
    return df["lag_168"].to_numpy(dtype=float)


def make_forest(**params) -> RandomForestRegressor:
    return RandomForestRegressor(
        n_estimators=N_ESTIMATORS,
        random_state=C.RANDOM_SEED,
        n_jobs=-1,
        **params,
    )


def fit_forest(df_train: pd.DataFrame, features: list[str], **params):
    model = make_forest(**params)
    model.fit(df_train[features].to_numpy(), df_train[C.TARGET].to_numpy())
    return model


@dataclass
class TuningResult:
    best_params: dict
    best_mae: float
    table: pd.DataFrame = field(repr=False)


def tune_forest(df_train: pd.DataFrame, df_valid: pd.DataFrame,
                features: list[str]) -> TuningResult:
    """Grid-search forest settings by validation MAE.

    The winning settings are returned as the original dict, not read back
    out of the results table: a table column holding both None and 20 is
    necessarily float, which would turn max_depth into 20.0 and None into
    NaN, neither of which scikit-learn accepts.
    """
    keys = list(PARAM_GRID)
    combos = [dict(zip(keys, c)) for c in product(*(PARAM_GRID[k] for k in keys))]
    rows = []
    for params in combos:
        model = fit_forest(df_train, features, **params)
        pred = model.predict(df_valid[features].to_numpy())
        mae = mean_absolute_error(df_valid[C.TARGET].to_numpy(), pred)
        rows.append({**params, "valid_mae": mae})

    table = pd.DataFrame(rows)
    best_idx = int(table["valid_mae"].idxmin())
    best_params = dict(combos[best_idx])
    table = table.sort_values("valid_mae").reset_index(drop=True)
    return TuningResult(best_params, float(rows[best_idx]["valid_mae"]), table)


def forecast_all(df_fit: pd.DataFrame, df_eval: pd.DataFrame,
                 params: dict, models: list[str]) -> pd.DataFrame:
    """Fit each named model on ``df_fit`` and forecast every hour of ``df_eval``.

    All forests share ``params``. Returns one column of predictions per
    model, indexed by the evaluation timestamps.
    """
    preds = pd.DataFrame(index=df_eval.index)
    preds["actual"] = df_eval[C.TARGET].to_numpy()

    for name in models:
        if name == "weekly_naive":
            preds[name] = predict_weekly_naive(df_eval)
        else:
            features = C.MODEL_FEATURES[name]
            model = fit_forest(df_fit, features, **params)
            preds[name] = model.predict(df_eval[features].to_numpy())
    return preds


def feature_importances(df_fit: pd.DataFrame, name: str, params: dict) -> pd.DataFrame:
    features = C.MODEL_FEATURES[name]
    model = fit_forest(df_fit, features, **params)
    return (
        pd.DataFrame({"feature": features, "importance": model.feature_importances_})
        .sort_values("importance", ascending=False)
        .reset_index(drop=True)
    )
