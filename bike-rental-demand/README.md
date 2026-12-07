# Bike rental demand: does weather improve the next-hour forecast?

**Research question.** It is the top of the hour. The rental count for the hour that just
finished has arrived, along with that hour's weather observation. Does adding that weather
improve the forecast for the *next* hour, beyond what the calendar and recent demand
already tell us — and if so, *when*?

**Answer, on six months of held-out data:**

> Adding the latest available weather changed next-hour forecast error by **+0.64 rentals
> per hour** (95% CI +0.18 to +1.10) — it made forecasts slightly **worse** — with the
> largest harm during **working-day evening peaks** (+4.87 rentals/hour) and the only real
> benefit during **hours of light rain or snow** (−4.62 rentals/hour).

[**Full results and tables → `results/RESULTS.md`**](results/RESULTS.md) ·
[**Notebook → `notebooks/bike_rental_demand.ipynb`**](notebooks/bike_rental_demand.ipynb) ·
[**Interactive replay → `demo/replay.html`**](demo/replay.html)

![Forecasts against actual rentals for the week of 10 September 2012](results/figures/fig2_test_week.png)

---

## The prediction, stated precisely

Imagine it is 08:00 on a Tuesday. The model must predict how many rentals start across the
system between 08:00 and 09:00. The count for 07:00–08:00 has just become available.

To forecast hour *t*, a model may use:

* **calendar facts about hour *t*** — hour, weekday, month, holiday, working day, season,
  year. Known arbitrarily far ahead.
* **any observation from hour *t−1* or earlier** — past rental counts, and the weather
  recorded in the last completed hour.

Nothing from hour *t* itself. `casual` and `registered` are excluded outright: they sum
exactly to `cnt`, so either one hands over the answer.

Writing the rule down this way is what makes the rest of the project checkable — and the
code enforces it rather than assuming it (see *Guarding against leakage* below).

## Data

