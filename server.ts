import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  TARGET_CITIES,
  SUPPORTED_POLLUTANTS,
  cleanRawRecords,
  normalizePollutant,
  parseCsvLine,
  type RawCPCBRecord,
  type ValueScale,
} from './src/lib/aqi.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_DIR = path.resolve(__dirname, 'python_project');
const SNAPSHOT_PATH = path.resolve(PROJECT_DIR, 'data', 'live_cpcb_snapshot.json');
const DATA_GOV_ENDPOINT =
  'https://api.data.gov.in/resource/3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69';

const SKIP_DIRS = new Set(['__pycache__', '.pytest_cache', '.git', 'node_modules']);
const SKIP_EXTS = new Set(['.pyc', '.pyo', '.db', '.sqlite', '.sqlite3']);

function collectProjectFiles(baseDir: string, currentDir = baseDir): string[] {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name) || entry.name === '.env') continue;
    const fullPath = path.resolve(currentDir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectProjectFiles(baseDir, fullPath));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (SKIP_EXTS.has(ext)) continue;
      files.push(path.relative(baseDir, fullPath).split(path.sep).join('/'));
    }
  }
  return files.sort();
}

function resolveSafeProjectFile(relPath: string): string | null {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..') || normalized.includes('\0')) return null;
  const resolved = path.resolve(PROJECT_DIR, normalized);
  if (!resolved.startsWith(PROJECT_DIR + path.sep)) return null;
  const baseName = path.basename(resolved);
  if (baseName === '.env' || SKIP_EXTS.has(path.extname(baseName).toLowerCase())) return null;
  return resolved;
}

const app = express();
app.use(express.json({ limit: '4mb' }));

// 1. Verified captured CPCB snapshot (real data.gov.in payload, never fabricated)
app.get('/api/aq/snapshot', (_req: Request, res: Response) => {
  try {
    if (!fs.existsSync(SNAPSHOT_PATH)) {
      res.status(404).json({ error: 'Snapshot file not found.' });
      return;
    }
    const rawText = fs.readFileSync(SNAPSHOT_PATH, 'utf-8');
    const payload = JSON.parse(rawText);
    const { rows, stats } = cleanRawRecords(
      payload.records ?? [],
      'api_snapshot',
      'cpcb_api_subindex',
    );
    res.json({
      sourceNote: payload.source_note,
      capturedAtUtc: payload.captured_at_utc,
      meta: payload.meta,
      citySummary: payload.city_summary,
      stats,
      rows,
      hasServerApiKey: Boolean(process.env.DATA_GOV_API_KEY?.trim()),
    });
  } catch (err) {
    console.error('Failed to serve snapshot:', err);
    res.status(500).json({ error: 'Could not load verified CPCB snapshot.' });
  }
});

