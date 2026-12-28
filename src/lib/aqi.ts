export type DataOrigin = 'api_live' | 'api_snapshot' | 'csv_import';
export type ValueScale = 'cpcb_api_subindex' | 'raw_concentration';

export interface RawCPCBRecord {
  country?: string;
  state?: string;
  city?: string;
  station?: string;
  last_update?: string;
  date?: string;
  latitude?: string | number | null;
  longitude?: string | number | null;
  pollutant_id?: string;
  min_value?: string | number | null;
  max_value?: string | number | null;
  avg_value?: string | number | null;
  pollutant_min?: string | number | null;
  pollutant_max?: string | number | null;
  pollutant_avg?: string | number | null;
  value_scale?: string;
}

export interface CleanedMeasurement {
  country: string;
  state: string;
  city: string;
  station: string;
  latitude: number | null;
  longitude: number | null;
  recordedAt: string; // ISO UTC
  readingDate: string; // YYYY-MM-DD (IST)
  pollutantId: string;
  rawPollutant: string;
  minValue: number | null;
  maxValue: number | null;
  avgValue: number | null;
  valueScale: ValueScale;
  dataOrigin: DataOrigin;
}

export interface AQICategoryDef {
  name: string;
  low: number;
  high: number;
  color: string;
  bgClass: string;
  textClass: string;
  healthImpact: string;
}

export interface CleaningStats {
  rawCount: number;
  droppedInvalidOrMissing: number;
  duplicatesRemoved: number;
  cleanedCount: number;
}

export interface StationAQIRecord {
  country: string;
  state: string;
  city: string;
  station: string;
  latitude: number | null;
  longitude: number | null;
  recordedAt: string;
  readingDate: string;
  aqiCalculated: number | null;
  aqiCategory: string;
  dominantPollutant: string | null;
  pollutantCount: number;
  isValidAqi: boolean;
  valueScale: ValueScale;
  dataOrigin: DataOrigin;
  subIndices: Record<string, number>;
}

export interface CitySummary {
  city: string;
  state: string;
  stationCount: number;
  observationDays: number;
  aqiCalculated: number | null;
  aqiCategory: string;
  dominantPollutant: string | null;
  pollutantCount: number;
  isValidAqi: boolean;
  pollutantMeans: Record<string, number>;
  dataOrigins: DataOrigin[];
}

export interface SufficiencyReport {
  distinctDays: number;
  distinctMonths: number;
  distinctYears: number;
  distinctSeasons: number;
  dateMin: string | null;
  dateMax: string | null;
  supportsDailyTrend: boolean;
  supportsMonthlyTrend: boolean;
  supportsSeasonalAnalysis: boolean;
  supportsYoyAnalysis: boolean;
}

export const TARGET_CITIES = [
  'Delhi',
  'Mumbai',
  'Kolkata',
  'Bengaluru',
  'Chennai',
  'Hyderabad',
  'Lucknow',
  'Bhopal',
  'Prayagraj',
] as const;

export const SUPPORTED_POLLUTANTS = [
  'PM2.5',
  'PM10',
  'NO2',
  'SO2',
  'CO',
  'O3',
  'NH3',
] as const;

