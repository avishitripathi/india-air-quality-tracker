"""India Air Quality Tracker — Interactive Streamlit Dashboard.

Run locally with:
    streamlit run app.py
"""

from __future__ import annotations

import json
import os
from datetime import datetime
from typing import Dict, List

import pandas as pd
import streamlit as st

from analytics.aqi_calculator import compute_station_aqi_records
from analytics.metrics import (
    assess_historical_sufficiency,
    compute_category_distribution,
    compute_percentage_change,
    compute_seasonal_averages,
    get_highest_and_lowest_cities,
    identify_hotspots,
    summarize_cities,
)
from config.settings import CPCB_AQI_CATEGORIES, SUPPORTED_POLLUTANTS
from database.db_client import AQIDatabaseClient
from pipeline.cleaner import clean_records
from pipeline.csv_importer import parse_historical_csv_text
from visualizations.charts import (
    aqi_time_series_chart,
    category_distribution_chart,
    city_aqi_bar_chart,
    pollutant_comparison_chart,
    seasonal_comparison_chart,
)

st.set_page_config(
    page_title="India Air Quality Tracker",
    page_icon="🌬️",
    layout="wide",
    initial_sidebar_state="expanded",
)

SNAPSHOT_PATH = os.path.join(
    os.path.dirname(__file__), "data", "live_cpcb_snapshot.json"
)


@st.cache_data(ttl=300)
def load_base_records() -> tuple[List[Dict], str, str]:
    """Load rows from Supabase/SQLite when populated, else fall back to verified CPCB snapshot."""
    db = AQIDatabaseClient()
    ok, _ = db.test_connection()
    if ok:
        try:
            db_rows = db.fetch_pollutant_measurements()
            if db_rows:
                last_run = db.fetch_last_successful_run()
                updated = (
                    str(last_run.get("finished_at"))
                    if last_run and last_run.get("finished_at")
                    else "Database populated"
                )
                return db_rows, f"database:{db.backend}", updated
        except Exception:
            pass

    if os.path.exists(SNAPSHOT_PATH):
        with open(SNAPSHOT_PATH, "r", encoding="utf-8") as handle:
            payload = json.load(handle)
        cleaned, _ = clean_records(
            payload.get("records", []),
            data_origin="api_snapshot",
            value_scale="cpcb_api_subindex",
        )
        updated = payload.get("meta", {}).get("updated_date") or payload.get(
            "captured_at_utc", "Unknown"
        )
        return cleaned, "api_snapshot", updated

    return [], "empty", "No data loaded"


