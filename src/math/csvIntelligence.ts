import {
  estimateHistoricalParameters,
  runMonteCarloGBM,
  TRADING_DAYS_PER_YEAR,
  type HistoricalDiagnostics,
  type SimulationResult,
} from './gbmEngine';

export type ColumnRole =
  | 'date'
  | 'adj_close'
  | 'close'
  | 'open'
  | 'high'
  | 'low'
  | 'volume'
  | 'return'
  | 'numeric'
  | 'categorical';

export type ColumnDataType = 'date' | 'number' | 'categorical';

export interface ColumnProfile {
  name: string;
  index: number;
  dataType: ColumnDataType;
  role: ColumnRole;
  nonNullCount: number;
  missingCount: number;
  invalidNumericCount: number;
  invalidDateCount: number;
  infiniteCount: number;
  negativeCount: number;
  uniqueCount: number;
  sampleValues: string[];
}

export interface CsvSchemaMapping {
  dateColumn: string | null;
  priceColumn: string | null;
  returnColumn: string | null;
  analysisMode: 'price' | 'returns' | 'general';
  isConfirmedFinancial: boolean;
  returnFormat: 'simple' | 'log';
}

export interface ParsedCsvDataset {
  fileName: string;
  fileSizeBytes: number;
  headers: string[];
  rows: string[][];
  rowCount: number;
  columnCount: number;
  malformedRowCount: number;
  estimatedMemoryBytes: number;
}

export interface DataQualityReport {
  originalRowCount: number;
  missingValueCells: number;
  duplicateRowCount: number;
  invalidNumericCells: number;
  invalidDateCells: number;
  infiniteCells: number;
  negativePriceCount: number;
  outlierCount: number;
}

export interface CleaningOptions {
  removeDuplicates: boolean;
  removeInvalidDates: boolean;
  numericMissingStrategy: 'keep' | 'drop' | 'ffill' | 'mean';
  removeNegativePrices: boolean;
  removeOutliers: boolean;
}

export interface CleaningPreviewResult {
  cleanedRows: string[][];
  originalRowCount: number;
  cleanedRowCount: number;
  removedRowCount: number;
  missingValuesCorrected: number;
  removedSampleRows: Array<{ originalIndex: number; reason: string; row: string[] }>;
}

export interface NumericColumnStats {
  columnName: string;
  count: number;
  missingCount: number;
  mean: number;
  median: number;
  stdDev: number;
  variance: number;
  min: number;
  max: number;
  range: number;
  q25: number;
  q75: number;
  iqr: number;
  skewness: number;
  excessKurtosis: number;
  whiskerLow: number;
  whiskerHigh: number;
  outliers: number[];
  values: number[];
}

export interface FinancialSeriesMetrics {
  sourceType: 'price' | 'returns';
  observationCount: number;
  startPrice: number;
  endPrice: number;
  cumulativeReturn: number;
  dailyMeanReturn: number;
  dailyMeanLogReturn: number;
  dailyVolatility: number;
  annualizedDrift: number;
  annualizedVolatility: number;
  maxDrawdown: number;
  sharpeRatio: number;
  riskFreeRate: number;
  dailySimpleReturns: number[];
  dailyLogReturns: number[];
  equityCurve: Array<{ label: string; value: number; cumulativeReturnPct: number }>;
}

export interface CorrelationMatrixResult {
  columns: string[];
  matrix: number[][];
}

export const MAX_CSV_BYTES = 25 * 1024 * 1024; // 25 MB safety limit
export const MAX_CSV_ROWS = 100_000;

const MISSING_TOKENS = new Set(['', 'na', 'n/a', 'null', 'none', 'nan', '-', '--', 'undefined']);

export function isMissingToken(raw: string | undefined): boolean {
  if (raw === undefined) return true;
  return MISSING_TOKENS.has(raw.trim().toLowerCase());
}

/**
 * Parses numeric values cleanly, handling currency symbols, commas, and percent signs.
 */
