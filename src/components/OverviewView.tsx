import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  getAQIColor,
  type CitySummary,
  type CleaningStats,
  type StationAQIRecord,
} from '../lib/aqi';

interface OverviewViewProps {
  citySummaries: CitySummary[];
  stationScores: StationAQIRecord[];
  lastUpdated: string;
  sourceLabel: string;
  cleaningStats: CleaningStats;
  onSelectCity: (city: string) => void;
}

export function OverviewView({
  citySummaries,
  stationScores,
  lastUpdated,
  sourceLabel,
  cleaningStats,
  onSelectCity,
}: OverviewViewProps) {
  const validCities = citySummaries.filter((c) => c.aqiCalculated !== null);
  const highestAqi = validCities.length
    ? Math.max(...validCities.map((c) => c.aqiCalculated!))
    : null;
  const meanAqi = validCities.length
    ? Math.round(
        (validCities.reduce((acc, c) => acc + c.aqiCalculated!, 0) /
          validCities.length) *
          10,
      ) / 10
    : null;
  const mostPolluted = validCities[0] ?? null;
  const cleanest = validCities[validCities.length - 1] ?? null;

  const barData = [...validCities]
    .sort((a, b) => (a.aqiCalculated ?? 0) - (b.aqiCalculated ?? 0))
    .map((c) => ({
      city: c.city,
      aqi: c.aqiCalculated ?? 0,
      category: c.aqiCategory,
      dominant: c.dominantPollutant ?? 'N/A',
      stations: c.stationCount,
      color: getAQIColor(c.aqiCategory),
      label: `${c.aqiCalculated} · ${c.aqiCategory}`,
    }));

  const categoryCounts = new Map<string, number>();
  for (const s of stationScores) {
    categoryCounts.set(s.aqiCategory, (categoryCounts.get(s.aqiCategory) ?? 0) + 1);
  }
  const orderedCategories = [
    'Good',
    'Satisfactory',
    'Moderate',
    'Poor',
    'Very Poor',
    'Severe',
    'Insufficient Data',
  ];
  const distData = orderedCategories
    .filter((cat) => categoryCounts.has(cat))
    .map((cat) => ({
      category: cat,
      count: categoryCounts.get(cat) ?? 0,
      color: getAQIColor(cat),
    }));

  const hotspots = validCities.filter((c) => (c.aqiCalculated ?? 0) >= 201);

  return (
    <div className="space-y-8">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 bg-white border border-[#E2E8F0] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0]">
        <div className="p-5">
          <div className="text-xs font-medium text-[#64748B]">Cities Monitored</div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A] font-mono tabular-nums">
            {citySummaries.length}
          </div>
          <div className="mt-1 text-xs text-[#64748B] tabular-nums">
            {stationScores.length} station snapshots
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-[#64748B]">Highest City AQI</div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A] font-mono tabular-nums">
            {highestAqi ?? 'N/A'}
          </div>
          <div className="mt-1 text-xs text-[#64748B]">
            {mostPolluted ? mostPolluted.aqiCategory : 'Insufficient data'}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-[#64748B]">Average City AQI</div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A] font-mono tabular-nums">
            {meanAqi ?? 'N/A'}
          </div>
          <div className="mt-1 text-xs text-[#64748B]">
            {validCities.length} cities meet 3-pollutant rule
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-[#64748B]">Most Polluted City</div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A] truncate">
            {mostPolluted ? mostPolluted.city : 'N/A'}
          </div>
          <div className="mt-1 text-xs text-[#64748B]">
            {mostPolluted
              ? `Dominant: ${mostPolluted.dominantPollutant ?? 'N/A'}`
              : cleanest
                ? cleanest.city
                : 'Select filters'}
          </div>
        </div>
        <div className="p-5 col-span-2 lg:col-span-1">
          <div className="text-xs font-medium text-[#64748B]">Last Updated</div>
          <div className="mt-2 text-lg font-semibold tracking-tight text-[#0F172A] font-mono tabular-nums">
            {lastUpdated.slice(0, 10)}
          </div>
          <div className="mt-1 text-xs text-[#64748B] truncate">{sourceLabel}</div>
        </div>
      </div>

      {/* Data Provenance Line */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#475569] border-b border-[#E2E8F0] pb-4">
        <span>Observed source: CPCB via data.gov.in (3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69)</span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums">
          Cleaned {cleaningStats.cleanedCount} of {cleaningStats.rawCount} raw rows
          ({cleaningStats.droppedInvalidOrMissing} incomplete NA dropped,{' '}
          {cleaningStats.duplicatesRemoved} duplicates removed)
        </span>
        <span aria-hidden="true">·</span>
        <span>Composite AQI is calculated from worst pollutant sub-index</span>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-6 flex flex-col">
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Calculated CPCB AQI by City
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Ranked using the maximum sub-index rule across available pollutants. Click any bar to filter.
              </p>
            </div>
            <span className="text-xs font-mono text-[#64748B] whitespace-nowrap">
              0–500 scale
            </span>
          </div>

          {barData.length === 0 ? (
            <div className="flex-1 min-h-[280px] flex items-center justify-center text-sm text-[#64748B]">
              No cities match the active filters with valid AQI coverage.
            </div>
          ) : (
            <div className="h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={barData}
                  layout="vertical"
                  margin={{ top: 4, right: 112, left: 8, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    domain={[0, 500]}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    stroke="#CBD5E1"
                  />
                  <YAxis
                    type="category"
                    dataKey="city"
                    width={86}
                    tick={{ fontSize: 12, fill: '#0F172A', fontWeight: 500 }}
                    stroke="#CBD5E1"
                  />
                  <Tooltip
                    cursor={{ fill: '#F1F5F9' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="bg-[#0F172A] text-white text-xs rounded-md px-3 py-2 space-y-0.5">
                          <div className="font-semibold">{d.city}</div>
                          <div className="font-mono tabular-nums">
                            Calculated AQI: {d.aqi} ({d.category})
                          </div>
                          <div>Dominant pollutant: {d.dominant}</div>
                          <div className="text-slate-300">{d.stations} stations</div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="aqi"
                    radius={[0, 4, 4, 0]}
                    barSize={24}
                    onClick={(entry) => {
                      const city = (entry as { payload?: { city?: string } })?.payload?.city;
                      if (city) onSelectCity(city);
                    }}
                    className="cursor-pointer"
                  >
                    {barData.map((entry) => (
                      <Cell key={entry.city} fill={entry.color} />
                    ))}
                    <LabelList
                      dataKey="label"
                      position="right"
                      style={{
                        fontSize: 11,
                        fill: '#334155',
                        fontFamily: 'IBM Plex Mono, monospace',
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-6 flex flex-col">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#0F172A]">
              CPCB Category Distribution
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Station snapshot counts mapped to official CPCB air quality bands.
            </p>
          </div>
          {distData.length === 0 ? (
            <div className="flex-1 min-h-[280px] flex items-center justify-center text-sm text-[#64748B]">
              No station records match the selected filters.
            </div>
          ) : (
            <div className="h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={distData}
                  margin={{ top: 16, right: 12, left: 0, bottom: 28 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="category"
                    tick={{ fontSize: 11, fill: '#334155' }}
                    angle={-20}
                    textAnchor="end"
                    interval={0}
                    stroke="#CBD5E1"
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    stroke="#CBD5E1"
                  />
                  <Tooltip
                    cursor={{ fill: '#F1F5F9' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="bg-[#0F172A] text-white text-xs rounded-md px-3 py-2">
                          <div className="font-semibold">{d.category}</div>
                          <div className="font-mono tabular-nums">
                            {d.count} station snapshot(s)
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={44}>
                    {distData.map((entry) => (
                      <Cell key={entry.category} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Hotspots Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Pollution Hotspots (AQI 201 or Higher)
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Cities classified as Poor, Very Poor, or Severe under official CPCB thresholds.
            </p>
          </div>
          <span className="text-xs font-mono text-[#64748B] tabular-nums">
            {hotspots.length} flagged
          </span>
        </div>

        {hotspots.length === 0 ? (
          <div className="px-6 py-8 text-sm text-[#64748B]">
            No cities in the current filter selection reached the Poor (201+) threshold.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-6">City</th>
                  <th className="py-3 px-4">State</th>
                  <th className="py-3 px-4 text-right">Calculated AQI</th>
                  <th className="py-3 px-4">CPCB Category</th>
                  <th className="py-3 px-4">Dominant Pollutant</th>
                  <th className="py-3 px-6 text-right">Stations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {hotspots.map((city) => (
                  <tr
                    key={city.city}
                    onClick={() => onSelectCity(city.city)}
                    className="hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-6 font-medium text-[#0F172A]">{city.city}</td>
                    <td className="py-3 px-4 text-[#475569]">{city.state}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-[#0F172A]">
                      {city.aqiCalculated}
                    </td>
                    <td
                      className="py-3 px-4 font-medium"
                      style={{ color: getAQIColor(city.aqiCategory) }}
                    >
                      {city.aqiCategory}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#334155]">
                      {city.dominantPollutant ?? 'N/A'}
                    </td>
                    <td className="py-3 px-6 text-right font-mono tabular-nums text-[#475569]">
                      {city.stationCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