def main() -> None:
    st.title("India Air Quality Tracker")
    st.caption(
        "CPCB ambient air quality monitoring analytics via data.gov.in · "
        "Observed pollutant readings are clearly separated from calculated composite AQI."
    )

    base_rows, source_mode, last_updated = load_base_records()

    # Optional CSV import for historical seasonal/YoY analysis
    with st.sidebar:
        st.header("Data & Filters")
        uploaded_csv = st.file_uploader(
            "Import Historical CSV (optional)",
            type=["csv"],
            help="Supports long format or Kaggle/CPCB wide city-day CSVs. Rows are tagged 'csv_import'.",
        )

    combined_rows = list(base_rows)
    if uploaded_csv is not None:
        raw_text = uploaded_csv.getvalue().decode("utf-8", errors="replace")
        imported_rows, import_stats = parse_historical_csv_text(raw_text)
        combined_rows.extend(imported_rows)
        st.sidebar.success(
            f"Imported {import_stats['cleaned_count']} historical rows "
            f"(dropped {import_stats['dropped_invalid_or_missing']} incomplete)."
        )

    if not combined_rows:
        st.warning(
            "No air quality records found. Run `python -m pipeline.run_pipeline` "
            "or upload a historical CSV file in the sidebar."
        )
        st.stop()

    df_all = pd.DataFrame(combined_rows)
    df_all["reading_date_dt"] = pd.to_datetime(df_all["reading_date"])

    all_cities = sorted(df_all["city"].unique().tolist())
    all_pollutants = [p for p in SUPPORTED_POLLUTANTS if p in df_all["pollutant_id"].unique()]
    min_date = df_all["reading_date_dt"].min().date()
    max_date = df_all["reading_date_dt"].max().date()

    with st.sidebar:
        selected_cities = st.multiselect(
            "Cities", options=all_cities, default=all_cities
        )
        selected_pollutants = st.multiselect(
            "Pollutants", options=all_pollutants, default=all_pollutants
        )
        date_range = st.date_input(
            "Date Range",
            value=(min_date, max_date),
            min_value=min_date,
            max_value=max_date,
        )
        category_options = [c.name for c in CPCB_AQI_CATEGORIES] + ["Insufficient Data"]
        selected_categories = st.multiselect(
            "AQI Categories", options=category_options, default=category_options
        )
        st.divider()
        st.caption(f"Source: `{source_mode}`")
        st.caption(f"Last update: `{last_updated}`")

    if isinstance(date_range, tuple) and len(date_range) == 2:
        start_d, end_d = date_range
    else:
        start_d, end_d = min_date, max_date

    mask = (
        df_all["city"].isin(selected_cities)
        & df_all["pollutant_id"].isin(selected_pollutants)
        & (df_all["reading_date_dt"].dt.date >= start_d)
        & (df_all["reading_date_dt"].dt.date <= end_d)
    )
    filtered_df = df_all[mask].copy()
    filtered_rows = filtered_df.to_dict(orient="records")

    city_summaries = [
        c
        for c in summarize_cities(filtered_rows)
        if c["aqi_category"] in selected_categories
    ]
    station_scores = [
        s
        for s in compute_station_aqi_records(filtered_rows)
        if s["aqi_category"] in selected_categories
    ]
    most_polluted, cleanest = get_highest_and_lowest_cities(city_summaries)
    hotspots = identify_hotspots(city_summaries)
    sufficiency = assess_historical_sufficiency(filtered_rows)

    valid_city_aqis = [
        c["aqi_calculated"] for c in city_summaries if c["aqi_calculated"] is not None
    ]
    avg_aqi = round(sum(valid_city_aqis) / len(valid_city_aqis), 1) if valid_city_aqis else None
    latest_aqi = max(valid_city_aqis) if valid_city_aqis else None

    tab_overview, tab_compare, tab_trends, tab_pollutants, tab_quality = st.tabs(
        [
            "Overview",
            "City Comparison",
            "Historical Trends",
            "Pollutant Analysis",
            "Data Quality & Methodology",
        ]
    )

    with tab_overview:
        c1, c2, c3, c4, c5 = st.columns(5)
        c1.metric("Cities Monitored", len(city_summaries))
        c2.metric("Highest Latest AQI", latest_aqi if latest_aqi is not None else "N/A")
        c3.metric("Mean City AQI", avg_aqi if avg_aqi is not None else "N/A")
        c4.metric(
            "Most Polluted City",
            f"{most_polluted['city']} ({most_polluted['aqi_calculated']})"
            if most_polluted
            else "N/A",
        )
        c5.metric("Last Updated", str(last_updated)[:10])

        st.info(
            "Source attribution: Live/snapshot rows originate from CPCB via data.gov.in "
            "(resource `3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69`). Composite AQI is "
            "**calculated** from the maximum pollutant sub-index (official CPCB rule: "
            "at least 3 pollutants including PM2.5 or PM10)."
        )

        col_l, col_r = st.columns([3, 2])
        with col_l:
            st.plotly_chart(
                city_aqi_bar_chart(city_summaries), use_container_width=True
            )
        with col_r:
            dist = compute_category_distribution(station_scores)
            st.plotly_chart(
                category_distribution_chart(dist), use_container_width=True
            )

        if hotspots:
            st.subheader("Pollution Hotspots (AQI >= 201 · Poor or Worse)")
            st.dataframe(
                pd.DataFrame(
                    [
                        {
                            "City": h["city"],
                            "State": h["state"],
                            "Calculated AQI": h["aqi_calculated"],
                            "Category": h["aqi_category"],
                            "Dominant Pollutant": h["dominant_pollutant"],
                            "Stations": h["station_count"],
                        }
                        for h in hotspots
                    ]
                ),
                use_container_width=True,
                hide_index=True,
            )

    with tab_compare:
        st.subheader("City-Wise Rankings & Pollutant Comparison")
        summary_table = pd.DataFrame(
            [
                {
                    "City": c["city"],
                    "State": c["state"],
                    "Calculated AQI": c["aqi_calculated"],
                    "Category": c["aqi_category"],
                    "Dominant": c["dominant_pollutant"],
                    "Stations": c["station_count"],
                    "Days": c["observation_days"],
                    "Origin": ", ".join(c["data_origins"]),
                }
                for c in city_summaries
            ]
        )
        st.dataframe(summary_table, use_container_width=True, hide_index=True)

        if cleanest and most_polluted:
            gap = compute_percentage_change(
                cleanest["aqi_calculated"], most_polluted["aqi_calculated"]
            )
            st.caption(
                f"Cleanest city: **{cleanest['city']}** ({cleanest['aqi_calculated']}) · "
                f"Most polluted: **{most_polluted['city']}** ({most_polluted['aqi_calculated']})"
                + (f" · Spread: **+{gap}%**" if gap is not None else "")
            )

        st.plotly_chart(
            pollutant_comparison_chart(filtered_df, selected_pollutants),
            use_container_width=True,
        )

    with tab_trends:
        st.subheader("Historical, Seasonal & Year-over-Year Analysis")
        st.write(
            f"Loaded date span: **{sufficiency['date_min']}** to **{sufficiency['date_max']}** "
            f"({sufficiency['distinct_days']} distinct day(s), "
            f"{sufficiency['distinct_months']} month(s), "
            f"{sufficiency['distinct_years']} year(s))."
        )

        if not sufficiency["supports_daily_trend"]:
            st.warning(
                "Insufficient multi-day history for trend, seasonal, or year-over-year claims. "
                "The official data.gov.in CPCB endpoint only serves rolling real-time snapshots. "
                "Upload a historical CSV file in the sidebar or let the daily GitHub Actions workflow "
                "accumulate observations in Supabase PostgreSQL."
            )
        else:
            station_df = pd.DataFrame(station_scores)
            daily_city = (
                station_df[station_df["is_valid_aqi"]]
                .groupby(["reading_date", "city"], as_index=False)["aqi_calculated"]
                .mean()
            )
            st.plotly_chart(
                aqi_time_series_chart(daily_city, "Daily Mean Calculated AQI"),
                use_container_width=True,
            )

            if sufficiency["supports_seasonal_analysis"]:
                seasonal_df = compute_seasonal_averages(daily_city)
                st.plotly_chart(
                    seasonal_comparison_chart(seasonal_df), use_container_width=True
                )
            else:
                st.info(
                    "Seasonal comparison unlocks automatically once >= 45 days spanning "
                    "at least 2 IMD seasons are present."
                )

            if not sufficiency["supports_yoy_analysis"]:
                st.info(
                    "Year-over-year comparison unlocks automatically once >= 180 days "
                    "spanning at least 2 calendar years are present."
                )

    with tab_pollutants:
        st.subheader("Pollutant Breakdown & Dominance")
        st.plotly_chart(
            pollutant_comparison_chart(filtered_df, selected_pollutants),
            use_container_width=True,
        )
        valid_stations = [s for s in station_scores if s["dominant_pollutant"]]
        if valid_stations:
            dom_counts = (
                pd.Series([s["dominant_pollutant"] for s in valid_stations])
                .value_counts()
                .reset_index()
            )
            dom_counts.columns = ["Dominant Pollutant", "Station Readings"]
            st.dataframe(dom_counts, use_container_width=True, hide_index=True)

        st.markdown(
            "**Verified API Unit Note:** In the live `data.gov.in` feed "
            "(`3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69`), JSON records expose `min_value`, "
            "`max_value`, and `avg_value`, and `CO` values (e.g. `52`) follow CPCB's 0–500 "
            "sub-index scaling rather than raw `mg/m³`."
        )

    with tab_quality:
        st.subheader("Observed Station Data & Quality Transparency")
        origin_counts = filtered_df["data_origin"].value_counts().reset_index()
        origin_counts.columns = ["Data Origin", "Rows"]
        st.dataframe(origin_counts, use_container_width=True, hide_index=True)

        display_cols = [
            "reading_date",
            "city",
            "station",
            "pollutant_id",
            "min_value",
            "avg_value",
            "max_value",
            "value_scale",
            "data_origin",
        ]
        st.dataframe(
            filtered_df[display_cols].head(200),
            use_container_width=True,
            hide_index=True,
        )


if __name__ == "__main__":
    main()
