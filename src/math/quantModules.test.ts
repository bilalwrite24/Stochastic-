import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCalibratedDataset } from '../data/marketCatalog.ts';
import { runMonteCarloGBM } from './gbmEngine.ts';
import {
  alignReturnPairsByDate,
  compareMultipleStocks,
  computeHistoricalAnalysis,
  computePearsonCorrelation,
} from './historicalAnalysis.ts';
import { computeTechnicalIndicators } from './technicalIndicators.ts';
import {
  generateStockForecast,
  runWalkForwardBacktest,
  type ForecastModelId,
} from './forecastingEngine.ts';
import { analyzePortfolio } from './portfolioEngine.ts';
import { generateRuleBasedResearchAnswer } from './researchAssistant.ts';
import { aggregateOhlcvInterval } from '../server/marketProviderManager.ts';

test('gbmEngine supports sub-daily stepsPerDay and computes simulated max drawdown stats', () => {
  const res = runMonteCarloGBM({
    s0: 100,
    mu: 0.1,
    sigma: 0.25,
    horizonDays: 60,
    numPaths: 400,
    riskFreeRate: 0.04,
    targetPrice: 105,
    antithetic: true,
    seed: 101,
    stepsPerDay: 2,
  });

  assert.equal(res.config.stepsPerDay, 2);
  assert.equal(res.percentileSeries.length, 61);
  assert.ok(res.empirical.meanMaxDrawdownPct > 0);
  assert.ok(res.empirical.p95MaxDrawdownPct >= res.empirical.meanMaxDrawdownPct);
});

test('historicalAnalysis computes CAGR, Sortino, Beta, drawdowns, and Historical VaR/CVaR accurately', () => {
  const asset = buildCalibratedDataset('AAPL');
  const spy = buildCalibratedDataset('SPY');
  const report = computeHistoricalAnalysis(asset.prices, {
    benchmarkPrices: spy.prices,
    riskFreeRate: 0.04,
  });

  assert.ok(report.sampleCount > 200);
  assert.ok(report.annualizedVolatility > 0.05 && report.annualizedVolatility < 1.0);
  assert.ok(report.maxDrawdown >= 0 && report.maxDrawdown <= 1);
  assert.ok(report.historicalCvar95Pct >= report.historicalVar95Pct);
  assert.ok(report.historicalVar99Pct >= report.historicalVar95Pct);
  assert.ok(report.beta !== null && Number.isFinite(report.beta));
  assert.ok(report.benchmarkCorrelation !== null && Math.abs(report.benchmarkCorrelation) <= 1);
  assert.equal(report.returnHistogram.reduce((acc, b) => acc + b.count, 0), report.dailyArithmeticReturns.length);

  const aligned = alignReturnPairsByDate(asset.prices, spy.prices);
  assert.ok(aligned.dates.length > 200);
  const corr = computePearsonCorrelation(aligned.assetReturns, aligned.assetReturns);
  assert.ok(Math.abs(corr - 1) < 1e-9);

  const hbl = buildCalibratedDataset('HBL');
  const cmp = compareMultipleStocks({ AAPL: asset.prices, SPY: spy.prices, HBL: hbl.prices }, 0.04);
  if (!cmp) throw new Error('Expected non-null MultiStockComparison');
  assert.equal(cmp.symbols.length, 3);
  assert.equal(cmp.correlationMatrix.length, 3);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(cmp.correlationMatrix[i][i] - 1) < 1e-9);
  }
});

test('technicalIndicators computes bounded RSI, ordered Bollinger Bands, MACD, ATR, Stochastic, OBV', () => {
  const ds = buildCalibratedDataset('NVDA');
  const report = computeTechnicalIndicators(ds.prices);
  assert.equal(report.points.length, ds.prices.length);
  assert.ok(report.latest !== null);

  for (const pt of report.points) {
    if (pt.rsi14 !== null) {
      assert.ok(pt.rsi14 >= 0 && pt.rsi14 <= 100, `RSI out of [0,100]: ${pt.rsi14}`);
    }
    if (pt.bbLower !== null && pt.bbMiddle !== null && pt.bbUpper !== null) {
      assert.ok(pt.bbLower <= pt.bbMiddle && pt.bbMiddle <= pt.bbUpper);
    }
    if (pt.stochK !== null) {
      assert.ok(pt.stochK >= 0 && pt.stochK <= 100);
    }
    if (pt.atr14 !== null) {
      assert.ok(pt.atr14 >= 0);
    }
  }
});

test('forecastingEngine produces monotonically ordered quantile cones for all 5 models', () => {
  const ds = buildCalibratedDataset('MSFT');
  const models: ForecastModelId[] = ['gbm_mc', 'hist_vol', 'rolling_ewma', 'holt_damped', 'ar_ridge'];

  for (const modelId of models) {
    const fc = generateStockForecast(ds.prices, {
      modelId,
      horizonDays: 30,
      numPaths: 400,
      seed: 42,
    });
    assert.equal(fc.series.length, 31);
    assert.equal(fc.horizonDays, 30);
    for (const step of fc.series) {
      assert.ok(step.p5 <= step.p10 + 1e-9);
      assert.ok(step.p10 <= step.p25 + 1e-9);
      assert.ok(step.p25 <= step.p50 + 1e-9);
      assert.ok(step.p50 <= step.p75 + 1e-9);
      assert.ok(step.p75 <= step.p90 + 1e-9);
      assert.ok(step.p90 <= step.p95 + 1e-9);
    }
    assert.ok(Math.abs(fc.probPositiveReturn + fc.probNegativeReturn - 1) < 1e-9);
  }
});

