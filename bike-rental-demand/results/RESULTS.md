# Results

All figures below are for the **held-out test period, 1 July – 31 December 2012**
(4,298 forecastable hours), which was not consulted while model
settings were chosen. Every model is scored on the same hours. MAE is in rentals per hour.

## The one-sentence answer

> Adding the latest available weather changed next-hour forecast error by
> **+0.64 rentals per hour** (95% CI +0.18 to +1.10) —
> that is, it made forecasts **worse** — with the largest harm during
> **working day, evening peak (17-19)** (+4.87) and the only
> real benefit during **light rain or snow**
> (-4.62).

## 1. Headline comparison

| Model                                                  |   Hours |   MAE |   RMSE |   Mean error (bias) |
|:-------------------------------------------------------|--------:|------:|-------:|--------------------:|
| Same hour last week (benchmark)                        |   4,298 | 62.56 | 106.46 |                6.26 |
| Random forest: calendar + past demand                  |   4,298 | 33.8  |  54.71 |               -1.55 |
| Random forest: calendar + past demand + weather        |   4,298 | 34.44 |  54.95 |               -3.42 |
| RF + perfect weather forecast (ceiling, supplementary) |   4,298 | 34.47 |  55.15 |               -3.63 |

The forest on calendar and recent demand cuts the weekly benchmark's error by
46%. Adding weather does not
improve on it, and neither does a *perfect* same-hour weather forecast — so the result is
not an artefact of the observation being an hour stale.

**Effect of weather, paired on identical hours** (bootstrap over 183 whole days,
5,000 resamples, because hourly errors are autocorrelated):

| quantity | value |
|---|---|
| MAE without weather | 33.80 |
| MAE with weather | 34.44 |
| Change | +0.64 rentals/hour |
| 95% confidence interval | +0.18 to +1.10 |
| Excludes zero | True |
| Hours where weather helped | 47.1% |

## 2. Where the weather effect sits

By the weather observed in the hour before the forecast:

| Observed at t-1    |   Hours |   Mean actual |   Benchmark |   RF demand |   RF + weather |   Change from weather |
|:-------------------|--------:|--------------:|------------:|------------:|---------------:|----------------------:|
| Clear / few clouds |   2,777 |        273.23 |       55.98 |       32.72 |          33.65 |                  0.93 |
| Light rain or snow |     283 |        165.28 |      129.07 |       51.16 |          46.54 |                 -4.62 |
| Mist / cloudy      |   1,238 |        238.54 |       62.12 |       32.27 |          33.46 |                  1.19 |

By part of the week:

| Segment                           |   Hours |   Mean actual |   Benchmark |   RF demand |   RF + weather |   Change from weather |
|:----------------------------------|--------:|--------------:|------------:|------------:|---------------:|----------------------:|
| Non-working day                   |   1,412 |        233.6  |       77.52 |       34.75 |          34.54 |                 -0.21 |
| Working day, evening peak (17-19) |     366 |        623.28 |      112.61 |       69.93 |          74.81 |                  4.87 |
| Working day, morning peak (07-09) |     359 |        463.48 |       94.17 |       59.36 |          60.38 |                  1.02 |
| Working day, off-peak             |   2,161 |        174.22 |       39.07 |       22.82 |          23.23 |                  0.42 |

By how busy the hour actually was:

| Demand tercile   |   Hours |   Mean actual |   RF demand |   RF + weather |   Change from weather |
|:-----------------|--------:|--------------:|------------:|---------------:|----------------------:|
| Busiest third    |   1,433 |        513.64 |       56.32 |          57.65 |                  1.34 |
| Low third        |   1,433 |         39.07 |       12.85 |          13.08 |                  0.23 |
| Middle third     |   1,432 |        215.66 |       32.23 |          32.59 |                  0.36 |

The model learns *"rain in the last hour, so cut the forecast."* In genuinely wet hours that
is right. At a working-day evening peak it is wrong — commuters ride home regardless, and
rain an hour ago may already have stopped. Clear hours outnumber wet ones roughly ten to
one, so the harm outweighs the help on average.

## 3. The largest errors are not about weather

The ten worst under-forecasts of the test period:

| Hour                |   Actual |   Forecast |   Error |
|:--------------------|---------:|-----------:|--------:|
| 2012-09-10 08:00:00 |      730 |      340.2 |  -389.8 |
| 2012-09-10 18:00:00 |      968 |      611.6 |  -356.4 |
| 2012-09-10 17:00:00 |      871 |      557.4 |  -313.6 |
| 2012-10-15 08:00:00 |      737 |      424.2 |  -312.8 |
| 2012-10-09 08:00:00 |      713 |      412.8 |  -300.2 |
| 2012-09-25 17:00:00 |      967 |      676.3 |  -290.7 |
| 2012-10-15 17:00:00 |      766 |      511.7 |  -254.3 |
| 2012-07-25 17:00:00 |      913 |      658.8 |  -254.2 |
| 2012-07-13 17:00:00 |      835 |      581.2 |  -253.8 |
| 2012-10-03 17:00:00 |      917 |      673.9 |  -243.1 |

