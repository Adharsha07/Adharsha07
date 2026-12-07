"""Scoring, error breakdowns, and uncertainty on the weather effect.

MAE is the headline metric: it reads directly as "this forecast misses by
N rentals in an average hour". The quantity the research question needs is
a *paired* difference, MAE(rf_weather) - MAE(rf_demand), computed on
identical hours. Hourly errors are strongly autocorrelated, so the
confidence interval comes from a bootstrap that resamples whole days
rather than individual hours.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from . import config as C


# --------------------------------------------------------------------------
# Point metrics
# --------------------------------------------------------------------------
def _mae(actual: np.ndarray, pred: np.ndarray) -> float:
    return float(np.mean(np.abs(actual - pred)))


def _rmse(actual: np.ndarray, pred: np.ndarray) -> float:
    return float(np.sqrt(np.mean((actual - pred) ** 2)))


def score_table(preds: pd.DataFrame, models: list[str]) -> pd.DataFrame:
    """MAE / RMSE / bias for every model on the same hours."""
    actual = preds["actual"].to_numpy(dtype=float)
    rows = []
    for name in models:
        p = preds[name].to_numpy(dtype=float)
        rows.append({
            "model": name,
            "label": C.MODEL_LABELS[name],
            "hours": int(len(actual)),
            "MAE": _mae(actual, p),
            "RMSE": _rmse(actual, p),
            "bias_mean_error": float(np.mean(p - actual)),
            "MAE_vs_benchmark": np.nan,
        })
    table = pd.DataFrame(rows)
    bench = table.loc[table["model"] == "weekly_naive", "MAE"]
    if len(bench):
        table["MAE_vs_benchmark"] = table["MAE"] - float(bench.iloc[0])
    return table


def abs_errors(preds: pd.DataFrame, models: list[str]) -> pd.DataFrame:
    """Per-hour absolute error for each model, indexed by timestamp."""
    actual = preds["actual"].to_numpy(dtype=float)
    err = pd.DataFrame(index=preds.index)
    for name in models:
        err[name] = np.abs(actual - preds[name].to_numpy(dtype=float))
    return err


# --------------------------------------------------------------------------
# The weather effect, with a day-block bootstrap
# --------------------------------------------------------------------------
def weather_effect(preds: pd.DataFrame, baseline: str = "rf_demand",
                   treatment: str = "rf_weather", n_boot: int = 5000,
                   seed: int = C.RANDOM_SEED) -> dict:
    """Paired change in MAE from adding weather, with a 95% interval.

    Returns a negative ``delta_mae`` when weather *reduces* error.
    """
    err = abs_errors(preds, [baseline, treatment])
    diff = (err[treatment] - err[baseline]).to_numpy(dtype=float)
    delta = float(np.mean(diff))

    # Resample whole days: hourly errors within a day are highly dependent.
    days = err.index.normalize()
    unique_days = pd.unique(days)
    by_day = {d: diff[days == d] for d in unique_days}

    rng = np.random.default_rng(seed)
    boot = np.empty(n_boot, dtype=float)
    n_days = len(unique_days)
    for b in range(n_boot):
        pick = rng.integers(0, n_days, size=n_days)
        boot[b] = np.mean(np.concatenate([by_day[unique_days[i]] for i in pick]))

    lo, hi = np.percentile(boot, [2.5, 97.5])
    # Share of hours where weather made the individual forecast better.
    better = float(np.mean(diff < 0))
    return {
        "baseline": baseline,
        "treatment": treatment,
        "hours": int(len(diff)),
        "days": int(n_days),
        "mae_baseline": _mae(preds["actual"].to_numpy(float),
                             preds[baseline].to_numpy(float)),
        "mae_treatment": _mae(preds["actual"].to_numpy(float),
                              preds[treatment].to_numpy(float)),
        "delta_mae": delta,
        "ci95_low": float(lo),
        "ci95_high": float(hi),
        "significant_at_95": bool(lo > 0 or hi < 0),
        "share_hours_improved": better,
        "n_boot": n_boot,
    }


# --------------------------------------------------------------------------
# Segments: when does weather matter?
# --------------------------------------------------------------------------
def add_segments(df_eval: pd.DataFrame, preds: pd.DataFrame) -> pd.DataFrame:
    """Attach the grouping columns used for every breakdown."""
    seg = pd.DataFrame(index=preds.index)
    seg["hour"] = preds.index.hour
    seg["month"] = preds.index.to_period("M").astype(str)
    working = df_eval.loc[preds.index, "workingday"].to_numpy() == 1
    hour = seg["hour"].to_numpy()

    def label(w, h):
        if not w:
            return "Non-working day"
        if h in C.MORNING_PEAK_HOURS:
            return "Working day, morning peak (07-09)"
        if h in C.EVENING_PEAK_HOURS:
            return "Working day, evening peak (17-19)"
        return "Working day, off-peak"

    seg["segment"] = [label(w, h) for w, h in zip(working, hour)]
    ws = df_eval.loc[preds.index, "weathersit_lag_1"].round().astype("Int64")
    seg["weather_observed"] = ws.map(C.WEATHERSIT_LABELS).astype(str)
    # Demand tercile of the actual hour, to test "does it help at the busiest hours".
    actual = preds["actual"]
    seg["demand_level"] = pd.qcut(
        actual.rank(method="first"), 3, labels=["Low third", "Middle third", "Busiest third"]
    ).astype(str)
    return seg


def breakdown(preds: pd.DataFrame, seg: pd.DataFrame, by: str,
              models: list[str], baseline: str = "rf_demand",
              treatment: str = "rf_weather") -> pd.DataFrame:
    """MAE per model within each level of ``by``, plus the weather delta."""
    err = abs_errors(preds, models)
    err[by] = seg[by].to_numpy()
    grouped = err.groupby(by, observed=True)

    table = grouped[models].mean()
    table.insert(0, "hours", grouped.size())
    table["delta_mae_weather"] = table[treatment] - table[baseline]
    table["mean_actual"] = preds["actual"].groupby(seg[by].to_numpy()).mean()
    return table.reset_index()


def largest_misses(preds: pd.DataFrame, model: str = "rf_weather",
                   n: int = 10) -> pd.DataFrame:
    """Hours where the model most badly under-forecast demand."""
    out = preds.copy()
    out["error"] = out[model] - out["actual"]          # negative = under-forecast
    out["abs_error"] = out["error"].abs()
    under = out.sort_values("error").head(n)
    return under[["actual", model, "error", "abs_error"]].reset_index()
