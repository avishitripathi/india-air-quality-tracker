# India Air Quality Tracker

An end-to-end air quality data engineering and analytics platform for Indian cities, built with **Python**, **CPCB / data.gov.in**, **Pandas**, **Supabase PostgreSQL**, **Streamlit**, **Plotly**, and **GitHub Actions**.

---

## Project Overview

Air pollution levels across Indian cities fluctuate dramatically across geography, monitoring stations, pollutants, and seasons. **India Air Quality Tracker** provides a reproducible pipeline to ingest official Central Pollution Control Board (CPCB) ambient air quality observations, clean and normalize inconsistent fields, persist historical records without duplicates in Supabase PostgreSQL, and present transparent, interview-ready analytics in an interactive Streamlit dashboard.

### Problem Statement

Public air quality feeds often suffer from inconsistent field naming, `"NA"` string values, Indian-format timestamps, missing pollutants, and lack of long-term historical snapshots. Analysts need a reliable automated system that:

- Compares pollution severity across major Indian cities (Delhi, Mumbai, Kolkata, Bengaluru, Chennai, Hyderabad, Lucknow, Bhopal, Prayagraj).
- Separates **observed pollutant readings** from **calculated composite AQI** values.
- Distinguishes **live API collections** from **imported historical CSV** datasets.
- Refuses to claim seasonal or year-over-year trends until sufficient multi-period history exists.

---

## Key Features

- **Resilient Ingestion Pipeline**: Paginated `data.gov.in` API client with exponential backoff, rate-limit pacing, and execution auditing.
- **Verified Data Cleaning**: Handles actual API quirks discovered from live inspection (`min_value`/`max_value`/`avg_value`, `"OZONE"` -> `"O3"`, `"NA"` coercion, `DD-MM-YYYY HH:MM:SS` IST -> UTC conversion, geographic bounds check, and deduplication).
- **Official CPCB AQI Engine**: Implements India's official 6-band National AQI classification (Good, Satisfactory, Moderate, Poor, Very Poor, Severe) and enforces the minimum 3-pollutant rule (including PM2.5 or PM10).
- **Normalized PostgreSQL Schema**: Separate tables for `cities`, `monitoring_stations`, `air_quality_readings`, `pollutant_measurements`, and `pipeline_runs`, with unique constraints, indexes, idempotent `ON CONFLICT DO UPDATE` upserts, and an analytical view (`v_city_daily_aqi`).
- **Offline SQLite Fallback**: Runs locally without Supabase credentials for quick demos and testing.
- **Historical CSV Import**: Supports both long-format and Kaggle/CPCB wide city-day CSV files, explicitly tagged `data_origin = 'csv_import'`.
- **Interactive Streamlit & Plotly Dashboard**: Overview KPIs, city comparison rankings, pollutant breakdowns, hotspots, category distribution, and data-sufficiency-gated historical/seasonal/YoY trends.
- **Automated Daily Collection**: GitHub Actions workflow runs daily at `09:00 IST` (`03:30 UTC`), executes unit tests, verifies secrets, and loads new observations into Supabase.

---

## Architecture

```mermaid
flowchart LR
    A[data.gov.in CPCB API\n3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69] --> B[pipeline/api_client.py\nRetry & Pagination]
    H[Historical CSV Files\nCPCB / Kaggle] --> I[pipeline/csv_importer.py\nTag: csv_import]
    B --> C[pipeline/cleaner.py\nIST->UTC, OZONE->O3, Dedup]
    I --> C
    C --> D[analytics/aqi_calculator.py\nCPCB Composite AQI]
    D --> E[(Supabase PostgreSQL\nor Local SQLite)]
    G[GitHub Actions\nDaily 09:00 IST] --> B
    E --> F[app.py\nStreamlit + Plotly Dashboard]
```

---

## Verified Data Source & Real-World Findings

- **Official Source**: Central Pollution Control Board (CPCB) — *Real time Air Quality Index from various locations* via Open Government Data Platform India (`data.gov.in`).
- **Resource ID**: `3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69`
- **Live Verification Notes** (confirmed directly against `api.data.gov.in`):
  1. **Record keys differ from metadata labels**: JSON records expose `min_value`, `max_value`, and `avg_value` (not `pollutant_min`, `pollutant_max`, `pollutant_avg`).
  2. **Pollutant naming**: Ozone is returned as `"OZONE"` rather than `"O3"`.
  3. **Timestamp format**: `last_update` uses Indian `DD-MM-YYYY HH:MM:SS` (IST, UTC+5:30).
  4. **Missing values**: Reported as literal `"NA"` strings.
  5. **Value scaling**: The API returns station-level pollutant values on CPCB's 0–500 sub-index scale (e.g., `CO` readings like `52` rather than raw `mg/m³`), and does **not** return a pre-computed overall city AQI field.
  6. **Historical limitation**: This resource is a **rolling real-time snapshot**, not a multi-year archive. Building long-term seasonal/YoY history requires daily snapshots (via GitHub Actions -> Supabase) and/or importing historical CSV archives.
  7. **Sample key cap**: The public demo key from `data.gov.in` docs caps queries at 10 rows per request. Register a free personal key to collect all ~3,976 national rows per snapshot.

