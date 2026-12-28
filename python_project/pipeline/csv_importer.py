"""Historical CSV importer for multi-year air quality datasets.

Supports two layouts:
1. Long format (date, city, state, station, pollutant_id, avg_value, min_value, max_value)
2. Wide Kaggle/CPCB city-day format (Date, City, PM2.5, PM10, NO2, SO2, CO, O3, NH3, ...)

All imported rows are explicitly tagged `data_origin = 'csv_import'` so they
are never confused with live CPCB API collections.
"""

from __future__ import annotations

import csv
import io
from typing import Any, Dict, List, Tuple

from config.settings import SUPPORTED_POLLUTANTS
from pipeline.cleaner import clean_records, normalize_pollutant

WIDE_POLLUTANT_COLUMNS = {
    "PM2.5": "PM2.5",
    "PM10": "PM10",
    "NO2": "NO2",
    "SO2": "SO2",
    "CO": "CO",
    "O3": "O3",
    "OZONE": "O3",
    "NH3": "NH3",
}


def parse_historical_csv_text(
    csv_text: str,
    default_value_scale: str = "raw_concentration",
) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
    """Parse long-format or wide-format historical CSV content into cleaned rows."""
    reader = csv.DictReader(io.StringIO(csv_text.lstrip("\ufeff")))
    if not reader.fieldnames:
        return [], {
            "raw_count": 0,
            "dropped_invalid_or_missing": 0,
            "duplicates_removed": 0,
            "cleaned_count": 0,
        }

    field_map = {col.strip().lower(): col for col in reader.fieldnames if col}
    is_long = "pollutant_id" in field_map and (
        "avg_value" in field_map or "pollutant_avg" in field_map
    )

    expanded_rows: List[Dict[str, Any]] = []
    for row in reader:
        if is_long:
            date_key = field_map.get("date") or field_map.get("last_update")
            state_key = field_map.get("state")
            station_key = field_map.get("station")
            scale_key = field_map.get("value_scale")
            avg_key = field_map.get("avg_value") or field_map.get("pollutant_avg")
            min_key = field_map.get("min_value") or field_map.get("pollutant_min")
            max_key = field_map.get("max_value") or field_map.get("pollutant_max")
            city = row.get(field_map.get("city", ""), "")
            expanded_rows.append(
                {
                    "country": "India",
                    "state": row.get(state_key, "") if state_key else city,
                    "city": city,
                    "station": (
                        row.get(station_key, "")
                        if station_key
                        else f"{city} - Imported Historical"
                    ),
                    "last_update": row.get(date_key, "") if date_key else "",
                    "pollutant_id": row.get(field_map["pollutant_id"], ""),
                    "avg_value": row.get(avg_key, "") if avg_key else "",
                    "min_value": row.get(min_key, "") if min_key else "",
                    "max_value": row.get(max_key, "") if max_key else "",
                    "value_scale": (
                        row.get(scale_key, "").strip() if scale_key else ""
                    )
                    or default_value_scale,
                }
            )
        else:
            date_key = field_map.get("date") or field_map.get("last_update")
            city_key = field_map.get("city")
            state_key = field_map.get("state")
            station_key = field_map.get("station")
            city = row.get(city_key, "") if city_key else ""
            date_val = row.get(date_key, "") if date_key else ""

            for raw_col_lower, raw_col in field_map.items():
                canonical = normalize_pollutant(raw_col)
                if canonical in SUPPORTED_POLLUTANTS or raw_col.upper() in WIDE_POLLUTANT_COLUMNS:
                    val = row.get(raw_col, "")
                    if val is None or str(val).strip() == "":
                        continue
                    expanded_rows.append(
                        {
                            "country": "India",
                            "state": row.get(state_key, "") if state_key else city,
                            "city": city,
                            "station": (
                                row.get(station_key, "")
                                if station_key
                                else f"{city} - Imported Historical"
                            ),
                            "last_update": date_val,
                            "pollutant_id": canonical,
                            "avg_value": val,
                            "min_value": "",
                            "max_value": "",
                            "value_scale": default_value_scale,
                        }
                    )

    return clean_records(
        expanded_rows, data_origin="csv_import", value_scale=default_value_scale
    )


def import_historical_csv_file(
    file_path: str,
    default_value_scale: str = "raw_concentration",
) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
    """Read and clean a local historical CSV file."""
    with open(file_path, "r", encoding="utf-8-sig") as handle:
        return parse_historical_csv_text(
            handle.read(), default_value_scale=default_value_scale
        )
