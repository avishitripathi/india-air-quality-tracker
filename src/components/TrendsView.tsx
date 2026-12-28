import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Upload } from 'lucide-react';
import {
  MONTH_TO_SEASON,
  getAQICategory,
  getAQIColor,
  type StationAQIRecord,
  type SufficiencyReport,
} from '../lib/aqi';

interface TrendsViewProps {
  stationScores: StationAQIRecord[];
  sufficiency: SufficiencyReport;
  onTriggerCsvUpload: () => void;
  onDownloadTemplate: () => void;
}

const LINE_COLORS = [
  '#0F766E',
  '#1D4ED8',
  '#B45309',
  '#DC2626',
  '#475569',
  '#4D7C0F',
  '#6D28D9',
  '#0369A1',
  '#9A3412',
];

export function TrendsView({
  stationScores,
  sufficiency,
  onTriggerCsvUpload,
  onDownloadTemplate,
}: TrendsViewProps) {
  // Build daily city averages for time series when history exists
  const dailyMap = new Map<string, Record<string, number[]>>();
  const citiesSet = new Set<string>();
  const seasonBuckets = new Map<string, { sum: number; count: number; days: Set<string> }>();

  for (const s of stationScores) {
    if (!s.isValidAqi || s.aqiCalculated === null) continue;
    citiesSet.add(s.city);
    if (!dailyMap.has(s.readingDate)) dailyMap.set(s.readingDate, {});
    const cityBucket = dailyMap.get(s.readingDate)!;
    if (!cityBucket[s.city]) cityBucket[s.city] = [];
    cityBucket[s.city].push(s.aqiCalculated);

    const month = Number(s.readingDate.slice(5, 7));
    const season = MONTH_TO_SEASON[month];
    if (season) {
      if (!seasonBuckets.has(season)) {
        seasonBuckets.set(season, { sum: 0, count: 0, days: new Set() });
      }
      const sb = seasonBuckets.get(season)!;
      sb.sum += s.aqiCalculated;
      sb.count += 1;
      sb.days.add(s.readingDate);
    }
  }

  const cities = Array.from(citiesSet).sort().slice(0, 6);
  const dailySeries = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, bucket]) => {
      const point: Record<string, string | number> = { date };
      for (const city of cities) {
        const vals = bucket[city];
        if (vals?.length) {
          point[city] = Math.round(vals.reduce((x, y) => x + y, 0) / vals.length);
        }
      }
      return point;
    });

  const seasonalData = Array.from(seasonBuckets.entries())
    .map(([season, stats]) => {
      const avg = Math.round((stats.sum / stats.count) * 10) / 10;
      const category = getAQICategory(avg);
      return {
        season,
        avgAqi: avg,
        days: stats.days.size,
        category,
        color: getAQIColor(category),
      };
    })
    .sort((a, b) => b.avgAqi - a.avgAqi);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E8F0] pb-4">
        <div>
          <h2 className="text-lg font-semibold text-[#0F172A]">
            Historical, Seasonal & Year-over-Year Trends
          </h2>
          <p className="text-xs text-[#64748B] mt-1">
            Date span loaded:{' '}
            <span className="font-mono text-[#334155]">
              {sufficiency.dateMin ?? '—'} to {sufficiency.dateMax ?? '—'}
            </span>{' '}
            ({sufficiency.distinctDays} day(s) · {sufficiency.distinctMonths} month(s) ·{' '}
            {sufficiency.distinctYears} year(s))
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV Template
          </button>
          <button
            onClick={onTriggerCsvUpload}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Historical CSV
          </button>
        </div>
      </div>

      {/* Data Sufficiency Gate */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E2E8F0] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0]">
        {[
          {
            label: 'Daily Trend (>= 7 days)',
            ready: sufficiency.supportsDailyTrend,
            detail: `${sufficiency.distinctDays} / 7 days`,
          },
          {
            label: 'Monthly Trend (>= 3 months)',
            ready: sufficiency.supportsMonthlyTrend,
            detail: `${sufficiency.distinctMonths} / 3 months`,
          },
          {
            label: 'Seasonal Analysis (>= 45d, 2 seasons)',
            ready: sufficiency.supportsSeasonalAnalysis,
            detail: `${sufficiency.distinctSeasons} / 2 seasons`,
          },
          {
            label: 'Year-over-Year (>= 180d, 2 years)',
            ready: sufficiency.supportsYoyAnalysis,
            detail: `${sufficiency.distinctYears} / 2 years`,
          },
        ].map((gate) => (
          <div key={gate.label} className="p-4">
            <div className="text-xs text-[#64748B]">{gate.label}</div>
            <div
              className={`mt-1.5 text-sm font-semibold ${
                gate.ready ? 'text-[#15803D]' : 'text-[#B45309]'
              }`}
            >
              {gate.ready ? 'Ready' : 'Insufficient data'}
            </div>
            <div className="mt-0.5 text-xs font-mono tabular-nums text-[#64748B]">
              {gate.detail}
            </div>
          </div>
        ))}
      </div>

      {sufficiency.supportsDailyTrend && (
        <>
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-6">
            <h3 className="text-base font-semibold text-[#0F172A] mb-1">
              Daily Mean Calculated AQI Over Time
            </h3>
            <p className="text-xs text-[#64748B] mb-4">
              Showing up to 6 selected cities with valid station coverage.
            </p>
            <div className="h-[360px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailySeries} margin={{ top: 8, right: 20, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} stroke="#CBD5E1" />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} stroke="#CBD5E1" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      border: 'none',
                      borderRadius: 6,
                      fontSize: 12,
                      color: '#F8FAFC',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {cities.map((city, idx) => (
                    <Line
                      key={city}
                      type="monotone"
                      dataKey={city}
                      stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                      strokeWidth={2}
                      dot={dailySeries.length <= 35}
                      connectNulls
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {sufficiency.supportsSeasonalAnalysis && seasonalData.length > 0 && (
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-6">
              <h3 className="text-base font-semibold text-[#0F172A] mb-1">
                Seasonal Average AQI (IMD Classification)
              </h3>
              <p className="text-xs text-[#64748B] mb-4">
                Grouped across Winter (Dec–Feb), Summer (Mar–May), Monsoon (Jun–Sep), and Post-Monsoon (Oct–Nov).
              </p>
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={seasonalData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="season" tick={{ fontSize: 12, fill: '#0F172A' }} stroke="#CBD5E1" />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} stroke="#CBD5E1" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        border: 'none',
                        borderRadius: 6,
                        fontSize: 12,
                        color: '#F8FAFC',
                      }}
                    />
                    <Bar dataKey="avgAqi" radius={[4, 4, 0, 0]} maxBarSize={64}>
                      {seasonalData.map((entry) => (
                        <Cell key={entry.season} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