export function parseNumericCell(raw: string | undefined): {
  value: number | null;
  isMissing: boolean;
  isInfinite: boolean;
  isPercent: boolean;
} {
  if (raw === undefined || isMissingToken(raw)) {
    return { value: null, isMissing: true, isInfinite: false, isPercent: false };
  }

  let s = raw.trim();
  const isPercent = s.endsWith('%');
  if (isPercent) {
    s = s.slice(0, -1).trim();
  }

  // Strip common currency symbols and thousands separators
  s = s.replace(/[$€£¥,]/g, '');

  // Handle accounting negatives like (123.45)
  if (s.startsWith('(') && s.endsWith(')')) {
    s = '-' + s.slice(1, -1);
  }

  if (s.toLowerCase() === 'inf' || s.toLowerCase() === 'infinity' || s.toLowerCase() === '+inf') {
    return { value: null, isMissing: false, isInfinite: true, isPercent };
  }
  if (s.toLowerCase() === '-inf' || s.toLowerCase() === '-infinity') {
    return { value: null, isMissing: false, isInfinite: true, isPercent };
  }

  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) {
    return { value: null, isMissing: false, isInfinite: false, isPercent };
  }

  const num = Number(s);
  if (!Number.isFinite(num)) {
    return { value: null, isMissing: false, isInfinite: true, isPercent };
  }

  return {
    value: isPercent ? num / 100 : num,
    isMissing: false,
    isInfinite: false,
    isPercent,
  };
}

/**
 * Parses dates across ISO-8601, US/Slash, and timestamp formats.
 */
export function parseDateCell(raw: string | undefined): number | null {
  if (raw === undefined || isMissingToken(raw)) return null;
  const s = raw.trim();

  // Reject pure small integers/floats like "42" or "150.25" so numeric prices aren't misread as dates
  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) {
    // Only allow 8-digit YYYYMMDD or 10/13-digit epoch timestamps
    if (/^(19|20)\d{6}$/.test(s)) {
      const y = Number(s.slice(0, 4));
      const m = Number(s.slice(4, 6)) - 1;
      const d = Number(s.slice(6, 8));
      const ts = Date.UTC(y, m, d);
      return Number.isFinite(ts) ? ts : null;
    }
    return null;
  }

  // ISO YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]) - 1;
    const d = Number(isoMatch[3]);
    const dt = new Date(Date.UTC(y, m, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m && dt.getUTCDate() === d) {
      return dt.getTime();
    }
    return null;
  }

  // MM/DD/YYYY or DD/MM/YYYY
  const slashMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:\s.*)?$/);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    let y = Number(slashMatch[3]);
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    const month = a > 12 ? b - 1 : a - 1;
    const day = a > 12 ? a : b;
    const dt = new Date(Date.UTC(y, month, day));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === month && dt.getUTCDate() === day) {
      return dt.getTime();
    }
    return null;
  }

  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * RFC-4180 compliant CSV parser with progress and abort signal support.
 */
export async function parseCsvTextAsync(
  text: string,
  fileName: string,
  fileSizeBytes: number,
  options?: {
    onProgress?: (pct: number) => void;
    signal?: AbortSignal;
  }
): Promise<ParsedCsvDataset> {
  if (fileSizeBytes > MAX_CSV_BYTES) {
    throw new Error(
      `File exceeds the ${(MAX_CSV_BYTES / (1024 * 1024)).toFixed(0)} MB in-browser analysis limit.`
    );
  }

  const cleanText = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  if (!cleanText.trim()) {
    throw new Error('The uploaded CSV file is empty.');
  }

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;
  const len = cleanText.length;
  const chunkYield = 200_000;

  for (let i = 0; i < len; i++) {
    if (i > 0 && i % chunkYield === 0) {
      if (options?.signal?.aborted) {
        throw new Error('CSV upload was cancelled.');
      }
      options?.onProgress?.(Math.min(92, Math.round((i / len) * 90)));
      await new Promise((r) => setTimeout(r, 0));
    }

    const ch = cleanText[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < len && cleanText[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r') {
      if (i + 1 < len && cleanText[i + 1] === '\n') {
        i++;
      }
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
        if (rows.length > MAX_CSV_ROWS + 1) {
          throw new Error(`CSV exceeds the ${MAX_CSV_ROWS.toLocaleString()} row browser limit.`);
        }
      }
      currentRow = [];
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
        if (rows.length > MAX_CSV_ROWS + 1) {
          throw new Error(`CSV exceeds the ${MAX_CSV_ROWS.toLocaleString()} row browser limit.`);
        }
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell !== '')) {
      rows.push(currentRow);
    }
  }

  if (rows.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.');
  }

  const rawHeaders = rows[0];
  const seenHeaders = new Map<string, number>();
  const headers = rawHeaders.map((h, idx) => {
    const base = h.trim() || `Column_${idx + 1}`;
    const count = seenHeaders.get(base) ?? 0;
    seenHeaders.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });

  const colCount = headers.length;
  const dataRows: string[][] = [];
  let malformedRowCount = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (row.length !== colCount) {
      malformedRowCount++;
      const normalized = new Array<string>(colCount);
      for (let c = 0; c < colCount; c++) {
        normalized[c] = row[c] ?? '';
      }
      dataRows.push(normalized);
    } else {
      dataRows.push(row);
    }
  }

  options?.onProgress?.(100);

  return {
    fileName,
    fileSizeBytes,
    headers,
    rows: dataRows,
    rowCount: dataRows.length,
    columnCount: colCount,
    malformedRowCount,
    estimatedMemoryBytes: len * 2 + dataRows.length * colCount * 24,
  };
}

