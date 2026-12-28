"""Official data.gov.in CPCB Air Quality API client with pagination and retry logic."""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional

from config.logging_config import get_logger
from config.settings import DATA_GOV_API_BASE_URL, DATA_GOV_API_KEY

logger = get_logger(__name__)

try:
    import requests

    HAS_REQUESTS = True
except ImportError:
    HAS_REQUESTS = False


class DataGovAPIError(RuntimeError):
    """Raised when the data.gov.in API fails after all retry attempts."""


class CPCBDataGovClient:
    """Resilient HTTP client for resource 3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        base_url: str = DATA_GOV_API_BASE_URL,
        timeout_seconds: int = 25,
        max_retries: int = 3,
        backoff_seconds: float = 2.0,
    ) -> None:
        self.api_key = (api_key if api_key is not None else DATA_GOV_API_KEY).strip()
        self.base_url = base_url
        self.timeout_seconds = timeout_seconds
        self.max_retries = max_retries
        self.backoff_seconds = backoff_seconds

    def _ensure_api_key(self) -> None:
        if not self.api_key:
            raise DataGovAPIError(
                "DATA_GOV_API_KEY is missing. Register for a free personal key at "
                "https://data.gov.in/ -> My Account and set it in .env or GitHub Secrets."
            )

    def _request_json(self, params: Dict[str, Any]) -> Dict[str, Any]:
        query = urllib.parse.urlencode(params)
        url = f"{self.base_url}?{query}"
        headers = {
            "Accept": "application/json",
            "User-Agent": "IndiaAirQualityTracker/1.0",
        }

        last_err: Optional[Exception] = None
        for attempt in range(1, self.max_retries + 1):
            try:
                if HAS_REQUESTS:
                    resp = requests.get(
                        url, headers=headers, timeout=self.timeout_seconds
                    )
                    if resp.status_code == 429 or resp.status_code >= 500:
                        raise DataGovAPIError(
                            f"Transient HTTP {resp.status_code} from data.gov.in"
                        )
                    resp.raise_for_status()
                    payload = resp.json()
                else:
                    req = urllib.request.Request(url, headers=headers)
                    with urllib.request.urlopen(
                        req, timeout=self.timeout_seconds
                    ) as response:
                        payload = json.loads(response.read().decode("utf-8"))

                if not isinstance(payload, dict) or "records" not in payload:
                    raise DataGovAPIError(
                        "Unexpected API response structure: missing 'records' key."
                    )
                return payload
            except Exception as exc:
                last_err = exc
                wait = self.backoff_seconds * (2 ** (attempt - 1))
                logger.warning(
                    "data.gov.in attempt %s/%s failed (%s). Retrying in %.1fs...",
                    attempt,
                    self.max_retries,
                    exc,
                    wait,
                )
                if attempt < self.max_retries:
                    time.sleep(wait)

        raise DataGovAPIError(
            f"data.gov.in API failed after {self.max_retries} retries: {last_err}"
        )

    def fetch_city_records(
        self, city: str, page_size: int = 500, max_pages: int = 10
    ) -> List[Dict[str, Any]]:
        """Fetch all available records for a single city using offset pagination."""
        self._ensure_api_key()
        records: List[Dict[str, Any]] = []
        offset = 0

        for _ in range(max_pages):
            params: Dict[str, Any] = {
                "api-key": self.api_key,
                "format": "json",
                "limit": page_size,
                "offset": offset,
                "filters[city]": city,
            }
            payload = self._request_json(params)
            batch = payload.get("records") or []
            records.extend(batch)
            total = int(payload.get("total") or 0)
            offset += len(batch)
            if not batch or offset >= total:
                break
            time.sleep(0.35)  # Polite pacing to avoid rate limiting.

        logger.info("Fetched %d raw records for %s.", len(records), city)
        return records

    def fetch_all_cities(
        self, cities: List[str], page_size: int = 500
    ) -> List[Dict[str, Any]]:
        """Fetch records across all configured Indian cities."""
        all_records: List[Dict[str, Any]] = []
        for city in cities:
            all_records.extend(self.fetch_city_records(city, page_size=page_size))
        return all_records

    def fetch_india_snapshot(
        self, page_size: int = 1000, max_pages: int = 8
    ) -> List[Dict[str, Any]]:
        """Fetch the full national CPCB snapshot across all Indian states."""
        self._ensure_api_key()
        records: List[Dict[str, Any]] = []
        offset = 0

        for _ in range(max_pages):
            params = {
                "api-key": self.api_key,
                "format": "json",
                "limit": page_size,
                "offset": offset,
            }
            payload = self._request_json(params)
            batch = payload.get("records") or []
            records.extend(batch)
            total = int(payload.get("total") or 0)
            offset += len(batch)
            if not batch or offset >= total:
                break
            time.sleep(0.35)

        logger.info("Fetched %d raw national records.", len(records))
        return records
