"""Project-wide configuration: paths, splits, and feature definitions.

Every choice that defines the experiment lives here so that the notebook,
the pipeline script and the tests cannot drift apart.
"""

from __future__ import annotations

from pathlib import Path

# --------------------------------------------------------------------------
# Paths
# --------------------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_RAW = PROJECT_ROOT / "data" / "raw" / "hour.csv"
RESULTS_DIR = PROJECT_ROOT / "results"
FIGURES_DIR = RESULTS_DIR / "figures"
REPLAY_DIR = RESULTS_DIR / "replay"

# --------------------------------------------------------------------------
# The forecasting task
# --------------------------------------------------------------------------
# It is 08:00 on a Tuesday. We forecast the rental count for the hour
# 08:00-09:00 (the "target hour", t). The count for 07:00-08:00 (hour t-1)
# has just become available, and so has that hour's weather observation.
#
# FORECAST_ORIGIN_OFFSET_HOURS = 1 encodes exactly that: every observed
# quantity must be taken from hour t-1 or earlier. Calendar facts about
# hour t are known in advance and are therefore allowed.
FORECAST_ORIGIN_OFFSET_HOURS = 1

TARGET = "cnt"

# Columns that must never be used as inputs: casual + registered == cnt.
LEAKY_COLUMNS = ("casual", "registered", "cnt", "instant")

# --------------------------------------------------------------------------
# Date-based splits (held fixed for the whole project)
# --------------------------------------------------------------------------
TRAIN_START = "2011-01-01"
TRAIN_END = "2011-12-31"      # calendar year 2011
VALID_START = "2012-01-01"
VALID_END = "2012-06-30"      # choose model settings here
TEST_START = "2012-07-01"
TEST_END = "2012-12-31"       # untouched until settings are final

# --------------------------------------------------------------------------
# Feature groups
# --------------------------------------------------------------------------
# Calendar facts about the target hour. Known arbitrarily far ahead.
CALENDAR_FEATURES = [
    "hr",
    "weekday",
    "workingday",
    "holiday",
    "mnth",
    "season",
    "yr",
]

# Past demand. Each is the count of a *completed* hour at forecast time.
# lag_1   : the hour just finished              (07:00-08:00)
# lag_2   : the hour before that                (06:00-07:00)
# lag_24  : the same hour yesterday             (Mon 08:00-09:00)
# lag_168 : the same hour last week             (last Tue 08:00-09:00)
# roll_mean_3 : mean of the last three completed hours
DEMAND_FEATURES = [
    "lag_1",
    "lag_2",
    "lag_24",
    "lag_168",
    "roll_mean_3",
]

# The latest completed hour's weather observation (hour t-1).
# These are the four variables named in the research question.
WEATHER_FEATURES = [
    "temp_lag_1",
    "hum_lag_1",
    "windspeed_lag_1",
    "weathersit_lag_1",
]

# Supplementary only: the target hour's own weather. NOT available at
# forecast time; used to measure the ceiling a perfect weather forecast
# would give. Never part of the headline comparison.
WEATHER_FEATURES_CONTEMPORANEOUS = [
    "temp",
    "hum",
    "windspeed",
    "weathersit",
]

# Calendar facts about the hour one week before the target. A holiday last
# Monday is known today, so this is legitimately available at forecast time.
# Used only by the diagnostic model in stage 11.
# A weekly reference that steps over public holidays, plus a flag saying
# when it did. Both are calendar-driven and known at forecast time.
CLEAN_LAG_FEATURES = [
    "lag_1",
    "lag_2",
    "lag_24",
    "lag_168_adj",
    "roll_mean_3",
    "lag_168_substituted",
]

LAGGED_CALENDAR_FEATURES = [
    "holiday_168",
    "workingday_168",
]

MODEL_FEATURES = {
    # Benchmark needs no design matrix; it reads lag_168 directly.
    "weekly_naive": ["lag_168"],
    "rf_demand": CALENDAR_FEATURES + DEMAND_FEATURES,
    "rf_weather": CALENDAR_FEATURES + DEMAND_FEATURES + WEATHER_FEATURES,
    "rf_weather_perfect": (
        CALENDAR_FEATURES + DEMAND_FEATURES + WEATHER_FEATURES_CONTEMPORANEOUS
    ),
    # Diagnostic: does telling the forest that last week's same hour was a
    # public holiday repair the largest errors?
    "rf_demand_lagcal": (
        CALENDAR_FEATURES + DEMAND_FEATURES + LAGGED_CALENDAR_FEATURES
    ),
    "rf_demand_cleanlag": CALENDAR_FEATURES + CLEAN_LAG_FEATURES,
    "rf_weather_cleanlag": (
        CALENDAR_FEATURES + CLEAN_LAG_FEATURES + WEATHER_FEATURES
    ),
    "rf_weather_lagcal": (
        CALENDAR_FEATURES + DEMAND_FEATURES + WEATHER_FEATURES
        + LAGGED_CALENDAR_FEATURES
    ),
}

MODEL_LABELS = {
    "weekly_naive": "Same hour last week (benchmark)",
    "rf_demand": "Random forest: calendar + past demand",
    "rf_weather": "Random forest: calendar + past demand + weather",
    "rf_weather_perfect": "RF + perfect weather forecast (ceiling, supplementary)",
    "rf_demand_lagcal": "RF: calendar + past demand + last week's holiday flag",
    "rf_demand_cleanlag": "RF: past demand with a holiday-aware weekly reference",
    "rf_weather_cleanlag": "RF: holiday-aware weekly reference + weather",
    "rf_weather_lagcal": "RF: calendar + past demand + weather + last week's holiday flag",
}

# --------------------------------------------------------------------------
# De-normalisation constants from the UCI Readme, for human-readable output
# --------------------------------------------------------------------------
TEMP_MAX_C = 41.0
ATEMP_MAX_C = 50.0
HUM_MAX_PCT = 100.0
WINDSPEED_MAX = 67.0

WEATHERSIT_LABELS = {
    1: "Clear / few clouds",
    2: "Mist / cloudy",
    3: "Light rain or snow",
    4: "Heavy rain / ice / storm",
}

# Weekday commuting peaks on working days (target-hour local time).
MORNING_PEAK_HOURS = (7, 8, 9)
EVENING_PEAK_HOURS = (17, 18, 19)

RANDOM_SEED = 42