Four of these ten are the Monday after a public holiday. `lag_168` — "the same hour last
week", the model's second most important input — was a holiday hour, so it dragged the
forecast down. On 10 September 2012 the benchmark predicted **127** against an actual of
**730**, because 3 September was Labor Day.

**Repair.** Rather than flagging the bad reference, step over it: walk back in whole weeks
to the most recent same-weekday hour that was not a holiday. Which past days were holidays
is known in advance, so this respects the forecast-time rule.

| Model                                                 |   MAE |   RMSE |
|:------------------------------------------------------|------:|-------:|
| Same hour last week (benchmark)                       | 62.56 | 106.46 |
| Random forest: calendar + past demand                 | 33.8  |  54.71 |
| RF: past demand with a holiday-aware weekly reference | 33.52 |  53.94 |
| Random forest: calendar + past demand + weather       | 34.44 |  54.95 |
| RF: holiday-aware weekly reference + weather          | 33.72 |  53.34 |

On the 116 test hours where the reference was substituted:

| Model               |   MAE on those hours |
|:--------------------|---------------------:|
| weekly_naive        |               137.58 |
| rf_demand           |                62.73 |
| rf_demand_cleanlag  |                35.41 |
| rf_weather          |                66.35 |
| rf_weather_cleanlag |                34.43 |

Error on the affected hours falls from 62.7 to
35.4, a 44%
cut, and the worst hour of the test period improves from 347 to 599 against an actual of
730. Across the whole test period the gain is only −0.28 rentals/hour and is *not*
statistically clear, because those hours are 2.7%
of the total. A real, well-understood fix whose average effect is small because the problem
it solves is rare — but still a larger effect on the hours it touches than weather achieved
anywhere.

## 4. What the forest leans on

| Feature          |   Importance |
|:-----------------|-------------:|
| lag_1            |       0.4009 |
| lag_168          |       0.3129 |
| lag_24           |       0.1407 |
| hr               |       0.0491 |
| roll_mean_3      |       0.0383 |
| lag_2            |       0.0159 |
| weathersit_lag_1 |       0.0085 |
| temp_lag_1       |       0.0063 |

Recent demand carries the forecast. The four weather columns together account for about
2.5%
of the forest's importance.

## 5. Reproducibility notes

**Splits.**

| Split   | From                | To                  |   Hours in span |   Recorded |   Forecastable |   Mean cnt |   Max cnt |
|:--------|:--------------------|:--------------------|----------------:|-----------:|---------------:|-----------:|----------:|
| train   | 2011-01-01 00:00:00 | 2011-12-31 23:00:00 |           8,760 |      8,645 |          8,171 |      149.7 |       651 |
| valid   | 2012-01-01 00:00:00 | 2012-06-30 23:00:00 |           4,368 |      4,358 |          4,308 |      217.3 |       957 |
| test    | 2012-07-01 00:00:00 | 2012-12-31 23:00:00 |           4,416 |      4,376 |          4,298 |      256.1 |       977 |

**Forest settings**, chosen by validation MAE of `rf_demand` over a 27-point grid and then
applied unchanged to the weather forest: `{'max_depth': 20, 'min_samples_leaf': 2, 'max_features': 0.5}`, with
`n_estimators=400`. Tuned on its own the weather forest prefers
`{'max_depth': 20, 'min_samples_leaf': 1, 'max_features': 0.5}` (validation MAE
43.80); holding the settings identical is what makes the
weather block the only difference between the two forests.

**Training window.** The headline models are refit on 2011 + January–June 2012 once the
settings are fixed. Training on 2011 alone, as the brief's split literally implies, is much
worse:

| Model (2011 training only)                      |   MAE |   RMSE |   Mean error (bias) |
|:------------------------------------------------|------:|-------:|--------------------:|
| Same hour last week (benchmark)                 | 62.56 | 106.46 |                6.26 |
| Random forest: calendar + past demand           | 57.41 |  98.41 |              -26.43 |
| Random forest: calendar + past demand + weather | 57.57 |  98.54 |              -27.1  |

The bias of about −26 rentals/hour is the reason: ridership grew sharply between 2011 and
2012, and a random forest cannot predict above the largest value it saw in training
(2011 maximum 651; test maximum 977). Refitting through June 2012 removes most of that.

---

*Generated by `make_report.py` from the CSVs in this directory. Do not edit by hand.*