/**
 * Synchronous wrapper for unit tests and small CSV payloads.
 */
export function parseCsvTextSync(text: string, fileName = 'dataset.csv'): ParsedCsvDataset {
  const cleanText = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  if (!cleanText.trim()) {
    throw new Error('The uploaded CSV file is empty.');
  }

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < cleanText.length && cleanText[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && cleanText[i + 1] === '\n') i++;
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell !== '')) {
      rows.push(currentRow);
    }
  }

  if (rows.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.');
  }

  const rawHeaders = rows[0];
  const seenHeaders = new Map<string, number>();
  const headers = rawHeaders.map((h, idx) => {
    const base = h.trim() || `Column_${idx + 1}`;
    const count = seenHeaders.get(base) ?? 0;
    seenHeaders.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });

  const colCount = headers.length;
  let malformedRowCount = 0;
  const dataRows = rows.slice(1).map((row) => {
    if (row.length !== colCount) malformedRowCount++;
    const normalized = new Array<string>(colCount);
    for (let c = 0; c < colCount; c++) {
      normalized[c] = row[c] ?? '';
    }
    return normalized;
  });

  return {
    fileName,
    fileSizeBytes: cleanText.length,
    headers,
    rows: dataRows,
    rowCount: dataRows.length,
    columnCount: colCount,
    malformedRowCount,
    estimatedMemoryBytes: cleanText.length * 2 + dataRows.length * colCount * 24,
  };
}

function classifyHeaderRole(header: string, dataType: ColumnDataType): ColumnRole {
  const h = header.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (dataType === 'date' || /\b(date|time|timestamp|day|dt|period)\b/.test(h)) {
    if (dataType === 'date') return 'date';
  }
  if (dataType === 'number') {
    if (/\b(adj close|adjusted close|adjclose)\b/.test(h)) return 'adj_close';
    if (/\b(close|last|price|px|spot|nav|value|closing)\b/.test(h)) return 'close';
    if (/\b(open|opening)\b/.test(h)) return 'open';
    if (/\b(high|peak)\b/.test(h)) return 'high';
    if (/\b(low|trough)\b/.test(h)) return 'low';
    if (/\b(vol|volume|shares|turnover)\b/.test(h)) return 'volume';
    if (/\b(ret|return|returns|pct change|log return|daily return|chg)\b/.test(h)) {
      return 'return';
    }
    return 'numeric';
  }
  return 'categorical';
}

/**
 * Inspects column value distributions and header semantics to profile columns and auto-map financial fields.
 */
