"""Unit tests for CPCB data cleaning, timestamp parsing, and deduplication."""

import unittest

from pipeline.cleaner import (
    clean_records,
    clean_single_record,
    normalize_pollutant,
    parse_cpcb_timestamp,
    parse_numeric,
)
from pipeline.csv_importer import parse_historical_csv_text


class TestCleaner(unittest.TestCase):
    def test_parse_numeric_handles_na_and_commas(self):
        self.assertEqual(parse_numeric("74"), 74.0)
        self.assertEqual(parse_numeric("1,245.5"), 1245.5)
        self.assertIsNone(parse_numeric("NA"))
        self.assertIsNone(parse_numeric("  "))
        self.assertIsNone(parse_numeric("BDL"))
        self.assertIsNone(parse_numeric(None))

    def test_normalize_pollutant_maps_ozone_to_o3(self):
        self.assertEqual(normalize_pollutant("OZONE"), "O3")
        self.assertEqual(normalize_pollutant("ozone"), "O3")
        self.assertEqual(normalize_pollutant("PM2.5"), "PM2.5")
        self.assertEqual(normalize_pollutant("pm25"), "PM2.5")

    def test_parse_cpcb_indian_timestamp_to_utc(self):
        dt = parse_cpcb_timestamp("28-12-2026 22:00:00")
        self.assertIsNotNone(dt)
        # 22:00 IST == 16:30 UTC
        self.assertEqual(dt.year, 2026)
        self.assertEqual(dt.month, 12)
        self.assertEqual(dt.day, 28)
        self.assertEqual(dt.hour, 16)
        self.assertEqual(dt.minute, 30)

    def test_clean_single_record_real_api_shape(self):
        raw = {
            "country": "India",
            "state": "Madhya_Pradesh",
            "city": "Bhopal",
            "station": "T T Nagar, Bhopal - MPPCB",
            "last_update": "28-12-2026 22:00:00",
            "latitude": "23.2336",
            "longitude": "77.4015",
            "pollutant_id": "OZONE",
            "min_value": "20",
            "max_value": "45",
            "avg_value": "33",
        }
        cleaned = clean_single_record(raw, data_origin="api_live")
        self.assertIsNotNone(cleaned)
        self.assertEqual(cleaned["state"], "Madhya Pradesh")
        self.assertEqual(cleaned["pollutant_id"], "O3")
        self.assertEqual(cleaned["avg_value"], 33.0)
        self.assertEqual(cleaned["reading_date"], "2026-12-28")

    def test_clean_records_drops_na_and_deduplicates(self):
        rows = [
            {
                "state": "Delhi",
                "city": "Delhi",
                "station": "ITO - CPCB",
                "last_update": "28-12-2026 22:00:00",
                "pollutant_id": "PM2.5",
                "min_value": "120",
                "max_value": "240",
                "avg_value": "180",
            },
            {
                "state": "Delhi",
                "city": "Delhi",
                "station": "ITO - CPCB",
                "last_update": "28-12-2026 22:00:00",
                "pollutant_id": "PM2.5",
                "min_value": "120",
                "max_value": "240",
                "avg_value": "185",
            },
            {
                "state": "Tamil Nadu",
                "city": "Chennai",
                "station": "Alandur - TNPCB",
                "last_update": "28-12-2026 22:00:00",
                "pollutant_id": "CO",
                "min_value": "NA",
                "max_value": "NA",
                "avg_value": "NA",
            },
        ]
        cleaned, stats = clean_records(rows)
        self.assertEqual(stats["raw_count"], 3)
        self.assertEqual(stats["dropped_invalid_or_missing"], 1)
        self.assertEqual(stats["duplicates_removed"], 1)
        self.assertEqual(stats["cleaned_count"], 1)
        self.assertEqual(cleaned[0]["avg_value"], 185.0)

    def test_csv_importer_supports_wide_format(self):
        sample_csv = "Date,City,PM2.5,PM10,NO2,CO\n2025-01-10,Delhi,150,280,65,1.4\n"
        rows, stats = parse_historical_csv_text(sample_csv)
        self.assertEqual(stats["cleaned_count"], 4)
        self.assertTrue(all(r["data_origin"] == "csv_import" for r in rows))


if __name__ == "__main__":
    unittest.main()