export const CPCB_CATEGORIES: AQICategoryDef[] = [
  {
    name: 'Good',
    low: 0,
    high: 50,
    color: '#15803D',
    bgClass: 'bg-[#15803D]',
    textClass: 'text-[#15803D]',
    healthImpact: 'Minimal impact.',
  },
  {
    name: 'Satisfactory',
    low: 51,
    high: 100,
    color: '#4D7C0F',
    bgClass: 'bg-[#4D7C0F]',
    textClass: 'text-[#4D7C0F]',
    healthImpact: 'Minor breathing discomfort to sensitive people.',
  },
  {
    name: 'Moderate',
    low: 101,
    high: 200,
    color: '#B45309',
    bgClass: 'bg-[#B45309]',
    textClass: 'text-[#B45309]',
    healthImpact:
      'Breathing discomfort to people with lung or heart disease, children, and older adults.',
  },
  {
    name: 'Poor',
    low: 201,
    high: 300,
    color: '#C2410C',
    bgClass: 'bg-[#C2410C]',
    textClass: 'text-[#C2410C]',
    healthImpact: 'Breathing discomfort to most people on prolonged exposure.',
  },
  {
    name: 'Very Poor',
    low: 301,
    high: 400,
    color: '#DC2626',
    bgClass: 'bg-[#DC2626]',
    textClass: 'text-[#DC2626]',
    healthImpact: 'Respiratory illness on prolonged exposure.',
  },
  {
    name: 'Severe',
    low: 401,
    high: 500,
    color: '#7F1D1D',
    bgClass: 'bg-[#7F1D1D]',
    textClass: 'text-[#7F1D1D]',
    healthImpact:
      'Affects healthy people and seriously impacts those with existing diseases.',
  },
];

const POLLUTANT_ALIAS_MAP: Record<string, string> = {
  'PM2.5': 'PM2.5',
  PM25: 'PM2.5',
  PM10: 'PM10',
  NO2: 'NO2',
  SO2: 'SO2',
  CO: 'CO',
  OZONE: 'O3',
  O3: 'O3',
  NH3: 'NH3',
  PB: 'Pb',
};

const CPCB_BREAKPOINTS: Record<string, Array<[number, number, number, number]>> = {
  'PM2.5': [
    [0, 30, 0, 50],
    [30, 60, 51, 100],
    [60, 90, 101, 200],
    [90, 120, 201, 300],
    [120, 250, 301, 400],
    [250, 380, 401, 500],
  ],
  PM10: [
    [0, 50, 0, 50],
    [50, 100, 51, 100],
    [100, 250, 101, 200],
    [250, 350, 201, 300],
    [350, 430, 301, 400],
    [430, 510, 401, 500],
  ],
  NO2: [
    [0, 40, 0, 50],
    [40, 80, 51, 100],
    [80, 180, 101, 200],
    [180, 280, 201, 300],
    [280, 400, 301, 400],
    [400, 520, 401, 500],
  ],
  O3: [
    [0, 50, 0, 50],
    [50, 100, 51, 100],
    [100, 168, 101, 200],
    [168, 208, 201, 300],
    [208, 748, 301, 400],
    [748, 900, 401, 500],
  ],
  CO: [
    [0.0, 1.0, 0, 50],
    [1.0, 2.0, 51, 100],
    [2.0, 10.0, 101, 200],
    [10.0, 17.0, 201, 300],
    [17.0, 34.0, 301, 400],
    [34.0, 50.0, 401, 500],
  ],
  SO2: [
    [0, 40, 0, 50],
    [40, 80, 51, 100],
    [80, 380, 101, 200],
    [380, 800, 201, 300],
    [800, 1600, 301, 400],
    [1600, 2400, 401, 500],
  ],
  NH3: [
    [0, 200, 0, 50],
    [200, 400, 51, 100],
    [400, 800, 101, 200],
    [800, 1200, 201, 300],
    [1200, 1800, 301, 400],
    [1800, 2400, 401, 500],
  ],
};

export const MONTH_TO_SEASON: Record<number, string> = {
  12: 'Winter (Dec–Feb)',
  1: 'Winter (Dec–Feb)',
  2: 'Winter (Dec–Feb)',
  3: 'Summer (Mar–May)',
  4: 'Summer (Mar–May)',
  5: 'Summer (Mar–May)',
  6: 'Monsoon (Jun–Sep)',
  7: 'Monsoon (Jun–Sep)',
  8: 'Monsoon (Jun–Sep)',
  9: 'Monsoon (Jun–Sep)',
  10: 'Post-Monsoon (Oct–Nov)',
  11: 'Post-Monsoon (Oct–Nov)',
};

const MISSING_TOKENS = new Set(['', 'na', 'n/a', 'null', 'none', 'nan', '-', '--', 'bdl']);

