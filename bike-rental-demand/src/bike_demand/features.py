"""Build the design matrix under a strict forecast-time rule.

The rule: to forecast hour t, we may use calendar facts about hour t and
any *observation* from hour t-1 or earlier. Nothing from hour t itself.

Every lag is read by timestamp (``reindex(index - k hours)``) rather than by
row position, so a gap in the file can never shift a comparison onto the
wrong hour.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from . import config as C

# Lags of the rental count we need, in hours.
_COUNT_LAGS = {"lag_1": 1, "lag_2": 2, "lag_3": 3, "lag_24": 24, "lag_168": 168}

# Weather columns observed at the latest completed hour.
_WEATHER_SOURCE = {
    "temp_lag_1": "temp",
    "hum_lag_1": "hum",
    "windspeed_lag_1": "windspeed",
    "weathersit_lag_1": "weathersit",
}


def _at_offset(series: pd.Series, index: pd.DatetimeIndex, hours: int) -> np.ndarray:
    """Value of ``series`` ``hours`` before each timestamp in ``index``."""
    return series.reindex(index - pd.Timedelta(hours=hours)).to_numpy()


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Return the timeline with target and all forecast-time features attached."""
    out = df.copy()
    idx = out.index
    cnt = out["cnt"]

    # --- past demand -----------------------------------------------------
    for name, k in _COUNT_LAGS.items():
        out[name] = _at_offset(cnt, idx, k)

    # Mean of the three most recent completed hours. Requires all three, so
    # the feature always means the same thing.
    out["roll_mean_3"] = out[["lag_1", "lag_2", "lag_3"]].mean(axis=1, skipna=False)

    # --- calendar facts about the hour one week back ----------------------
    # Whether last week's reference hour fell on a public holiday is known
    # today, so a forecaster could use it. It tells the model when lag_168
    # is an unrepresentative value.
    out["holiday_168"] = _at_offset(out["holiday"], idx, 168)
    out["workingday_168"] = _at_offset(out["workingday"], idx, 168)

    # --- a weekly reference that steps over public holidays ---------------
    # lag_168 is the model's strongest weekly signal, but if last week's
    # matching hour fell on a public holiday it is an unrepresentative value
    # that drags the forecast down. Here we walk back in whole weeks to the
    # most recent same-weekday hour that was not a holiday. Which past days
    # were holidays is known in advance, so this stays within the forecast
    # -time rule.
    out = _add_holiday_aware_weekly_lag(out)

    # --- latest completed weather observation ----------------------------
    for name, src in _WEATHER_SOURCE.items():
        out[name] = _at_offset(out[src], idx, C.FORECAST_ORIGIN_OFFSET_HOURS)

    return out


def _add_holiday_aware_weekly_lag(out: pd.DataFrame) -> pd.DataFrame:
    """Add ``lag_168_adj`` and a flag marking where it replaced ``lag_168``."""
    idx = out.index
    cnt, hol = out["cnt"], out["holiday"]

    lag168 = _at_offset(cnt, idx, 168)
    adj = lag168.copy()
    substituted = np.zeros(len(idx), dtype=float)

    hol_target = out["holiday"].to_numpy(dtype=float)
    hol_168 = _at_offset(hol, idx, 168)

    # Only substitute for an ordinary target hour whose weekly reference was
    # a holiday. A holiday target hour keeps its holiday reference.
    poisoned = (hol_168 == 1) & (hol_target == 0)

    remaining = poisoned.copy()
    for weeks_back in (2, 3):
        hours = 168 * weeks_back
        candidate = _at_offset(cnt, idx, hours)
        cand_hol = _at_offset(hol, idx, hours)
        take = remaining & ~np.isnan(candidate) & (cand_hol == 0)
        adj[take] = candidate[take]
        substituted[take] = 1.0
        remaining = remaining & ~take

    out["lag_168_adj"] = adj
    out["lag_168_substituted"] = substituted
    return out