export function profileAndDetectSchema(
  headers: string[],
  rows: string[][]
): { profiles: ColumnProfile[]; mapping: CsvSchemaMapping } {
  const sampleLimit = Math.min(rows.length, 400);

  const profiles: ColumnProfile[] = headers.map((name, colIdx) => {
    let nonNull = 0;
    let missing = 0;
    let validNum = 0;
    let validDate = 0;
    let infCount = 0;
    let negCount = 0;
    const uniqueSet = new Set<string>();
    const samples: string[] = [];

    for (let r = 0; r < rows.length; r++) {
      const cell = rows[r]?.[colIdx] ?? '';
      if (isMissingToken(cell)) {
        missing++;
        continue;
      }
      nonNull++;
      if (samples.length < 3) samples.push(cell);
      if (uniqueSet.size < 500) uniqueSet.add(cell);

      if (r < sampleLimit) {
        const numRes = parseNumericCell(cell);
        if (numRes.isInfinite) {
          infCount++;
        } else if (numRes.value !== null) {
          validNum++;
          if (numRes.value < 0) negCount++;
        } else if (parseDateCell(cell) !== null) {
          validDate++;
        }
      }
    }

    const sampledNonNull = Math.max(
      1,
      rows.slice(0, sampleLimit).filter((r) => !isMissingToken(r?.[colIdx])).length
    );

    const numRatio = validNum / sampledNonNull;
    const dateRatio = validDate / sampledNonNull;

    let dataType: ColumnDataType = 'categorical';
    if (dateRatio >= 0.6) {
      dataType = 'date';
    } else if (numRatio >= 0.55) {
      dataType = 'number';
    }

    // Full-pass invalid counts based on detected dataType
    let invalidNumericCount = 0;
    let invalidDateCount = 0;
    let fullInf = 0;
    let fullNeg = 0;

    if (dataType === 'number') {
      for (let r = 0; r < rows.length; r++) {
        const cell = rows[r]?.[colIdx] ?? '';
        if (isMissingToken(cell)) continue;
        const numRes = parseNumericCell(cell);
        if (numRes.isInfinite) {
          fullInf++;
        } else if (numRes.value === null) {
          invalidNumericCount++;
        } else if (numRes.value < 0) {
          fullNeg++;
        }
      }
    } else if (dataType === 'date') {
      for (let r = 0; r < rows.length; r++) {
        const cell = rows[r]?.[colIdx] ?? '';
        if (isMissingToken(cell)) continue;
        if (parseDateCell(cell) === null) invalidDateCount++;
      }
    }

    const role = classifyHeaderRole(name, dataType);

    return {
      name,
      index: colIdx,
      dataType,
      role,
      nonNullCount: nonNull,
      missingCount: missing,
      invalidNumericCount,
      invalidDateCount,
      infiniteCount: dataType === 'number' ? fullInf : infCount,
      negativeCount: dataType === 'number' ? fullNeg : negCount,
      uniqueCount: uniqueSet.size,
      sampleValues: samples,
    };
  });

  const dateCol = profiles.find((p) => p.role === 'date' || p.dataType === 'date')?.name ?? null;

  // Prioritize Adj Close > Close/Price > High/Open (never pick Volume or arbitrary numeric column blindly!)
  const adjClose = profiles.find((p) => p.role === 'adj_close');
  const closeCol = profiles.find((p) => p.role === 'close');
  const returnCol = profiles.find((p) => p.role === 'return');

  const priceCol = adjClose ?? closeCol ?? null;

  let analysisMode: 'price' | 'returns' | 'general' = 'general';
  let isConfirmedFinancial = false;

  if (priceCol) {
    analysisMode = 'price';
    isConfirmedFinancial = true;
  } else if (returnCol) {
    analysisMode = 'returns';
    isConfirmedFinancial = true;
  }

  return {
    profiles,
    mapping: {
      dateColumn: dateCol,
      priceColumn: priceCol?.name ?? null,
      returnColumn: returnCol?.name ?? null,
      analysisMode,
      isConfirmedFinancial,
      returnFormat:
        returnCol && /log/i.test(returnCol.name) ? 'log' : 'simple',
    },
  };
}

/**
 * Computes descriptive statistics, box plot whiskers, and outlier count for a numeric column.
 */
export function computeNumericColumnStats(
  columnName: string,
  colIdx: number,
  rows: string[][]
): NumericColumnStats {
  const values: number[] = [];
  let missingCount = 0;

  for (let r = 0; r < rows.length; r++) {
    const parsed = parseNumericCell(rows[r]?.[colIdx]);
    if (parsed.value !== null) {
      values.push(parsed.value);
    } else {
      missingCount++;
    }
  }

  const n = values.length;
  if (n === 0) {
    return {
      columnName,
      count: 0,
      missingCount,
      mean: 0,
      median: 0,
      stdDev: 0,
      variance: 0,
      min: 0,
      max: 0,
      range: 0,
      q25: 0,
      q75: 0,
      iqr: 0,
      skewness: 0,
      excessKurtosis: 0,
      whiskerLow: 0,
      whiskerHigh: 0,
      outliers: [],
      values: [],
    };
  }

  const sorted = [...values].sort((a, b) => a - b);
  const quantile = (q: number) => {
    if (n === 1) return sorted[0];
    const pos = (n - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;
    return base + 1 < n ? sorted[base] + rest * (sorted[base + 1] - sorted[base]) : sorted[base];
  };

  const mean = values.reduce((acc, v) => acc + v, 0) / n;
  const median = quantile(0.5);
  const q25 = quantile(0.25);
  const q75 = quantile(0.75);
  const iqr = q75 - q25;
  const min = sorted[0];
  const max = sorted[n - 1];
  const range = max - min;

  let sumSq = 0;
  let sumCube = 0;
  let sumQuad = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - mean;
    const d2 = d * d;
    sumSq += d2;
    sumCube += d2 * d;
    sumQuad += d2 * d2;
  }

  const variance = n > 1 ? sumSq / (n - 1) : 0;
  const stdDev = Math.sqrt(variance);
  const popStdDev = Math.sqrt(sumSq / n);
  const skewness = popStdDev > 1e-12 ? sumCube / n / Math.pow(popStdDev, 3) : 0;
  const excessKurtosis = popStdDev > 1e-12 ? sumQuad / n / Math.pow(popStdDev, 4) - 3 : 0;

  const lowerFence = q25 - 1.5 * iqr;
  const upperFence = q75 + 1.5 * iqr;
  const outliers = sorted.filter((v) => v < lowerFence || v > upperFence);
  const inliers = sorted.filter((v) => v >= lowerFence && v <= upperFence);
  const whiskerLow = inliers.length > 0 ? inliers[0] : min;
  const whiskerHigh = inliers.length > 0 ? inliers[inliers.length - 1] : max;

  return {
    columnName,
    count: n,
    missingCount,
    mean,
    median,
    stdDev,
    variance,
    min,
    max,
    range,
    q25,
    q75,
    iqr,
    skewness,
    excessKurtosis,
    whiskerLow,
    whiskerHigh,
    outliers,
    values,
  };
}

