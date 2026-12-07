#!/usr/bin/env python3
"""Render every figure and the replay dataset from the saved pipeline output.

    python run_pipeline.py && python make_figures.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from bike_demand import config as C          # noqa: E402
from bike_demand import plots as P           # noqa: E402
from bike_demand.data import build_timeline, load_raw, split_by_date  # noqa: E402
from bike_demand.features import build_features, forecastable_mask    # noqa: E402

HEADLINE = ["weekly_naive", "rf_demand", "rf_weather"]
EVERY = HEADLINE + ["rf_weather_perfect", "rf_demand_lagcal",
                    "rf_weather_lagcal", "rf_demand_cleanlag",
                    "rf_weather_cleanlag"]


def main() -> None:
    preds = pd.read_csv(C.RESULTS_DIR / "test_predictions.csv",
                        index_col=0, parse_dates=True)
    raw = load_raw()
    timeline, _ = build_timeline(raw)
    feat = build_features(timeline)
    mask = forecastable_mask(feat, EVERY)
    parts = split_by_date(feat)
    train = parts["train"].loc[mask.loc[parts["train"].index]]
    test = parts["test"].loc[mask.loc[parts["test"].index]]

    by_segment = pd.read_csv(C.RESULTS_DIR / "metrics_by_segment.csv")
    by_weather = pd.read_csv(C.RESULTS_DIR / "metrics_by_weather.csv")
    by_hour = pd.read_csv(C.RESULTS_DIR / "metrics_by_hour.csv")

    made = [
        P.fig_demand_profile(train),
        P.fig_test_week(preds, "2012-09-10", HEADLINE),
        P.fig_mae_by_segment(by_segment, HEADLINE),
        P.fig_weather_delta(by_weather, by_segment),
        P.fig_mae_by_hour(by_hour, HEADLINE),
        P.fig_repair(preds, "2012-09-10"),
    ]
    for p in made:
        print(f"wrote {p.relative_to(C.PROJECT_ROOT)}")

    build_replay(preds, test)


def build_replay(preds: pd.DataFrame, test: pd.DataFrame) -> None:
    """Write the JSON the interactive replay page reads.

    One record per test hour: the actual count, each forecast, and exactly
    what the model knew when the forecast was issued, in human units.
    """
    df = test.loc[preds.index]
    rows = []
    for ts, r in preds.iterrows():
        f = df.loc[ts]
        rows.append({
            "t": ts.strftime("%Y-%m-%dT%H:00"),
            "actual": None if pd.isna(r["actual"]) else int(r["actual"]),
            "naive": round(float(r["weekly_naive"]), 1),
            "demand": round(float(r["rf_demand"]), 1),
            "weather": round(float(r["rf_weather"]), 1),
            "repaired": round(float(r["rf_demand_cleanlag"]), 1),
            "knew": {
                "lag1": None if pd.isna(f["lag_1"]) else int(f["lag_1"]),
                "lag24": None if pd.isna(f["lag_24"]) else int(f["lag_24"]),
                "lag168": None if pd.isna(f["lag_168"]) else int(f["lag_168"]),
                "lag168adj": None if pd.isna(f["lag_168_adj"]) else int(f["lag_168_adj"]),
                "substituted": int(f["lag_168_substituted"]),
                "roll3": round(float(f["roll_mean_3"]), 1),
                "tempC": round(float(f["temp_lag_1"]) * C.TEMP_MAX_C, 1),
                "humPct": round(float(f["hum_lag_1"]) * C.HUM_MAX_PCT),
                "wind": round(float(f["windspeed_lag_1"]) * C.WINDSPEED_MAX, 1),
                "sky": C.WEATHERSIT_LABELS[int(round(float(f["weathersit_lag_1"])))],
                "workingday": int(f["workingday"]),
                "holiday": int(f["holiday"]),
            },
        })

    weeks = sorted({pd.Timestamp(r["t"]).to_period("W").start_time.strftime("%Y-%m-%d")
                    for r in rows})
    effect = json.loads((C.RESULTS_DIR / "weather_effect.json").read_text())
    metrics = pd.read_csv(C.RESULTS_DIR / "metrics_main.csv")

    payload = {
        "generated_from": "results/test_predictions.csv",
        "period": {"from": rows[0]["t"], "to": rows[-1]["t"], "hours": len(rows)},
        "weeks": weeks,
        "headline": {
            "mae": {m["model"]: round(m["MAE"], 2)
                    for _, m in metrics.iterrows()},
            "weather_delta": round(effect["headline"]["delta_mae"], 2),
            "weather_ci": [round(effect["headline"]["ci95_low"], 2),
                           round(effect["headline"]["ci95_high"], 2)],
        },
        "hours": rows,
    }
    blob = json.dumps(payload, separators=(",", ":"))
    C.REPLAY_DIR.mkdir(parents=True, exist_ok=True)
    out = C.REPLAY_DIR / "replay_data.json"
    out.write_text(blob)
    print(f"wrote {out.relative_to(C.PROJECT_ROOT)} "
          f"({out.stat().st_size / 1024:.0f} KB, {len(rows):,} hours, "
          f"{len(weeks)} weeks)")

    # The demo is one self-contained file: the data is inlined so the page
    # opens by double-clicking it, with no server and no fetch.
    tpl = (C.PROJECT_ROOT / "demo" / "_replay_template.html").read_text()
    marker = "/*__DATA__*/"
    if marker not in tpl:
        raise ValueError("replay template is missing its data placeholder")
    # "</script>" inside a string would close the host <script> element early.
    page = tpl.replace(marker, blob.replace("</", "<\\/"))
    demo = C.PROJECT_ROOT / "demo" / "replay.html"
    demo.write_text(page)
    print(f"wrote {demo.relative_to(C.PROJECT_ROOT)} "
          f"({demo.stat().st_size / 1024:.0f} KB, self-contained)")


if __name__ == "__main__":
    main()
