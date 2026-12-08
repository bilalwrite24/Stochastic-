import {
  TRADING_DAYS_PER_YEAR,
  estimateHistoricalParameters,
  normalCDF,
  runMonteCarloGBM,
  sortedQuantile,
} from './gbmEngine.ts';
import type { PricePoint } from '../data/marketCatalog.ts';

export type ForecastModelId =
  | 'gbm_mc'
  | 'hist_vol'
  | 'rolling_ewma'
  | 'holt_damped'
  | 'ar_ridge';

export interface ForecastPercentileStep {
  day: number;
  p5: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  p95: number;
  expected: number;
}

export interface ForecastResult {
  modelId: ForecastModelId;
  modelName: string;
  methodology: string;
  horizonDays: number;
  s0: number;
  targetPrice: number;
  annualizedDriftUsed: number;
  annualizedVolatilityUsed: number;
  expectedPrice: number;
  medianPrice: number;
  optimisticPrice: number; // P90
  pessimisticPrice: number; // P10
  p5: number;
  p95: number;
  intervalWidthPct: number; // (P90 - P10) / P50 * 100
  probPositiveReturn: number;
  probNegativeReturn: number;
  probReachTarget: number;
  series: ForecastPercentileStep[];
  insufficientDataWarning?: string;
}

export interface BacktestRow {
  originIndex: number;
  originDate: string;
  targetDate: string;
  actualPrice: number;
  predictedMedian: number;
  p10: number;
  p90: number;
  p5: number;
  p95: number;
  originPrice: number;
}

export interface BacktestModelMetrics {
  modelId: ForecastModelId;
  modelName: string;
  windowCount: number;
  mae: number;
  rmse: number;
  mapePct: number | null;
  directionalAccuracyPct: number;
  pi80CoveragePct: number; // Actual inside [P10, P90]
  pi90CoveragePct: number; // Actual inside [P5, P95]
  rows: BacktestRow[];
}

export interface BacktestReport {
  horizonDays: number;
  minTrainBars: number;
  stepSize: number;
  totalObservations: number;
  models: BacktestModelMetrics[];
  limitations: string[];
}

const INV_Z = {
  z5: -1.64485362695,
  z10: -1.28155156554,
  z25: -0.6744897502,
  z75: 0.6744897502,
  z90: 1.28155156554,
  z95: 1.64485362695,
};

function ewmaVolatility(logReturns: number[], lambda = 0.94): number {
  if (logReturns.length < 2) return 0.25;
  let variance = logReturns[0] * logReturns[0];
  for (let i = 1; i < logReturns.length; i++) {
    variance = lambda * variance + (1 - lambda) * logReturns[i] * logReturns[i];
  }
  return Math.max(0.03, Math.sqrt(variance * TRADING_DAYS_PER_YEAR));
}

function fitHoltDamped(closes: number[], alpha = 0.35, beta = 0.12, phi = 0.92): {
  level: number;
  trend: number;
  residualStd: number;
} {
  if (closes.length < 5) {
    return { level: closes[closes.length - 1] ?? 100, trend: 0, residualStd: 0.015 };
  }
  let level = closes[0];
  let trend = closes[1] - closes[0];
  const relErrors: number[] = [];

  for (let i = 1; i < closes.length; i++) {
    const forecast = level + phi * trend;
    const err = closes[i] - forecast;
    if (forecast > 0) relErrors.push(err / forecast);
    const nextLevel = alpha * closes[i] + (1 - alpha) * forecast;
    const nextTrend = beta * (nextLevel - level) + (1 - beta) * phi * trend;
    level = nextLevel;
    trend = nextTrend;
  }

  const meanErr = relErrors.reduce((a, b) => a + b, 0) / Math.max(1, relErrors.length);
  let sq = 0;
  for (const e of relErrors) sq += (e - meanErr) * (e - meanErr);
  const residualStd = Math.max(0.004, Math.sqrt(sq / Math.max(1, relErrors.length - 1)));
  return { level, trend, residualStd };
}

