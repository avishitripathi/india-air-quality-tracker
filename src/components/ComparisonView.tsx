import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpDown } from 'lucide-react';
import { computePctChange, getAQIColor, type CitySummary } from '../lib/aqi';

interface ComparisonViewProps {
  citySummaries: CitySummary[];
  selectedPollutants: string[];
}

const POLLUTANT_COLORS: Record<string, string> = {
  'PM2.5': '#0F766E',
  PM10: '#1D4ED8',
  NO2: '#B45309',
  SO2: '#DC2626',
  CO: '#475569',
  O3: '#4D7C0F',
  NH3: '#6D28D9',
};

type SortKey = 'city' | 'aqiCalculated' | 'stationCount';

export function ComparisonView({
  citySummaries,
  selectedPollutants,
}: ComparisonViewProps) {
  const [sortKey, setSortKey] = useState<SortKey>('aqiCalculated');
  const [sortAsc, setSortAsc] = useState(false);

  const sorted = useMemo(() => {
    const copy = [...citySummaries];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'city') cmp = a.city.localeCompare(b.city);
      else if (sortKey === 'stationCount') cmp = a.stationCount - b.stationCount;
      else cmp = (a.aqiCalculated ?? -1) - (b.aqiCalculated ?? -1);
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  }, [citySummaries, sortKey, sortAsc]);

  const chartData = citySummaries.map((c) => {
    const row: Record<string, string | number> = { city: c.city };
    for (const pol of selectedPollutants) {
      row[pol] = c.pollutantMeans[pol] ?? 0;
    }
    return row;
  });

  const valid = citySummaries.filter((c) => c.aqiCalculated !== null);
  const highest = valid[0] ?? null;
  const lowest = valid[valid.length - 1] ?? null;
  const spreadPct =
    highest && lowest
      ? computePctChange(lowest.aqiCalculated, highest.aqiCalculated)
      : null;

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else {
      setSortKey(key);
      setSortAsc(key === 'city');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[#E2E8F0] pb-4">
        <div>
          <h2 className="text-lg font-semibold text-[#0F172A]">
            City-Wise AQI & Pollutant Comparison
          </h2>
          <p className="text-xs text-[#64748B] mt-1">
            Compare average observed pollutant values and calculated composite AQI across selected Indian cities.
          </p>
        </div>
        {highest && lowest && highest.city !== lowest.city && (
          <div className="text-xs text-[#334155] font-mono tabular-nums">
            Cleanest: {lowest.city} ({lowest.aqiCalculated}) · Most polluted: {highest.city} (
            {highest.aqiCalculated})
            {spreadPct !== null ? ` · Spread: +${spreadPct}%` : ''}
          </div>
        )}
      </div>

      {/* Grouped Pollutant Comparison Chart */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-6">
        <h3 className="text-base font-semibold text-[#0F172A] mb-1">
          Mean Pollutant Values by City
        </h3>
        <p className="text-xs text-[#64748B] mb-4">
          Use the pollutant toggles in the filter panel to focus on specific pollutants.
        </p>
        {chartData.length === 0 || selectedPollutants.length === 0 ? (
          <div className="h-[320px] flex items-center justify-center text-sm text-[#64748B]">
            Select at least one city and one pollutant to display comparison bars.
          </div>
        ) : (
          <div className="h-[360px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="city"
                  tick={{ fontSize: 12, fill: '#0F172A' }}
                  stroke="#CBD5E1"
                />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} stroke="#CBD5E1" />
                <Tooltip
                  cursor={{ fill: '#F1F5F9' }}
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: 'none',
                    borderRadius: 6,
                    fontSize: 12,
                    color: '#F8FAFC',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {selectedPollutants.map((pol) => (
                  <Bar
                    key={pol}
                    dataKey={pol}
                    fill={POLLUTANT_COLORS[pol] ?? '#0F766E'}
                    radius={[2, 2, 0, 0]}
                    maxBarSize={24}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Sortable Ranking Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0]">
          <h3 className="text-base font-semibold text-[#0F172A]">City Rankings Table</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                <th className="py-3 px-6">
                  <button
                    onClick={() => toggleSort('city')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer"
                  >
                    City
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4">State</th>
                <th className="py-3 px-4 text-right">
                  <button
                    onClick={() => toggleSort('aqiCalculated')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer"
                  >
                    AQI
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Dominant</th>
                <th className="py-3 px-4 text-right">PM2.5</th>
                <th className="py-3 px-4 text-right">PM10</th>
                <th className="py-3 px-4 text-right">
                  <button
                    onClick={() => toggleSort('stationCount')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer"
                  >
                    Stations
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-6">Origin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-sm">
              {sorted.map((c) => (
                <tr key={c.city} className="hover:bg-[#F8FAFC] transition-colors">
                  <td className="py-3 px-6 font-medium text-[#0F172A]">{c.city}</td>
                  <td className="py-3 px-4 text-[#475569]">{c.state}</td>
                  <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-[#0F172A]">
                    {c.aqiCalculated ?? '—'}
                  </td>
                  <td
                    className="py-3 px-4 font-medium"
                    style={{ color: getAQIColor(c.aqiCategory) }}
                  >
                    {c.aqiCategory}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-[#334155]">
                    {c.dominantPollutant ?? '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#334155]">
                    {c.pollutantMeans['PM2.5'] ?? '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#334155]">
                    {c.pollutantMeans['PM10'] ?? '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569]">
                    {c.stationCount}
                  </td>
                  <td className="py-3 px-6 text-xs text-[#64748B]">
                    {c.dataOrigins.join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
