import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCorrelationMatrix,
  computeFinancialSeriesMetrics,
  computeNumericColumnStats,
  generateSampleFinancialCsv,
  generateSampleGeneralCsv,
  inspectDataQuality,
  parseCsvTextSync,
  parseDateCell,
  parseNumericCell,
  previewDataCleaning,
  profileAndDetectSchema,
  runCsvMonteCarloSimulation,
} from './csvIntelligence';

test('parseNumericCell handles currency, commas, accounting negatives, percentages, and infinities', () => {
  assert.equal(parseNumericCell('$1,245.50').value, 1245.5);
  assert.equal(parseNumericCell('(42.25)').value, -42.25);
  assert.ok(Math.abs((parseNumericCell('2.5%').value ?? 0) - 0.025) < 1e-9);
  assert.equal(parseNumericCell('Infinity').isInfinite, true);
  assert.equal(parseNumericCell('NA').isMissing, true);
  assert.equal(parseNumericCell('abc').value, null);
});

test('parseDateCell parses ISO and slash dates without confusing ordinary numbers as dates', () => {
  assert.ok(parseDateCell('2025-11-26') !== null);
  assert.ok(parseDateCell('11/26/2025') !== null);
  assert.equal(parseDateCell('152.45'), null);
});

test('RFC-4180 CSV parser handles quoted commas and escaped quotes', () => {
  const csv = 'Date,Note,"Adj Close"\n2025-01-02,"Hello, ""World""",$150.25\n2025-01-03,Normal,152.10';
  const parsed = parseCsvTextSync(csv, 'quotes.csv');
  assert.equal(parsed.rowCount, 2);
  assert.equal(parsed.columnCount, 3);
  assert.equal(parsed.rows[0][1], 'Hello, "World"');
  assert.equal(parsed.rows[0][2], '$150.25');
});

test('Schema detector identifies financial price CSV vs return CSV vs non-financial CSV safely', () => {
  // 1. Financial OHLCV CSV
  const finCsv = generateSampleFinancialCsv();
  const finParsed = parseCsvTextSync(finCsv, 'equity.csv');
  const finSchema = profileAndDetectSchema(finParsed.headers, finParsed.rows);
  assert.equal(finSchema.mapping.dateColumn, 'Date');
  assert.equal(finSchema.mapping.priceColumn, 'Close');
  assert.equal(finSchema.mapping.analysisMode, 'price');
  assert.equal(finSchema.mapping.isConfirmedFinancial, true);

  // 2. Return-only CSV
  const retCsv = 'TradingDay,Daily_Return\n2025-01-02,1.2%\n2025-01-03,-0.8%\n2025-01-04,0.5%\n2025-01-05,0.9%';
  const retParsed = parseCsvTextSync(retCsv, 'returns.csv');
  const retSchema = profileAndDetectSchema(retParsed.headers, retParsed.rows);
  assert.equal(retSchema.mapping.returnColumn, 'Daily_Return');
  assert.equal(retSchema.mapping.analysisMode, 'returns');
  assert.equal(retSchema.mapping.isConfirmedFinancial, true);

  // 3. Non-financial CSV (should NOT treat MarketingSpend_USD or WebsiteTraffic as stock prices)
  const genCsv = generateSampleGeneralCsv();
  const genParsed = parseCsvTextSync(genCsv, 'marketing.csv');
  const genSchema = profileAndDetectSchema(genParsed.headers, genParsed.rows);
  assert.equal(genSchema.mapping.analysisMode, 'general');
  assert.equal(genSchema.mapping.isConfirmedFinancial, false);
  assert.equal(genSchema.mapping.priceColumn, null);
});

