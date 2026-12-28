"""Unit tests for analytical aggregations, hotspots, and historical sufficiency checks."""

import unittest

from analytics.metrics import (
    assess_historical_sufficiency,
    compute_category_distribution,
    compute_percentage_change,
    get_highest_and_lowest_cities,
    identify_hotspots,
    summarize_cities,
)


class TestAnalytics(unittest.TestCase):
    def setUp(self):
        self.sample_rows = [
            {
                "state": "Delhi",
                "city": "Delhi",
                "station": "Stn A",
                "reading_date": "2026-12-28",
                "pollutant_id": "PM2.5",
                "avg_value": 280.0,
                "value_scale": "cpcb_api_subindex",
                "data_origin": "api_snapshot",
            },
            {
                "state": "Delhi",
                "city": "Delhi",
                "station": "Stn A",
                "reading_date": "2026-12-28",
                "pollutant_id": "PM10",
                "avg_value": 220.0,
                "value_scale": "cpcb_api_subindex",
                "data_origin": "api_snapshot",
            },
            {
                "state": "Delhi",
                "city": "Delhi",
                "station": "Stn A",
                "reading_date": "2026-12-28",
                "pollutant_id": "NO2",
                "avg_value": 65.0,
                "value_scale": "cpcb_api_subindex",
                "data_origin": "api_snapshot",
            },
            {
                "state": "Karnataka",
                "city": "Bengaluru",
                "station": "Stn B",
                "reading_date": "2026-12-28",
                "pollutant_id": "PM2.5",
                "avg_value": 45.0,
                "value_scale": "cpcb_api_subindex",
                "data_origin": "api_snapshot",
            },
            {
                "state": "Karnataka",
                "city": "Bengaluru",
                "station": "Stn B",
                "reading_date": "2026-12-28",
                "pollutant_id": "PM10",
                "avg_value": 72.0,
                "value_scale": "cpcb_api_subindex",
                "data_origin": "api_snapshot",
            },
            {
                "state": "Karnataka",
                "city": "Bengaluru",
                "station": "Stn B",
                "reading_date": "2026-12-28",
                "pollutant_id": "SO2",
                "avg_value": 12.0,
                "value_scale": "cpcb_api_subindex",
                "data_origin": "api_snapshot",
            },
        ]

    def test_city_summary_ranking_and_hotspots(self):
        summaries = summarize_cities(self.sample_rows)
        self.assertEqual(len(summaries), 2)
        highest, lowest = get_highest_and_lowest_cities(summaries)
        self.assertEqual(highest["city"], "Delhi")
        self.assertEqual(lowest["city"], "Bengaluru")

        hotspots = identify_hotspots(summaries, threshold=201)
        self.assertEqual([h["city"] for h in hotspots], ["Delhi"])

        dist = compute_category_distribution(summaries)
        self.assertEqual(dist["Poor"], 1)
        self.assertEqual(dist["Satisfactory"], 1)

    def test_percentage_change_safe_guards(self):
        self.assertEqual(compute_percentage_change(100, 150), 50.0)
        self.assertEqual(compute_percentage_change(200, 100), -50.0)
        self.assertIsNone(compute_percentage_change(0, 100))
        self.assertIsNone(compute_percentage_change(None, 50))

    def test_historical_sufficiency_flags_single_day(self):
        report = assess_historical_sufficiency(self.sample_rows)
        self.assertEqual(report["distinct_days"], 1)
        self.assertFalse(report["supports_daily_trend"])
        self.assertFalse(report["supports_seasonal_analysis"])
        self.assertFalse(report["supports_yoy_analysis"])


if __name__ == "__main__":
    unittest.main()