[UCI Bike Sharing Dataset](https://archive.ics.uci.edu/dataset/275/bike+sharing+dataset)
(`hour.csv`): 17,379 hourly records from the Capital Bikeshare system, Washington D.C.,
2011–2012. The target is `cnt`, total rentals in the hour. A copy ships in
[`data/raw/`](data/raw/); the notebook re-downloads it if absent.

The data supports a **system-wide** forecast. Predicting which station will run out of
bikes would need station-level records and inventory data, which this dataset does not
contain.

> Fanaee-T, H. and Gama, J. (2013). *Event labeling combining ensemble detectors and
> background knowledge.* Progress in Artificial Intelligence.
> [doi:10.1007/s13748-013-0040-3](https://doi.org/10.1007/s13748-013-0040-3)

## Method

| Step | What happens |
|---|---|
| **Timeline** | 2011–2012 spans 17,544 hours but only 17,379 were recorded. The 165 missing hours are laid on a complete hourly grid and left as `NaN` — unknown, never imputed. Every lag is then taken **by timestamp**, so a gap cannot silently shift a comparison onto the wrong hour. |
| **Splits** | 2011 trains · January–June 2012 chooses settings · **July–December 2012 is the final test** and is untouched until the settings are fixed. |
| **Shared hours** | Models are scored only on hours where *every* model's inputs exist (4,298 of 4,376 recorded test hours, 98.2%), so all three are compared on identical rows. |
| **Three forecasts** | ① same hour last week (benchmark) ② random forest on calendar + past demand ③ the same forest, **same settings**, with weather added — so the weather block is the only difference. |
| **Scoring** | MAE, which reads directly as "misses by *N* rentals in an average hour". The weather effect is a **paired** difference with a 95% interval from a bootstrap over whole **days**, because hourly errors are autocorrelated. |

### Guarding against leakage

Leakage does not raise an exception; it quietly improves the score. So the project does not
trust its own feature code. `audit_no_leakage` re-derives every feature value by looking it
up in the **original file** by timestamp and asserting equality — 5,000 comparisons across
500 sampled hours — and asserts that no headline model reads the target hour's own weather.
It runs inside the pipeline and again in the test suite.

## What the results show

**1. Recent demand plus the calendar is a strong baseline.** MAE 33.80 against the weekly
benchmark's 62.56 — a 46% reduction.

**2. Weather does not add to it, and a perfect weather forecast would not either.** Giving
the model the target hour's *own* weather (which no real forecaster could have) still gives
+0.67. So the result is not caused by the observation being an hour stale: once the model
knows last hour's demand, last week's demand and the hour of the day, weather has very
little left to explain, and four weak columns dilute the forest's splits.

**3. The average hides two opposite effects.**

![Where adding weather helped and where it hurt](results/figures/fig4_weather_delta.png)

The model learns *"rain in the last hour, so cut the forecast."* In genuinely wet hours that
is right (−4.62). At a hot evening commute peak it is wrong (+4.87): people ride home
anyway, and the rain may already have stopped. Clear hours outnumber wet ones roughly ten to
one, so the harm outweighs the help.

**4. The largest errors are not about weather at all.** The worst hour of the test period is
Monday 10 September 2012, 08:00 — actual 730, forecast 340. Labor Day fell on 3 September,
so "the same hour last week" was a public-holiday morning, and it dragged the forecast down.
Four of the ten worst under-forecasts are the Monday after a holiday.

![The day of the worst miss, before and after repairing the weekly reference](results/figures/fig6_repair.png)

Flagging the holiday does not help — roughly eleven holidays a year is too few to learn
from. **Stepping over it does**: walk back in whole weeks to the most recent same-weekday
hour that was not a holiday. On the 116 affected hours MAE falls from 62.7 to 35.4, a 44%
cut. Across the whole test period the gain is only −0.28 rentals/hour and is *not*
statistically clear, because those hours are 2.7% of the total — a real, well-targeted fix
whose average effect is small because the problem it solves is rare.

## The demo

[`demo/replay.html`](demo/replay.html) is a historical replay of the test period, in a
single self-contained file — open it by double-clicking, no server needed.

Pick any of the 28 test weeks, hover an hour to compare all forecasts, and **click an hour
to see exactly what the model knew when it issued that forecast**: the previous hour's
demand, the same hour yesterday and last week, and the latest weather observation. The
largest under-forecast of each week is ringed, and *Jump to* goes straight to the worst
miss of the test period, or to the hours where weather helped and hurt most. There is a
table view and a dark mode.

## Running it

Requires Python 3.11+.

```bash
pip install -r requirements.txt

python run_pipeline.py     # timeline, audit, tuning, forecasts, every table   (~3 min)
python make_figures.py     # six figures + the replay dataset and demo page
python make_report.py      # regenerates results/RESULTS.md from the CSVs
pytest tests/ -q           # 21 tests
```

`run_pipeline.py` prints a readable report of all twelve stages and writes every table into
[`results/`](results/).

### In Google Colab

Open `notebooks/bike_rental_demand.ipynb` in
[Colab](https://colab.research.google.com/github/Adharsha07/Adharsha07/blob/main/bike-rental-demand/notebooks/bike_rental_demand.ipynb)
and run all cells. The first cell clones this repository and the second fetches `hour.csv`
if it is not already present; everything else runs top to bottom in a couple of minutes.

## Layout

```
bike-rental-demand/
├── README.md
├── requirements.txt
├── run_pipeline.py              end-to-end study, writes results/
├── make_figures.py              figures + replay dataset + demo page
├── make_report.py               results/RESULTS.md from the CSVs
├── data/raw/hour.csv            the dataset, as published by UCI
├── src/bike_demand/
│   ├── config.py                paths, splits, feature groups — one source of truth
│   ├── data.py                  loading and the gap-aware hourly timeline
│   ├── features.py              forecast-time features + the leakage audit
│   ├── models.py                the three forecasts and validation tuning
│   ├── evaluate.py              MAE, breakdowns, day-block bootstrap
│   └── plots.py                 the six figures
├── notebooks/
│   └── bike_rental_demand.ipynb the study as a narrative, Colab-ready
├── demo/replay.html             self-contained interactive replay
├── results/
│   ├── RESULTS.md               full tables
│   ├── figures/                 fig1–fig6
│   └── *.csv, *.json            every number behind the write-up
└── tests/test_pipeline.py       21 tests
```

## Honest limitations

* **`weathersit` is a four-level category, not rainfall in millimetres.** "Light rain" covers
  a drizzle and a downpour alike. Real precipitation depth would likely help more.
* **This uses a weather *observation*, not a weather *forecast*.** An operator at 08:00 would
  have a short-range forecast for 08:00–09:00, which is strictly more informative than the
  07:00 observation — though the perfect-weather ceiling above suggests the gain would be small.
* **Random forests cannot extrapolate.** No prediction can exceed the largest count seen in
  training, which caps peak forecasts. This is visible in the 2011-only training variant in
  `results/RESULTS.md`.
* **System-wide only.** The question an operator really asks — which docks will run empty —
  needs station-level data.
* **One year of training, one city, one era.** 2011–2012 Washington D.C. predates dockless
  bikes and e-bikes; the demand shape has moved on.

## Licence and attribution

Code in this directory is released under the MIT licence. The dataset is redistributed
under the terms of the UCI Machine Learning Repository and must be cited as above; the
original `Readme.txt` is kept at [`data/raw/UCI_Readme.txt`](data/raw/UCI_Readme.txt).
