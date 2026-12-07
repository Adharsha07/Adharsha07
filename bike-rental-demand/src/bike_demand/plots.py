"""Figures for the report.

Colours come from a palette validated with the data-viz validator
(adjacent and all-pairs CVD separation, chroma floor, lightness band).
Orange and aqua sit below 3:1 contrast on white, so every chart that uses
them carries a legend *and* direct labels rather than relying on hue alone.

Conventions held across every figure: thin marks, a solid hairline y-grid
one shade off the surface, no top or right spine, one y-axis only, and
labels placed selectively rather than on every point.
"""

from __future__ import annotations

import matplotlib
matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from . import config as C

# --- palette (light mode, validated) --------------------------------------
INK = "#191919"
INK_SOFT = "#666666"
GRID = "#e8e8e8"
SURFACE = "#ffffff"

SERIES = {
    "actual": INK,
    "rf_weather": "#257de0",          # slot 1 blue
    "rf_demand": "#f47230",           # slot 2 orange
    "weekly_naive": "#00b894",        # slot 3 aqua
    "rf_demand_cleanlag": "#6a4ce2",  # slot 7 violet
}
# Diverging pair for "better / worse": warm vs cool, neutral gray midpoint.
BETTER = "#257de0"
WORSE = "#ec4647"

SHORT = {
    "actual": "Actual",
    "weekly_naive": "Same hour last week",
    "rf_demand": "RF: calendar + demand",
    "rf_weather": "RF: + weather",
    "rf_demand_cleanlag": "RF: holiday-aware weekly lag",
}


def _style(ax, *, ygrid=True, xgrid=False):
    ax.set_facecolor(SURFACE)
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        ax.spines[side].set_color(GRID)
        ax.spines[side].set_linewidth(0.8)
    ax.tick_params(colors=INK_SOFT, labelsize=9, length=0)
    if ygrid:
        ax.set_axisbelow(True)
        ax.yaxis.grid(True, color=GRID, linewidth=0.8, linestyle="-")
    if xgrid:
        ax.set_axisbelow(True)
        ax.xaxis.grid(True, color=GRID, linewidth=0.8, linestyle="-")
    return ax


def _title(ax, title, subtitle=None):
    """Title above an optional subtitle, with room for both.

    The pad is in points and must exceed the subtitle's own line height,
    or the two strings are drawn on top of each other.
    """
    ax.set_title(title, loc="left", fontsize=13, color=INK,
                 pad=30 if subtitle else 10)
    if subtitle:
        ax.text(0.0, 1.016, subtitle, transform=ax.transAxes, fontsize=9.5,
                color=INK_SOFT, va="bottom")


def _save(fig, name):
    path = C.FIGURES_DIR / name
    fig.savefig(path, dpi=160, bbox_inches="tight", facecolor=SURFACE)
    plt.close(fig)
    return path


# --------------------------------------------------------------------------
def fig_demand_profile(train: pd.DataFrame):
    """Mean rentals by hour, working days vs non-working days (training only)."""
    g = train.groupby([train["workingday"], train.index.hour])[C.TARGET].mean()
    fig, ax = plt.subplots(figsize=(10, 4.4))
    _style(ax)
    for wd, colour, label in [
        (1.0, SERIES["rf_weather"], "Working day"),
        (0.0, SERIES["rf_demand"], "Weekend or holiday"),
    ]:
        s = g.loc[wd]
        ax.plot(s.index, s.values, color=colour, linewidth=2, label=label,
                marker="o", markersize=4, markerfacecolor=colour,
                markeredgecolor=SURFACE, markeredgewidth=1.2)
        peak = s.idxmax()
        ax.annotate(f"{label}\npeak {s.max():.0f} at {peak:02d}:00",
                    xy=(peak, s.max()), xytext=(6, 8), textcoords="offset points",
                    fontsize=9, color=INK, ha="left")
    _title(ax, "Working days have two commuting peaks; weekends have one midday hump",
           "Mean rentals per hour, 2011 training split only")
    ax.set_xlabel("Hour of day", fontsize=10, color=INK_SOFT)
    ax.set_ylabel("Mean rentals", fontsize=10, color=INK_SOFT)
    ax.set_xticks(range(0, 24, 2))
    ax.set_xlim(-0.5, 23.5)
    ax.legend(frameon=False, fontsize=9.5, loc="upper left",
              labelcolor=INK, handlelength=1.6)
    return _save(fig, "fig1_demand_profile.png")


