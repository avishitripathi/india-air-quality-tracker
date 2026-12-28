"""Unit tests for the official CPCB National AQI calculation engine."""

import unittest

from analytics.aqi_calculator import (
    calculate_sub_index,
    compute_composite_aqi,
    get_aqi_category,
)


class TestAQICalculator(unittest.TestCase):
    def test_pm25_raw_breakpoints(self):
        self.assertEqual(calculate_sub_index("PM2.5", 0), 0)
        self.assertEqual(calculate_sub_index("PM2.5", 30), 50)
        self.assertEqual(calculate_sub_index("PM2.5", 60), 100)
        self.assertEqual(calculate_sub_index("PM2.5", 90), 200)
        self.assertEqual(calculate_sub_index("PM2.5", 120), 300)
        self.assertEqual(calculate_sub_index("PM2.5", 250), 400)
        self.assertEqual(calculate_sub_index("PM2.5", 450), 500)

    def test_categories_match_official_cpcb_bands(self):
        self.assertEqual(get_aqi_category(42), "Good")
        self.assertEqual(get_aqi_category(85), "Satisfactory")
        self.assertEqual(get_aqi_category(150), "Moderate")
        self.assertEqual(get_aqi_category(245), "Poor")
        self.assertEqual(get_aqi_category(350), "Very Poor")
        self.assertEqual(get_aqi_category(440), "Severe")
        self.assertEqual(get_aqi_category(None), "Insufficient Data")

    def test_minimum_three_pollutants_and_pm_rule(self):
        # Only 2 pollutants -> invalid
        res = compute_composite_aqi({"PM2.5": 110, "NO2": 45})
        self.assertFalse(res["is_valid_aqi"])
        self.assertIsNone(res["aqi_calculated"])

        # 3 pollutants but no PM2.5 or PM10 -> invalid
        res_no_pm = compute_composite_aqi({"NO2": 40, "SO2": 12, "O3": 35})
        self.assertFalse(res_no_pm["is_valid_aqi"])

        # Valid 3 pollutants including PM2.5 -> worst sub-index wins
        valid = compute_composite_aqi({"PM2.5": 240, "NO2": 60, "SO2": 18})
        self.assertTrue(valid["is_valid_aqi"])
        self.assertEqual(valid["aqi_calculated"], 240)
        self.assertEqual(valid["dominant_pollutant"], "PM2.5")
        self.assertEqual(valid["aqi_category"], "Poor")


if __name__ == "__main__":
    unittest.main()