/**
 * Inspects full dataset quality issues without altering any rows.
 */
export function inspectDataQuality(
  headers: string[],
  rows: string[][],
  profiles: ColumnProfile[],
  mapping: CsvSchemaMapping
): DataQualityReport {
  let missingValueCells = 0;
  let invalidNumericCells = 0;
  let invalidDateCells = 0;
  let infiniteCells = 0;

  for (const p of profiles) {
    missingValueCells += p.missingCount;
    invalidNumericCells += p.invalidNumericCount;
    invalidDateCells += p.invalidDateCount;
    infiniteCells += p.infiniteCount;
  }

  const seenRows = new Set<string>();
  let duplicateRowCount = 0;
  for (const row of rows) {
    const key = row.join('\u0001');
    if (seenRows.has(key)) {
      duplicateRowCount++;
    } else {
      seenRows.add(key);
    }
  }

  let negativePriceCount = 0;
  if (mapping.priceColumn) {
    const pIdx = headers.indexOf(mapping.priceColumn);
    if (pIdx !== -1) {
      for (const row of rows) {
        const res = parseNumericCell(row[pIdx]);
        if (res.value !== null && res.value <= 0) {
          negativePriceCount++;
        }
      }
    }
  }

  // Outlier count across numeric columns (deduplicated per row)
  const outlierRowIndices = new Set<number>();
  for (const p of profiles) {
    if (p.dataType !== 'number') continue;
    const stats = computeNumericColumnStats(p.name, p.index, rows);
    if (stats.count < 8 || stats.iqr === 0) continue;
    const lowerFence = stats.q25 - 1.5 * stats.iqr;
    const upperFence = stats.q75 + 1.5 * stats.iqr;
    for (let r = 0; r < rows.length; r++) {
      const val = parseNumericCell(rows[r]?.[p.index]).value;
      if (val !== null && (val < lowerFence || val > upperFence)) {
        outlierRowIndices.add(r);
      }
    }
  }

  return {
    originalRowCount: rows.length,
    missingValueCells,
    duplicateRowCount,
    invalidNumericCells,
    invalidDateCells,
    infiniteCells,
    negativePriceCount,
    outlierCount: outlierRowIndices.size,
  };
}

/**
 * Generates a non-destructive preview of cleaned rows based on explicit user-selected actions.
 */