export function parseNumeric(value: unknown): number | null {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value).trim();
  if (MISSING_TOKENS.has(text.toLowerCase())) return null;
  const num = Number(text.replace(/,/g, ''));
  return Number.isFinite(num) ? num : null;
}

export function normalizePollutant(raw: unknown): string | null {
  if (!raw) return null;
  const key = String(raw).trim().toUpperCase();
  if (!key) return null;
  return POLLUTANT_ALIAS_MAP[key] || key;
}

function cleanLocation(raw: unknown): string {
  if (!raw) return '';
  return String(raw).replace(/_/g, ' ').trim().replace(/\s+/g, ' ');
}

export function parseCPCBTimestamp(raw: unknown): { utcIso: string; istDate: string } | null {
  if (!raw) return null;
  const text = String(raw).trim();
  if (MISSING_TOKENS.has(text.toLowerCase())) return null;

  // Match DD-MM-YYYY HH:MM:SS or DD-MM-YYYY or DD/MM/YYYY
  const dmy = text.match(/^(\d{2})[-/](\d{2})[-/](\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dmy) {
    const [, dd, mm, yyyy, hh = '12', min = '00', ss = '00'] = dmy;
    const istIso = `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}+05:30`;
    const dt = new Date(istIso);
    if (!Number.isNaN(dt.getTime())) {
      return { utcIso: dt.toISOString(), istDate: `${yyyy}-${mm}-${dd}` };
    }
  }

  // Match YYYY-MM-DD (optional time)
  const ymd = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?(Z)?)?$/);
  if (ymd) {
    const [, yyyy, mm, dd, hh = '12', min = '00', ss = '00', z] = ymd;
    const iso = z
      ? `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}Z`
      : `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}+05:30`;
    const dt = new Date(iso);
    if (!Number.isNaN(dt.getTime())) {
      return { utcIso: dt.toISOString(), istDate: `${yyyy}-${mm}-${dd}` };
    }
  }

  return null;
}

export function getAQICategory(aqi: number | null): string {
  if (aqi === null || !Number.isFinite(aqi)) return 'Insufficient Data';
  const rounded = Math.round(aqi);
  for (const cat of CPCB_CATEGORIES) {
    if (rounded <= cat.high) return cat.name;
  }
  return 'Severe';
}

export function getAQIColor(category: string): string {
  return CPCB_CATEGORIES.find((c) => c.name === category)?.color ?? '#64748B';
}

export function calculateSubIndex(pollutantId: string, concentration: number): number | null {
  if (!Number.isFinite(concentration) || concentration < 0) return null;
  const bps = CPCB_BREAKPOINTS[pollutantId];
  if (!bps) return null;
  for (const [cLow, cHigh, iLow, iHigh] of bps) {
    if (concentration <= cHigh) {
      const val = ((iHigh - iLow) / (cHigh - cLow)) * (concentration - cLow) + iLow;
      return Math.round(Math.max(0, Math.min(500, val)));
    }
  }
  return 500;
}

export function computeCompositeAQI(
  pollutantValues: Record<string, number>,
  valueScale: ValueScale = 'cpcb_api_subindex',
  enforceMinimumRule = true,
) {
  const subIndices: Record<string, number> = {};
  for (const [polId, rawVal] of Object.entries(pollutantValues)) {
    if (!Number.isFinite(rawVal) || rawVal < 0) continue;
    const idx =
      valueScale === 'raw_concentration'
        ? calculateSubIndex(polId, rawVal)
        : Math.round(Math.max(0, Math.min(500, rawVal)));
    if (idx !== null) subIndices[polId] = idx;
  }

  const entries = Object.entries(subIndices);
  const hasPm = 'PM2.5' in subIndices || 'PM10' in subIndices;
  const valid = enforceMinimumRule ? entries.length >= 3 && hasPm : entries.length >= 1;

  if (!entries.length || !valid) {
    return {
      aqiCalculated: null,
      aqiCategory: 'Insufficient Data',
      dominantPollutant: null,
      pollutantCount: entries.length,
      isValidAqi: false,
      subIndices,
    };
  }

  let dominantPollutant = entries[0][0];
  let maxIdx = entries[0][1];
  for (const [pol, idx] of entries) {
    if (idx > maxIdx) {
      maxIdx = idx;
      dominantPollutant = pol;
    }
  }

  return {
    aqiCalculated: maxIdx,
    aqiCategory: getAQICategory(maxIdx),
    dominantPollutant,
    pollutantCount: entries.length,
    isValidAqi: true,
    subIndices,
  };
}

