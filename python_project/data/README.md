# Data Directory

- `live_cpcb_snapshot.json` and `live_cpcb_snapshot.csv`: Authentic observed readings captured directly from the official `data.gov.in` CPCB real-time API (resource `3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69`) on `2026-12-28` using the public sample key (10 rows per query filter across 9 target cities, plus PM2.5/PM10 queries). **Never fabricated.**
- `historical_import_template.csv`: Blank-schema reference showing the supported column layout for importing multi-year historical CPCB or Kaggle city-day air quality CSV files. Imported historical rows are always tagged `data_origin = 'csv_import'` so they remain clearly distinguishable from `api_live` and `api_snapshot` records.

## Important Schema Discovery (`3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69`)

When calling the live API:
- Actual JSON record keys are `min_value`, `max_value`, `avg_value` (even though the API `field` metadata lists display names `pollutant_min`, `pollutant_max`, `pollutant_avg`).
- `pollutant_id` returns `"OZONE"` rather than `"O3"`.
- `last_update` uses Indian `DD-MM-YYYY HH:MM:SS` formatting (IST, UTC+5:30).
- Missing values appear as `"NA"` strings.
- The feed is a rolling real-time snapshot without multi-year history, and `CO` values (e.g., `52`) reflect CPCB sub-index scaling rather than raw `mg/m³`.