export function previewDataCleaning(
  headers: string[],
  rows: string[][],
  profiles: ColumnProfile[],
  mapping: CsvSchemaMapping,
  options: CleaningOptions
): CleaningPreviewResult {
  const numericProfiles = profiles.filter((p) => p.dataType === 'number');
  const dateIdx = mapping.dateColumn ? headers.indexOf(mapping.dateColumn) : -1;
  const priceIdx = mapping.priceColumn ? headers.indexOf(mapping.priceColumn) : -1;

  // Precompute column means & IQR fences if needed
  const colMeans = new Map<number, number>();
  const colFences = new Map<number, [number, number]>();
  for (const p of numericProfiles) {
    const stats = computeNumericColumnStats(p.name, p.index, rows);
    colMeans.set(p.index, stats.mean);
    if (stats.count >= 8 && stats.iqr > 0) {
      colFences.set(p.index, [stats.q25 - 1.5 * stats.iqr, stats.q75 + 1.5 * stats.iqr]);
    }
  }

  const seenRows = new Set<string>();
  const cleanedRows: string[][] = [];
  const removedSampleRows: Array<{ originalIndex: number; reason: string; row: string[] }> = [];
  let removedRowCount = 0;
  let missingValuesCorrected = 0;
  const lastValidNumeric = new Map<number, string>();

  for (let r = 0; r < rows.length; r++) {
    const row = [...rows[r]];
    let dropReason: string | null = null;

    if (options.removeDuplicates) {
      const key = row.join('\u0001');
      if (seenRows.has(key)) {
        dropReason = 'Duplicate row';
      } else {
        seenRows.add(key);
      }
    }

    if (!dropReason && options.removeInvalidDates && dateIdx !== -1) {
      const cell = row[dateIdx];
      if (isMissingToken(cell) || parseDateCell(cell) === null) {
        dropReason = 'Invalid or missing date';
      }
    }

    if (!dropReason && options.removeNegativePrices && priceIdx !== -1) {
      const parsed = parseNumericCell(row[priceIdx]);
      if (parsed.value !== null && parsed.value <= 0) {
        dropReason = 'Non-positive price';
      }
    }

    if (!dropReason && options.removeOutliers) {
      for (const p of numericProfiles) {
        const fence = colFences.get(p.index);
        if (!fence) continue;
        const parsed = parseNumericCell(row[p.index]);
        if (parsed.value !== null && (parsed.value < fence[0] || parsed.value > fence[1])) {
          dropReason = `Outlier in ${p.name}`;
          break;
        }
      }
    }

    if (!dropReason && options.numericMissingStrategy !== 'keep') {
      for (const p of numericProfiles) {
        const parsed = parseNumericCell(row[p.index]);
        const isBad = parsed.isMissing || parsed.isInfinite || parsed.value === null;
        if (!isBad) {
          lastValidNumeric.set(p.index, String(parsed.value));
          continue;
        }
        if (options.numericMissingStrategy === 'drop') {
          dropReason = `Missing/invalid number in ${p.name}`;
          break;
        } else if (options.numericMissingStrategy === 'ffill') {
          const prev = lastValidNumeric.get(p.index);
          if (prev !== undefined) {
            row[p.index] = prev;
            missingValuesCorrected++;
          } else {
            const meanVal = colMeans.get(p.index);
            if (meanVal !== undefined) {
              row[p.index] = meanVal.toFixed(4);
              missingValuesCorrected++;
            }
          }
        } else if (options.numericMissingStrategy === 'mean') {
          const meanVal = colMeans.get(p.index);
          if (meanVal !== undefined) {
            row[p.index] = meanVal.toFixed(4);
            missingValuesCorrected++;
          }
        }
      }
    }

    if (dropReason) {
      removedRowCount++;
      if (removedSampleRows.length < 25) {
        removedSampleRows.push({ originalIndex: r + 1, reason: dropReason, row });
      }
    } else {
      cleanedRows.push(row);
    }
  }

  return {
    cleanedRows,
    originalRowCount: rows.length,
    cleanedRowCount: cleanedRows.length,
    removedRowCount,
    missingValuesCorrected,
    removedSampleRows,
  };
}

/**
 * Computes Pearson correlation matrix across numeric columns.
 */
export function computeCorrelationMatrix(
  profiles: ColumnProfile[],
  rows: string[][],
  maxCols = 8
): CorrelationMatrixResult {
  const numCols = profiles.filter((p) => p.dataType === 'number').slice(0, maxCols);
  const k = numCols.length;
  const matrix: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));

  for (let i = 0; i < k; i++) {
    matrix[i][i] = 1;
    for (let j = i + 1; j < k; j++) {
      const idxA = numCols[i].index;
      const idxB = numCols[j].index;
      const xs: number[] = [];
      const ys: number[] = [];

      for (let r = 0; r < rows.length; r++) {
        const va = parseNumericCell(rows[r]?.[idxA]).value;
        const vb = parseNumericCell(rows[r]?.[idxB]).value;
        if (va !== null && vb !== null) {
          xs.push(va);
          ys.push(vb);
        }
      }

      const n = xs.length;
      if (n < 3) {
        matrix[i][j] = 0;
        matrix[j][i] = 0;
        continue;
      }

      const meanX = xs.reduce((a, b) => a + b, 0) / n;
      const meanY = ys.reduce((a, b) => a + b, 0) / n;
      let cov = 0;
      let varX = 0;
      let varY = 0;
      for (let m = 0; m < n; m++) {
        const dx = xs[m] - meanX;
        const dy = ys[m] - meanY;
        cov += dx * dy;
        varX += dx * dx;
        varY += dy * dy;
      }
      const denom = Math.sqrt(varX * varY);
      const corr = denom > 1e-12 ? cov / denom : 0;
      matrix[i][j] = corr;
      matrix[j][i] = corr;
    }
  }

  return {
    columns: numCols.map((c) => c.name),
    matrix,
  };
}

/**
 * Extracts chronological price or return series and computes financial performance/risk metrics.
 */