/**
 * Solves small linear system A x = b via Gaussian elimination with partial pivoting.
 */
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(M[row][col]) > Math.abs(M[pivot][col])) pivot = row;
    }
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-12) continue;
    for (let j = col; j <= n; j++) M[col][j] /= diag;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      for (let j = col; j <= n; j++) M[row][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

/**
 * Lightweight Ridge-regularized AR(5) on daily log returns (fit strictly on historical data).
 */
function fitArRidgeLogReturns(
  logReturns: number[],
  lags = 5,
  ridgeLambda = 12.0
): { weights: number[]; dailyNoiseStd: number } {
  const n = logReturns.length;
  if (n < lags + 12) {
    const mean = logReturns.reduce((a, b) => a + b, 0) / Math.max(1, n);
    return { weights: [mean, ...new Array(lags).fill(0)], dailyNoiseStd: 0.015 };
  }

  const p = lags + 1; // intercept + lags
  const XtX: number[][] = Array.from({ length: p }, () => new Array(p).fill(0));
  const Xty: number[] = new Array(p).fill(0);

  for (let t = lags; t < n; t++) {
    const x = [1];
    for (let l = 1; l <= lags; l++) x.push(logReturns[t - l]);
    const y = logReturns[t];
    for (let i = 0; i < p; i++) {
      Xty[i] += x[i] * y;
      for (let j = 0; j < p; j++) XtX[i][j] += x[i] * x[j];
    }
  }

  for (let i = 1; i < p; i++) XtX[i][i] += ridgeLambda;
  XtX[0][0] += 1e-6;

  const weights = solveLinearSystem(XtX, Xty);

  // Compute in-sample residual std (with df correction)
  let sq = 0;
  let count = 0;
  for (let t = lags; t < n; t++) {
    let pred = weights[0];
    for (let l = 1; l <= lags; l++) pred += weights[l] * logReturns[t - l];
    const err = logReturns[t] - pred;
    sq += err * err;
    count++;
  }
  const dailyNoiseStd = Math.max(0.004, Math.sqrt(sq / Math.max(1, count - p)));
  return { weights, dailyNoiseStd };
}

function buildLogNormalEnvelope(
  s0: number,
  mu: number,
  sigma: number,
  horizonDays: number,
  targetPrice: number
): Omit<ForecastResult, 'modelId' | 'modelName' | 'methodology'> {
  const series: ForecastPercentileStep[] = [];
  for (let d = 0; d <= horizonDays; d++) {
    const t = d / TRADING_DAYS_PER_YEAR;
    const meanLog = (mu - 0.5 * sigma * sigma) * t;
    const sd = sigma * Math.sqrt(t);
    series.push({
      day: d,
      p5: s0 * Math.exp(meanLog + INV_Z.z5 * sd),
      p10: s0 * Math.exp(meanLog + INV_Z.z10 * sd),
      p25: s0 * Math.exp(meanLog + INV_Z.z25 * sd),
      p50: s0 * Math.exp(meanLog),
      p75: s0 * Math.exp(meanLog + INV_Z.z75 * sd),
      p90: s0 * Math.exp(meanLog + INV_Z.z90 * sd),
      p95: s0 * Math.exp(meanLog + INV_Z.z95 * sd),
      expected: s0 * Math.exp(mu * t),
    });
  }

  const last = series[series.length - 1];
  const T = horizonDays / TRADING_DAYS_PER_YEAR;
  const volSqrtT = Math.max(1e-8, sigma * Math.sqrt(T));
  const driftT = (mu - 0.5 * sigma * sigma) * T;
  const probPositiveReturn = normalCDF(driftT / volSqrtT);
  const probReachTarget = normalCDF((Math.log(s0 / Math.max(1e-6, targetPrice)) + driftT) / volSqrtT);

  return {
    horizonDays,
    s0,
    targetPrice,
    annualizedDriftUsed: mu,
    annualizedVolatilityUsed: sigma,
    expectedPrice: last.expected,
    medianPrice: last.p50,
    optimisticPrice: last.p90,
    pessimisticPrice: last.p10,
    p5: last.p5,
    p95: last.p95,
    intervalWidthPct: ((last.p90 - last.p10) / Math.max(1e-6, last.p50)) * 100,
    probPositiveReturn,
    probNegativeReturn: 1 - probPositiveReturn,
    probReachTarget,
    series,
  };
}

export function generateStockForecast(
  pricesInput: PricePoint[],
  options: {
    modelId: ForecastModelId;
    horizonDays: number;
    targetPrice?: number;
    numPaths?: number;
    seed?: number;
  }
): ForecastResult {
  const prices = [...pricesInput]
    .filter((p) => Number.isFinite(p.close) && p.close > 0 && p.date)
    .sort((a, b) => a.date.localeCompare(b.date));

  const closes = prices.map((p) => p.close);
  const s0 = closes[closes.length - 1] ?? 100;
  const horizonDays = Math.max(1, Math.round(options.horizonDays));
  const targetPrice = Math.max(0.01, options.targetPrice ?? s0 * 1.05);

  const diag = estimateHistoricalParameters(closes);
  const insufficientDataWarning =
    horizonDays >= 252 && closes.length < 90
      ? `Only ${closes.length} historical observations available; 1-year forecast intervals carry elevated estimation uncertainty.`
      : closes.length < 25
      ? `Limited history (${closes.length} points); estimates may be unstable.`
      : undefined;

  if (options.modelId === 'gbm_mc') {
    const mc = runMonteCarloGBM({
      s0,
      mu: diag.annualizedDrift,
      sigma: Math.max(0.02, diag.annualizedVolatility),
      horizonDays,
      numPaths: options.numPaths ?? 2500,
      riskFreeRate: 0.042,
      targetPrice,
      antithetic: true,
      seed: options.seed ?? 2026,
      maxSamplePathsToStore: 0,
    });

    // Compute P10 and P90 per day from full pathMatrix
    const nPaths = mc.config.numPaths;
    const scratch = new Float64Array(nPaths);
    const series: ForecastPercentileStep[] = mc.percentileSeries.map((step, d) => {
      const off = d * nPaths;
      for (let p = 0; p < nPaths; p++) scratch[p] = mc.pathMatrix[off + p];
      scratch.sort();
      return {
        day: step.day,
        p5: step.p5,
        p10: sortedQuantile(scratch, 0.1),
        p25: step.p25,
        p50: step.p50,
        p75: step.p75,
        p90: sortedQuantile(scratch, 0.9),
        p95: step.p95,
        expected: step.mean,
      };
    });

    const last = series[series.length - 1];
    return {
      modelId: 'gbm_mc',
      modelName: 'GBM Monte Carlo Simulation',
      methodology: `Antithetic Box-Muller Monte Carlo (${nPaths.toLocaleString()} paths) calibrated via historical MLE`,
      horizonDays,
      s0,
      targetPrice,
      annualizedDriftUsed: diag.annualizedDrift,
      annualizedVolatilityUsed: diag.annualizedVolatility,
      expectedPrice: last.expected,
      medianPrice: last.p50,
      optimisticPrice: last.p90,
      pessimisticPrice: last.p10,
      p5: last.p5,
      p95: last.p95,
      intervalWidthPct: ((last.p90 - last.p10) / Math.max(1e-6, last.p50)) * 100,
      probPositiveReturn: mc.empirical.probabilityOfProfit,
      probNegativeReturn: 1 - mc.empirical.probabilityOfProfit,
      probReachTarget: mc.empirical.probabilityAboveTarget,
      series,
      insufficientDataWarning,
    };
  }

  if (options.modelId === 'hist_vol') {
    const env = buildLogNormalEnvelope(
      s0,
      diag.annualizedDrift,
      Math.max(0.02, diag.annualizedVolatility),
      horizonDays,
      targetPrice
    );
    return {
      ...env,
      modelId: 'hist_vol',
      modelName: 'Historical Volatility Parametric GBM',
      methodology: 'Closed-form log-normal quantile envelope using full-window historical MLE drift & volatility',
      insufficientDataWarning,
    };
  }

  if (options.modelId === 'rolling_ewma') {
    const recentCloses = closes.slice(-Math.min(60, closes.length));
    const recentDiag = estimateHistoricalParameters(recentCloses);
    const ewmaSig = ewmaVolatility(diag.logReturns, 0.94);
    const env = buildLogNormalEnvelope(
      s0,
      recentDiag.annualizedDrift,
      ewmaSig,
      horizonDays,
      targetPrice
    );
    return {
      ...env,
      modelId: 'rolling_ewma',
      modelName: 'Rolling 60d Drift + EWMA Volatility',
      methodology: 'Exponentially weighted variance (λ = 0.94 RiskMetrics) paired with trailing 60-day annualized drift',
      insufficientDataWarning,
    };
  }

  if (options.modelId === 'holt_damped') {
    const phi = 0.92;
    const { level, trend, residualStd } = fitHoltDamped(closes, 0.35, 0.12, phi);
    const series: ForecastPercentileStep[] = [];
    for (let d = 0; d <= horizonDays; d++) {
      let dampSum = 0;
      for (let k = 1; k <= d; k++) dampSum += Math.pow(phi, k);
      const meanPt = d === 0 ? s0 : Math.max(0.01, level + dampSum * trend);
      const sigmaH = residualStd * Math.sqrt(d);
      series.push({
        day: d,
        p5: meanPt * Math.exp(-0.5 * sigmaH * sigmaH + INV_Z.z5 * sigmaH),
        p10: meanPt * Math.exp(-0.5 * sigmaH * sigmaH + INV_Z.z10 * sigmaH),
        p25: meanPt * Math.exp(-0.5 * sigmaH * sigmaH + INV_Z.z25 * sigmaH),
        p50: meanPt,
        p75: meanPt * Math.exp(-0.5 * sigmaH * sigmaH + INV_Z.z75 * sigmaH),
        p90: meanPt * Math.exp(-0.5 * sigmaH * sigmaH + INV_Z.z90 * sigmaH),
        p95: meanPt * Math.exp(-0.5 * sigmaH * sigmaH + INV_Z.z95 * sigmaH),
        expected: meanPt,
      });
    }
    const last = series[series.length - 1];
    const T = horizonDays / TRADING_DAYS_PER_YEAR;
    const impliedDrift = Math.log(Math.max(1e-6, last.p50 / s0)) / Math.max(1e-4, T);
    const annVol = residualStd * Math.sqrt(TRADING_DAYS_PER_YEAR);
    const sigmaT = Math.max(1e-6, residualStd * Math.sqrt(horizonDays));
    const probPos = normalCDF(Math.log(last.p50 / s0) / sigmaT);
    const probTgt = normalCDF(Math.log(last.p50 / targetPrice) / sigmaT);
    return {
      modelId: 'holt_damped',
      modelName: 'Holt Damped Exponential Smoothing',
      methodology: 'Damped local linear trend (α=0.35, β=0.12, φ=0.92) with √h empirical residual bands',
      horizonDays,
      s0,
      targetPrice,
      annualizedDriftUsed: impliedDrift,
      annualizedVolatilityUsed: annVol,
      expectedPrice: last.expected,
      medianPrice: last.p50,
      optimisticPrice: last.p90,
      pessimisticPrice: last.p10,
      p5: last.p5,
      p95: last.p95,
      intervalWidthPct: ((last.p90 - last.p10) / Math.max(1e-6, last.p50)) * 100,
      probPositiveReturn: probPos,
      probNegativeReturn: 1 - probPos,
      probReachTarget: probTgt,
      series,
      insufficientDataWarning,
    };
  }

  // AR(5)-Ridge statistical/ML baseline
  const lags = 5;
  const { weights, dailyNoiseStd } = fitArRidgeLogReturns(diag.logReturns, lags, 12.0);
  const historyRets = diag.logReturns.slice(-lags);
  while (historyRets.length < lags) historyRets.unshift(0);

  const series: ForecastPercentileStep[] = [];
  let curPrice = s0;
  const rollingBuffer = [...historyRets];
  series.push({
    day: 0,
    p5: s0,
    p10: s0,
    p25: s0,
    p50: s0,
    p75: s0,
    p90: s0,
    p95: s0,
    expected: s0,
  });

  for (let d = 1; d <= horizonDays; d++) {
    let predRet = weights[0];
    for (let l = 1; l <= lags; l++) {
      predRet += weights[l] * rollingBuffer[rollingBuffer.length - l];
    }
    // Clamp extreme autoregressive blow-up
    predRet = Math.max(-0.04, Math.min(0.04, predRet));
    rollingBuffer.push(predRet);
    curPrice = curPrice * Math.exp(predRet);

    const sigmaH = dailyNoiseStd * Math.sqrt(d);
    series.push({
      day: d,
      p5: curPrice * Math.exp(INV_Z.z5 * sigmaH),
      p10: curPrice * Math.exp(INV_Z.z10 * sigmaH),
      p25: curPrice * Math.exp(INV_Z.z25 * sigmaH),
      p50: curPrice,
      p75: curPrice * Math.exp(INV_Z.z75 * sigmaH),
      p90: curPrice * Math.exp(INV_Z.z90 * sigmaH),
      p95: curPrice * Math.exp(INV_Z.z95 * sigmaH),
      expected: curPrice * Math.exp(0.5 * sigmaH * sigmaH),
    });
  }

  const last = series[series.length - 1];
  const T = horizonDays / TRADING_DAYS_PER_YEAR;
  const impliedDrift = Math.log(Math.max(1e-6, last.expected / s0)) / Math.max(1e-4, T);
  const annVol = dailyNoiseStd * Math.sqrt(TRADING_DAYS_PER_YEAR);
  const sigmaT = Math.max(1e-6, dailyNoiseStd * Math.sqrt(horizonDays));
  const probPos = normalCDF(Math.log(last.p50 / s0) / sigmaT);
  const probTgt = normalCDF(Math.log(last.p50 / targetPrice) / sigmaT);

  return {
    modelId: 'ar_ridge',
    modelName: 'AR(5)-Ridge Return Forecaster',
    methodology: 'L2-regularized 5-lag autoregressive log-return model (λ=12) with √h residual intervals',
    horizonDays,
    s0,
    targetPrice,
    annualizedDriftUsed: impliedDrift,
    annualizedVolatilityUsed: annVol,
    expectedPrice: last.expected,
    medianPrice: last.p50,
    optimisticPrice: last.p90,
    pessimisticPrice: last.p10,
    p5: last.p5,
    p95: last.p95,
    intervalWidthPct: ((last.p90 - last.p10) / Math.max(1e-6, last.p50)) * 100,
    probPositiveReturn: probPos,
    probNegativeReturn: 1 - probPos,
    probReachTarget: probTgt,
    series,
    insufficientDataWarning,
  };
}

/**
 * Strict Zero-Leakage Walk-Forward Backtest:
 * At every origin t_k >= minTrainBars, uses ONLY prices[0..t_k] to forecast horizonDays ahead,
 * then compares against actual prices[t_k + horizonDays].
 */
export function runWalkForwardBacktest(
  pricesInput: PricePoint[],
  options: {
    horizonDays?: number;
    minTrainBars?: number;
    stepSize?: number;
    models?: ForecastModelId[];
  } = {}
): BacktestReport {
  const prices = [...pricesInput]
    .filter((p) => Number.isFinite(p.close) && p.close > 0 && p.date)
    .sort((a, b) => a.date.localeCompare(b.date));

  const horizonDays = Math.max(1, Math.min(60, Math.round(options.horizonDays ?? 14)));
  const minTrainBars = Math.max(40, Math.min(prices.length - horizonDays - 2, options.minTrainBars ?? 60));
  const stepSize = Math.max(1, options.stepSize ?? Math.max(2, Math.floor((prices.length - minTrainBars - horizonDays) / 22)));
  const selectedModels: ForecastModelId[] = options.models ?? [
    'hist_vol',
    'rolling_ewma',
    'holt_damped',
    'ar_ridge',
  ];

  const modelLabels: Record<ForecastModelId, string> = {
    gbm_mc: 'GBM Monte Carlo',
    hist_vol: 'Historical Vol GBM',
    rolling_ewma: 'Rolling EWMA',
    holt_damped: 'Holt Damped Smoothing',
    ar_ridge: 'AR(5)-Ridge Baseline',
  };

  const resultsByModel = new Map<ForecastModelId, BacktestRow[]>();
  for (const m of selectedModels) resultsByModel.set(m, []);

  if (prices.length > minTrainBars + horizonDays) {
    for (let t = minTrainBars; t + horizonDays < prices.length; t += stepSize) {
      // Strictly slice history up to t (inclusive) — ZERO look-ahead leakage
      const trainSlice = prices.slice(0, t + 1);
      const originPrice = prices[t].close;
      const actualPrice = prices[t + horizonDays].close;
      const originDate = prices[t].date;
      const targetDate = prices[t + horizonDays].date;

      for (const m of selectedModels) {
        const fc = generateStockForecast(trainSlice, {
          modelId: m,
          horizonDays,
          numPaths: m === 'gbm_mc' ? 500 : undefined,
          seed: 2026 + t,
        });
        resultsByModel.get(m)!.push({
          originIndex: t,
          originDate,
          targetDate,
          actualPrice,
          predictedMedian: fc.medianPrice,
          p10: fc.pessimisticPrice,
          p90: fc.optimisticPrice,
          p5: fc.p5,
          p95: fc.p95,
          originPrice,
        });
      }
    }
  }

  const models: BacktestModelMetrics[] = selectedModels.map((modelId) => {
    const rows = resultsByModel.get(modelId) ?? [];
    const k = rows.length;
    if (k === 0) {
      return {
        modelId,
        modelName: modelLabels[modelId],
        windowCount: 0,
        mae: 0,
        rmse: 0,
        mapePct: null,
        directionalAccuracyPct: 0,
        pi80CoveragePct: 0,
        pi90CoveragePct: 0,
        rows: [],
      };
    }

    let absErrSum = 0;
    let sqErrSum = 0;
    let apeSum = 0;
    let allPositiveActuals = true;
    let dirHits = 0;
    let pi80Hits = 0;
    let pi90Hits = 0;

    for (const r of rows) {
      const err = r.actualPrice - r.predictedMedian;
      absErrSum += Math.abs(err);
      sqErrSum += err * err;
      if (r.actualPrice > 0.01) {
        apeSum += Math.abs(err) / r.actualPrice;
      } else {
        allPositiveActuals = false;
      }
      const actualDir = r.actualPrice >= r.originPrice;
      const predDir = r.predictedMedian >= r.originPrice;
      if (actualDir === predDir) dirHits++;
      if (r.actualPrice >= r.p10 && r.actualPrice <= r.p90) pi80Hits++;
      if (r.actualPrice >= r.p5 && r.actualPrice <= r.p95) pi90Hits++;
    }

    return {
      modelId,
      modelName: modelLabels[modelId],
      windowCount: k,
      mae: absErrSum / k,
      rmse: Math.sqrt(sqErrSum / k),
      mapePct: allPositiveActuals ? (apeSum / k) * 100 : null,
      directionalAccuracyPct: (dirHits / k) * 100,
      pi80CoveragePct: (pi80Hits / k) * 100,
      pi90CoveragePct: (pi90Hits / k) * 100,
      rows,
    };
  });

  return {
    horizonDays,
    minTrainBars,
    stepSize,
    totalObservations: prices.length,
    models,
    limitations: [
      'Walk-forward windows use strictly expanding historical slices P[0..t] prior to each forecast origin to eliminate look-ahead bias.',
      'Stationary log-normal models do not predict structural regime breaks, earnings surprises, or macro policy shocks.',
      'Empirical directional accuracy near 50% is mathematically consistent with weak-form market efficiency over short horizons.',
    ],
  };
}
