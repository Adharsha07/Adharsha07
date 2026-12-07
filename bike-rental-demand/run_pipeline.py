#!/usr/bin/env python3
"""Run the whole study end to end and write every artifact into results/.

    python run_pipeline.py

Stages
  1. load hour.csv and lay it on a complete hourly timeline
  2. build forecast-time features and audit them against the raw file
  3. split by date; restrict to hours every model can forecast
  4. choose forest settings on Jan-Jun 2012 (test split untouched)
  5. refit on 2011 + Jan-Jun 2012 and forecast Jul-Dec 2012
  6. score, measure the weather effect, break the error down
  7. save tables, the replay dataset, and the figures
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from bike_demand import config as C          # noqa: E402
from bike_demand import evaluate as E        # noqa: E402
from bike_demand import models as M          # noqa: E402
from bike_demand.data import build_timeline, load_raw, split_by_date  # noqa: E402
from bike_demand.features import (           # noqa: E402
    audit_no_leakage, build_features, coverage_table, forecastable_mask,
)

HEADLINE = ["weekly_naive", "rf_demand", "rf_weather"]
SUPPLEMENTARY = ["rf_weather_perfect"]
DIAGNOSTIC = ["rf_demand_lagcal", "rf_weather_lagcal",
              "rf_demand_cleanlag", "rf_weather_cleanlag"]
ALL_MODELS = HEADLINE + SUPPLEMENTARY
EVERY_MODEL = ALL_MODELS + DIAGNOSTIC


def banner(text: str) -> None:
    print(f"\n{'=' * 74}\n{text}\n{'=' * 74}")


def main() -> None:
    C.RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    C.FIGURES_DIR.mkdir(parents=True, exist_ok=True)
    C.REPLAY_DIR.mkdir(parents=True, exist_ok=True)

    # -- 1. timeline ------------------------------------------------------
    banner("1. Timeline")
    raw = load_raw()
    timeline, report = build_timeline(raw)
    print(report.summary())
    report.missing_hours_by_month.rename("missing_hours").to_frame().to_csv(
        C.RESULTS_DIR / "missing_hours_by_month.csv"
    )

    # -- 2. features + audit ---------------------------------------------
    banner("2. Forecast-time features")
    feat = build_features(timeline)
    audit = audit_no_leakage(raw, feat)
    print(f"Leakage audit passed: {audit['value_comparisons']:,} feature values "
          f"re-derived from the raw file across {audit['timestamps_checked']} hours.")
    print("casual / registered / cnt are excluded from every model's inputs.")
    cov = coverage_table(feat, EVERY_MODEL)
    cov.to_csv(C.RESULTS_DIR / "feature_coverage.csv", index=False)

    # -- 3. splits --------------------------------------------------------
    banner("3. Splits (shared forecastable hours)")
    mask = forecastable_mask(feat, EVERY_MODEL)
    parts = split_by_date(feat)
    usable = {k: v.loc[mask.loc[v.index]] for k, v in parts.items()}
    split_rows = []
    for k, v in parts.items():
        u = usable[k]
        split_rows.append({
            "split": k, "from": str(v.index.min()), "to": str(v.index.max()),
            "hours_in_span": len(v), "hours_recorded": int(v[C.TARGET].notna().sum()),
            "hours_forecastable": len(u),
            "mean_cnt": round(float(u[C.TARGET].mean()), 1),
            "max_cnt": int(u[C.TARGET].max()),
        })
        print(f"{k:6s} {v.index.min().date()} -> {v.index.max().date()}  "
              f"forecastable={len(u):5,d}  mean cnt={u[C.TARGET].mean():6.1f}  "
              f"max cnt={int(u[C.TARGET].max()):4d}")
    pd.DataFrame(split_rows).to_csv(C.RESULTS_DIR / "splits.csv", index=False)

    train, valid, test = usable["train"], usable["valid"], usable["test"]

    # -- 4. choose settings on validation --------------------------------
    banner("4. Forest settings chosen on Jan-Jun 2012 (test untouched)")
    tuned = M.tune_forest(train, valid, C.MODEL_FEATURES["rf_demand"])
    print(f"Best settings (by validation MAE of rf_demand): {tuned.best_params}")
    print(f"Validation MAE: {tuned.best_mae:.2f} rentals/hour")
    tuned.table.to_csv(C.RESULTS_DIR / "tuning_grid.csv", index=False)
    print("\nTop 5 of 27 configurations:")
    print(tuned.table.head(5).to_string(index=False))

    # Robustness: would tuning the weather forest separately change anything?
    tuned_w = M.tune_forest(train, valid, C.MODEL_FEATURES["rf_weather"])
    print(f"\nTuned independently, rf_weather prefers {tuned_w.best_params} "
          f"(validation MAE {tuned_w.best_mae:.2f}).")
    print("The headline comparison keeps both forests on identical settings so "
          "that the weather block is the only difference.")

    params = tuned.best_params
    with open(C.RESULTS_DIR / "chosen_params.json", "w") as fh:
        json.dump({"forest_params": params, "n_estimators": M.N_ESTIMATORS,
                   "selected_on": "validation MAE of rf_demand (Jan-Jun 2012)",
                   "validation_mae": tuned.best_mae,
                   "rf_weather_tuned_alone": tuned_w.best_params,
                   "rf_weather_tuned_alone_mae": tuned_w.best_mae}, fh, indent=2)

    # -- 5. final forecasts ----------------------------------------------
    banner("5. Final forecasts for Jul-Dec 2012")
    fit_full = pd.concat([train, valid])
    print(f"Refit on 2011 + Jan-Jun 2012: {len(fit_full):,} hours.")
    preds = M.forecast_all(fit_full, test, params, EVERY_MODEL)
    preds.to_csv(C.RESULTS_DIR / "test_predictions.csv")

    # Transparency variant: train on 2011 only, as the brief's split implies.
    preds_2011 = M.forecast_all(train, test, params, HEADLINE)
    preds_2011.to_csv(C.RESULTS_DIR / "test_predictions_train2011only.csv")

    # -- 6. scores --------------------------------------------------------
    banner("6. Results on Jul-Dec 2012")
    main_scores = E.score_table(preds, ALL_MODELS)
    main_scores.to_csv(C.RESULTS_DIR / "metrics_main.csv", index=False)
    print(main_scores.to_string(index=False, float_format=lambda x: f"{x:8.2f}"))

    print("\nSame models trained on 2011 only (supplementary):")
    scores_2011 = E.score_table(preds_2011, HEADLINE)
    scores_2011.to_csv(C.RESULTS_DIR / "metrics_train2011only.csv", index=False)
    print(scores_2011.to_string(index=False, float_format=lambda x: f"{x:8.2f}"))

    banner("7. The weather effect")
    effect = E.weather_effect(preds)
    for k, v in effect.items():
        print(f"  {k:24s} {v}")
    effect_perfect = E.weather_effect(preds, treatment="rf_weather_perfect")
    effect_2011 = E.weather_effect(preds_2011)
    with open(C.RESULTS_DIR / "weather_effect.json", "w") as fh:
        json.dump({"headline": effect, "perfect_forecast_ceiling": effect_perfect,
                   "train_2011_only": effect_2011}, fh, indent=2)
    print(f"\n  Perfect same-hour weather instead: "
          f"{effect_perfect['delta_mae']:+.2f} rentals/hour "
          f"[{effect_perfect['ci95_low']:+.2f}, {effect_perfect['ci95_high']:+.2f}]")

    # -- 8. breakdowns ----------------------------------------------------
    banner("8. Where the weather effect sits")
    seg = E.add_segments(test, preds)
    seg.to_csv(C.RESULTS_DIR / "test_segments.csv")
    for by, fname in [("segment", "by_segment"), ("hour", "by_hour"),
                      ("weather_observed", "by_weather"),
                      ("demand_level", "by_demand_level"), ("month", "by_month")]:
        tab = E.breakdown(preds, seg, by, ALL_MODELS)
        tab.to_csv(C.RESULTS_DIR / f"metrics_{fname}.csv", index=False)
        if by in ("segment", "weather_observed", "demand_level"):
            print(f"\n--- by {by} ---")
            cols = [by, "hours", "mean_actual", "weekly_naive", "rf_demand",
                    "rf_weather", "delta_mae_weather"]
            print(tab[cols].to_string(index=False,
                                      float_format=lambda x: f"{x:8.2f}"))

    # -- 9. importances + worst misses ------------------------------------
    banner("9. What the weather forest leans on")
    imp = M.feature_importances(fit_full, "rf_weather", params)
    imp.to_csv(C.RESULTS_DIR / "feature_importances.csv", index=False)
    print(imp.to_string(index=False, float_format=lambda x: f"{x:.4f}"))

    banner("10. Largest under-forecasts (rf_weather)")
    misses = E.largest_misses(preds, "rf_weather", n=10)
    misses.to_csv(C.RESULTS_DIR / "largest_underforecasts.csv", index=False)
    print(misses.to_string(index=False, float_format=lambda x: f"{x:8.1f}"))

    # -- 11. diagnostic: is the weekly lag poisoned by last week's holiday? --
    banner("11. Diagnostic: last week's holiday flag")
    print("4 of the 10 worst under-forecasts are the Monday after a public\n"
          "holiday, where 'same hour last week' was a holiday hour. Adding a\n"
          "flag for that - a calendar fact known in advance - tests the diagnosis.")
    diag = E.score_table(preds, ["rf_demand", "rf_demand_lagcal",
                                 "rf_weather", "rf_weather_lagcal"])
    diag.to_csv(C.RESULTS_DIR / "metrics_diagnostic.csv", index=False)
    print(diag[["model", "label", "MAE", "RMSE"]].to_string(
        index=False, float_format=lambda x: f"{x:8.2f}"))

    hol_effect = E.weather_effect(preds, baseline="rf_demand",
                                  treatment="rf_demand_lagcal")
    print(f"\nAdding the flag changes MAE by {hol_effect['delta_mae']:+.2f} "
          f"rentals/hour [{hol_effect['ci95_low']:+.2f}, {hol_effect['ci95_high']:+.2f}].")
    with open(C.RESULTS_DIR / "holiday_flag_effect.json", "w") as fh:
        json.dump(hol_effect, fh, indent=2)

    # How much does it fix the specific post-holiday hours?
    seg_hol = preds.copy()
    seg_hol["holiday_168"] = test.loc[preds.index, "holiday_168"].to_numpy()
    post = seg_hol[seg_hol["holiday_168"] == 1]
    rows = []
    for name in ["weekly_naive", "rf_demand", "rf_demand_lagcal",
                 "rf_weather", "rf_weather_lagcal"]:
        rows.append({"model": name, "hours": len(post),
                     "MAE_post_holiday_week": float(
                         np.mean(np.abs(post["actual"] - post[name])))})
    post_tab = pd.DataFrame(rows)
    post_tab.to_csv(C.RESULTS_DIR / "metrics_post_holiday_week.csv", index=False)
    print(f"\nOn the {len(post)} test hours whose 'same hour last week' was a "
          "public holiday:")
    print(post_tab.to_string(index=False, float_format=lambda x: f"{x:8.2f}"))

    # -- 12. the repair ----------------------------------------------------
    banner("12. Repairing the weekly reference")
    print("A flag is not enough: roughly eleven holidays a year give the forest\n"
          "too few examples. Instead, step the weekly reference back over the\n"
          "holiday to the most recent ordinary same-weekday hour.")
    n_sub = int(test["lag_168_substituted"].sum())
    print(f"The reference was substituted for {n_sub} of {len(test):,} test hours.")

    repair = E.score_table(preds, ["weekly_naive", "rf_demand",
                                   "rf_demand_cleanlag", "rf_weather",
                                   "rf_weather_cleanlag"])
    repair.to_csv(C.RESULTS_DIR / "metrics_repair.csv", index=False)
    print()
    print(repair[["model", "label", "MAE", "RMSE"]].to_string(
        index=False, float_format=lambda x: f"{x:8.2f}"))

    rep_effect = E.weather_effect(preds, baseline="rf_demand",
                                  treatment="rf_demand_cleanlag")
    print(f"\nOverall change: {rep_effect['delta_mae']:+.2f} rentals/hour "
          f"[{rep_effect['ci95_low']:+.2f}, {rep_effect['ci95_high']:+.2f}], "
          f"significant={rep_effect['significant_at_95']}")
    with open(C.RESULTS_DIR / "repair_effect.json", "w") as fh:
        json.dump(rep_effect, fh, indent=2)

    affected = preds[test.loc[preds.index, "lag_168_substituted"] == 1]
    rows = [{"model": m, "hours": len(affected),
             "MAE_affected_hours": float(np.mean(np.abs(
                 affected["actual"] - affected[m])))}
            for m in ["weekly_naive", "rf_demand", "rf_demand_cleanlag",
                      "rf_weather", "rf_weather_cleanlag"]]
    aff = pd.DataFrame(rows)
    aff.to_csv(C.RESULTS_DIR / "metrics_repair_affected_hours.csv", index=False)
    print(f"\nOn the {len(affected)} hours where the reference was substituted:")
    print(aff.to_string(index=False, float_format=lambda x: f"{x:8.2f}"))

    print("\nThe worst hour of the whole test period, 2012-09-10 08:00:")
    worst = preds.loc["2012-09-10 08:00"]
    for m in ["actual", "weekly_naive", "rf_demand", "rf_weather",
              "rf_demand_cleanlag"]:
        print(f"    {m:20s} {worst[m]:7.1f}")

    print("\nAll tables written to results/.")


if __name__ == "__main__":
    main()
