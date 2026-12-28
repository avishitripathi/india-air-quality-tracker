"""Integration tests for data.gov.in client and verified captured snapshot."""

import json
import os
import unittest

from pipeline.api_client import CPCBDataGovClient, DataGovAPIError
from pipeline.cleaner import clean_records


class TestAPIIntegration(unittest.TestCase):
    def test_missing_api_key_raises_clear_error(self):
        client = CPCBDataGovClient(api_key="")
        with self.assertRaises(DataGovAPIError):
            client.fetch_city_records("Delhi")

    def test_captured_live_snapshot_parses_cleanly(self):
        snapshot_path = os.path.join(
            os.path.dirname(os.path.dirname(__file__)),
            "data",
            "live_cpcb_snapshot.json",
        )
        self.assertTrue(os.path.exists(snapshot_path))
        with open(snapshot_path, "r", encoding="utf-8") as handle:
            payload = json.load(handle)

        records = payload.get("records", [])
        self.assertGreater(len(records), 50)
        cleaned, stats = clean_records(records, data_origin="api_snapshot")
        self.assertGreater(stats["cleaned_count"], 50)
        cities = {row["city"] for row in cleaned}
        self.assertIn("Delhi", cities)
        self.assertIn("Mumbai", cities)
        self.assertIn("Bhopal", cities)


if __name__ == "__main__":
    unittest.main()