def fig_test_week(preds: pd.DataFrame, week_start: str, models: list[str],
                  annotate_worst: bool = True):
    """Actual against each forecast for one week, with the worst miss marked."""
    start = pd.Timestamp(week_start)
    end = start + pd.Timedelta(days=7)
    w = preds.loc[(preds.index >= start) & (preds.index < end)]

    fig, ax = plt.subplots(figsize=(12.5, 5))
    _style(ax)
    ax.plot(w.index, w["actual"], color=SERIES["actual"], linewidth=2.4,
            label=SHORT["actual"], zorder=5)
    for name in models:
        ax.plot(w.index, w[name], color=SERIES[name], linewidth=1.6,
                label=SHORT[name], alpha=0.95, zorder=4)

    if annotate_worst:
        err = w["rf_weather"] - w["actual"]
        ts = err.idxmin()
        ax.scatter([ts], [w.at[ts, "actual"]], s=90, facecolor="none",
                   edgecolor=WORSE, linewidth=2, zorder=6)
        ax.annotate(
            f"Largest under-forecast\n{ts:%a %d %b %H:%M}\n"
            f"actual {w.at[ts, 'actual']:.0f}, forecast "
            f"{w.at[ts, 'rf_weather']:.0f} ({err.min():+.0f})",
            xy=(ts, w.at[ts, "actual"]), xytext=(22, 72),
            textcoords="offset points", fontsize=9, color=INK,
            arrowprops=dict(arrowstyle="-", color=WORSE, linewidth=1),
        )
        ax.set_ylim(0, max(w["actual"].max(), 1) * 1.14)

    _title(ax, f"Week of {start:%d %B %Y}: actual rentals and each forecast",
           "Every forecast is made one hour ahead, using only information "
           "available at the time")
    ax.set_ylabel("Rentals in the hour", fontsize=10, color=INK_SOFT)
    ax.set_xlabel("")
    # Below the axes: a week of hourly data leaves no clear space inside.
    ax.legend(frameon=False, fontsize=9.5, loc="upper left", ncol=4,
              labelcolor=INK, handlelength=1.6,
              bbox_to_anchor=(0, -0.12), borderaxespad=0)
    ax.set_xlim(start, end)
    ticks = pd.date_range(start, end, freq="D")
    ax.set_xticks(ticks)
    ax.set_xticklabels([f"{t:%a %d}" for t in ticks])
    return _save(fig, "fig2_test_week.png")


def fig_mae_by_segment(seg_table: pd.DataFrame, models: list[str]):
    """Grouped bars: MAE per model within each part of the week."""
    order = [
        "Working day, morning peak (07-09)",
        "Working day, evening peak (17-19)",
        "Working day, off-peak",
        "Non-working day",
    ]
    t = seg_table.set_index("segment").loc[order]
    x = np.arange(len(order))
    width = 0.26

    fig, ax = plt.subplots(figsize=(11, 4.8))
    _style(ax)
    for i, name in enumerate(models):
        off = (i - (len(models) - 1) / 2) * width
        bars = ax.bar(x + off, t[name], width * 0.92, color=SERIES[name],
                      label=SHORT[name], linewidth=0, zorder=3)
        for b, v in zip(bars, t[name]):
            ax.text(b.get_x() + b.get_width() / 2, v + 1.4, f"{v:.0f}",
                    ha="center", va="bottom", fontsize=8.5, color=INK)

    _title(ax, "The forests beat the benchmark everywhere, and weather never "
               "rescues the peaks",
           "Mean absolute error in rentals per hour, July-December 2012")
    ax.set_ylabel("MAE (rentals/hour)", fontsize=10, color=INK_SOFT)
    ax.set_xticks(x)
    ax.set_xticklabels([o.replace(", ", ",\n") for o in order], fontsize=9)
    ax.legend(frameon=False, fontsize=9.5, loc="upper right",
              labelcolor=INK, handlelength=1.6)
    ax.set_ylim(0, t[models].to_numpy().max() * 1.18)
    return _save(fig, "fig3_mae_by_segment.png")