> **Attribution**: Data provided by the Ministry of Environment, Forest and Climate Change & Central Pollution Control Board (CPCB) via [data.gov.in](https://data.gov.in/).

---

## Technology Stack

| Layer | Technology |
| :--- | :--- |
| Language | Python 3.11+ |
| Data Source | CPCB API via `data.gov.in` |
| Data Processing | Pandas, NumPy |
| Database | Supabase PostgreSQL (`psycopg2-binary`) + SQLite fallback |
| Dashboard | Streamlit |
| Visualizations | Plotly |
| Automation | GitHub Actions |
| Testing | `unittest` / `pytest` |

---

## Project Structure

```text
india-air-quality-tracker/
├── .github/workflows/daily_ingest.yml   # Daily automated ingestion workflow
├── .streamlit/config.toml               # Streamlit Cloud theme configuration
├── analytics/
│   ├── aqi_calculator.py                # Official CPCB breakpoints & AQI engine
│   └── metrics.py                       # Comparisons, hotspots, sufficiency checks
├── config/
│   ├── logging_config.py                # Structured stdout logging
│   └── settings.py                      # Env config & CPCB reference constants
├── data/
│   ├── README.md                        # Snapshot notes & API quirks
│   ├── historical_import_template.csv   # CSV import schema reference
│   ├── live_cpcb_snapshot.csv           # Verified real snapshot (not fabricated)
│   └── live_cpcb_snapshot.json          # Verified raw API payload snapshot
├── database/
│   ├── db_client.py                     # Supabase Postgres & SQLite client
│   └── schema.sql                       # Normalized tables, indexes, views
├── pipeline/
│   ├── api_client.py                    # Retries, backoff & pagination
│   ├── cleaner.py                       # Normalization, IST->UTC & dedup
│   ├── csv_importer.py                  # Long & wide historical CSV loader
│   └── run_pipeline.py                  # CLI orchestrator
├── tests/
│   ├── test_analytics.py
│   ├── test_api_integration.py
│   ├── test_aqi_calculator.py
│   └── test_cleaner.py
├── visualizations/
│   └── charts.py                        # Reusable Plotly figures
├── app.py                               # Streamlit dashboard entry point
├── pyproject.toml
├── requirements.txt
├── .env.example
└── .gitignore
```

---

## Local Setup & Quick Start

### 1. Clone & Install

```bash
git clone https://github.com/<your-username>/india-air-quality-tracker.git
cd india-air-quality-tracker
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

### 2. Configure Environment Variables

```bash
cp .env.example .env
```

Fill in:
- `DATA_GOV_API_KEY`: Register free at [https://data.gov.in/](https://data.gov.in/) -> **My Account** -> **Generate API Key**.
- `SUPABASE_DB_URL`: Copy the PostgreSQL connection string from your Supabase project (**Project Settings** -> **Database** -> **Connection String**). Leave blank to use local SQLite (`data/local_aqi.db`).

### 3. Initialize Supabase Database

1. Create a free project at [https://supabase.com](https://supabase.com).
2. Open **SQL Editor** and paste the contents of `database/schema.sql`.
3. Click **Run** to create all 5 tables, unique constraints, indexes, and the `v_city_daily_aqi` view.

### 4. Run the Pipeline

```bash
# Test cleanly with the verified captured snapshot (no API key needed)
python -m pipeline.run_pipeline --snapshot data/live_cpcb_snapshot.json --trigger local_demo

# Collect live readings using your personal DATA_GOV_API_KEY
python -m pipeline.run_pipeline --trigger manual

# Import historical CSV archive (long or wide Kaggle/CPCB format)
python -m pipeline.run_pipeline --csv path/to/city_day.csv --trigger csv_backfill

# Dry run (validate without writing to database)
python -m pipeline.run_pipeline --snapshot data/live_cpcb_snapshot.json --dry-run
```

### 5. Run Tests

```bash
python -m unittest discover -s tests -p "test_*.py" -v
```

### 6. Launch the Streamlit Dashboard

```bash
streamlit run app.py
```

---

## GitHub Actions Setup (Automated Daily Ingestion)

1. Open your GitHub repository -> **Settings** -> **Secrets and variables** -> **Actions**.
2. Add two repository secrets:
   - `DATA_GOV_API_KEY`
   - `SUPABASE_DB_URL`
3. Open the **Actions** tab -> select **Daily CPCB Air Quality Ingestion** -> run manually (`workflow_dispatch`) to verify.
4. Choose `dry_run = true` for a safe validation pass before running against Supabase.

---

## Publishing to GitHub

```bash
git init
git add .
git commit -m "Initial commit: India Air Quality Tracker"
git branch -M main
git remote add origin https://github.com/<your-username>/india-air-quality-tracker.git
git push -u origin main
```

---

## Deploying to Streamlit Community Cloud

1. Push the repository to your public GitHub repo (`india-air-quality-tracker`).
2. Visit [https://share.streamlit.io](https://share.streamlit.io) and sign in with GitHub.
3. Click **New app** -> select `<your-username>/india-air-quality-tracker`, branch `main`, main file `app.py`.
4. Open **Advanced settings** -> **Secrets** and add:
   ```toml
   SUPABASE_DB_URL = "postgresql://..."
   DATA_GOV_API_KEY = "your_key"
   ```
5. Click **Deploy**.

---

## Screenshots

- *Overview & CPCB AQI Rankings* — `docs/screenshots/overview.png` *(add after deployment)*
- *City Comparison & Pollutant Spread* — `docs/screenshots/comparison.png` *(add after deployment)*
- *Historical & Seasonal Trends* — `docs/screenshots/trends.png` *(add after deployment)*

---

## Future Improvements

- Geospatial hotspot map using station latitude/longitude coordinates (`latitude`, `longitude`).
- Anomaly alerting via email or Slack when a monitored city crosses into `Very Poor` (> 300) or `Severe` (> 400).
- Meteorological enrichment (wind speed, temperature, humidity) to study dispersion effects.
- Forecast modeling (Prophet / XGBoost) once 12+ months of continuous daily history are accumulated.

---

## License

MIT License — see [LICENSE](LICENSE).
