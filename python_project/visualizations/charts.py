"""Interactive Plotly charts using official CPCB AQI colors and accessible labels."""

from __future__ import annotations

from typing import Dict, List

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go

from analytics.aqi_calculator import get_aqi_color

LAYOUT_DEFAULTS = dict(
    font=dict(family="DM Sans, sans-serif", color="#0F172A", size=12),
    paper_bgcolor="rgba(0,0,0,0)",
    plot_bgcolor="rgba(248,250,252,0.7)",
    margin=dict(l=16, r=16, t=36, b=16),
    hoverlabel=dict(bgcolor="#0F172A", font_color="#F8FAFC"),
)


def city_aqi_bar_chart(city_summaries: List[Dict]) -> go.Figure:
    """Horizontal ranked bar chart of calculated city AQI colored by CPCB band."""
    valid = [c for c in city_summaries if c.get("aqi_calculated") is not None]
    valid = sorted(valid, key=lambda x: x["aqi_calculated"])
    df = pd.DataFrame(valid)
    if df.empty:
        return go.Figure()

    colors = [get_aqi_color(cat) for cat in df["aqi_category"]]
    fig = go.Figure(
        go.Bar(
            x=df["aqi_calculated"],
            y=df["city"],
            orientation="h",
            marker=dict(color=colors, line=dict(width=0)),
            text=[
                f"{val} · {cat}"
                for val, cat in zip(df["aqi_calculated"], df["aqi_category"])
            ],
            textposition="outside",
            cliponaxis=False,
            hovertemplate=(
                "<b>%{y}</b><br>"
                "Calculated AQI: %{x}<br>"
                "%{text}<extra></extra>"
            ),
        )
    )
    fig.update_layout(
        **LAYOUT_DEFAULTS,
        title="Calculated CPCB AQI by City",
        xaxis_title="AQI (0–500 scale)",
        yaxis_title="",
        xaxis=dict(range=[0, min(550, max(df["aqi_calculated"]) * 1.25)]),
        height=max(320, len(df) * 42),
    )
    return fig


def category_distribution_chart(distribution: Dict[str, int]) -> go.Figure:
    """Bar chart showing station/city counts across CPCB AQI categories."""
    if not distribution:
        return go.Figure()
    labels = list(distribution.keys())
    values = list(distribution.values())
    colors = [get_aqi_color(label) for label in labels]

    fig = go.Figure(
        go.Bar(
            x=labels,
            y=values,
            marker_color=colors,
            text=values,
            textposition="auto",
        )
    )
    fig.update_layout(
        **LAYOUT_DEFAULTS,
        title="CPCB AQI Category Distribution",
        xaxis_title="AQI Category",
        yaxis_title="Count",
        height=320,
    )
    return fig


def pollutant_comparison_chart(df: pd.DataFrame, selected_pollutants: List[str]) -> go.Figure:
    """Grouped bar chart comparing average pollutant levels across cities."""
    if df.empty or not selected_pollutants:
        return go.Figure()
    filtered = df[df["pollutant_id"].isin(selected_pollutants)].copy()
    if filtered.empty:
        return go.Figure()

    grouped = (
        filtered.groupby(["city", "pollutant_id"], as_index=False)["avg_value"]
        .mean()
        .round(1)
    )
    fig = px.bar(
        grouped,
        x="city",
        y="avg_value",
        color="pollutant_id",
        barmode="group",
        title="Average Observed Pollutant Values by City",
        labels={
            "avg_value": "Average Reading",
            "city": "City",
            "pollutant_id": "Pollutant",
        },
        color_discrete_sequence=[
            "#0F766E",
            "#1D4ED8",
            "#B45309",
            "#DC2626",
            "#475569",
            "#65A30D",
            "#7C3AED",
        ],
    )
    fig.update_layout(**LAYOUT_DEFAULTS, height=380)
    return fig


def aqi_time_series_chart(daily_df: pd.DataFrame, title: str = "Daily AQI Trend") -> go.Figure:
    """Multi-city time series chart for daily or monthly calculated AQI."""
    if daily_df.empty:
        return go.Figure()
    fig = px.line(
        daily_df,
        x="reading_date",
        y="aqi_calculated",
        color="city",
        markers=True,
        title=title,
        labels={
            "reading_date": "Date",
            "aqi_calculated": "Calculated AQI",
            "city": "City",
        },
    )
    fig.update_layout(**LAYOUT_DEFAULTS, height=380)
    return fig


def seasonal_comparison_chart(seasonal_df: pd.DataFrame) -> go.Figure:
    """Bar chart comparing average AQI across IMD seasons."""
    if seasonal_df.empty:
        return go.Figure()
    colors = [get_aqi_color(cat) for cat in seasonal_df["category"]]
    fig = go.Figure(
        go.Bar(
            x=seasonal_df["season"],
            y=seasonal_df["avg_aqi"],
            marker_color=colors,
            text=[
                f"{val} ({int(days)}d)"
                for val, days in zip(
                    seasonal_df["avg_aqi"], seasonal_df["days_observed"]
                )
            ],
            textposition="outside",
        )
    )
    fig.update_layout(
        **LAYOUT_DEFAULTS,
        title="Seasonal Average AQI (IMD Classification)",
        xaxis_title="Season",
        yaxis_title="Average AQI",
        height=340,
    )
    return fig
