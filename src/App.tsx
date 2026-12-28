import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, RotateCcw, SlidersHorizontal, Upload } from 'lucide-react';
import {
  CPCB_CATEGORIES,
  SUPPORTED_POLLUTANTS,
  assessSufficiency,
  computeStationScores,
  summarizeCities,
  type CleanedMeasurement,
  type CleaningStats,
} from './lib/aqi';
import { ComparisonView } from './components/ComparisonView';
import { LiveRefreshModal } from './components/LiveRefreshModal';
import { OverviewView } from './components/OverviewView';
import { PollutantsView } from './components/PollutantsView';
import { TrendsView } from './components/TrendsView';

type TabId = 'overview' | 'comparison' | 'trends' | 'pollutants';

const NAV_ITEMS: Array<{ id: TabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'comparison', label: 'Comparison' },
  { id: 'trends', label: 'Trends' },
  { id: 'pollutants', label: 'Pollutants' },
];

const ALL_CATEGORY_NAMES = [
  ...CPCB_CATEGORIES.map((c) => c.name),
  'Insufficient Data',
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [baseRows, setBaseRows] = useState<CleanedMeasurement[]>([]);
  const [csvRows, setCsvRows] = useState<CleanedMeasurement[]>([]);
  const [cleaningStats, setCleaningStats] = useState<CleaningStats>({
    rawCount: 0,
    droppedInvalidOrMissing: 0,
    duplicatesRemoved: 0,
    cleanedCount: 0,
  });
  const [lastUpdated, setLastUpdated] = useState<string>('Loading...');
  const [sourceLabel, setSourceLabel] = useState<string>('CPCB snapshot');
  const [hasServerApiKey, setHasServerApiKey] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedCities, setSelectedCities] = useState<string[]>([]);
  const [selectedPollutants, setSelectedPollutants] = useState<string[]>([
    ...SUPPORTED_POLLUTANTS,
  ]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>(
    ALL_CATEGORY_NAMES,
  );
  const [dateStart, setDateStart] = useState('');
  const [dateEnd, setDateEnd] = useState('');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [liveModalOpen, setLiveModalOpen] = useState(false);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [csvNotice, setCsvNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const combinedRows = useMemo(
    () => [...baseRows, ...csvRows],
    [baseRows, csvRows],
  );

  const allCities = useMemo(
    () => Array.from(new Set(combinedRows.map((r) => r.city))).sort(),
    [combinedRows],
  );

  const availablePollutants = useMemo(() => {
    const present = new Set(combinedRows.map((r) => r.pollutantId));
    return SUPPORTED_POLLUTANTS.filter((p) => present.has(p));
  }, [combinedRows]);

  const dateBounds = useMemo(() => {
    const dates = combinedRows.map((r) => r.readingDate).sort();
    return {
      min: dates[0] ?? '',
      max: dates[dates.length - 1] ?? '',
    };
  }, [combinedRows]);

  // Initial load of verified real CPCB snapshot
  useEffect(() => {
    fetch('/api/aq/snapshot')
      .then((res) => {
        if (!res.ok) throw new Error('Snapshot endpoint failed.');
        return res.json();
      })
      .then((data) => {
        const rows: CleanedMeasurement[] = Array.isArray(data.rows) ? data.rows : [];
        setBaseRows(rows);
        setCleaningStats(
          data.stats ?? {
            rawCount: rows.length,
            droppedInvalidOrMissing: 0,
            duplicatesRemoved: 0,
            cleanedCount: rows.length,
          },
        );
        setLastUpdated(
          data.meta?.updated_date ?? data.capturedAtUtc ?? '2026-12-28',
        );
        setSourceLabel('Verified data.gov.in snapshot');
        setHasServerApiKey(Boolean(data.hasServerApiKey));

        const cities = Array.from(new Set(rows.map((r) => r.city))).sort();
        setSelectedCities(cities);
        const dates = rows.map((r) => r.readingDate).sort();
        if (dates.length) {
          setDateStart(dates[0]);
          setDateEnd(dates[dates.length - 1]);
        }
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : 'Failed to load data.');
      })
      .finally(() => setLoading(false));
  }, []);

  const filteredRows = useMemo(() => {
    return combinedRows.filter((r) => {
      if (selectedCities.length && !selectedCities.includes(r.city)) return false;
      if (!selectedPollutants.includes(r.pollutantId)) return false;
      if (dateStart && r.readingDate < dateStart) return false;
      if (dateEnd && r.readingDate > dateEnd) return false;
      return true;
    });
  }, [combinedRows, selectedCities, selectedPollutants, dateStart, dateEnd]);

  const citySummaries = useMemo(
    () =>
      summarizeCities(filteredRows).filter((c) =>
        selectedCategories.includes(c.aqiCategory),
      ),
    [filteredRows, selectedCategories],
  );

  const stationScores = useMemo(
    () =>
      computeStationScores(filteredRows).filter((s) =>
        selectedCategories.includes(s.aqiCategory),
      ),
    [filteredRows, selectedCategories],
  );

  const sufficiency = useMemo(() => assessSufficiency(filteredRows), [filteredRows]);

  const toggleItem = (
    list: string[],
    setList: (next: string[]) => void,
    item: string,
  ) => {
    if (list.includes(item)) {
      if (list.length > 1) setList(list.filter((x) => x !== item));
    } else {
      setList([...list, item]);
    }
  };

  const resetFilters = () => {
    setSelectedCities(allCities);
    setSelectedPollutants([...SUPPORTED_POLLUTANTS]);
    setSelectedCategories(ALL_CATEGORY_NAMES);
    setDateStart(dateBounds.min);
    setDateEnd(dateBounds.max);
  };

  const handleDownloadTemplate = () => {
    const sample =
      'date,city,state,station,pollutant_id,avg_value,min_value,max_value,value_scale\n' +
      '2025-01-15,Delhi,Delhi,ITO - CPCB,PM2.5,248,180,310,raw_concentration\n' +
      '2025-01-15,Delhi,Delhi,ITO - CPCB,PM10,390,310,455,raw_concentration\n' +
      '2025-01-15,Delhi,Delhi,ITO - CPCB,NO2,78,52,110,raw_concentration\n';
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'historical_import_template.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setCsvNotice(null);

    try {
      const csvText = await file.text();
      const res = await fetch('/api/aq/upload-csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText, valueScale: 'raw_concentration' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCsvNotice(data.error ?? 'Could not parse uploaded CSV.');
        return;
      }
      const imported: CleanedMeasurement[] = Array.isArray(data.rows) ? data.rows : [];
      setCsvRows((prev) => [...prev, ...imported]);

      const nextCities = Array.from(
        new Set([...allCities, ...imported.map((r) => r.city)]),
      ).sort();
      setSelectedCities(nextCities);

      const allDates = [...combinedRows, ...imported].map((r) => r.readingDate).sort();
      if (allDates.length) {
        setDateStart(allDates[0]);
        setDateEnd(allDates[allDates.length - 1]);
      }

      setCsvNotice(
        `Imported ${data.stats.cleanedCount} historical row(s) from ${file.name} (${data.formatDetected} format, tagged csv_import; ${data.stats.droppedInvalidOrMissing} incomplete dropped).`,
      );
      setActiveTab('trends');
    } catch {
      setCsvNotice('Network error while importing CSV file.');
    }
  };

  const handleLiveRefresh = async (personalKey: string) => {
    setLiveLoading(true);
    setLiveError(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (personalKey) headers['x-data-gov-key'] = personalKey;
      const res = await fetch('/api/aq/live', {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setLiveError(data.error ?? 'Live fetch failed.');
        return;
      }
      const liveRows: CleanedMeasurement[] = Array.isArray(data.rows) ? data.rows : [];
      setBaseRows(liveRows);
      setCleaningStats(data.stats);
      setLastUpdated(data.meta?.updated_date ?? data.capturedAtUtc);
      setSourceLabel('Live data.gov.in fetch');
      setSelectedCities(Array.from(new Set(liveRows.map((r) => r.city))).sort());
      const dates = liveRows.map((r) => r.readingDate).sort();
      if (dates.length) {
        setDateStart(dates[0]);
        setDateEnd(dates[dates.length - 1]);
      }
      setLiveModalOpen(false);
    } catch {
      setLiveError('Could not reach backend proxy.');
    } finally {
      setLiveLoading(false);
    }
  };

  const handleCityFocus = (city: string) => {
    if (selectedCities.length === 1 && selectedCities[0] === city) {
      setSelectedCities(allCities);
    } else {
      setSelectedCities([city]);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Hidden CSV Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        onChange={handleCsvFileChange}
        className="hidden"
      />

      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E2E8F0]">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            onClick={() => setActiveTab('overview')}
            className="text-base font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 cursor-pointer"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            India Air Quality Tracker
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#0F766E] text-[#0F172A]'
                      : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            onClick={() => {
              setLiveError(null);
              setLiveModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Data
          </button>
        </div>

        {/* Mobile Tab Strip */}
        <div className="md:hidden border-t border-[#E2E8F0] px-4 py-2 flex items-center gap-2 overflow-x-auto">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === item.id
                  ? 'bg-[#0F766E] text-white'
                  : 'text-[#475569] bg-[#F1F5F9]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-8 flex flex-col lg:flex-row gap-8">
        {/* Sidebar Filters */}
        <aside className="lg:w-64 shrink-0">
            <div className="flex items-center justify-between lg:hidden mb-3">
              <button
                onClick={() => setMobileFiltersOpen(!mobileFiltersOpen)}
                className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium bg-white border border-[#CBD5E1] rounded-md cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {mobileFiltersOpen ? 'Hide Filters' : 'Show Filters'}
              </button>
            </div>

            <div
              className={`${
                mobileFiltersOpen ? 'block' : 'hidden'
              } lg:block bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-6 lg:sticky lg:top-24`}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0F172A]">Filters & Data</h2>
                <button
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 text-xs text-[#0F766E] hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>

              {/* Data Actions */}
              <div className="space-y-2 pb-4 border-b border-[#E2E8F0]">
                <button
                  onClick={() => {
                    setLiveError(null);
                    setLiveModalOpen(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded-md hover:bg-[#F1F5F9] transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh Live API
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#0F766E] bg-white border border-[#0F766E]/40 rounded-md hover:bg-[#F0FDFA] transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import Historical CSV
                </button>
              </div>

              {/* Date Range */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#334155]">Date Range</div>
                <div className="grid grid-cols-1 gap-2">
                  <input
                    type="date"
                    value={dateStart}
                    min={dateBounds.min}
                    max={dateEnd || dateBounds.max}
                    onChange={(e) => setDateStart(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#CBD5E1] rounded-md"
                  />
                  <input
                    type="date"
                    value={dateEnd}
                    min={dateStart || dateBounds.min}
                    max={dateBounds.max}
                    onChange={(e) => setDateEnd(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#CBD5E1] rounded-md"
                  />
                </div>
              </div>

              {/* Cities */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#334155]">Cities</span>
                  <button
                    onClick={() => setSelectedCities(allCities)}
                    className="text-[#0F766E] hover:underline cursor-pointer"
                  >
                    All
                  </button>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {allCities.map((city) => (
                    <label
                      key={city}
                      className="flex items-center gap-2 text-xs text-[#334155] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedCities.includes(city)}
                        onChange={() =>
                          toggleItem(selectedCities, setSelectedCities, city)
                        }
                        className="accent-[#0F766E] rounded"
                      />
                      <span className="truncate">{city}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Pollutants */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#334155]">Pollutants</div>
                <div className="flex flex-wrap gap-1.5">
                  {availablePollutants.map((pol) => {
                    const active = selectedPollutants.includes(pol);
                    return (
                      <button
                        key={pol}
                        onClick={() =>
                          toggleItem(selectedPollutants, setSelectedPollutants, pol)
                        }
                        className={`px-2 py-1 text-xs font-mono rounded-md border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                            : 'bg-white text-[#475569] border-[#CBD5E1] hover:border-[#64748B]'
                        }`}
                      >
                        {pol}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* AQI Categories */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#334155]">AQI Categories</div>
                <div className="space-y-1.5">
                  {ALL_CATEGORY_NAMES.map((cat) => (
                    <label
                      key={cat}
                      className="flex items-center gap-2 text-xs text-[#334155] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedCategories.includes(cat)}
                        onChange={() =>
                          toggleItem(selectedCategories, setSelectedCategories, cat)
                        }
                        className="accent-[#0F766E] rounded"
                      />
                      <span>{cat}</span>
                    </label>
                  ))}
                </div>
              </div>
          </div>
        </aside>

        {/* Primary Content */}
        <main className="flex-1 min-w-0 space-y-6">
          {csvNotice && (
            <div className="flex items-center justify-between gap-4 bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59] text-xs px-4 py-3 rounded-md">
              <span>{csvNotice}</span>
              <button
                onClick={() => setCsvNotice(null)}
                className="font-medium underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {loading ? (
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-12 text-center text-sm text-[#64748B]">
              Loading verified CPCB air quality snapshot...
            </div>
          ) : loadError ? (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-6 text-sm text-[#DC2626]">
              {loadError}
            </div>
          ) : activeTab === 'overview' ? (
            <OverviewView
              citySummaries={citySummaries}
              stationScores={stationScores}
              lastUpdated={lastUpdated}
              sourceLabel={sourceLabel}
              cleaningStats={cleaningStats}
              onSelectCity={handleCityFocus}
            />
          ) : activeTab === 'comparison' ? (
            <ComparisonView
              citySummaries={citySummaries}
              selectedPollutants={selectedPollutants}
            />
          ) : activeTab === 'trends' ? (
            <TrendsView
              stationScores={stationScores}
              sufficiency={sufficiency}
              onTriggerCsvUpload={() => fileInputRef.current?.click()}
              onDownloadTemplate={handleDownloadTemplate}
            />
          ) : (
            <PollutantsView rows={filteredRows} stationScores={stationScores} />
          )}
        </main>
      </div>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E2E8F0] bg-white mt-auto">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B]">
          <span>
            India Air Quality Tracker · Data attribution: CPCB / MoEFCC via data.gov.in
          </span>
        </div>
      </footer>

      <LiveRefreshModal
        open={liveModalOpen}
        hasServerApiKey={hasServerApiKey}
        isLoading={liveLoading}
        error={liveError}
        onClose={() => setLiveModalOpen(false)}
        onRefresh={handleLiveRefresh}
      />
    </div>
  );
}
