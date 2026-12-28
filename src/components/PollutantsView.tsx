import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CleanedMeasurement, StationAQIRecord } from '../lib/aqi';

interface PollutantsViewProps {
  rows: CleanedMeasurement[];
  stationScores: StationAQIRecord[];
}

const POL_PALETTE = [
  '#0F766E',
  '#1D4ED8',
  '#B45309',
  '#DC2626',
  '#475569',
  '#4D7C0F',
  '#6D28D9',
];

export function PollutantsView({ rows, stationScores }: PollutantsViewProps) {
  const polStats = new Map<string, { vals: number[]; min: number; max: number }>();
  for (const r of rows) {
    if (r.avgValue === null) continue;
    if (!polStats.has(r.pollutantId)) {
      polStats.set(r.pollutantId, { vals: [], min: r.avgValue, max: r.avgValue });
    }
    const bucket = polStats.get(r.pollutantId)!;
    bucket.vals.push(r.avgValue);
    bucket.min = Math.min(bucket.min, r.minValue ?? r.avgValue);
    bucket.max = Math.max(bucket.max, r.maxValue ?? r.avgValue);
  }

  const avgChart = Array.from(polStats.entries())
    .map(([pollutant, b]) => ({
      pollutant,
      mean: Math.round((b.vals.reduce((x, y) => x + y, 0) / b.vals.length) * 10) / 10,
      min: Math.round(b.min * 10) / 10,
      max: Math.round(b.max * 10) / 10,
      count: b.vals.length,
    }))
    .sort((a, b) => b.mean - a.mean);

  const domCounts = new Map<string, number>();
  for (const s of stationScores) {
    if (s.dominantPollutant) {
      domCounts.set(
        s.dominantPollutant,
        (domCounts.get(s.dominantPollutant) ?? 0) + 1,
      );
    }
  }
  const domTotal = Array.from(domCounts.values()).reduce((a, b) => a + b, 0);
  const dominantRows = Array.from(domCounts.entries())
    .map(([pollutant, count]) => ({
      pollutant,
      count,
      share: domTotal ? Math.round((count / domTotal) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count);

  return (
    <div className="space-y-8">
      <div className="border-b border-[#E2E8F0] pb-4">
        <h2 className="text-lg font-semibold text-[#0F172A]">
          Pollutant Breakdown & Dominance Analysis
        </h2>
        <p className="text-xs text-[#64748B] mt-1">
          Inspect PM2.5, PM10, NO2, SO2, CO, O3, and NH3 distributions and identify which pollutants drive poor air quality.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-6">
          <h3 className="text-base font-semibold text-[#0F172A] mb-1">
            National Average Across Filtered Stations
          </h3>
          <p className="text-xs text-[#64748B] mb-4">
            Mean observed reading per pollutant (sub-index scale for data.gov.in API snapshots).
          </p>
          <div className="h-[320px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={avgChart} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="pollutant" tick={{ fontSize: 12, fill: '#0F172A' }} stroke="#CBD5E1" />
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
                <Bar dataKey="mean" radius={[4, 4, 0, 0]} maxBarSize={48}>
                  {avgChart.map((entry, idx) => (
                    <Cell
                      key={entry.pollutant}
                      fill={POL_PALETTE[idx % POL_PALETTE.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-[#E2E8F0]">
            <h3 className="text-base font-semibold text-[#0F172A]">
              Dominant Pollutant Drivers
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Frequency with which each pollutant set a station&apos;s maximum AQI sub-index.
            </p>
          </div>
          {dominantRows.length === 0 ? (
            <div className="p-6 text-sm text-[#64748B]">
              No station snapshot currently meets the 3-pollutant minimum rule.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {dominantRows.map((d) => (
                <div key={d.pollutant} className="px-6 py-3.5 flex items-center justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center justify-between text-sm mb-1.5">
                      <span className="font-mono font-medium text-[#0F172A]">{d.pollutant}</span>
                      <span className="font-mono text-xs tabular-nums text-[#475569]">
                        {d.count} stations · {d.share}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0F766E] rounded-full"
                        style={{ width: `${d.share}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Min / Avg / Max Spread Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0]">
          <h3 className="text-base font-semibold text-[#0F172A]">
            Pollutant Range Summary
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                <th className="py-3 px-6">Pollutant</th>
                <th className="py-3 px-4 text-right">Observed Rows</th>
                <th className="py-3 px-4 text-right">Min</th>
                <th className="py-3 px-4 text-right">Mean</th>
                <th className="py-3 px-6 text-right">Max</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-sm">
              {avgChart.map((p) => (
                <tr key={p.pollutant} className="hover:bg-[#F8FAFC]">
                  <td className="py-3 px-6 font-mono font-medium text-[#0F172A]">
                    {p.pollutant}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569]">
                    {p.count}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569]">
                    {p.min}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-[#0F172A]">
                    {p.mean}
                  </td>
                  <td className="py-3 px-6 text-right font-mono tabular-nums text-[#475569]">
                    {p.max}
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