def fig_weather_delta(by_weather: pd.DataFrame, by_segment: pd.DataFrame):
    """Diverging bars: where adding weather helped and where it hurt."""
    rows = []
    for _, r in by_weather.iterrows():
        rows.append((f"Weather observed: {r['weather_observed']}",
                     r["delta_mae_weather"], int(r["hours"])))
    for _, r in by_segment.iterrows():
        rows.append((r["segment"], r["delta_mae_weather"], int(r["hours"])))
    rows.sort(key=lambda t: t[1])
    labels = [f"{n}  (n={h:,})" for n, _, h in rows]
    vals = [v for _, v, _ in rows]

    fig, ax = plt.subplots(figsize=(10.5, 5))
    _style(ax, ygrid=False, xgrid=True)
    colours = [BETTER if v < 0 else WORSE for v in vals]
    y = np.arange(len(vals))
    ax.barh(y, vals, 0.62, color=colours, linewidth=0, zorder=3)
    ax.axvline(0, color=INK_SOFT, linewidth=1, zorder=4)

    for yi, v in zip(y, vals):
        pad = 0.12 if v >= 0 else -0.12
        ax.text(v + pad, yi, f"{v:+.2f}", va="center",
                ha="left" if v >= 0 else "right", fontsize=9, color=INK)

    ax.set_yticks(y)
    ax.set_yticklabels(labels, fontsize=9.5)
    _title(ax, "Weather helps only when the weather is bad",
           "Change in MAE from adding the latest weather observation. "
           "Left of zero (blue) = weather helped.")
    ax.set_xlabel("Change in MAE (rentals/hour)", fontsize=10, color=INK_SOFT)
    lim = max(abs(min(vals)), abs(max(vals))) * 1.45
    ax.set_xlim(-lim, lim)
    ax.set_ylim(-1.5, len(vals) - 0.4)
    ax.text(-lim * 0.96, -1.05, "\u2190 weather helped", fontsize=9,
            color=BETTER, ha="left", va="center")
    ax.text(lim * 0.96, -1.05, "weather hurt \u2192", fontsize=9,
            color=WORSE, ha="right", va="center")
    return _save(fig, "fig4_weather_delta.png")


def fig_mae_by_hour(by_hour: pd.DataFrame, models: list[str]):
    """MAE against hour of day, so the commuting peaks stand out."""
    fig, ax = plt.subplots(figsize=(11, 4.6))
    _style(ax)
    for name in models:
        ax.plot(by_hour["hour"], by_hour[name], color=SERIES[name],
                linewidth=2, label=SHORT[name], marker="o", markersize=3.5,
                markeredgecolor=SURFACE, markeredgewidth=1)
    top = max(by_hour[m].max() for m in models) * 1.16
    ax.set_ylim(0, top)
    for lo, hi, text in [(7, 9, "morning peak"), (17, 19, "evening peak")]:
        ax.axvspan(lo - 0.5, hi + 0.5, color=GRID, alpha=0.75, zorder=0)
        ax.text((lo + hi) / 2, top * 0.985, text, ha="center",
                va="top", fontsize=9, color=INK_SOFT)
    _title(ax, "Error concentrates in the commuting hours",
           "MAE by hour of day, July-December 2012")
    ax.set_xlabel("Hour of day", fontsize=10, color=INK_SOFT)
    ax.set_ylabel("MAE (rentals/hour)", fontsize=10, color=INK_SOFT)
    ax.set_xticks(range(0, 24, 2))
    ax.set_xlim(-0.5, 23.5)
    ax.legend(frameon=False, fontsize=9.5, loc="upper left",
              labelcolor=INK, handlelength=1.6)
    return _save(fig, "fig5_mae_by_hour.png")


def fig_repair(preds: pd.DataFrame, day: str = "2012-09-10"):
    """The day of the worst miss, before and after repairing the weekly lag."""
    d = preds.loc[day]
    fig, ax = plt.subplots(figsize=(10.5, 4.6))
    _style(ax)
    hours = d.index.hour
    ax.plot(hours, d["actual"], color=SERIES["actual"], linewidth=2.4,
            label=SHORT["actual"], zorder=5)
    for name in ["weekly_naive", "rf_demand", "rf_demand_cleanlag"]:
        ax.plot(hours, d[name], color=SERIES[name], linewidth=1.8,
                label=SHORT[name], zorder=4)
    ts = pd.Timestamp(f"{day} 08:00")
    ax.annotate(
        f"08:00  actual {d.at[ts, 'actual']:.0f}\n"
        f"last week (Labor Day) {d.at[ts, 'weekly_naive']:.0f}\n"
        f"repaired forecast {d.at[ts, 'rf_demand_cleanlag']:.0f}",
        xy=(8, d.at[ts, "actual"]), xytext=(18, -34),
        textcoords="offset points", fontsize=9, color=INK,
        arrowprops=dict(arrowstyle="-", color=INK_SOFT, linewidth=1))
    _title(ax, "Monday 10 September 2012: the weekly reference was a public holiday",
           "Labor Day fell on 3 September, so 'same hour last week' was an "
           "unrepresentative hour")
    ax.set_xlabel("Hour of day", fontsize=10, color=INK_SOFT)
    ax.set_ylabel("Rentals in the hour", fontsize=10, color=INK_SOFT)
    ax.set_xticks(range(0, 24, 2))
    ax.set_xlim(-0.5, 23.5)
    ax.legend(frameon=False, fontsize=9.5, loc="upper left",
              labelcolor=INK, handlelength=1.6)
    return _save(fig, "fig6_repair.png")
