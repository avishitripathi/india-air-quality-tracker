"""CLI orchestrator for daily CPCB ingestion, snapshot loading, and historical CSV imports."""

from __future__ import annotations

import argparse
import json
import sys
from typing import Dict, List

from analytics.aqi_calculator import compute_station_aqi_records
from config.logging_config import get_logger
from config.settings import DATA_GOV_API_KEY, TARGET_CITIES
from database.db_client import AQIDatabaseClient
from pipeline.api_client import CPCBDataGovClient
from pipeline.cleaner import clean_records
from pipeline.csv_importer import import_historical_csv_file

logger = get_logger(__name__)


def run_live_pipeline(
    cities: List[str],
    dry_run: bool = False,
    snapshot_path: str | None = None,
    csv_path: str | None = None,
    trigger_source: str = "manual",
) -> int:
    db = AQIDatabaseClient()
    if not dry_run:
        db.initialize_schema()
        run_id = db.start_pipeline_run(trigger_source=trigger_source)
    else:
        run_id = -1

    try:
        if csv_path:
            logger.info("Importing historical CSV from %s", csv_path)
            cleaned, stats = import_historical_csv_file(csv_path)
            data_origin = "csv_import"
        elif snapshot_path:
            logger.info("Loading verified CPCB snapshot from %s", snapshot_path)
            with open(snapshot_path, "r", encoding="utf-8") as handle:
                payload = json.load(handle)
            raw_records: List[Dict] = payload.get("records", payload)
            cleaned, stats = clean_records(
                raw_records,
                data_origin="api_snapshot",
                value_scale="cpcb_api_subindex",
            )
            data_origin = "api_snapshot"
        else:
            if not DATA_GOV_API_KEY:
                raise RuntimeError(
                    "DATA_GOV_API_KEY is not configured. Export it or pass --snapshot / --csv."
                )
            client = CPCBDataGovClient(api_key=DATA_GOV_API_KEY)
            raw_records = client.fetch_all_cities(cities)
            cleaned, stats = clean_records(
                raw_records,
                data_origin="api_live",
                value_scale="cpcb_api_subindex",
            )
            data_origin = "api_live"

        aqi_rows = compute_station_aqi_records(cleaned)
        logger.info(
            "Pipeline quality summary (%s): raw=%d, dropped=%d, dupes=%d, cleaned=%d, stations_scored=%d",
            data_origin,
            stats["raw_count"],
            stats["dropped_invalid_or_missing"],
            stats["duplicates_removed"],
            stats["cleaned_count"],
            len(aqi_rows),
        )

        if dry_run:
            logger.info("Dry run complete — skipping database writes.")
            return 0

        upserted = db.upsert_measurements(cleaned, aqi_rows)
        db.finish_pipeline_run(
            run_id=run_id,
            status="success" if stats["cleaned_count"] > 0 else "partial",
            records_fetched=stats["raw_count"],
            records_cleaned=stats["cleaned_count"],
            records_upserted=upserted,
        )
        logger.info("Upserted %d rows into %s.", upserted, db.backend)
        return 0

    except Exception as exc:
        logger.exception("Pipeline failed: %s", exc)
        if not dry_run and run_id >= 0:
            db.finish_pipeline_run(
                run_id=run_id,
                status="failed",
                records_fetched=0,
                records_cleaned=0,
                records_upserted=0,
                error_message=str(exc),
            )
        return 1


def main() -> int:
    parser = argparse.ArgumentParser(description="India Air Quality Tracker Pipeline")
    parser.add_argument(
        "--cities",
        type=str,
        default=",".join(TARGET_CITIES),
        help="Comma-separated list of cities to collect.",
    )
    parser.add_argument(
        "--snapshot",
        type=str,
        default=None,
        help="Load a captured JSON snapshot instead of calling the live API.",
    )
    parser.add_argument(
        "--csv",
        type=str,
        default=None,
        help="Import a historical CSV file (tagged as csv_import).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate and clean records without writing to the database.",
    )
    parser.add_argument(
        "--trigger",
        type=str,
        default="manual",
        help="Trigger label saved in pipeline_runs (e.g., github_actions).",
    )
    args = parser.parse_args()
    cities = [c.strip() for c in args.cities.split(",") if c.strip()]
    return run_live_pipeline(
        cities=cities,
        dry_run=args.dry_run,
        snapshot_path=args.snapshot,
        csv_path=args.csv,
        trigger_source=args.trigger,
    )


if __name__ == "__main__":
    sys.exit(main())
