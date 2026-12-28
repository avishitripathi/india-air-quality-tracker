# India Air Quality Tracker

An interactive dashboard to track and compare air quality across major Indian cities using official CPCB data.

Built with **Python, Pandas, Supabase, Streamlit, Plotly, and GitHub Actions**.

## Overview

India Air Quality Tracker collects air quality readings from the Central Pollution Control Board (CPCB), cleans and stores the data, and displays useful insights through an interactive dashboard.

The project helps users:
- Compare air quality across major Indian cities.
- Explore pollutant levels and AQI categories.
- Identify cities with higher pollution levels.
- View historical trends as more data is collected.
- Import historical air quality data through CSV files.

## Key Features

- **Live Data Collection:** Fetches air quality data from the official CPCB API through data.gov.in.
- **Data Cleaning:** Handles missing values, inconsistent pollutant names, timestamps, and duplicate records.
- **AQI Calculation:** Calculates AQI using CPCB's official breakpoints and classification.
- **Interactive Dashboard:** Displays city rankings, pollutant comparisons, pollution categories, and trends.
- **Database Storage:** Stores cleaned readings in Supabase PostgreSQL, with SQLite support for local use.
- **Historical Data Import:** Supports importing historical CSV datasets.
- **Daily Automation:** Uses GitHub Actions to collect and store new readings automatically.

## Dashboard

The dashboard includes:

- Overall air quality summary
- City-wise AQI comparison
- Pollution category distribution
- Pollutant-level analysis
- High-pollution locations
- Historical and seasonal trends

*Add dashboard screenshots here after deployment.*

## Technology Stack

| Category | Tools |
|---|---|
| Language | Python |
| Data Source | CPCB API, data.gov.in |
| Data Processing | Pandas, NumPy |
| Database | Supabase PostgreSQL, SQLite |
| Dashboard | Streamlit |
| Charts | Plotly |
| Automation | GitHub Actions |
| Testing | unittest, pytest |

## Project Structure

```text
india-air-quality-tracker/
│
├── analytics/          # AQI calculations and analytics
├── config/             # Application settings
├── data/               # Sample data and CSV templates
├── database/           # Database client and SQL schema
├── pipeline/           # Data collection and cleaning
├── tests/              # Unit and integration tests
├── visualizations/     # Plotly charts
│
├── .github/workflows/  # Daily data collection workflow
├── app.py              # Streamlit dashboard
├── requirements.txt
├── pyproject.toml
└── .env.example
```

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/avishitripathi/india-air-quality-tracker.git
cd india-air-quality-tracker
```

### 2. Install dependencies

```bash
python -m venv .venv
```

Activate the environment:

```bash
# Windows
.venv\Scripts\activate

# macOS / Linux
source .venv/bin/activate
```

Install the required packages:

```bash
pip install -r requirements.txt
```

### 3. Configure environment variables

Create a `.env` file using `.env.example` as a template.

Add your credentials:

```env
DATA_GOV_API_KEY=your_api_key
SUPABASE_DB_URL=your_database_url
```

Get your API key from [data.gov.in](https://data.gov.in/).

Create a free database project at [Supabase](https://supabase.com/) and copy its PostgreSQL connection string.

You can leave the database URL empty to use the local SQLite database.

### 4. Set up the database

1. Open your Supabase project.
2. Go to **SQL Editor**.
3. Copy the contents of `database/schema.sql`.
4. Run the SQL script.

### 5. Run the data pipeline

Use the saved sample data:

```bash
python -m pipeline.run_pipeline --snapshot data/live_cpcb_snapshot.json --trigger local_demo
```

Fetch the latest readings from the API:

```bash
python -m pipeline.run_pipeline --trigger manual
```

### 6. Launch the dashboard

```bash
streamlit run app.py
```

The dashboard will open in your browser.

## Automated Data Collection

The project uses **GitHub Actions** to run the data pipeline automatically every day at **9:00 AM IST**.

To enable scheduled collection:

1. Open your GitHub repository.
2. Go to **Settings → Secrets and variables → Actions**.
3. Add these repository secrets:

   - `DATA_GOV_API_KEY`
   - `SUPABASE_DB_URL`

4. Open the **Actions** tab.
5. Run the workflow manually once to check that it works.

New readings are stored in the database, allowing historical data to build up over time.

## Data Source

Air quality data is collected from the official CPCB resource available through India's Open Government Data Platform.

**Dataset:** Real time Air Quality Index (AQI) from various locations

[Visit data.gov.in](https://data.gov.in/)

The API provides rolling real-time observations. Historical analysis becomes more useful as daily snapshots are collected or historical CSV datasets are imported.

## Future Improvements

- Add an interactive map of pollution hotspots.
- Introduce alerts for cities with high pollution levels.
- Include weather data to study its relationship with air quality.
- Explore machine learning models for AQI forecasting.

