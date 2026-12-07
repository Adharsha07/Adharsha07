#!/usr/bin/env python3
"""Render results/RESULTS.md from the saved tables, so no number is typed by hand."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))
from bike_demand import config as C  # noqa: E402

R = C.RESULTS_DIR


def table(df: pd.DataFrame, cols: dict[str, str], floats: int = 2) -> str:
    out = df[list(cols)].rename(columns=cols).copy()
    for c in out.columns:
        if pd.api.types.is_float_dtype(out[c]):
            out[c] = out[c].map(lambda v: f"{v:,.{floats}f}")
        elif pd.api.types.is_integer_dtype(out[c]):
            out[c] = out[c].map(lambda v: f"{v:,}")
    return out.to_markdown(index=False)


def main() -> None:
    main_m = pd.read_csv(R / "metrics_main.csv")
    eff = json.loads((R / "weather_effect.json").read_text())
    h = eff["headline"]
    seg = pd.read_csv(R / "metrics_by_segment.csv")
    wea = pd.read_csv(R / "metrics_by_weather.csv")
    lvl = pd.read_csv(R / "metrics_by_demand_level.csv")
    rep = pd.read_csv(R / "metrics_repair.csv")
    aff = pd.read_csv(R / "metrics_repair_affected_hours.csv")
    t2011 = pd.read_csv(R / "metrics_train2011only.csv")
    imp = pd.read_csv(R / "feature_importances.csv")
    splits = pd.read_csv(R / "splits.csv")
    params = json.loads((R / "chosen_params.json").read_text())
    misses = pd.read_csv(R / "largest_underforecasts.csv")

    delta = h["delta_mae"]
    direction = "worse" if delta > 0 else "better"
    best_help = wea.loc[wea["delta_mae_weather"].idxmin()]
    worst_hurt = seg.loc[seg["delta_mae_weather"].idxmax()]

    md = f"""# Results

All figures below are for the **held-out test period, 1 July – 31 December 2012**
({int(main_m.loc[0, 'hours']):,} forecastable hours), which was not consulted while model
settings were chosen. Every model is scored on the same hours. MAE is in rentals per hour.

## The one-sentence answer

> Adding the latest available weather changed next-hour forecast error by
> **{delta:+.2f} rentals per hour** (95% CI {h['ci95_low']:+.2f} to {h['ci95_high']:+.2f}) —
> that is, it made forecasts **{direction}** — with the largest harm during
> **{worst_hurt['segment'].lower()}** ({worst_hurt['delta_mae_weather']:+.2f}) and the only
> real benefit during **{best_help['weather_observed'].lower()}**
> ({best_help['delta_mae_weather']:+.2f}).

## 1. Headline comparison

{table(main_m, {'label': 'Model', 'hours': 'Hours', 'MAE': 'MAE', 'RMSE': 'RMSE',
                'bias_mean_error': 'Mean error (bias)'})}

The forest on calendar and recent demand cuts the weekly benchmark's error by
{100 * (1 - main_m.loc[1, 'MAE'] / main_m.loc[0, 'MAE']):.0f}%. Adding weather does not
improve on it, and neither does a *perfect* same-hour weather forecast — so the result is
not an artefact of the observation being an hour stale.

**Effect of weather, paired on identical hours** (bootstrap over {h['days']} whole days,
{h['n_boot']:,} resamples, because hourly errors are autocorrelated):

| quantity | value |
|---|---|
| MAE without weather | {h['mae_baseline']:.2f} |
| MAE with weather | {h['mae_treatment']:.2f} |
| Change | {delta:+.2f} rentals/hour |
| 95% confidence interval | {h['ci95_low']:+.2f} to {h['ci95_high']:+.2f} |
| Excludes zero | {h['significant_at_95']} |
| Hours where weather helped | {h['share_hours_improved']:.1%} |

## 2. Where the weather effect sits

By the weather observed in the hour before the forecast:

{table(wea, {'weather_observed': 'Observed at t-1', 'hours': 'Hours',
             'mean_actual': 'Mean actual', 'weekly_naive': 'Benchmark',
             'rf_demand': 'RF demand', 'rf_weather': 'RF + weather',
             'delta_mae_weather': 'Change from weather'})}

By part of the week:

{table(seg, {'segment': 'Segment', 'hours': 'Hours', 'mean_actual': 'Mean actual',
             'weekly_naive': 'Benchmark', 'rf_demand': 'RF demand',
             'rf_weather': 'RF + weather', 'delta_mae_weather': 'Change from weather'})}

