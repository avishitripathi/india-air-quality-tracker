"""Official CPCB National Air Quality Index (AQI) calculation engine.

Clearly separates:
- Raw concentration mode (`value_scale == 'raw_concentration'`): computes linear
  interpolation sub-indices using official CPCB 24-hr / 8-hr breakpoints.
- CPCB API sub-index mode (`value_scale == 'cpcb_api_subindex'`): data.gov.in's
  real-time endpoint (`3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69`) reports pollutant
  values already scaled on CPCB's 0-500 sub-index range (for example, CO values
  such as 52 instead of ~1.0 mg/m3). In this mode, avg_value is treated directly
  as its pollutant sub-index and clamped to [0, 500].
"""

from __future__ import annotations

from collections import defaultdict
from typing import Any, Dict, Iterable, List, Optional, Tuple

from config.settings import CPCB_AQI_CATEGORIES, CPCB_BREAKPOINTS


def calculate_sub_index(pollutant_id: str, concentration: Optional[float]) -> Optional[int]:
    """Compute the CPCB linear-interpolated sub-index (0-500) from raw concentration."""
    if concentration is None or concentration < 0:
        return None
    breakpoints = CPCB_BREAKPOINTS.get(pollutant_id)
    if not breakpoints:
        return None

    for c_low, c_high, i_low, i_high in breakpoints:
        if concentration <= c_high:
            ratio = (i_high - i_low) / (c_high - c_low)
            sub_idx = ratio * (concentration - c_low) + i_low
            return int(round(max(0.0, min(500.0, sub_idx))))

    # Values exceeding the highest breakpoint map to 500 (Severe cap).
    return 500


def get_aqi_category(aqi: Optional[float]) -> str:
    """Map an AQI score (0-500) to the official CPCB category label."""
    if aqi is None:
        return "Insufficient Data"
    rounded = int(round(aqi))
    for cat in CPCB_AQI_CATEGORIES:
        if rounded <= cat.high:
            return cat.name
    return "Severe"


def get_aqi_color(category: str) -> str:
    """Return the official accessible hex color for a CPCB category name."""
    for cat in CPCB_AQI_CATEGORIES:
        if cat.name == category:
            return cat.color
    return "#64748B"


def compute_composite_aqi(
    pollutant_values: Dict[str, float],
    value_scale: str = "cpcb_api_subindex",
    enforce_minimum_rule: bool = True,
) -> Dict[str, Any]:
    """
    Calculate station/city composite AQI from available pollutants.

    Official CPCB rule: minimum 3 pollutants must be present AND at least one
    must be PM2.5 or PM10. The composite AQI is the worst (maximum) sub-index.
    """
    sub_indices: Dict[str, int] = {}
    for pol_id, raw_val in pollutant_values.items():
        if raw_val is None or raw_val < 0:
            continue
        if value_scale == "raw_concentration":
            idx = calculate_sub_index(pol_id, raw_val)
        else:
            idx = int(round(max(0.0, min(500.0, raw_val))))
        if idx is not None:
            sub_indices[pol_id] = idx

    count = len(sub_indices)
    has_pm = ("PM2.5" in sub_indices) or ("PM10" in sub_indices)
    meets_rule = (count >= 3 and has_pm) if enforce_minimum_rule else (count >= 1)

    if not sub_indices or not meets_rule:
        return {
            "aqi_calculated": None,
            "aqi_category": "Insufficient Data",
            "dominant_pollutant": None,
            "pollutant_count": count,
            "is_valid_aqi": False,
            "sub_indices": sub_indices,
        }

    dominant_pol, max_idx = max(sub_indices.items(), key=lambda item: item[1])
    return {
        "aqi_calculated": max_idx,
        "aqi_category": get_aqi_category(max_idx),
        "dominant_pollutant": dominant_pol,
        "pollutant_count": count,
        "is_valid_aqi": True,
        "sub_indices": sub_indices,
    }


def compute_station_aqi_records(
    pollutant_rows: Iterable[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Group cleaned pollutant rows by (station, recorded_at, data_origin) and score AQI."""
    groups: Dict[Tuple[str, str, str, str, str], Dict[str, Any]] = {}
    pol_maps: Dict[Tuple[str, str, str, str, str], Dict[str, float]] = defaultdict(dict)

    for row in pollutant_rows:
        avg_val = row.get("avg_value")
        if avg_val is None:
            continue
        key = (
            row["state"],
            row["city"],
            row["station"],
            row["recorded_at"],
            row.get("data_origin", "api_live"),
        )
        if key not in groups:
            groups[key] = {
                "country": row.get("country", "India"),
                "state": row["state"],
                "city": row["city"],
                "station": row["station"],
                "latitude": row.get("latitude"),
                "longitude": row.get("longitude"),
                "recorded_at": row["recorded_at"],
                "reading_date": row["reading_date"],
                "value_scale": row.get("value_scale", "cpcb_api_subindex"),
                "data_origin": row.get("data_origin", "api_live"),
            }
        pol_maps[key][row["pollutant_id"]] = float(avg_val)

    output: List[Dict[str, Any]] = []
    for key, meta in groups.items():
        scored = compute_composite_aqi(
            pol_maps[key], value_scale=meta["value_scale"], enforce_minimum_rule=True
        )
        output.append(
            {
                **meta,
                "aqi_calculated": scored["aqi_calculated"],
                "aqi_category": scored["aqi_category"],
                "dominant_pollutant": scored["dominant_pollutant"],
                "pollutant_count": scored["pollutant_count"],
                "is_valid_aqi": scored["is_valid_aqi"],
            }
        )
    return output
