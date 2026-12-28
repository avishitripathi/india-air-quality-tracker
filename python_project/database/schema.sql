-- =============================================================================
-- India Air Quality Tracker — Supabase PostgreSQL Schema
-- Run this script once inside the Supabase SQL Editor.
-- =============================================================================

-- 1. Cities dimension table
CREATE TABLE IF NOT EXISTS cities (
    id              BIGSERIAL PRIMARY KEY,
    country         TEXT NOT NULL DEFAULT 'India',
    state           TEXT NOT NULL,
    city            TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (country, state, city)
);

-- 2. Monitoring stations dimension table
CREATE TABLE IF NOT EXISTS monitoring_stations (
    id              BIGSERIAL PRIMARY KEY,
    city_id         BIGINT NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
    station_name    TEXT NOT NULL,
    latitude        DOUBLE PRECISION,
    longitude       DOUBLE PRECISION,
    source_agency   TEXT,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (city_id, station_name)
);

-- 3. Station-level air quality snapshot readings (calculated composite AQI)
CREATE TABLE IF NOT EXISTS air_quality_readings (
    id                  BIGSERIAL PRIMARY KEY,
    station_id          BIGINT NOT NULL REFERENCES monitoring_stations(id) ON DELETE CASCADE,
    recorded_at         TIMESTAMPTZ NOT NULL,
    reading_date        DATE NOT NULL,
    aqi_calculated      INTEGER CHECK (aqi_calculated BETWEEN 0 AND 500),
    aqi_category        TEXT,
    dominant_pollutant  TEXT,
    pollutant_count     INTEGER NOT NULL DEFAULT 0,
    is_valid_aqi        BOOLEAN NOT NULL DEFAULT FALSE,
    value_scale         TEXT NOT NULL DEFAULT 'cpcb_api_subindex',
    data_origin         TEXT NOT NULL DEFAULT 'api_live'
                        CHECK (data_origin IN ('api_live', 'api_snapshot', 'csv_import')),
    collected_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (station_id, recorded_at, data_origin)
);

-- 4. Pollutant-level observed measurements (normalized long format)
CREATE TABLE IF NOT EXISTS pollutant_measurements (
    id              BIGSERIAL PRIMARY KEY,
    station_id      BIGINT NOT NULL REFERENCES monitoring_stations(id) ON DELETE CASCADE,
    recorded_at     TIMESTAMPTZ NOT NULL,
    reading_date    DATE NOT NULL,
    pollutant_id    TEXT NOT NULL,
    raw_pollutant   TEXT,
    min_value       DOUBLE PRECISION,
    max_value       DOUBLE PRECISION,
    avg_value       DOUBLE PRECISION,
    value_scale     TEXT NOT NULL DEFAULT 'cpcb_api_subindex',
    data_origin     TEXT NOT NULL DEFAULT 'api_live'
                    CHECK (data_origin IN ('api_live', 'api_snapshot', 'csv_import')),
    collected_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (station_id, recorded_at, pollutant_id, data_origin)
);

-- 5. Pipeline execution audit log
CREATE TABLE IF NOT EXISTS pipeline_runs (
    id                  BIGSERIAL PRIMARY KEY,
    started_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at         TIMESTAMPTZ,
    status              TEXT NOT NULL CHECK (status IN ('running', 'success', 'partial', 'failed')),
    trigger_source      TEXT NOT NULL DEFAULT 'manual',
    records_fetched     INTEGER NOT NULL DEFAULT 0,
    records_cleaned     INTEGER NOT NULL DEFAULT 0,
    records_upserted    INTEGER NOT NULL DEFAULT 0,
    error_message       TEXT
);

-- =============================================================================
-- Performance Indexes
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_cities_name
    ON cities (city);

CREATE INDEX IF NOT EXISTS idx_stations_city_id
    ON monitoring_stations (city_id);

CREATE INDEX IF NOT EXISTS idx_aqi_readings_date
    ON air_quality_readings (reading_date DESC);

CREATE INDEX IF NOT EXISTS idx_aqi_readings_station_time
    ON air_quality_readings (station_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_aqi_readings_category
    ON air_quality_readings (aqi_category);

CREATE INDEX IF NOT EXISTS idx_pollutants_date_id
    ON pollutant_measurements (reading_date DESC, pollutant_id);

CREATE INDEX IF NOT EXISTS idx_pollutants_station_time
    ON pollutant_measurements (station_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_pipeline_runs_started
    ON pipeline_runs (started_at DESC);

-- =============================================================================
-- Analytical Convenience View
-- =============================================================================
CREATE OR REPLACE VIEW v_city_daily_aqi AS
SELECT
    c.city,
    c.state,
    r.reading_date,
    ROUND(AVG(r.aqi_calculated)::NUMERIC, 1) AS avg_aqi,
    MIN(r.aqi_calculated) AS min_aqi,
    MAX(r.aqi_calculated) AS max_aqi,
    COUNT(DISTINCT r.station_id) AS station_count,
    r.data_origin
FROM air_quality_readings r
JOIN monitoring_stations s ON s.id = r.station_id
JOIN cities c ON c.id = s.city_id
WHERE r.is_valid_aqi = TRUE
GROUP BY c.city, c.state, r.reading_date, r.data_origin;

-- =============================================================================
-- Optional Supabase Row-Level Security (RLS)
-- Enable if exposing tables via Supabase PostgREST anon key.
-- The Python pipeline uses the service/database connection directly.
-- =============================================================================
-- ALTER TABLE cities ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE monitoring_stations ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE air_quality_readings ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE pollutant_measurements ENABLE ROW LEVEL SECURITY;
-- CREATE POLICY "Public read access" ON cities FOR SELECT USING (true);
-- CREATE POLICY "Public read access" ON monitoring_stations FOR SELECT USING (true);
-- CREATE POLICY "Public read access" ON air_quality_readings FOR SELECT USING (true);
-- CREATE POLICY "Public read access" ON pollutant_measurements FOR SELECT USING (true);