export function computeFinancialSeriesMetrics(
  headers: string[],
  rows: string[][],
  mapping: CsvSchemaMapping,
  riskFreeRate = 0.042
): FinancialSeriesMetrics | null {
  if (!mapping.isConfirmedFinancial || mapping.analysisMode === 'general') {
    return null;
  }

  const dateIdx = mapping.dateColumn ? headers.indexOf(mapping.dateColumn) : -1;

  if (mapping.analysisMode === 'price' && mapping.priceColumn) {
    const pIdx = headers.indexOf(mapping.priceColumn);
    if (pIdx === -1) return null;

    const points: Array<{ label: string; ts: number | null; price: number }> = [];
    for (let r = 0; r < rows.length; r++) {
      const val = parseNumericCell(rows[r]?.[pIdx]).value;
      if (val !== null && val > 0) {
        const rawDate = dateIdx !== -1 ? rows[r]?.[dateIdx] ?? '' : '';
        const ts = dateIdx !== -1 ? parseDateCell(rawDate) : null;
        points.push({
          label: rawDate || `Row ${r + 1}`,
          ts,
          price: val,
        });
      }
    }

    if (points.length < 3) return null;

    // Sort ascending chronologically if timestamps exist
    if (points.every((pt) => pt.ts !== null)) {
      points.sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
    }

    const prices = points.map((pt) => pt.price);
    const diag: HistoricalDiagnostics = estimateHistoricalParameters(
      prices,
      TRADING_DAYS_PER_YEAR,
      riskFreeRate
    );

    const dailySimpleReturns: number[] = [];
    for (let i = 1; i < prices.length; i++) {
      dailySimpleReturns.push((prices[i] - prices[i - 1]) / prices[i - 1]);
    }

    const startPrice = prices[0];
    const endPrice = prices[prices.length - 1];

    return {
      sourceType: 'price',
      observationCount: prices.length,
      startPrice,
      endPrice,
      cumulativeReturn: (endPrice - startPrice) / startPrice,
      dailyMeanReturn:
        dailySimpleReturns.reduce((a, b) => a + b, 0) / Math.max(1, dailySimpleReturns.length),
      dailyMeanLogReturn: diag.dailyMeanLogReturn,
      dailyVolatility: diag.dailyStdDev,
      annualizedDrift: diag.annualizedDrift,
      annualizedVolatility: diag.annualizedVolatility,
      maxDrawdown: diag.maxDrawdown,
      sharpeRatio: diag.sharpeRatio,
      riskFreeRate,
      dailySimpleReturns,
      dailyLogReturns: diag.logReturns,
      equityCurve: points.map((pt) => ({
        label: pt.label,
        value: pt.price,
        cumulativeReturnPct: ((pt.price - startPrice) / startPrice) * 100,
      })),
    };
  }

  if (mapping.analysisMode === 'returns' && mapping.returnColumn) {
    const rIdx = headers.indexOf(mapping.returnColumn);
    if (rIdx === -1) return null;

    const points: Array<{ label: string; ts: number | null; ret: number }> = [];
    for (let r = 0; r < rows.length; r++) {
      const val = parseNumericCell(rows[r]?.[rIdx]).value;
      if (val !== null) {
        const rawDate = dateIdx !== -1 ? rows[r]?.[dateIdx] ?? '' : '';
        const ts = dateIdx !== -1 ? parseDateCell(rawDate) : null;
        points.push({
          label: rawDate || `Row ${r + 1}`,
          ts,
          ret: val,
        });
      }
    }

    if (points.length < 3) return null;
    if (points.every((pt) => pt.ts !== null)) {
      points.sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
    }

    const dailyLogReturns: number[] = [];
    const dailySimpleReturns: number[] = [];
    const equityCurve: Array<{ label: string; value: number; cumulativeReturnPct: number }> = [];
    let equity = 100;
    let peak = equity;
    let maxDrawdown = 0;

    for (const pt of points) {
      let logR: number;
      let simpleR: number;
      if (mapping.returnFormat === 'log') {
        logR = pt.ret;
        simpleR = Math.exp(logR) - 1;
      } else {
        simpleR = Math.max(-0.9999, pt.ret);
        logR = Math.log(1 + simpleR);
      }
      dailyLogReturns.push(logR);
      dailySimpleReturns.push(simpleR);
      equity *= Math.exp(logR);
      if (equity > peak) peak = equity;
      const dd = (peak - equity) / peak;
      if (dd > maxDrawdown) maxDrawdown = dd;
      equityCurve.push({
        label: pt.label,
        value: equity,
        cumulativeReturnPct: equity - 100,
      });
    }

    const n = dailyLogReturns.length;
    const dailyMeanLog = dailyLogReturns.reduce((a, b) => a + b, 0) / n;
    const sumSq = dailyLogReturns.reduce((acc, r) => acc + (r - dailyMeanLog) ** 2, 0);
    const dailyStdDev = Math.sqrt(sumSq / Math.max(1, n - 1));
    const annualizedVolatility = dailyStdDev * Math.sqrt(TRADING_DAYS_PER_YEAR);
    const annualizedDrift =
      dailyMeanLog * TRADING_DAYS_PER_YEAR + 0.5 * annualizedVolatility * annualizedVolatility;
    const sharpeRatio =
      annualizedVolatility > 1e-9 ? (annualizedDrift - riskFreeRate) / annualizedVolatility : 0;

    return {
      sourceType: 'returns',
      observationCount: points.length,
      startPrice: 100,
      endPrice: equity,
      cumulativeReturn: (equity - 100) / 100,
      dailyMeanReturn: dailySimpleReturns.reduce((a, b) => a + b, 0) / n,
      dailyMeanLogReturn: dailyMeanLog,
      dailyVolatility: dailyStdDev,
      annualizedDrift,
      annualizedVolatility,
      maxDrawdown,
      sharpeRatio,
      riskFreeRate,
      dailySimpleReturns,
      dailyLogReturns,
      equityCurve,
    };
  }

  return null;
}