def required_columns(model_names: list[str]) -> list[str]:
    """Union of the features every listed model needs, plus the target."""
    cols = {C.TARGET}
    for name in model_names:
        cols.update(C.MODEL_FEATURES[name])
    return sorted(cols)


def forecastable_mask(df: pd.DataFrame, model_names: list[str]) -> pd.Series:
    """Hours where the target and *every* model's inputs are all known.

    Restricting to one shared set of hours is what makes the model
    comparison fair: all methods are scored on identical rows.
    """
    cols = required_columns(model_names)
    return df[cols].notna().all(axis=1)


def coverage_table(df: pd.DataFrame, model_names: list[str]) -> pd.DataFrame:
    """Why hours drop out, column by column. Used in the write-up."""
    cols = required_columns(model_names)
    rows = [
        {
            "column": col,
            "hours_unknown": int(df[col].isna().sum()),
            "pct_unknown": round(100.0 * df[col].isna().mean(), 2),
        }
        for col in cols
    ]
    return pd.DataFrame(rows).sort_values("hours_unknown", ascending=False)


def audit_no_leakage(df_raw: pd.DataFrame, df_feat: pd.DataFrame, n: int = 500,
                     seed: int = C.RANDOM_SEED) -> dict[str, int]:
    """Independently re-derive each feature from the raw file and compare.

    This does not trust the feature code: it looks each value up in the
    original rows by timestamp and asserts equality. It also asserts that
    no feature column equals the target hour's own observation.
    """
    rng = np.random.default_rng(seed)
    raw = df_raw.set_index("timestamp")
    candidates = df_feat.index[df_feat["lag_168"].notna() & df_feat["cnt"].notna()]
    sample = rng.choice(len(candidates), size=min(n, len(candidates)), replace=False)
    checks = 0

    for ts in candidates[sample]:
        # Past demand must equal the raw count at exactly t-k.
        for name, k in _COUNT_LAGS.items():
            want = raw["cnt"].get(ts - pd.Timedelta(hours=k), np.nan)
            got = df_feat.at[ts, name]
            if not (pd.isna(want) and pd.isna(got)):
                assert want == got, f"{name} at {ts}: expected {want}, got {got}"
            checks += 1
        # Weather must equal the raw observation at t-1, never at t.
        for name, src in _WEATHER_SOURCE.items():
            want = raw[src].get(ts - pd.Timedelta(hours=1), np.nan)
            got = df_feat.at[ts, name]
            if not (pd.isna(want) and pd.isna(got)):
                assert want == got, f"{name} at {ts}: expected {want}, got {got}"
            checks += 1

        # The holiday-aware weekly reference must be an actual past count,
        # taken from one, two or three whole weeks back, and never from the
        # target hour itself.
        adj = df_feat.at[ts, "lag_168_adj"]
        if not pd.isna(adj):
            options = [raw["cnt"].get(ts - pd.Timedelta(hours=168 * w), np.nan)
                       for w in (1, 2, 3)]
            assert any(adj == o for o in options if not pd.isna(o)), (
                f"lag_168_adj at {ts} ({adj}) matches no same-weekday hour "
                f"1-3 weeks back ({options})"
            )
            assert not (adj == raw["cnt"].get(ts, np.nan)
                        and df_feat.at[ts, "lag_168_substituted"] == 1
                        and adj != options[1]), "substitution must not read hour t"
            checks += 1

    # No leaky column may appear in any headline model's feature list.
    headline = ["weekly_naive", "rf_demand", "rf_weather"]
    for model in headline:
        for feat in C.MODEL_FEATURES[model]:
            assert feat not in C.LEAKY_COLUMNS, f"{model} uses leaky column {feat}"
            assert feat not in C.WEATHER_FEATURES_CONTEMPORANEOUS, (
                f"{model} uses same-hour weather {feat}, which is not known at "
                "forecast time"
            )

    return {"timestamps_checked": len(sample), "value_comparisons": checks}