// 2. Live data.gov.in proxy (uses process.env.DATA_GOV_API_KEY or optional per-request header)
app.post('/api/aq/live', async (req: Request, res: Response) => {
  const headerKey =
    typeof req.headers['x-data-gov-key'] === 'string'
      ? req.headers['x-data-gov-key'].trim()
      : '';
  const apiKey = headerKey || (process.env.DATA_GOV_API_KEY ?? '').trim();

  if (!apiKey) {
    res.status(400).json({
      error:
        'A personal data.gov.in API key is required for live fetching. Paste your key in the Live Refresh dialog or configure DATA_GOV_API_KEY in server secrets.',
    });
    return;
  }

  const requestedCities = Array.isArray(req.body?.cities)
    ? req.body.cities
        .filter((c: unknown): c is string => typeof c === 'string')
        .map((c: string) => c.trim())
        .filter((c: string) => c.length > 0 && c.length <= 40)
        .slice(0, 12)
    : [...TARGET_CITIES];

  try {
    const allRecords: RawCPCBRecord[] = [];
    let meta: unknown = null;
    const cityCounts: Record<string, { totalAvailable: number; capturedCount: number }> = {};

    for (const city of requestedCities) {
      const params = new URLSearchParams({
        'api-key': apiKey,
        format: 'json',
        limit: '500',
        'filters[city]': city,
      });
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(`${DATA_GOV_ENDPOINT}?${params.toString()}`, {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'IndiaAirQualityTracker/1.0',
          },
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status} from data.gov.in`);
        }
        const data = (await response.json()) as {
          total?: number;
          records?: RawCPCBRecord[];
          index_name?: string;
          title?: string;
          updated_date?: string;
          org?: string[];
          field?: unknown[];
        };
        if (!meta && data.field) {
          meta = {
            index_name: data.index_name,
            title: data.title,
            org: data.org,
            source: 'data.gov.in',
            updated_date: data.updated_date,
            fields: data.field,
          };
        }
        const recs = Array.isArray(data.records) ? data.records : [];
        cityCounts[city] = {
          totalAvailable: Number(data.total ?? recs.length),
          capturedCount: recs.length,
        };
        allRecords.push(...recs);
      } finally {
        clearTimeout(timer);
      }
    }

    const { rows, stats } = cleanRawRecords(allRecords, 'api_live', 'cpcb_api_subindex');
    res.json({
      sourceNote: 'Fetched live from data.gov.in CPCB resource 3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69.',
      capturedAtUtc: new Date().toISOString(),
      meta,
      citySummary: cityCounts,
      stats,
      rows,
    });
  } catch (err) {
    console.error('Live data.gov.in fetch failed:', err instanceof Error ? err.message : err);
    res.status(502).json({
      error:
        'Live fetch from data.gov.in failed or timed out. Verify your API key and retry.',
    });
  }
});

// 3. Historical CSV upload parser (supports long format & wide Kaggle/CPCB city-day format)
app.post('/api/aq/upload-csv', (req: Request, res: Response) => {
  const csvText = typeof req.body?.csvText === 'string' ? req.body.csvText : '';
  const scale: ValueScale =
    req.body?.valueScale === 'cpcb_api_subindex' ? 'cpcb_api_subindex' : 'raw_concentration';

  if (!csvText.trim()) {
    res.status(400).json({ error: 'CSV content is empty.' });
    return;
  }

  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l: string) => l.trim().length > 0);
  if (lines.length < 2) {
    res.status(400).json({ error: 'CSV must contain a header row and at least one data row.' });
    return;
  }
  if (lines.length > 25000) {
    res.status(400).json({ error: 'CSV exceeds the 25,000-row browser preview limit. Use pipeline/run_pipeline.py --csv for larger archives.' });
    return;
  }

  const headers = parseCsvLine(lines[0]);
  const indexMap = new Map<string, number>();
  headers.forEach((h, idx) => indexMap.set(h.trim().toLowerCase(), idx));

  const isLong =
    indexMap.has('pollutant_id') &&
    (indexMap.has('avg_value') || indexMap.has('pollutant_avg'));

  const expanded: RawCPCBRecord[] = [];
  const supportedSet = new Set<string>(SUPPORTED_POLLUTANTS);

  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const get = (key: string) => {
      const idx = indexMap.get(key);
      return idx !== undefined ? (cols[idx] ?? '') : '';
    };

    if (isLong) {
      const city = get('city');
      expanded.push({
        country: 'India',
        state: get('state') || city,
        city,
        station: get('station') || `${city} - Imported Historical`,
        last_update: get('date') || get('last_update'),
        pollutant_id: get('pollutant_id'),
        avg_value: get('avg_value') || get('pollutant_avg'),
        min_value: get('min_value') || get('pollutant_min'),
        max_value: get('max_value') || get('pollutant_max'),
        value_scale: get('value_scale') || scale,
      });
    } else {
      const city = get('city');
      const dateVal = get('date') || get('last_update');
      const stateVal = get('state') || city;
      const stationVal = get('station') || `${city} - Imported Historical`;
      for (const [headerLower, colIdx] of indexMap.entries()) {
        const canonical = normalizePollutant(headerLower);
        if (canonical && supportedSet.has(canonical)) {
          const val = cols[colIdx] ?? '';
          if (val.trim() !== '') {
            expanded.push({
              country: 'India',
              state: stateVal,
              city,
              station: stationVal,
              last_update: dateVal,
              pollutant_id: canonical,
              avg_value: val,
              value_scale: scale,
            });
          }
        }
      }
    }
  }

  const { rows, stats } = cleanRawRecords(expanded, 'csv_import', scale);
  res.json({ stats, rows, formatDetected: isLong ? 'long' : 'wide' });
});

// 4. Repository file list
app.get('/api/project/files', (_req: Request, res: Response) => {
  try {
    if (!fs.existsSync(PROJECT_DIR)) {
      res.status(404).json({ error: 'Python project folder not found.' });
      return;
    }
    const files = collectProjectFiles(PROJECT_DIR).map((relPath) => {
      const stat = fs.statSync(path.resolve(PROJECT_DIR, relPath));
      return { path: relPath, size: stat.size };
    });
    res.json({ repoName: 'india-air-quality-tracker', files });
  } catch (err) {
    console.error('Failed to list project files:', err);
    res.status(500).json({ error: 'Could not list project files.' });
  }
});

// 5. Read single repository file safely
app.get('/api/project/file', (req: Request, res: Response) => {
  const relPath = typeof req.query.path === 'string' ? req.query.path : '';
  const safePath = resolveSafeProjectFile(relPath);
  if (!safePath || !fs.existsSync(safePath) || !fs.statSync(safePath).isFile()) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  try {
    const content = fs.readFileSync(safePath, 'utf-8');
    res.json({ path: relPath, content });
  } catch (err) {
    console.error('Failed to read project file:', err);
    res.status(500).json({ error: 'Could not read file.' });
  }
});

// 6. Download complete GitHub-ready ZIP archive
app.get('/api/project/download-zip', async (_req: Request, res: Response) => {
  try {
    const zip = new JSZip();
    const rootFolder = zip.folder('india-air-quality-tracker');
    if (!rootFolder) {
      throw new Error('Failed to create ZIP root directory.');
    }

    const files = collectProjectFiles(PROJECT_DIR);
    for (const relPath of files) {
      const fullPath = path.resolve(PROJECT_DIR, relPath);
      const data = fs.readFileSync(fullPath);
      rootFolder.file(relPath, data);
    }

    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="india-air-quality-tracker.zip"',
    );
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    console.error('ZIP generation failed:', err);
    res.status(500).json({ error: 'Could not generate project ZIP archive.' });
  }
});

const isProd = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT) || 3000;

async function start() {
  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`India Air Quality Tracker running at http://localhost:${port}`);
  });
}

start();
