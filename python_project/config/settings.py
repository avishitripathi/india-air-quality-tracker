"""Centralized configuration and official CPCB AQI reference definitions."""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Dict, List, Tuple

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    # python-dotenv is optional when environment variables are already exported.
    pass

DATA_GOV_RESOURCE_ID: str = os.getenv(
    "DATA_GOV_RESOURCE_ID", "3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69"
)
DATA_GOV_API_BASE_URL: str = (
    f"https://api.data.gov.in/resource/{DATA_GOV_RESOURCE_ID}"
)
DATA_GOV_API_KEY: str = os.getenv("DATA_GOV_API_KEY", "").strip()
SUPABASE_DB_URL: str = os.getenv("SUPABASE_DB_URL", "").strip()
LOCAL_SQLITE_PATH: str = os.getenv("LOCAL_SQLITE_PATH", "data/local_aqi.db").strip()

DEFAULT_TARGET_CITIES: List[str] = [
    "Delhi",
    "Mumbai",
    "Kolkata",
    "Bengaluru",
    "Chennai",
    "Hyderabad",
    "Lucknow",
    "Bhopal",
    "Prayagraj",
]

_raw_cities = os.getenv("TARGET_CITIES", "").strip()
TARGET_CITIES: List[str] = (
    [c.strip() for c in _raw_cities.split(",") if c.strip()]
    if _raw_cities
    else DEFAULT_TARGET_CITIES
)

LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO").upper()

# Canonical pollutant mapping from raw data.gov.in IDs to standard chemical labels.
POLLUTANT_ALIAS_MAP: Dict[str, str] = {
    "PM2.5": "PM2.5",
    "PM25": "PM2.5",
    "PM10": "PM10",
    "NO2": "NO2",
    "SO2": "SO2",
    "CO": "CO",
    "OZONE": "O3",
    "O3": "O3",
    "NH3": "NH3",
    "PB": "Pb",
}

SUPPORTED_POLLUTANTS: List[str] = ["PM2.5", "PM10", "NO2", "SO2", "CO", "O3", "NH3"]

# Official CPCB National AQI Categories (0-500 scale)
@dataclass(frozen=True)
class AQICategory:
    name: str
    low: int
    high: int
    color: str
    health_impact: str


CPCB_AQI_CATEGORIES: List[AQICategory] = [
    AQICategory(
        name="Good",
        low=0,
        high=50,
        color="#15803D",
        health_impact="Minimal impact.",
    ),
    AQICategory(
        name="Satisfactory",
        low=51,
        high=100,
        color="#65A30D",
        health_impact="Minor breathing discomfort to sensitive people.",
    ),
    AQICategory(
        name="Moderate",
        low=101,
        high=200,
        color="#CA8A04",
        health_impact="Breathing discomfort to people with lung or heart disease, children, and older adults.",
    ),
    AQICategory(
        name="Poor",
        low=201,
        high=300,
        color="#EA580C",
        health_impact="Breathing discomfort to most people on prolonged exposure.",
    ),
    AQICategory(
        name="Very Poor",
        low=301,
        high=400,
        color="#DC2626",
        health_impact="Respiratory illness on prolonged exposure.",
    ),
    AQICategory(
        name="Severe",
        low=401,
        high=500,
        color="#7F1D1D",
        health_impact="Affects healthy people and seriously impacts those with existing diseases.",
    ),
]

# Official CPCB linear interpolation breakpoints: (C_low, C_high, I_low, I_high)
# Units: CO in mg/m3 (8-hr avg); all other pollutants in ug/m3 (24-hr avg; O3 is 8-hr avg).
CPCB_BREAKPOINTS: Dict[str, List[Tuple[float, float, float, float]]] = {
    "PM2.5": [
        (0, 30, 0, 50),
        (30, 60, 51, 100),
        (60, 90, 101, 200),
        (90, 120, 201, 300),
        (120, 250, 301, 400),
        (250, 380, 401, 500),
    ],
    "PM10": [
        (0, 50, 0, 50),
        (50, 100, 51, 100),
        (100, 250, 101, 200),
        (250, 350, 201, 300),
        (350, 430, 301, 400),
        (430, 510, 401, 500),
    ],
    "NO2": [
        (0, 40, 0, 50),
        (40, 80, 51, 100),
        (80, 180, 101, 200),
        (180, 280, 201, 300),
        (280, 400, 301, 400),
        (400, 520, 401, 500),
    ],
    "O3": [
        (0, 50, 0, 50),
        (50, 100, 51, 100),
        (100, 168, 101, 200),
        (168, 208, 201, 300),
        (208, 748, 301, 400),
        (748, 900, 401, 500),
    ],
    "CO": [
        (0.0, 1.0, 0, 50),
        (1.0, 2.0, 51, 100),
        (2.0, 10.0, 101, 200),
        (10.0, 17.0, 201, 300),
        (17.0, 34.0, 301, 400),
        (34.0, 50.0, 401, 500),
    ],
    "SO2": [
        (0, 40, 0, 50),
        (40, 80, 51, 100),
        (80, 380, 101, 200),
        (380, 800, 201, 300),
        (800, 1600, 301, 400),
        (1600, 2400, 401, 500),
    ],
    "NH3": [
        (0, 200, 0, 50),
        (200, 400, 51, 100),
        (400, 800, 101, 200),
        (800, 1200, 201, 300),
        (1200, 1800, 301, 400),
        (1800, 2400, 401, 500),
    ],
}

# Indian Meteorological Department (IMD) four-season classification.
MONTH_TO_SEASON: Dict[int, str] = {
    12: "Winter (Dec-Feb)",
    1: "Winter (Dec-Feb)",
    2: "Winter (Dec-Feb)",
    3: "Summer / Pre-Monsoon (Mar-May)",
    4: "Summer / Pre-Monsoon (Mar-May)",
    5: "Summer / Pre-Monsoon (Mar-May)",
    6: "Monsoon (Jun-Sep)",
    7: "Monsoon (Jun-Sep)",
    8: "Monsoon (Jun-Sep)",
    9: "Monsoon (Jun-Sep)",
    10: "Post-Monsoon (Oct-Nov)",
    11: "Post-Monsoon (Oct-Nov)",
}