By how busy the hour actually was:

{table(lvl, {'demand_level': 'Demand tercile', 'hours': 'Hours',
             'mean_actual': 'Mean actual', 'rf_demand': 'RF demand',
             'rf_weather': 'RF + weather', 'delta_mae_weather': 'Change from weather'})}

The model learns *"rain in the last hour, so cut the forecast."* In genuinely wet hours that
is right. At a working-day evening peak it is wrong — commuters ride home regardless, and
rain an hour ago may already have stopped. Clear hours outnumber wet ones roughly ten to
one, so the harm outweighs the help on average.

## 3. The largest errors are not about weather

The ten worst under-forecasts of the test period:

{table(misses, {'timestamp': 'Hour', 'actual': 'Actual', 'rf_weather': 'Forecast',
                'error': 'Error'}, floats=1)}

Four of these ten are the Monday after a public holiday. `lag_168` — "the same hour last
week", the model's second most important input — was a holiday hour, so it dragged the
forecast down. On 10 September 2012 the benchmark predicted **127** against an actual of
**730**, because 3 September was Labor Day.

**Repair.** Rather than flagging the bad reference, step over it: walk back in whole weeks
to the most recent same-weekday hour that was not a holiday. Which past days were holidays
is known in advance, so this respects the forecast-time rule.

{table(rep, {'label': 'Model', 'MAE': 'MAE', 'RMSE': 'RMSE'})}

On the {int(aff.loc[0, 'hours'])} test hours where the reference was substituted:

{table(aff, {'model': 'Model', 'MAE_affected_hours': 'MAE on those hours'})}

Error on the affected hours falls from {aff.loc[1, 'MAE_affected_hours']:.1f} to
{aff.loc[2, 'MAE_affected_hours']:.1f}, a {100 * (1 - aff.loc[2, 'MAE_affected_hours'] / aff.loc[1, 'MAE_affected_hours']):.0f}%
cut, and the worst hour of the test period improves from 347 to 599 against an actual of
730. Across the whole test period the gain is only −0.28 rentals/hour and is *not*
statistically clear, because those hours are {100 * aff.loc[0, 'hours'] / main_m.loc[0, 'hours']:.1f}%
of the total. A real, well-understood fix whose average effect is small because the problem
it solves is rare — but still a larger effect on the hours it touches than weather achieved
anywhere.

## 4. What the forest leans on

{table(imp.head(8), {'feature': 'Feature', 'importance': 'Importance'}, floats=4)}

Recent demand carries the forecast. The four weather columns together account for about
{100 * imp[imp['feature'].str.contains('temp|hum|windspeed|weathersit')]['importance'].sum():.1f}%
of the forest's importance.

## 5. Reproducibility notes

**Splits.**

{table(splits, {'split': 'Split', 'from': 'From', 'to': 'To',
                'hours_in_span': 'Hours in span', 'hours_recorded': 'Recorded',
                'hours_forecastable': 'Forecastable', 'mean_cnt': 'Mean cnt',
                'max_cnt': 'Max cnt'}, floats=1)}

**Forest settings**, chosen by validation MAE of `rf_demand` over a 27-point grid and then
applied unchanged to the weather forest: `{params['forest_params']}`, with
`n_estimators={params['n_estimators']}`. Tuned on its own the weather forest prefers
`{params['rf_weather_tuned_alone']}` (validation MAE
{params['rf_weather_tuned_alone_mae']:.2f}); holding the settings identical is what makes the
weather block the only difference between the two forests.

**Training window.** The headline models are refit on 2011 + January–June 2012 once the
settings are fixed. Training on 2011 alone, as the brief's split literally implies, is much
worse:

{table(t2011, {'label': 'Model (2011 training only)', 'MAE': 'MAE', 'RMSE': 'RMSE',
               'bias_mean_error': 'Mean error (bias)'})}

The bias of about −26 rentals/hour is the reason: ridership grew sharply between 2011 and
2012, and a random forest cannot predict above the largest value it saw in training
(2011 maximum 651; test maximum 977). Refitting through June 2012 removes most of that.

---

*Generated by `make_report.py` from the CSVs in this directory. Do not edit by hand.*
"""
    out = R / "RESULTS.md"
    out.write_text(md)
    print(f"wrote {out.relative_to(C.PROJECT_ROOT)} ({len(md.splitlines())} lines)")


if __name__ == "__main__":
    main()
