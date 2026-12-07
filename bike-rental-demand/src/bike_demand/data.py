"""Load hour.csv and lay it on a complete, gap-aware hourly timeline.

The dataset holds 17,379 rows, but 2011-2012 contains 17,544 hours. The
missing hours are genuinely unknown, not zero: the system did not record
them. If we simply sorted the rows and shifted by one position, a lag
would silently reach across a gap and compare the wrong hours. So we
reindex onto a complete hourly grid and let the gaps stay as NaN. Every
lag is then taken by timestamp.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import pandas as pd

from . import config as C


@dataclass
class TimelineReport:
    """What the raw file looked like before any modelling."""

    n_rows_raw: int
    n_duplicate_timestamps: int
    first_timestamp: pd.Timestamp
    last_timestamp: pd.Timestamp
    n_hours_in_span: int
    n_missing_hours: int
    missing_hours_by_month: pd.Series

    def summary(self) -> str:
        pct = 100.0 * self.n_missing_hours / self.n_hours_in_span
        return (
            f"Rows in hour.csv            : {self.n_rows_raw:,}\n"
            f"Duplicate timestamps        : {self.n_duplicate_timestamps}\n"
            f"Span                        : {self.first_timestamp} -> {self.last_timestamp}\n"
            f"Hours in that span          : {self.n_hours_in_span:,}\n"
            f"Hours with no record        : {self.n_missing_hours:,} ({pct:.2f}%)\n"
            "Missing hours are held as NaN and never imputed."
        )


def load_raw(path: Path | None = None) -> pd.DataFrame:
    """Read hour.csv and attach a proper hourly timestamp."""
    path = Path(path) if path is not None else C.DATA_RAW
    df = pd.read_csv(path, parse_dates=["dteday"])

    expected = {
        "instant", "dteday", "season", "yr", "mnth", "hr", "holiday",
        "weekday", "workingday", "weathersit", "temp", "atemp", "hum",
        "windspeed", "casual", "registered", "cnt",
    }
    missing = expected - set(df.columns)
    if missing:
        raise ValueError(f"hour.csv is missing expected columns: {sorted(missing)}")

    df["timestamp"] = df["dteday"] + pd.to_timedelta(df["hr"], unit="h")
    return df.sort_values("timestamp").reset_index(drop=True)


def build_timeline(df_raw: pd.DataFrame) -> tuple[pd.DataFrame, TimelineReport]:
    """Reindex onto a gap-free hourly grid indexed by timestamp.

    Returns the reindexed frame (gaps present as NaN) and a report
    describing what was missing, so the write-up can state it.
    """
    n_dupes = int(df_raw["timestamp"].duplicated().sum())
    if n_dupes:
        # Keep the first record for a duplicated hour, but surface the count.
        df_raw = df_raw.drop_duplicates(subset="timestamp", keep="first")

    first, last = df_raw["timestamp"].iloc[0], df_raw["timestamp"].iloc[-1]
    full_index = pd.date_range(first, last, freq="h", name="timestamp")

    df = df_raw.set_index("timestamp").reindex(full_index)

    missing_mask = df["cnt"].isna()
    report = TimelineReport(
        n_rows_raw=len(df_raw) + n_dupes,
        n_duplicate_timestamps=n_dupes,
        first_timestamp=first,
        last_timestamp=last,
        n_hours_in_span=len(full_index),
        n_missing_hours=int(missing_mask.sum()),
        missing_hours_by_month=(
            missing_mask[missing_mask]
            .groupby(full_index[missing_mask].to_period("M"))
            .size()
        ),
    )

    # Calendar columns are facts about the clock, so they can be rebuilt for
    # a missing hour without using any unavailable observation. Demand and
    # weather are left as NaN.
    idx = df.index
    df["hr"] = idx.hour
    df["weekday"] = (idx.dayofweek + 1) % 7   # UCI: 0 = Sunday
    df["mnth"] = idx.month
    df["yr"] = (idx.year - 2011).astype(int)
    df["dteday"] = idx.normalize()

    # holiday / workingday / season are policy or seasonal labels: carry them
    # from the same calendar day, which is always present in the file.
    day_level = (
        df_raw.assign(day=df_raw["dteday"])
        .groupby("day")[["holiday", "workingday", "season"]]
        .first()
    )
    for col in ("holiday", "workingday", "season"):
        df[col] = df["dteday"].map(day_level[col]).astype("float")

    return df, report


def split_by_date(df: pd.DataFrame) -> dict[str, pd.DataFrame]:
    """Split the timeline into train / validation / test by calendar date."""
    parts = {
        "train": df.loc[C.TRAIN_START : C.TRAIN_END + " 23:00:00"],
        "valid": df.loc[C.VALID_START : C.VALID_END + " 23:00:00"],
        "test": df.loc[C.TEST_START : C.TEST_END + " 23:00:00"],
    }
    # The splits must tile the timeline exactly once.
    total = sum(len(p) for p in parts.values())
    if total != len(df):
        raise AssertionError(
            f"splits cover {total} hours but the timeline has {len(df)}"
        )
    return parts