test('Data quality inspection and cleaning preview never mutate source and report exact counts', () => {
  const dirtyCsv = [
    'Date,Close,Volume',
    '2025-01-01,100.0,1000',
    '2025-01-02,102.5,1200',
    '2025-01-02,102.5,1200', // duplicate
    'bad-date,103.0,1100', // invalid date
    '2025-01-04,-5.0,900', // negative price
    '2025-01-05,NA,950', // missing numeric
  ].join('\n');

  const parsed = parseCsvTextSync(dirtyCsv, 'dirty.csv');
  const { profiles, mapping } = profileAndDetectSchema(parsed.headers, parsed.rows);
  const report = inspectDataQuality(parsed.headers, parsed.rows, profiles, mapping);

  assert.equal(report.originalRowCount, 6);
  assert.equal(report.duplicateRowCount, 1);
  assert.equal(report.invalidDateCells, 1);
  assert.equal(report.negativePriceCount, 1);
  assert.equal(report.missingValueCells, 1);

  const preview = previewDataCleaning(parsed.headers, parsed.rows, profiles, mapping, {
    removeDuplicates: true,
    removeInvalidDates: true,
    numericMissingStrategy: 'ffill',
    removeNegativePrices: true,
    removeOutliers: false,
  });

  assert.equal(preview.originalRowCount, 6);
  assert.equal(preview.removedRowCount, 3); // duplicate + invalid date + negative price
  assert.equal(preview.cleanedRowCount, 3);
  assert.equal(preview.missingValuesCorrected, 1);
  // Original array must remain untouched
  assert.equal(parsed.rows.length, 6);
});

test('Descriptive statistics, quartiles, outliers, and correlation matrix are mathematically accurate', () => {
  const csv = 'X,Y\n10,20\n12,24\n14,28\n16,32\n18,36\n20,40\n22,44\n24,48\n100,200';
  const parsed = parseCsvTextSync(csv, 'stats.csv');
  const { profiles } = profileAndDetectSchema(parsed.headers, parsed.rows);
  const stats = computeNumericColumnStats('X', 0, parsed.rows);

  assert.equal(stats.count, 9);
  assert.equal(stats.min, 10);
  assert.equal(stats.max, 100);
  assert.equal(stats.range, 90);
  assert.equal(stats.median, 18);
  assert.equal(stats.q25, 14);
  assert.equal(stats.q75, 22);
  assert.equal(stats.iqr, 8);
  assert.deepEqual(stats.outliers, [100]);

  const corr = computeCorrelationMatrix(profiles, parsed.rows);
  assert.ok(Math.abs(corr.matrix[0][1] - 1) < 1e-9);
});

test('CSV financial metrics and GBM simulation run cleanly for both price and return datasets', () => {
  const finParsed = parseCsvTextSync(generateSampleFinancialCsv(), 'equity.csv');
  const finSchema = profileAndDetectSchema(finParsed.headers, finParsed.rows);
  const metrics = computeFinancialSeriesMetrics(finParsed.headers, finParsed.rows, finSchema.mapping, 0.04);

  assert.ok(metrics !== null);
  assert.equal(metrics.sourceType, 'price');
  assert.ok(metrics.annualizedVolatility > 0.05 && metrics.annualizedVolatility < 0.8);

  const sim = runCsvMonteCarloSimulation(metrics, {
    horizonDays: 90,
    numPaths: 1000,
    seed: 777,
  });
  assert.equal(sim.config.horizonDays, 90);
  assert.equal(sim.config.numPaths, 1000);
  const probBelow = 1 - sim.empirical.probabilityOfProfit;
  assert.ok(probBelow >= 0 && probBelow <= 1);

  // Return-series simulation
  const retLines = ['Date,Daily_Return'];
  for (let i = 1; i <= 60; i++) {
    retLines.push(`2025-01-${String((i % 28) + 1).padStart(2, '0')},${((i % 5) - 1.8) * 0.005}`);
  }
  const retParsed = parseCsvTextSync(retLines.join('\n'), 'returns.csv');
  const retSchema = profileAndDetectSchema(retParsed.headers, retParsed.rows);
  const retMetrics = computeFinancialSeriesMetrics(retParsed.headers, retParsed.rows, retSchema.mapping, 0.04);
  assert.ok(retMetrics !== null);
  assert.equal(retMetrics.sourceType, 'returns');
  const retSim = runCsvMonteCarloSimulation(retMetrics, {
    horizonDays: 30,
    numPaths: 1000,
    initialPriceOverride: 100,
  });
  assert.equal(retSim.config.s0, 100);
});
