"""Database persistence layer supporting Supabase PostgreSQL and local SQLite."""

from __future__ import annotations

import os
import sqlite3
from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional, Tuple

from config.logging_config import get_logger
from config.settings import LOCAL_SQLITE_PATH, SUPABASE_DB_URL

logger = get_logger(__name__)

try:
    import psycopg2
    from psycopg2.extras import execute_values

    HAS_PSYCOPG2 = True
except ImportError:
    HAS_PSYCOPG2 = False


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _extract_agency(station_name: str) -> Optional[str]:
    if " - " in station_name:
        return station_name.rsplit(" - ", 1)[-1].strip()
    return None


class AQIDatabaseClient:
    """Unified persistence client for Supabase PostgreSQL (primary) or SQLite (local demo)."""

    def __init__(
        self,
        postgres_url: Optional[str] = None,
        sqlite_path: Optional[str] = None,
    ) -> None:
        self.postgres_url = (
            postgres_url if postgres_url is not None else SUPABASE_DB_URL
        ).strip()
        self.sqlite_path = (
            sqlite_path if sqlite_path is not None else LOCAL_SQLITE_PATH
        ).strip()

        if self.postgres_url and HAS_PSYCOPG2:
            self.backend = "postgres"
        else:
            self.backend = "sqlite"
            if self.postgres_url and not HAS_PSYCOPG2:
                logger.warning(
                    "psycopg2 is not installed; falling back to local SQLite at %s",
                    self.sqlite_path,
                )

    def _pg_connect(self):
        return psycopg2.connect(self.postgres_url, connect_timeout=15)

    def _sqlite_connect(self) -> sqlite3.Connection:
        os.makedirs(os.path.dirname(self.sqlite_path) or ".", exist_ok=True)
        conn = sqlite3.connect(self.sqlite_path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def initialize_schema(self) -> None:
        """Create tables if they do not already exist."""
        if self.backend == "postgres":
            schema_path = os.path.join(os.path.dirname(__file__), "schema.sql")
            with open(schema_path, "r", encoding="utf-8") as handle:
                sql = handle.read()
            with self._pg_connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(sql)
                conn.commit()
            logger.info("Supabase PostgreSQL schema verified.")
            return

        with self._sqlite_connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS cities (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    country TEXT NOT NULL DEFAULT 'India',
                    state TEXT NOT NULL,
                    city TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    UNIQUE (country, state, city)
                );

                CREATE TABLE IF NOT EXISTS monitoring_stations (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    city_id INTEGER NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
                    station_name TEXT NOT NULL,
                    latitude REAL,
                    longitude REAL,
                    source_agency TEXT,
                    is_active INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE (city_id, station_name)
                );

                CREATE TABLE IF NOT EXISTS air_quality_readings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    station_id INTEGER NOT NULL REFERENCES monitoring_stations(id) ON DELETE CASCADE,
                    recorded_at TEXT NOT NULL,
                    reading_date TEXT NOT NULL,
                    aqi_calculated INTEGER,
                    aqi_category TEXT,
                    dominant_pollutant TEXT,
                    pollutant_count INTEGER NOT NULL DEFAULT 0,
                    is_valid_aqi INTEGER NOT NULL DEFAULT 0,
                    value_scale TEXT NOT NULL DEFAULT 'cpcb_api_subindex',
                    data_origin TEXT NOT NULL DEFAULT 'api_live',
                    collected_at TEXT NOT NULL,
                    UNIQUE (station_id, recorded_at, data_origin)
                );

                CREATE TABLE IF NOT EXISTS pollutant_measurements (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    station_id INTEGER NOT NULL REFERENCES monitoring_stations(id) ON DELETE CASCADE,
                    recorded_at TEXT NOT NULL,
                    reading_date TEXT NOT NULL,
                    pollutant_id TEXT NOT NULL,
                    raw_pollutant TEXT,
                    min_value REAL,
                    max_value REAL,
                    avg_value REAL,
                    value_scale TEXT NOT NULL DEFAULT 'cpcb_api_subindex',
                    data_origin TEXT NOT NULL DEFAULT 'api_live',
                    collected_at TEXT NOT NULL,
                    UNIQUE (station_id, recorded_at, pollutant_id, data_origin)
                );

                CREATE TABLE IF NOT EXISTS pipeline_runs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    started_at TEXT NOT NULL,
                    finished_at TEXT,
                    status TEXT NOT NULL,
                    trigger_source TEXT NOT NULL DEFAULT 'manual',
                    records_fetched INTEGER NOT NULL DEFAULT 0,
                    records_cleaned INTEGER NOT NULL DEFAULT 0,
                    records_upserted INTEGER NOT NULL DEFAULT 0,
                    error_message TEXT
                );

                CREATE INDEX IF NOT EXISTS idx_pollutants_date_id
                    ON pollutant_measurements (reading_date, pollutant_id);
                CREATE INDEX IF NOT EXISTS idx_aqi_date
                    ON air_quality_readings (reading_date);
                """
            )
            conn.commit()
        logger.info("Local SQLite schema initialized at %s.", self.sqlite_path)

    def test_connection(self) -> Tuple[bool, str]:
        """Validate database connectivity without modifying data."""
        try:
            if self.backend == "postgres":
                with self._pg_connect() as conn:
                    with conn.cursor() as cur:
                        cur.execute("SELECT 1;")
                        cur.fetchone()
                return True, "Connected to Supabase PostgreSQL."
            with self._sqlite_connect() as conn:
                conn.execute("SELECT 1;").fetchone()
            return True, f"Connected to local SQLite ({self.sqlite_path})."
        except Exception as exc:
            return False, f"Database connection failed: {exc}"

    def start_pipeline_run(self, trigger_source: str = "manual") -> int:
        if self.backend == "postgres":
            with self._pg_connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO pipeline_runs (status, trigger_source)
                        VALUES (%s, %s)
                        RETURNING id;
                        """,
                        ("running", trigger_source),
                    )
                    run_id = int(cur.fetchone()[0])
                conn.commit()
            return run_id

        with self._sqlite_connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO pipeline_runs (started_at, status, trigger_source)
                VALUES (?, ?, ?);
                """,
                (_utc_now_iso(), "running", trigger_source),
            )
            conn.commit()
            return int(cur.lastrowid)

    def finish_pipeline_run(
        self,
        run_id: int,
        status: str,
        records_fetched: int,
        records_cleaned: int,
        records_upserted: int,
        error_message: Optional[str] = None,
    ) -> None:
        if self.backend == "postgres":
            with self._pg_connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE pipeline_runs
                        SET finished_at = NOW(),
                            status = %s,
                            records_fetched = %s,
                            records_cleaned = %s,
                            records_upserted = %s,
                            error_message = %s
                        WHERE id = %s;
                        """,
                        (
                            status,
                            records_fetched,
                            records_cleaned,
                            records_upserted,
                            error_message,
                            run_id,
                        ),
                    )
                conn.commit()
            return

        with self._sqlite_connect() as conn:
            conn.execute(
                """
                UPDATE pipeline_runs
                SET finished_at = ?,
                    status = ?,
                    records_fetched = ?,
                    records_cleaned = ?,
                    records_upserted = ?,
                    error_message = ?
                WHERE id = ?;
                """,
                (
                    _utc_now_iso(),
                    status,
                    records_fetched,
                    records_cleaned,
                    records_upserted,
                    error_message,
                    run_id,
                ),
            )
            conn.commit()

    def upsert_measurements(
        self,
        pollutant_rows: Iterable[Dict[str, Any]],
        aqi_rows: Iterable[Dict[str, Any]],
    ) -> int:
        """Idempotently upsert cities, stations, pollutant rows, and calculated AQI rows."""
        pollutant_list = list(pollutant_rows)
        aqi_list = list(aqi_rows)
        if not pollutant_list and not aqi_list:
            return 0

        if self.backend == "postgres":
            return self._upsert_postgres(pollutant_list, aqi_list)
        return self._upsert_sqlite(pollutant_list, aqi_list)

    def _upsert_postgres(
        self,
        pollutant_rows: List[Dict[str, Any]],
        aqi_rows: List[Dict[str, Any]],
    ) -> int:
        city_map: Dict[Tuple[str, str, str], int] = {}
        station_map: Dict[Tuple[int, str], int] = {}
        all_rows = pollutant_rows + aqi_rows

        with self._pg_connect() as conn:
            with conn.cursor() as cur:
                for row in all_rows:
                    city_key = (
                        row.get("country") or "India",
                        row["state"],
                        row["city"],
                    )
                    if city_key not in city_map:
                        cur.execute(
                            """
                            INSERT INTO cities (country, state, city)
                            VALUES (%s, %s, %s)
                            ON CONFLICT (country, state, city)
                            DO UPDATE SET city = EXCLUDED.city
                            RETURNING id;
                            """,
                            city_key,
                        )
                        city_map[city_key] = int(cur.fetchone()[0])

                    city_id = city_map[city_key]
                    station_name = row["station"]
                    station_key = (city_id, station_name)
                    if station_key not in station_map:
                        cur.execute(
                            """
                            INSERT INTO monitoring_stations
                                (city_id, station_name, latitude, longitude, source_agency, updated_at)
                            VALUES (%s, %s, %s, %s, %s, NOW())
                            ON CONFLICT (city_id, station_name)
                            DO UPDATE SET
                                latitude = COALESCE(EXCLUDED.latitude, monitoring_stations.latitude),
                                longitude = COALESCE(EXCLUDED.longitude, monitoring_stations.longitude),
                                updated_at = NOW()
                            RETURNING id;
                            """,
                            (
                                city_id,
                                station_name,
                                row.get("latitude"),
                                row.get("longitude"),
                                _extract_agency(station_name),
                            ),
                        )
                        station_map[station_key] = int(cur.fetchone()[0])

                if pollutant_rows:
                    values = [
                        (
                            station_map[
                                (
                                    city_map[
                                        (
                                            r.get("country") or "India",
                                            r["state"],
                                            r["city"],
                                        )
                                    ],
                                    r["station"],
                                )
                            ],
                            r["recorded_at"],
                            r["reading_date"],
                            r["pollutant_id"],
                            r.get("raw_pollutant"),
                            r.get("min_value"),
                            r.get("max_value"),
                            r.get("avg_value"),
                            r.get("value_scale", "cpcb_api_subindex"),
                            r.get("data_origin", "api_live"),
                        )
                        for r in pollutant_rows
                    ]
                    execute_values(
                        cur,
                        """
                        INSERT INTO pollutant_measurements (
                            station_id, recorded_at, reading_date, pollutant_id,
                            raw_pollutant, min_value, max_value, avg_value,
                            value_scale, data_origin
                        ) VALUES %s
                        ON CONFLICT (station_id, recorded_at, pollutant_id, data_origin)
                        DO UPDATE SET
                            min_value = EXCLUDED.min_value,
                            max_value = EXCLUDED.max_value,
                            avg_value = EXCLUDED.avg_value,
                            value_scale = EXCLUDED.value_scale,
                            collected_at = NOW();
                        """,
                        values,
                    )

                if aqi_rows:
                    aqi_values = [
                        (
                            station_map[
                                (
                                    city_map[
                                        (
                                            r.get("country") or "India",
                                            r["state"],
                                            r["city"],
                                        )
                                    ],
                                    r["station"],
                                )
                            ],
                            r["recorded_at"],
                            r["reading_date"],
                            r.get("aqi_calculated"),
                            r.get("aqi_category"),
                            r.get("dominant_pollutant"),
                            r.get("pollutant_count", 0),
                            bool(r.get("is_valid_aqi", False)),
                            r.get("value_scale", "cpcb_api_subindex"),
                            r.get("data_origin", "api_live"),
                        )
                        for r in aqi_rows
                    ]
                    execute_values(
                        cur,
                        """
                        INSERT INTO air_quality_readings (
                            station_id, recorded_at, reading_date, aqi_calculated,
                            aqi_category, dominant_pollutant, pollutant_count,
                            is_valid_aqi, value_scale, data_origin
                        ) VALUES %s
                        ON CONFLICT (station_id, recorded_at, data_origin)
                        DO UPDATE SET
                            aqi_calculated = EXCLUDED.aqi_calculated,
                            aqi_category = EXCLUDED.aqi_category,
                            dominant_pollutant = EXCLUDED.dominant_pollutant,
                            pollutant_count = EXCLUDED.pollutant_count,
                            is_valid_aqi = EXCLUDED.is_valid_aqi,
                            collected_at = NOW();
                        """,
                        aqi_values,
                    )
            conn.commit()
        return len(pollutant_rows) + len(aqi_rows)

    def _upsert_sqlite(
        self,
        pollutant_rows: List[Dict[str, Any]],
        aqi_rows: List[Dict[str, Any]],
    ) -> int:
        now = _utc_now_iso()
        city_map: Dict[Tuple[str, str, str], int] = {}
        station_map: Dict[Tuple[int, str], int] = {}

        with self._sqlite_connect() as conn:
            for row in pollutant_rows + aqi_rows:
                city_key = (
                    row.get("country") or "India",
                    row["state"],
                    row["city"],
                )
                if city_key not in city_map:
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO cities (country, state, city, created_at)
                        VALUES (?, ?, ?, ?);
                        """,
                        (*city_key, now),
                    )
                    cid = conn.execute(
                        "SELECT id FROM cities WHERE country = ? AND state = ? AND city = ?;",
                        city_key,
                    ).fetchone()[0]
                    city_map[city_key] = int(cid)

                city_id = city_map[city_key]
                station_name = row["station"]
                station_key = (city_id, station_name)
                if station_key not in station_map:
                    conn.execute(
                        """
                        INSERT INTO monitoring_stations
                            (city_id, station_name, latitude, longitude, source_agency, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT (city_id, station_name)
                        DO UPDATE SET
                            latitude = COALESCE(excluded.latitude, monitoring_stations.latitude),
                            longitude = COALESCE(excluded.longitude, monitoring_stations.longitude),
                            updated_at = excluded.updated_at;
                        """,
                        (
                            city_id,
                            station_name,
                            row.get("latitude"),
                            row.get("longitude"),
                            _extract_agency(station_name),
                            now,
                            now,
                        ),
                    )
                    sid = conn.execute(
                        "SELECT id FROM monitoring_stations WHERE city_id = ? AND station_name = ?;",
                        station_key,
                    ).fetchone()[0]
                    station_map[station_key] = int(sid)

            for r in pollutant_rows:
                sid = station_map[
                    (
                        city_map[
                            (r.get("country") or "India", r["state"], r["city"])
                        ],
                        r["station"],
                    )
                ]
                conn.execute(
                    """
                    INSERT INTO pollutant_measurements (
                        station_id, recorded_at, reading_date, pollutant_id,
                        raw_pollutant, min_value, max_value, avg_value,
                        value_scale, data_origin, collected_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (station_id, recorded_at, pollutant_id, data_origin)
                    DO UPDATE SET
                        min_value = excluded.min_value,
                        max_value = excluded.max_value,
                        avg_value = excluded.avg_value,
                        value_scale = excluded.value_scale,
                        collected_at = excluded.collected_at;
                    """,
                    (
                        sid,
                        r["recorded_at"],
                        r["reading_date"],
                        r["pollutant_id"],
                        r.get("raw_pollutant"),
                        r.get("min_value"),
                        r.get("max_value"),
                        r.get("avg_value"),
                        r.get("value_scale", "cpcb_api_subindex"),
                        r.get("data_origin", "api_live"),
                        now,
                    ),
                )

            for r in aqi_rows:
                sid = station_map[
                    (
                        city_map[
                            (r.get("country") or "India", r["state"], r["city"])
                        ],
                        r["station"],
                    )
                ]
                conn.execute(
                    """
                    INSERT INTO air_quality_readings (
                        station_id, recorded_at, reading_date, aqi_calculated,
                        aqi_category, dominant_pollutant, pollutant_count,
                        is_valid_aqi, value_scale, data_origin, collected_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (station_id, recorded_at, data_origin)
                    DO UPDATE SET
                        aqi_calculated = excluded.aqi_calculated,
                        aqi_category = excluded.aqi_category,
                        dominant_pollutant = excluded.dominant_pollutant,
                        pollutant_count = excluded.pollutant_count,
                        is_valid_aqi = excluded.is_valid_aqi,
                        collected_at = excluded.collected_at;
                    """,
                    (
                        sid,
                        r["recorded_at"],
                        r["reading_date"],
                        r.get("aqi_calculated"),
                        r.get("aqi_category"),
                        r.get("dominant_pollutant"),
                        r.get("pollutant_count", 0),
                        1 if r.get("is_valid_aqi") else 0,
                        r.get("value_scale", "cpcb_api_subindex"),
                        r.get("data_origin", "api_live"),
                        now,
                    ),
                )
            conn.commit()
        return len(pollutant_rows) + len(aqi_rows)

    def fetch_pollutant_measurements(self) -> List[Dict[str, Any]]:
        """Retrieve normalized pollutant records joined with city and station metadata."""
        sql = """
            SELECT
                c.country,
                c.state,
                c.city,
                s.station_name AS station,
                s.latitude,
                s.longitude,
                p.recorded_at,
                p.reading_date,
                p.pollutant_id,
                p.raw_pollutant,
                p.min_value,
                p.max_value,
                p.avg_value,
                p.value_scale,
                p.data_origin,
                p.collected_at
            FROM pollutant_measurements p
            JOIN monitoring_stations s ON s.id = p.station_id
            JOIN cities c ON c.id = s.city_id
            ORDER BY p.reading_date DESC, c.city ASC, s.station_name ASC;
        """
        if self.backend == "postgres":
            with self._pg_connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(sql)
                    cols = [desc[0] for desc in cur.description]
                    return [dict(zip(cols, row)) for row in cur.fetchall()]

        with self._sqlite_connect() as conn:
            rows = conn.execute(sql).fetchall()
            return [dict(r) for r in rows]

    def fetch_last_successful_run(self) -> Optional[Dict[str, Any]]:
        sql = """
            SELECT started_at, finished_at, status, trigger_source,
                   records_fetched, records_cleaned, records_upserted
            FROM pipeline_runs
            WHERE status IN ('success', 'partial')
            ORDER BY id DESC
            LIMIT 1;
        """
        if self.backend == "postgres":
            with self._pg_connect() as conn:
                with conn.cursor() as cur:
                    cur.execute(sql)
                    row = cur.fetchone()
                    if not row:
                        return None
                    cols = [d[0] for d in cur.description]
                    return dict(zip(cols, row))

        with self._sqlite_connect() as conn:
            row = conn.execute(sql).fetchone()
            return dict(row) if row else None