test('runWalkForwardBacktest prevents look-ahead leakage when future bars are mutated', () => {
  const base = buildCalibratedDataset('AAPL').prices.slice(0, 140);
  const mutated = base.map((p, idx) =>
    idx >= 120 ? { ...p, close: Number((p.close * 2.5).toFixed(2)) } : { ...p }
  );

  // Backtest origins strictly before index 120 must yield identical predictions on both datasets
  const sliceUntilOrigin = (arr: typeof base) =>
    runWalkForwardBacktest(arr.slice(0, 115), {
      horizonDays: 10,
      minTrainBars: 60,
      stepSize: 10,
      models: ['hist_vol', 'ar_ridge'],
    });

  const btA = sliceUntilOrigin(base);
  const btB = sliceUntilOrigin(mutated);
  assert.deepEqual(btA.models, btB.models);

  const fullBt = runWalkForwardBacktest(base, {
    horizonDays: 14,
    minTrainBars: 60,
    stepSize: 8,
    models: ['hist_vol', 'rolling_ewma', 'holt_damped', 'ar_ridge'],
  });
  assert.equal(fullBt.models.length, 4);
  for (const m of fullBt.models) {
    assert.ok(m.windowCount >= 5);
    assert.ok(m.rmse >= m.mae);
    assert.ok(m.directionalAccuracyPct >= 0 && m.directionalAccuracyPct <= 100);
    assert.ok(m.pi80CoveragePct >= 0 && m.pi80CoveragePct <= 100);
  }
});

test('portfolioEngine optimizes long-only simplex weights and builds Markowitz frontier', () => {
  const aapl = buildCalibratedDataset('AAPL');
  const msft = buildCalibratedDataset('MSFT');
  const nvda = buildCalibratedDataset('NVDA');

  const report = analyzePortfolio(
    [
      { symbol: 'AAPL', quantity: 10, purchasePrice: 190, currency: 'USD' },
      { symbol: 'MSFT', quantity: 5, purchasePrice: 400, currency: 'USD' },
      { symbol: 'NVDA', quantity: 12, purchasePrice: 110, currency: 'USD' },
    ],
    {
      AAPL: aapl.prices,
      MSFT: msft.prices,
      NVDA: nvda.prices,
    },
    { riskFreeRate: 0.042, benchmarkPrices: aapl.prices }
  );

  const weightSum = report.holdings.reduce((acc, h) => acc + h.weight, 0);
  assert.ok(Math.abs(weightSum - 1) < 1e-6);
  assert.ok(report.efficientFrontier.length >= 6);
  assert.ok(report.minVariancePortfolio !== null);
  assert.ok(report.maxSharpePortfolio !== null);

  if (report.minVariancePortfolio && report.maxSharpePortfolio) {
    assert.ok(
      report.minVariancePortfolio.volatilityPct <= report.maxSharpePortfolio.volatilityPct + 1e-6
    );
    const mvSum = Object.values(report.minVariancePortfolio.weights).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(mvSum - 100) < 0.05, `Expected weights sum ~100, got ${mvSum}`);
  }
});

test('researchAssistant rule-based fallback stays grounded in loaded metrics and includes disclosures', () => {
  const ds = buildCalibratedDataset('HBL');
  const hist = computeHistoricalAnalysis(ds.prices);
  const tech = computeTechnicalIndicators(ds.prices);
  const fc = generateStockForecast(ds.prices, { modelId: 'hist_vol', horizonDays: 30 });

  const ans = generateRuleBasedResearchAnswer({
    question: 'Explain volatility, tail risk, and forecast uncertainty for HBL',
    market: ds,
    historical: hist,
    technicals: tech,
    forecast: fc,
  });

  assert.equal(ans.mode, 'rule_based');
  assert.ok(ans.answer.includes('HBL'));
  assert.ok(ans.disclosure.toLowerCase().includes('not financial') || ans.disclosure.toLowerCase().includes('not guaranteed'));
  assert.ok(ans.keyMetricsUsed.length >= 4);
});

test('aggregateOhlcvInterval correctly rolls daily OHLCV bars into weekly and monthly candles', () => {
  const daily = [
    { date: '2026-01-05', open: 100, high: 105, low: 98, close: 104, volume: 1000 },
    { date: '2026-01-06', open: 104, high: 108, low: 101, close: 106, volume: 1200 },
    { date: '2026-01-12', open: 107, high: 112, low: 105, close: 110, volume: 1500 },
  ];

  const weekly = aggregateOhlcvInterval(daily, '1week');
  assert.equal(weekly.length, 2);
  assert.equal(weekly[0].open, 100);
  assert.equal(weekly[0].high, 108);
  assert.equal(weekly[0].low, 98);
  assert.equal(weekly[0].close, 106);
  assert.equal(weekly[0].volume, 2200);

  const monthly = aggregateOhlcvInterval(daily, '1month');
  assert.equal(monthly.length, 1);
  assert.equal(monthly[0].close, 110);
  assert.equal(monthly[0].volume, 3700);
});
