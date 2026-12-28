"""Reusable analytics functions for city comparisons, trends, seasonality, and hotspots."""

from __future__ import annotations

from collections import Counter, defaultdict
from statistics import mean
from typing import Any, Dict, List, Optional, Tuple

from analytics.aqi_calculator import compute_composite_aqi, get_aqi_category
from config.settings import MONTH_TO_SEASON


def summarize_cities(pollutant_rows: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Aggregate city-level average pollutant sub-indices and calculated CPCB AQI."""
    by_city_pol: Dict[str, Dict[str, List[float]]] = defaultdict(lambda: defaultdict(list))
    city_meta: Dict[str, Dict[str, Any]] = {}

    for row in pollutant_rows:
        avg_val = row.get("avg_value")
        if avg_val is None:
            continue
        city = row["city"]
        by_city_pol[city][row["pollutant_id"]].append(float(avg_val))
        if city not in city_meta:
            city_meta[city] = {
                "state": row["state"],
                "stations": set(),
                "dates": set(),
                "value_scale": row.get("value_scale", "cpcb_api_subindex"),
                "origins": set(),
            }
        city_meta[city]["stations"].add(row["station"])
        city_meta[city]["dates"].add(row["reading_date"])
        city_meta[city]["origins"].add(row.get("data_origin", "api_live"))

    summaries: List[Dict[str, Any]] = []
    for city, pol_lists in by_city_pol.items():
        pol_means = {pol: round(mean(vals), 1) for pol, vals in pol_lists.items()}
        scored = compute_composite_aqi(
            pol_means,
            value_scale=city_meta[city]["value_scale"],
            enforce_minimum_rule=True,
        )
        summaries.append(
            {
                "city": city,
                "state": city_meta[city]["state"],
                "station_count": len(city_meta[city]["stations"]),
                "observation_days": len(city_meta[city]["dates"]),
                "aqi_calculated": scored["aqi_calculated"],
                "aqi_category": scored["aqi_category"],
                "dominant_pollutant": scored["dominant_pollutant"],
                "pollutant_count": scored["pollutant_count"],
                "is_valid_aqi": scored["is_valid_aqi"],
                "pollutant_means": pol_means,
                "data_origins": sorted(city_meta[city]["origins"]),
            }
        )

    summaries.sort(
        key=lambda item: (item["aqi_calculated"] is not None, item["aqi_calculated"] or -1),
        reverse=True,
    )
    return summaries


def get_highest_and_lowest_cities(
    city_summaries: List[Dict[str, Any]],
) -> Tuple[Optional[Dict[str, Any]], Optional[Dict[str, Any]]]:
    """Return (most_polluted_city, cleanest_city) among cities with valid AQI."""
    valid = [c for c in city_summaries if c.get("aqi_calculated") is not None]
    if not valid:
        return None, None
    ordered = sorted(valid, key=lambda c: c["aqi_calculated"])
    return ordered[-1], ordered[0]


def compute_category_distribution(
    items: List[Dict[str, Any]],
) -> Dict[str, int]:
    """Count records across the official CPCB AQI categories."""
    counts = Counter(item.get("aqi_category") or "Insufficient Data" for item in items)
    ordered_labels = [
        "Good",
        "Satisfactory",
        "Moderate",
        "Poor",
        "Very Poor",
        "Severe",
        "Insufficient Data",
    ]
    return {label: int(counts.get(label, 0)) for label in ordered_labels if counts.get(label, 0) > 0}


def identify_hotspots(
    city_summaries: List[Dict[str, Any]], threshold: int = 201
) -> List[Dict[str, Any]]:
    """Return cities meeting or exceeding the CPCB 'Poor' threshold (default >= 201)."""
    return [
        c
        for c in city_summaries
        if c.get("aqi_calculated") is not None and c["aqi_calculated"] >= threshold
    ]


def compute_percentage_change(
    previous_value: Optional[float], current_value: Optional[float]
) -> Optional[float]:
    """Compute signed percentage change safely (returns None when baseline is missing or 0)."""
    if previous_value is None or current_value is None or previous_value == 0:
        return None
    return round(((current_value - previous_value) / previous_value) * 100.0, 1)


def assess_historical_sufficiency(
    pollutant_rows: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Honestly evaluate whether loaded data supports trend, seasonal, or YoY claims."""
    dates = sorted({str(r["reading_date"])[:10] for r in pollutant_rows if r.get("reading_date")})
    months = sorted({d[:7] for d in dates})
    years = sorted({d[:4] for d in dates})
    seasons = sorted({MONTH_TO_SEASON[int(d[5:7])] for d in dates if len(d) >= 7})

    return {
        "distinct_days": len(dates),
        "distinct_months": len(months),
        "distinct_years": len(years),
        "distinct_seasons": len(seasons),
        "date_min": dates[0] if dates else None,
        "date_max": dates[-1] if dates else None,
        "supports_daily_trend": len(dates) >= 7,
        "supports_monthly_trend": len(months) >= 3,
        "supports_seasonal_analysis": len(seasons) >= 2 and len(days_in := dates) >= 45,
        "supports_yoy_analysis": len(years) >= 2 and len(dates) >= 180,
    }


def compute_seasonal_averages(
    daily_aqi_df,
):
    """Aggregate daily AQI DataFrame by IMD season when sufficient data exists."""
    import pandas as pd

    if daily_aqi_df.empty:
        return pd.DataFrame(columns=["season", "avg_aqi", "days_observed"])

    df = daily_aqi_df.copy()
    df["reading_date"] = pd.to_datetime(df["reading_date"])
    df["season"] = df["reading_date"].dt.month.map(MONTH_TO_SEASON)
    grouped = (
        df.groupby("season", as_index=False)
        .agg(avg_aqi=("aqi_calculated", "mean"), days_observed=("reading_date", "nunique"))
        .sort_values("avg_aqi", ascending=False)
    )
    grouped["avg_aqi"] = grouped["avg_aqi"].round(1)
    grouped["category"] = grouped["avg_aqi"].apply(get_aqi_category)
    return grouped