export function cleanRawRecords(
  rawRecords: RawCPCBRecord[],
  dataOrigin: DataOrigin = 'api_snapshot',
  defaultScale: ValueScale = 'cpcb_api_subindex',
): { rows: CleanedMeasurement[]; stats: CleaningStats } {
  const stats: CleaningStats = {
    rawCount: 0,
    droppedInvalidOrMissing: 0,
    duplicatesRemoved: 0,
    cleanedCount: 0,
  };

  const map = new Map<string, CleanedMeasurement>();

  for (const raw of rawRecords) {
    stats.rawCount += 1;
    const city = cleanLocation(raw.city);
    const state = cleanLocation(raw.state) || city;
    const station = cleanLocation(raw.station) || `${city} - Central Station`;
    const country = cleanLocation(raw.country) || 'India';
    const rawPollutant = String(raw.pollutant_id ?? '').trim();
    const pollutantId = normalizePollutant(rawPollutant);
    const parsedTime = parseCPCBTimestamp(raw.last_update ?? raw.date);

    if (!city || !state || !pollutantId || !parsedTime) {
      stats.droppedInvalidOrMissing += 1;
      continue;
    }

    let avgValue = parseNumeric('avg_value' in raw ? raw.avg_value : raw.pollutant_avg);
    let minValue = parseNumeric('min_value' in raw ? raw.min_value : raw.pollutant_min);
    let maxValue = parseNumeric('max_value' in raw ? raw.max_value : raw.pollutant_max);

    if (avgValue !== null && avgValue < 0) avgValue = null;
    if (minValue !== null && minValue < 0) minValue = null;
    if (maxValue !== null && maxValue < 0) maxValue = null;

    if (avgValue === null && minValue === null && maxValue === null) {
      stats.droppedInvalidOrMissing += 1;
      continue;
    }

    let lat = parseNumeric(raw.latitude);
    let lon = parseNumeric(raw.longitude);
    if (lat !== null && (lat < 6 || lat > 38)) lat = null;
    if (lon !== null && (lon < 68 || lon > 98)) lon = null;

    const valueScale: ValueScale =
      raw.value_scale === 'raw_concentration' ? 'raw_concentration' : defaultScale;

    const key = `${city}|${station}|${parsedTime.utcIso}|${pollutantId}|${dataOrigin}`;
    if (map.has(key)) stats.duplicatesRemoved += 1;

    map.set(key, {
      country,
      state,
      city,
      station,
      latitude: lat,
      longitude: lon,
      recordedAt: parsedTime.utcIso,
      readingDate: parsedTime.istDate,
      pollutantId,
      rawPollutant,
      minValue,
      maxValue,
      avgValue,
      valueScale,
      dataOrigin,
    });
  }

  const rows = Array.from(map.values());
  stats.cleanedCount = rows.length;
  return { rows, stats };
}

