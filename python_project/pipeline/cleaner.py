"""Data cleaning, validation, timestamp normalization, and deduplication."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Optional, Tuple

from config.settings import POLLUTANT_ALIAS_MAP

IST = timezone(timedelta(hours=5, minutes=30))
MISSING_TOKENS = {"", "na", "n/a", "null", "none", "nan", "-", "--", "bdl"}

SUPPORTED_DATETIME_FORMATS = (
    "%d-%m-%Y %H:%M:%S",  # Verified live data.gov.in CPCB format (IST)
    "%d-%m-%Y %H:%M",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S",
    "%Y-%m-%dT%H:%M:%SZ",
    "%Y-%m-%d",
    "%d-%m-%Y",
    "%d/%m/%Y",
)


def parse_numeric(value: Any) -> Optional[float]:
    """Coerce string/numeric API values into floats, mapping 'NA'/invalid strings to None."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        if value != value:  # NaN check
            return None
        return float(value)
    text = str(value).strip()
    if text.lower() in MISSING_TOKENS:
        return None
    try:
        num = float(text.replace(",", ""))
    except ValueError:
        return None
    if num != num:
        return None
    return num


def parse_cpcb_timestamp(raw_timestamp: Any) -> Optional[datetime]:
    """Parse CPCB Indian date/time strings into timezone-aware UTC datetimes."""
    if raw_timestamp is None:
        return None
    if isinstance(raw_timestamp, datetime):
        return (
            raw_timestamp.replace(tzinfo=IST).astimezone(timezone.utc)
            if raw_timestamp.tzinfo is None
            else raw_timestamp.astimezone(timezone.utc)
        )
    text = str(raw_timestamp).strip()
    if text.lower() in MISSING_TOKENS:
        return None

    for fmt in SUPPORTED_DATETIME_FORMATS:
        try:
            dt = datetime.strptime(text, fmt)
            if fmt.endswith("Z"):
                return dt.replace(tzinfo=timezone.utc)
            return dt.replace(tzinfo=IST).astimezone(timezone.utc)
        except ValueError:
            continue
    return None


def normalize_pollutant(raw_pollutant: Any) -> Optional[str]:
    """Normalize raw pollutant identifiers (e.g., 'OZONE' -> 'O3')."""
    if raw_pollutant is None:
        return None
    cleaned = str(raw_pollutant).strip().upper()
    if not cleaned:
        return None
    return POLLUTANT_ALIAS_MAP.get(cleaned, cleaned)


def clean_location_text(value: Any) -> str:
    """Normalize whitespace and replace underscores in state/city labels."""
    if value is None:
        return ""
    return " ".join(str(value).replace("_", " ").strip().split())


def clean_single_record(
    raw: Dict[str, Any],
    data_origin: str = "api_live",
    value_scale: str = "cpcb_api_subindex",
) -> Optional[Dict[str, Any]]:
    """
    Validate and normalize one raw data.gov.in CPCB record.

    Handles the actual API JSON field names (`min_value`, `max_value`, `avg_value`)
    as well as legacy aliases (`pollutant_min`, `pollutant_max`, `pollutant_avg`).
    """
    city = clean_location_text(raw.get("city"))
    state = clean_location_text(raw.get("state"))
    station = clean_location_text(raw.get("station")) or f"{city} - Central Station"
    country = clean_location_text(raw.get("country")) or "India"

    raw_pollutant = str(raw.get("pollutant_id") or "").strip()
    pollutant_id = normalize_pollutant(raw_pollutant)
    parsed_dt = parse_cpcb_timestamp(raw.get("last_update") or raw.get("date"))

    if not city or not state or not pollutant_id or parsed_dt is None:
        return None

    # Support verified API field names first, then metadata aliases.
    avg_val = parse_numeric(
        raw.get("avg_value") if "avg_value" in raw else raw.get("pollutant_avg")
    )
    min_val = parse_numeric(
        raw.get("min_value") if "min_value" in raw else raw.get("pollutant_min")
    )
    max_val = parse_numeric(
        raw.get("max_value") if "max_value" in raw else raw.get("pollutant_max")
    )

    # Reject physically impossible negative values.
    if avg_val is not None and avg_val < 0:
        avg_val = None
    if min_val is not None and min_val < 0:
        min_val = None
    if max_val is not None and max_val < 0:
        max_val = None

    # Drop records with zero usable numeric readings.
    if avg_val is None and min_val is None and max_val is None:
        return None

    # Validate Indian geographic bounding box when coordinates exist.
    lat = parse_numeric(raw.get("latitude"))
    lon = parse_numeric(raw.get("longitude"))
    if lat is not None and not (6.0 <= lat <= 38.0):
        lat = None
    if lon is not None and not (68.0 <= lon <= 98.0):
        lon = None

    ist_date = parsed_dt.astimezone(IST).date().isoformat()

    return {
        "country": country,
        "state": state,
        "city": city,
        "station": station,
        "latitude": lat,
        "longitude": lon,
        "recorded_at": parsed_dt.isoformat(),
        "reading_date": ist_date,
        "pollutant_id": pollutant_id,
        "raw_pollutant": raw_pollutant,
        "min_value": min_val,
        "max_value": max_val,
        "avg_value": avg_val,
        "value_scale": raw.get("value_scale") or value_scale,
        "data_origin": data_origin,
    }


def clean_records(
    raw_records: Iterable[Dict[str, Any]],
    data_origin: str = "api_live",
    value_scale: str = "cpcb_api_subindex",
) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
    """
    Clean and deduplicate an iterable of raw records.

    Returns (cleaned_rows, quality_stats).
    """
    stats = {
        "raw_count": 0,
        "dropped_invalid_or_missing": 0,
        "duplicates_removed": 0,
        "cleaned_count": 0,
    }
    deduped: Dict[Tuple[str, str, str, str, str], Dict[str, Any]] = {}

    for raw in raw_records:
        stats["raw_count"] += 1
        cleaned = clean_single_record(
            raw, data_origin=data_origin, value_scale=value_scale
        )
        if cleaned is None:
            stats["dropped_invalid_or_missing"] += 1
            continue

        key = (
            cleaned["city"],
            cleaned["station"],
            cleaned["recorded_at"],
            cleaned["pollutant_id"],
            cleaned["data_origin"],
        )
        if key in deduped:
            stats["duplicates_removed"] += 1
        deduped[key] = cleaned

    result = list(deduped.values())
    stats["cleaned_count"] = len(result)
    return result, stats


def clean_to_dataframe(raw_records: Iterable[Dict[str, Any]], **kwargs: Any):
    """Return cleaned records as a Pandas DataFrame (for analytics & Streamlit)."""
    import pandas as pd

    rows, _ = clean_records(raw_records, **kwargs)
    df = pd.DataFrame(rows)
    if not df.empty:
        df["recorded_at"] = pd.to_datetime(df["recorded_at"], utc=True)
        df["reading_date"] = pd.to_datetime(df["reading_date"])
    return df