/**
 * Runs a GBM Monte Carlo simulation parameterized directly from the uploaded CSV dataset.
 */
export function runCsvMonteCarloSimulation(
  metrics: FinancialSeriesMetrics,
  options: {
    horizonDays: number;
    numPaths: number;
    initialPriceOverride?: number;
    riskFreeRate?: number;
    antithetic?: boolean;
    seed?: number;
  }
): SimulationResult {
  const s0 =
    options.initialPriceOverride && options.initialPriceOverride > 0
      ? options.initialPriceOverride
      : metrics.endPrice;

  return runMonteCarloGBM({
    s0,
    mu: metrics.annualizedDrift,
    sigma: Math.max(0.005, metrics.annualizedVolatility),
    horizonDays: options.horizonDays,
    numPaths: options.numPaths,
    riskFreeRate: options.riskFreeRate ?? metrics.riskFreeRate,
    targetPrice: s0,
    antithetic: options.antithetic ?? true,
    seed: options.seed ?? 2026,
    maxSamplePathsToStore: 160,
  });
}

/**
 * Sample built-in CSV datasets for immediate exploration.
 */
export function generateSampleFinancialCsv(): string {
  const lines = ['Date,Open,High,Low,Close,Volume'];
  let price = 142.5;
  const start = new Date('2025-11-26T00:00:00Z');
  let state = 4201;
  const nextRand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };

  for (let i = 0; i < 260; i++) {
    const dt = new Date(start.getTime() + i * 86400_000);
    if (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) continue;
    const z = Math.sqrt(-2 * Math.log(Math.max(1e-9, nextRand()))) * Math.cos(2 * Math.PI * nextRand());
    const open = price * (1 + (nextRand() - 0.5) * 0.004);
    const close = price * Math.exp(0.00055 + 0.0165 * z);
    const high = Math.max(open, close) * (1 + nextRand() * 0.012);
    const low = Math.min(open, close) * (1 - nextRand() * 0.012);
    const vol = Math.round(18_000_000 + nextRand() * 24_000_000);
    lines.push(
      `${dt.toISOString().slice(0, 10)},${open.toFixed(2)},${high.toFixed(2)},${low.toFixed(2)},${close.toFixed(2)},${vol}`
    );
    price = close;
  }
  return lines.join('\n');
}

export function generateSampleGeneralCsv(): string {
  const lines = ['RecordID,Region,MarketingSpend_USD,WebsiteTraffic,ConversionRate,MonthlyRevenue_USD'];
  const regions = ['North America', 'Europe', 'Asia Pacific', 'Latin America'];
  let state = 9182;
  const nextRand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };

  for (let i = 1; i <= 80; i++) {
    const region = regions[i % regions.length];
    const spend = 2000 + nextRand() * 8000;
    const traffic = Math.round(spend * 4.2 + (nextRand() - 0.5) * 3500);
    const conv = 0.018 + nextRand() * 0.025;
    const rev = spend * (2.4 + conv * 35) + (nextRand() - 0.5) * 1800;
    // Inject a couple of intentional quality issues for user cleaning preview testing
    if (i === 14) {
      lines.push(`${i},${region},NA,${traffic},${(conv * 100).toFixed(2)}%,${rev.toFixed(2)}`);
    } else if (i === 42) {
      lines.push(`${i},${region},${spend.toFixed(2)},${traffic},${(conv * 100).toFixed(2)}%,${(rev * 2.8).toFixed(2)}`);
    } else {
      lines.push(`${i},${region},${spend.toFixed(2)},${traffic},${(conv * 100).toFixed(2)}%,${rev.toFixed(2)}`);
    }
  }
  // Duplicate row for cleaning demonstration
  lines.push(lines[5]);
  return lines.join('\n');
}