export function computeStationScores(rows: CleanedMeasurement[]): StationAQIRecord[] {
  const groups = new Map<
    string,
    { meta: Omit<StationAQIRecord, 'aqiCalculated' | 'aqiCategory' | 'dominantPollutant' | 'pollutantCount' | 'isValidAqi' | 'subIndices'>; values: Record<string, number> }
  >();

  for (const r of rows) {
    if (r.avgValue === null) continue;
    const key = `${r.state}|${r.city}|${r.station}|${r.recordedAt}|${r.dataOrigin}`;
    if (!groups.has(key)) {
      groups.set(key, {
        meta: {
          country: r.country,
          state: r.state,
          city: r.city,
          station: r.station,
          latitude: r.latitude,
          longitude: r.longitude,
          recordedAt: r.recordedAt,
          readingDate: r.readingDate,
          valueScale: r.valueScale,
          dataOrigin: r.dataOrigin,
        },
        values: {},
      });
    }
    groups.get(key)!.values[r.pollutantId] = r.avgValue;
  }

  const result: StationAQIRecord[] = [];
  for (const { meta, values } of groups.values()) {
    const scored = computeCompositeAQI(values, meta.valueScale, true);
    result.push({ ...meta, ...scored });
  }
  return result.sort((a, b) => (b.aqiCalculated ?? -1) - (a.aqiCalculated ?? -1));
}

export function summarizeCities(rows: CleanedMeasurement[]): CitySummary[] {
  const grouped = new Map<
    string,
    {
      state: string;
      stations: Set<string>;
      dates: Set<string>;
      origins: Set<DataOrigin>;
      valueScale: ValueScale;
      pollutants: Map<string, number[]>;
    }
  >();

  for (const r of rows) {
    if (r.avgValue === null) continue;
    if (!grouped.has(r.city)) {
      grouped.set(r.city, {
        state: r.state,
        stations: new Set(),
        dates: new Set(),
        origins: new Set(),
        valueScale: r.valueScale,
        pollutants: new Map(),
      });
    }
    const g = grouped.get(r.city)!;
    g.stations.add(r.station);
    g.dates.add(r.readingDate);
    g.origins.add(r.dataOrigin);
    if (!g.pollutants.has(r.pollutantId)) g.pollutants.set(r.pollutantId, []);
    g.pollutants.get(r.pollutantId)!.push(r.avgValue);
  }

  const summaries: CitySummary[] = [];
  for (const [city, g] of grouped.entries()) {
    const pollutantMeans: Record<string, number> = {};
    for (const [pol, vals] of g.pollutants.entries()) {
      const avg = vals.reduce((acc, v) => acc + v, 0) / vals.length;
      pollutantMeans[pol] = Math.round(avg * 10) / 10;
    }
    const scored = computeCompositeAQI(pollutantMeans, g.valueScale, true);
    summaries.push({
      city,
      state: g.state,
      stationCount: g.stations.size,
      observationDays: g.dates.size,
      aqiCalculated: scored.aqiCalculated,
      aqiCategory: scored.aqiCategory,
      dominantPollutant: scored.dominantPollutant,
      pollutantCount: scored.pollutantCount,
      isValidAqi: scored.isValidAqi,
      pollutantMeans,
      dataOrigins: Array.from(g.origins).sort(),
    });
  }

  return summaries.sort((a, b) => (b.aqiCalculated ?? -1) - (a.aqiCalculated ?? -1));
}

export function assessSufficiency(rows: CleanedMeasurement[]): SufficiencyReport {
  const dates = Array.from(new Set(rows.map((r) => r.readingDate))).sort();
  const months = new Set(dates.map((d) => d.slice(0, 7)));
  const years = new Set(dates.map((d) => d.slice(0, 4)));
  const seasons = new Set(dates.map((d) => MONTH_TO_SEASON[Number(d.slice(5, 7))]));

  return {
    distinctDays: dates.length,
    distinctMonths: months.size,
    distinctYears: years.size,
    distinctSeasons: seasons.size,
    dateMin: dates[0] ?? null,
    dateMax: dates[dates.length - 1] ?? null,
    supportsDailyTrend: dates.length >= 7,
    supportsMonthlyTrend: months.size >= 3,
    supportsSeasonalAnalysis: seasons.size >= 2 && dates.length >= 45,
    supportsYoyAnalysis: years.size >= 2 && dates.length >= 180,
  };
}

export function computePctChange(prev: number | null, curr: number | null): number | null {
  if (prev === null || curr === null || prev === 0) return null;
  return Math.round(((curr - prev) / prev) * 1000) / 10;
}

export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}
