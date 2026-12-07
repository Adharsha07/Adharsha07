"""Tests for the parts of this project that can fail silently.

A forecasting bug does not raise an exception; it just quietly produces a
better-looking score. These tests target exactly those places: lag
alignment across gaps in the record, the exclusion of the columns that
give the answer away, and the split boundaries.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from bike_demand import config as C
from bike_demand import evaluate as E
from bike_demand import models as M
from bike_demand.data import build_timeline, load_raw, split_by_date
from bike_demand.features import (
    audit_no_leakage, build_features, forecastable_mask, required_columns,
)


@pytest.fixture(scope="module")
def raw():
    return load_raw()


@pytest.fixture(scope="module")
def timeline(raw):
    return build_timeline(raw)


@pytest.fixture(scope="module")
def feat(timeline):
    return build_features(timeline[0])


# --------------------------------------------------------------------------
# Timeline
# --------------------------------------------------------------------------
def test_raw_has_the_documented_number_of_rows(raw):
    assert len(raw) == 17_379


def test_timeline_is_a_complete_hourly_grid(timeline):
    df, report = timeline
    assert isinstance(df.index, pd.DatetimeIndex)
    assert df.index.is_monotonic_increasing
    assert df.index.is_unique
    # every consecutive pair is exactly one hour apart. Compare Timedeltas,
    # not raw integers: the index resolution is not guaranteed to be ns.
    steps = df.index.to_series().diff().dropna()
    assert (steps == pd.Timedelta(hours=1)).all()
    assert report.n_missing_hours == len(df) - 17_379


def test_gaps_are_left_unknown_not_imputed(timeline):
    df, report = timeline
    assert df["cnt"].isna().sum() == report.n_missing_hours
    assert report.n_missing_hours > 0, "the dataset is known to have gaps"


def test_calendar_is_rebuilt_to_match_the_file(raw, timeline):
    df, _ = timeline
    at_raw = df.loc[raw["timestamp"].to_numpy()]
    for col in ("hr", "weekday", "mnth", "holiday", "workingday", "season"):
        assert (at_raw[col].to_numpy() == raw[col].to_numpy()).all(), col


# --------------------------------------------------------------------------
# Forecast-time discipline
# --------------------------------------------------------------------------
def test_target_components_are_never_inputs():
    """casual + registered == cnt, so either one hands over the answer."""
    for name, features in C.MODEL_FEATURES.items():
        for leak in ("casual", "registered", "cnt"):
            assert leak not in features, f"{name} would read {leak}"


def test_headline_models_never_see_the_target_hour_weather():
    for name in ("weekly_naive", "rf_demand", "rf_weather"):
        for feat_name in C.MODEL_FEATURES[name]:
            assert feat_name not in C.WEATHER_FEATURES_CONTEMPORANEOUS


def test_every_lag_is_taken_by_timestamp(raw, feat):
    """The audit re-derives features from the raw file by timestamp."""
    result = audit_no_leakage(raw, feat, n=300)
    assert result["value_comparisons"] > 0


def test_a_lag_never_reaches_across_a_gap(feat):
    """Where the hour one week back is absent, lag_168 must be unknown."""
    missing = feat.index[feat["cnt"].isna()]
    # the hour exactly one week after each missing hour
    after = missing + pd.Timedelta(hours=168)
    after = after[after <= feat.index.max()]
    assert feat.loc[after, "lag_168"].isna().all()


def test_lag_1_equals_the_previous_hour_count(feat):
    shifted = feat["cnt"].shift(1)
    both = feat["lag_1"].notna() & shifted.notna()
    assert (feat.loc[both, "lag_1"] == shifted[both]).all()


def test_roll_mean_3_is_the_mean_of_the_three_previous_hours(feat):
    want = feat[["lag_1", "lag_2", "lag_3"]].mean(axis=1, skipna=False)
    ok = want.notna()
    assert np.allclose(feat.loc[ok, "roll_mean_3"], want[ok])


# --------------------------------------------------------------------------
# The holiday-aware weekly reference
# --------------------------------------------------------------------------
def test_substitution_only_fires_after_a_holiday(feat):
    sub = feat["lag_168_substituted"] == 1
    assert (feat.loc[sub, "holiday_168"] == 1).all()
    assert (feat.loc[sub, "holiday"] == 0).all()


def test_substituted_value_is_a_real_earlier_same_weekday_hour(feat):
    sub = feat.index[feat["lag_168_substituted"] == 1]
    assert len(sub) > 0
    for ts in sub[:60]:
        options = [feat["cnt"].get(ts - pd.Timedelta(hours=168 * w)) for w in (2, 3)]
        assert feat.at[ts, "lag_168_adj"] in [o for o in options if pd.notna(o)]
        # and it is a different hour of the same weekday
        assert ts.dayofweek == (ts - pd.Timedelta(hours=168)).dayofweek


def test_unsubstituted_rows_keep_the_plain_weekly_lag(feat):
    keep = feat["lag_168_substituted"] == 0
    both = keep & feat["lag_168"].notna()
    assert (feat.loc[both, "lag_168_adj"] == feat.loc[both, "lag_168"]).all()


def test_labor_day_2012_is_the_known_worst_case(feat):
    ts = pd.Timestamp("2012-09-10 08:00")
    assert feat.at[ts, "holiday_168"] == 1          # 3 Sep 2012 was Labor Day
    assert feat.at[ts, "lag_168"] == 127            # the holiday morning
    assert feat.at[ts, "lag_168_adj"] == 699        # 27 Aug 2012, an ordinary Monday


# --------------------------------------------------------------------------
# Splits
# --------------------------------------------------------------------------
def test_splits_tile_the_timeline_without_overlap(feat):
    parts = split_by_date(feat)
    idx = [p.index for p in parts.values()]
    assert sum(len(i) for i in idx) == len(feat)
    joined = idx[0].union(idx[1]).union(idx[2])
    assert len(joined) == len(feat)


def test_test_split_starts_after_validation_ends(feat):
    parts = split_by_date(feat)
    assert parts["train"].index.max() < parts["valid"].index.min()
    assert parts["valid"].index.max() < parts["test"].index.min()
    assert parts["test"].index.min() == pd.Timestamp("2012-07-01 00:00")


def test_forecastable_mask_requires_every_input(feat):
    models = ["weekly_naive", "rf_demand", "rf_weather"]
    mask = forecastable_mask(feat, models)
    cols = required_columns(models)
    assert feat.loc[mask, cols].notna().all().all()
    assert not feat.loc[~mask, cols].notna().all(axis=1).any()


# --------------------------------------------------------------------------
# Models and scoring
# --------------------------------------------------------------------------
def test_weekly_naive_is_exactly_the_weekly_lag(feat):
    sample = feat.loc[feat["lag_168"].notna()].head(500)
    assert np.array_equal(M.predict_weekly_naive(sample),
                          sample["lag_168"].to_numpy(dtype=float))


def test_mae_matches_a_hand_computation():
    preds = pd.DataFrame(
        {"actual": [10.0, 20.0, 30.0], "weekly_naive": [12.0, 20.0, 25.0]},
        index=pd.date_range("2012-07-01", periods=3, freq="h"),
    )
    table = E.score_table(preds, ["weekly_naive"])
    assert table.loc[0, "MAE"] == pytest.approx((2 + 0 + 5) / 3)


def test_weather_effect_sign_is_negative_when_weather_helps():
    idx = pd.date_range("2012-07-01", periods=48, freq="h")
    actual = np.linspace(10, 500, 48)
    preds = pd.DataFrame({
        "actual": actual,
        "rf_demand": actual + 20,      # always 20 out
        "rf_weather": actual + 5,      # always 5 out: better
    }, index=idx)
    effect = E.weather_effect(preds, n_boot=200)
    assert effect["delta_mae"] == pytest.approx(-15.0)
    assert effect["share_hours_improved"] == 1.0


def test_score_table_compares_models_on_identical_hours(feat):
    parts = split_by_date(feat)
    models = ["weekly_naive", "rf_demand", "rf_weather"]
    test = parts["test"].loc[forecastable_mask(feat, models).loc[parts["test"].index]]
    preds = pd.DataFrame({
        "actual": test[C.TARGET],
        "weekly_naive": M.predict_weekly_naive(test),
        "rf_demand": test["lag_1"],
        "rf_weather": test["lag_24"],
    })
    table = E.score_table(preds, models)
    assert table["hours"].nunique() == 1
