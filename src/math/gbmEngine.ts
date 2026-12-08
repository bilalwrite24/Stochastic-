/**
 * Quantitative Stochastic Finance Engine
 * Implements Geometric Brownian Motion (GBM) via exact Itô's Lemma discretization,
 * Maximum Likelihood Estimation (MLE) for historical drift & volatility,
 * Box-Muller standard normal generation, Antithetic Variates variance reduction,
 * Value at Risk (VaR), Conditional Value at Risk (CVaR), and Black-Scholes analytics.
 */

export const TRADING_DAYS_PER_YEAR = 252;

export interface HistoricalDiagnostics {
  sampleCount: number;
  dailyMeanLogReturn: number;
  dailyStdDev: number;
  annualizedDrift: number; // mu = r_bar * 252 + 0.5 * sigma^2
  annualizedVolatility: number; // sigma = s * sqrt(252)
  annualizedMeanLogReturn: number; // mu - 0.5 * sigma^2
  annualizedSimpleReturn: number;
  sharpeRatio: number;
  maxDrawdown: number;
  skewness: number;
  excessKurtosis: number;
  logReturns: number[];
}

export interface TheoreticalMetrics {
  expectedPrice: number; // E[S_T] = S_0 * exp(mu * T)
  medianPrice: number; // Med[S_T] = S_0 * exp((mu - 0.5*sigma^2) * T)
  stdDevPrice: number; // sqrt(S_0^2 * exp(2*mu*T) * (exp(sigma^2 * T) - 1))
  ci95Lower: number; // 2.5th percentile analytical log-normal
  ci95Upper: number; // 97.5th percentile analytical log-normal
  ci90Lower: number; // 5th percentile analytical log-normal
  ci90Upper: number; // 95th percentile analytical log-normal
  probabilityOfProfit: number; // P(S_T > S_0)
  probabilityAboveTarget: number; // P(S_T >= K)
  blackScholesCall: number;
  blackScholesPut: number;
  d1: number;
  d2: number;
}

export interface SimulationConfig {
  s0: number;
  mu: number; // Annualized drift (decimal, e.g. 0.14 = 14%)
  sigma: number; // Annualized volatility (decimal, e.g. 0.28 = 28%)
  horizonDays: number; // e.g. 252 trading days
  numPaths: number; // e.g. 1000..10000
  riskFreeRate: number; // e.g. 0.042 = 4.2%
  targetPrice: number; // K for target probability & option pricing
  antithetic: boolean; // Variance reduction toggle
  seed: number; // Deterministic PRNG seed
  stepsPerDay?: number; // Sub-steps per trading day (default 1 => totalTimeSteps = horizonDays * stepsPerDay)
  maxSamplePathsToStore?: number;
}

export interface PercentileStep {
  day: number;
  tYears: number;
  p5: number;
  p25: number;
  p50: number;
  p75: number;
  p95: number;
  mean: number;
  theoreticalMean: number;
}

export interface HistogramBin {
  x0: number;
  x1: number;
  midpoint: number;
  count: number;
  empiricalDensity: number;
  theoreticalDensity: number;
}

export interface ConvergencePoint {
  n: number;
  runningMean: number;
  standardError: number;
  ciLower: number;
  ciUpper: number;
  theoreticalMean: number;
}

export interface SimulationResult {
  config: SimulationConfig;
  percentileSeries: PercentileStep[];
  samplePaths: number[][]; // Each path has length horizonDays + 1
  pathMatrix: Float64Array; // Full [day * numPaths + path] simulated price matrix
  terminalPrices: Float64Array;
  histogram: HistogramBin[];
  convergence: ConvergencePoint[];
  theoretical: TheoreticalMetrics;
  empirical: {
    mean: number;
    median: number;
    stdDev: number;
    standardError: number;
    min: number;
    max: number;
    p5: number;
    p25: number;
    p75: number;
    p95: number;
    var95: number; // Loss relative to S_0 (positive number represents loss amount)
    var95Pct: number;
    var99: number;
    var99Pct: number;
    cvar95: number;
    cvar95Pct: number;
    cvar99: number;
    cvar99Pct: number;
    probabilityOfProfit: number;
    probabilityAboveTarget: number;
    mcCallPrice: number;
    mcPutPrice: number;
    meanRelativeErrorPct: number;
    meanMaxDrawdownPct: number;
    p95MaxDrawdownPct: number;
  };
  executionTimeMs: number;
}

/**
 * Mulberry32 fast, deterministic 32-bit PRNG for reproducible Monte Carlo runs.
 */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Box-Muller transform: maps two independent U(0,1) uniforms into two
 * independent standard normal variates Z1, Z2 ~ N(0, 1).
 */
export function boxMullerPair(rng: () => number): [number, number] {
  let u1 = rng();
  // Guard against log(0)
  while (u1 <= 1e-12) {
    u1 = rng();
  }
  const u2 = rng();
  const mag = Math.sqrt(-2.0 * Math.log(u1));
  const theta = 2.0 * Math.PI * u2;
  return [mag * Math.cos(theta), mag * Math.sin(theta)];
}

/**
 * Standard normal PDF phi(x).
 */
export function normalPDF(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

/**
 * Standard normal CDF Phi(x) via Abramowitz & Stegun 7.1.26 approximation
 * (max absolute error < 1.5e-7).
 */
export function normalCDF(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.SQRT2;
  const t = 1.0 / (1.0 + 0.3275911 * absX);
  const y =
    1.0 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t *
      Math.exp(-absX * absX);
  return 0.5 * (1.0 + sign * y);
}

/**
 * Exact theoretical Log-Normal Probability Density Function of S_T under GBM.
 * ln(S_T) ~ N(ln(S_0) + (mu - 0.5*sigma^2)*T, sigma^2 * T)
 */
export function logNormalPDF(
  x: number,
  s0: number,
  mu: number,
  sigma: number,
  tYears: number
): number {
  if (x <= 0 || s0 <= 0 || tYears <= 0 || sigma <= 0) {
    return 0;
  }
  const meanLog = Math.log(s0) + (mu - 0.5 * sigma * sigma) * tYears;
  const stdLog = sigma * Math.sqrt(tYears);
  const z = (Math.log(x) - meanLog) / stdLog;
  return Math.exp(-0.5 * z * z) / (x * stdLog * Math.sqrt(2 * Math.PI));
}

/**
 * Computes quantile from sorted ascending Float64Array using linear interpolation.
 */
export function sortedQuantile(sorted: Float64Array | number[], q: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  if (n === 1) return sorted[0];
  const pos = (n - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (base + 1 < n) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

/**
 * Maximum Likelihood Estimation (MLE) of GBM parameters from historical close prices.
 */
export function estimateHistoricalParameters(
  prices: number[],
  tradingDaysPerYear = TRADING_DAYS_PER_YEAR,
  riskFreeRate = 0.042
): HistoricalDiagnostics {
  if (prices.length < 3) {
    return {
      sampleCount: 0,
      dailyMeanLogReturn: 0,
      dailyStdDev: 0,
      annualizedDrift: 0.08,
      annualizedVolatility: 0.2,
      annualizedMeanLogReturn: 0.06,
      annualizedSimpleReturn: 0.08,
      sharpeRatio: 0.19,
      maxDrawdown: 0,
      skewness: 0,
      excessKurtosis: 0,
      logReturns: [],
    };
  }

  const logReturns: number[] = [];
  for (let i = 1; i < prices.length; i++) {
    if (prices[i] > 0 && prices[i - 1] > 0) {
      logReturns.push(Math.log(prices[i] / prices[i - 1]));
    }
  }

  const n = logReturns.length;
  const dailyMean = logReturns.reduce((acc, r) => acc + r, 0) / n;

  let sumSq = 0;
  let sumCube = 0;
  let sumQuad = 0;
  for (let i = 0; i < n; i++) {
    const d = logReturns[i] - dailyMean;
    const d2 = d * d;
    sumSq += d2;
    sumCube += d2 * d;
    sumQuad += d2 * d2;
  }

  const dailyVariance = sumSq / Math.max(1, n - 1);
  const dailyStdDev = Math.sqrt(dailyVariance);
  const popStdDev = Math.sqrt(sumSq / Math.max(1, n));

  const annualizedVolatility = dailyStdDev * Math.sqrt(tradingDaysPerYear);
  const annualizedMeanLogReturn = dailyMean * tradingDaysPerYear;
  // Itô's Lemma drift correction: mu = E[ln(S_t/S_0)]/t + 0.5 * sigma^2
  const annualizedDrift = annualizedMeanLogReturn + 0.5 * annualizedVolatility * annualizedVolatility;
  const annualizedSimpleReturn = Math.exp(annualizedDrift) - 1;

  const sharpeRatio =
    annualizedVolatility > 1e-9
      ? (annualizedDrift - riskFreeRate) / annualizedVolatility
      : 0;

  // Max drawdown across price series
  let peak = prices[0];
  let maxDrawdown = 0;
  for (let i = 1; i < prices.length; i++) {
    if (prices[i] > peak) {
      peak = prices[i];
    }
    const dd = (peak - prices[i]) / peak;
    if (dd > maxDrawdown) {
      maxDrawdown = dd;
    }
  }

  const skewness =
    popStdDev > 1e-12 ? sumCube / n / Math.pow(popStdDev, 3) : 0;
  const excessKurtosis =
    popStdDev > 1e-12 ? sumQuad / n / Math.pow(popStdDev, 4) - 3 : 0;

  return {
    sampleCount: n,
    dailyMeanLogReturn: dailyMean,
    dailyStdDev,
    annualizedDrift,
    annualizedVolatility,
    annualizedMeanLogReturn,
    annualizedSimpleReturn,
    sharpeRatio,
    maxDrawdown,
    skewness,
    excessKurtosis,
    logReturns,
  };
}

/**
 * Computes exact analytical GBM moments and Black-Scholes-Merton European option prices.
 */
export function computeTheoreticalMoments(params: {
  s0: number;
  mu: number;
  sigma: number;
  horizonDays: number;
  tradingDaysPerYear?: number;
  riskFreeRate?: number;
  targetPrice?: number;
}): TheoreticalMetrics {
  const {
    s0,
    mu,
    sigma,
    horizonDays,
    tradingDaysPerYear = TRADING_DAYS_PER_YEAR,
    riskFreeRate = 0.042,
    targetPrice = s0,
  } = params;

  const T = Math.max(1e-6, horizonDays / tradingDaysPerYear);
  const volSqrtT = Math.max(1e-9, sigma * Math.sqrt(T));
  const driftLog = (mu - 0.5 * sigma * sigma) * T;

  const expectedPrice = s0 * Math.exp(mu * T);
  const medianPrice = s0 * Math.exp(driftLog);
  const variance = s0 * s0 * Math.exp(2 * mu * T) * (Math.exp(sigma * sigma * T) - 1);
  const stdDevPrice = Math.sqrt(Math.max(0, variance));

  const ci95Lower = s0 * Math.exp(driftLog - 1.95996398454 * volSqrtT);
  const ci95Upper = s0 * Math.exp(driftLog + 1.95996398454 * volSqrtT);
  const ci90Lower = s0 * Math.exp(driftLog - 1.64485362695 * volSqrtT);
  const ci90Upper = s0 * Math.exp(driftLog + 1.64485362695 * volSqrtT);

  // Under real-world drift mu: P(S_T > K) = Phi((ln(S_0/K) + (mu - 0.5*sigma^2)T) / (sigma*sqrt(T)))
  const safeTarget = Math.max(1e-6, targetPrice);
  const zProfit = driftLog / volSqrtT;
  const zTarget = (Math.log(s0 / safeTarget) + driftLog) / volSqrtT;

  const probabilityOfProfit = normalCDF(zProfit);
  const probabilityAboveTarget = normalCDF(zTarget);

  // Risk-neutral Black-Scholes-Merton option valuation
  const d1 =
    (Math.log(s0 / safeTarget) + (riskFreeRate + 0.5 * sigma * sigma) * T) /
    volSqrtT;
  const d2 = d1 - volSqrtT;
  const discountedK = safeTarget * Math.exp(-riskFreeRate * T);

  const blackScholesCall = s0 * normalCDF(d1) - discountedK * normalCDF(d2);
  const blackScholesPut = discountedK * normalCDF(-d2) - s0 * normalCDF(-d1);

  return {
    expectedPrice,
    medianPrice,
    stdDevPrice,
    ci95Lower,
    ci95Upper,
    ci90Lower,
    ci90Upper,
    probabilityOfProfit,
    probabilityAboveTarget,
    blackScholesCall,
    blackScholesPut,
    d1,
    d2,
  };
}

/**
 * Executes a full Monte Carlo simulation of Geometric Brownian Motion.
 */
export function runMonteCarloGBM(config: SimulationConfig): SimulationResult {
  const tStart = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const s0 = Math.max(0.01, config.s0);
  const mu = config.mu;
  const sigma = Math.max(0.001, config.sigma);
  const horizonDays = Math.max(1, Math.round(config.horizonDays));
  const numPaths = Math.max(20, Math.round(config.numPaths));
  const riskFreeRate = config.riskFreeRate;
  const targetPrice = Math.max(0.01, config.targetPrice);
  const stepsPerDay = Math.max(1, Math.min(8, Math.round(config.stepsPerDay ?? 1)));
  const maxSamplePathsToStore = config.maxSamplePathsToStore ?? 150;

  const dt = 1 / (TRADING_DAYS_PER_YEAR * stepsPerDay);
  const driftStep = (mu - 0.5 * sigma * sigma) * dt;
  const volStep = sigma * Math.sqrt(dt);

  const rng = mulberry32(config.seed);

  // Store values by day in flat Float64Array [day * numPaths + path] for O(1) percentile sorting
  // If horizonDays * numPaths is large (e.g. 504 * 10000 = 5.04M floats = ~40MB), still very fast in V8!
  const matrix = new Float64Array((horizonDays + 1) * numPaths);
  for (let p = 0; p < numPaths; p++) {
    matrix[p] = s0;
  }

  const sampleStride = Math.max(1, Math.floor(numPaths / maxSamplePathsToStore));
  const samplePaths: number[][] = [];
  const sampleIndices: number[] = [];
  for (let p = 0; p < numPaths && sampleIndices.length < maxSamplePathsToStore; p += sampleStride) {
    sampleIndices.push(p);
    samplePaths.push(new Array(horizonDays + 1));
    samplePaths[samplePaths.length - 1][0] = s0;
  }
  const sampleMap = new Int32Array(numPaths).fill(-1);
  sampleIndices.forEach((pIdx, sIdx) => {
    sampleMap[pIdx] = sIdx;
  });

  if (config.antithetic) {
    const half = Math.floor(numPaths / 2);
    for (let p = 0; p < half; p++) {
      const pPos = 2 * p;
      const pNeg = 2 * p + 1;
      let pricePos = s0;
      let priceNeg = s0;
      const sPosIdx = sampleMap[pPos];
      const sNegIdx = sampleMap[pNeg];

      let spareZ: number | null = null;
      for (let d = 1; d <= horizonDays; d++) {
        for (let sub = 0; sub < stepsPerDay; sub++) {
          let z: number;
          if (spareZ !== null) {
            z = spareZ;
            spareZ = null;
          } else {
            const [z1, z2] = boxMullerPair(rng);
            z = z1;
            spareZ = z2;
          }
          pricePos = pricePos * Math.exp(driftStep + volStep * z);
          priceNeg = priceNeg * Math.exp(driftStep - volStep * z);
        }
        const rowOffset = d * numPaths;
        matrix[rowOffset + pPos] = pricePos;
        matrix[rowOffset + pNeg] = priceNeg;
        if (sPosIdx !== -1) samplePaths[sPosIdx][d] = pricePos;
        if (sNegIdx !== -1) samplePaths[sNegIdx][d] = priceNeg;
      }
    }
    if (numPaths % 2 === 1) {
      const last = numPaths - 1;
      let price = s0;
      const sIdx = sampleMap[last];
      for (let d = 1; d <= horizonDays; d++) {
        for (let sub = 0; sub < stepsPerDay; sub++) {
          const [z1] = boxMullerPair(rng);
          price = price * Math.exp(driftStep + volStep * z1);
        }
        matrix[d * numPaths + last] = price;
        if (sIdx !== -1) samplePaths[sIdx][d] = price;
      }
    }
  } else {
    for (let p = 0; p < numPaths; p++) {
      let price = s0;
      const sIdx = sampleMap[p];
      let spareZ: number | null = null;
      for (let d = 1; d <= horizonDays; d++) {
        for (let sub = 0; sub < stepsPerDay; sub++) {
          let z: number;
          if (spareZ !== null) {
            z = spareZ;
            spareZ = null;
          } else {
            const [z1, z2] = boxMullerPair(rng);
            z = z1;
            spareZ = z2;
          }
          price = price * Math.exp(driftStep + volStep * z);
        }
        matrix[d * numPaths + p] = price;
        if (sIdx !== -1) samplePaths[sIdx][d] = price;
      }
    }
  }

  // Compute daily percentile slices
  const percentileSeries: PercentileStep[] = new Array(horizonDays + 1);
  const scratch = new Float64Array(numPaths);

  for (let d = 0; d <= horizonDays; d++) {
    const rowOffset = d * numPaths;
    let sum = 0;
    for (let p = 0; p < numPaths; p++) {
      const val = matrix[rowOffset + p];
      scratch[p] = val;
      sum += val;
    }
    scratch.sort();
    const tYears = d / TRADING_DAYS_PER_YEAR;
    percentileSeries[d] = {
      day: d,
      tYears,
      p5: sortedQuantile(scratch, 0.05),
      p25: sortedQuantile(scratch, 0.25),
      p50: sortedQuantile(scratch, 0.5),
      p75: sortedQuantile(scratch, 0.75),
      p95: sortedQuantile(scratch, 0.95),
      mean: sum / numPaths,
      theoreticalMean: s0 * Math.exp(mu * tYears),
    };
  }

  // Terminal distribution analysis
  const terminalPrices = matrix.slice(horizonDays * numPaths, (horizonDays + 1) * numPaths);
  const sortedTerminal = new Float64Array(terminalPrices);
  sortedTerminal.sort();

  let sumT = 0;
  let profitCount = 0;
  let targetCount = 0;
  let callPayoffSum = 0;
  let putPayoffSum = 0;

  for (let p = 0; p < numPaths; p++) {
    const st = terminalPrices[p];
    sumT += st;
    if (st > s0) profitCount++;
    if (st >= targetPrice) targetCount++;
    if (st > targetPrice) callPayoffSum += st - targetPrice;
    if (targetPrice > st) putPayoffSum += targetPrice - st;
  }

  const empiricalMean = sumT / numPaths;
  let varSum = 0;
  for (let p = 0; p < numPaths; p++) {
    const diff = terminalPrices[p] - empiricalMean;
    varSum += diff * diff;
  }
  const empiricalStdDev = Math.sqrt(varSum / Math.max(1, numPaths - 1));
  const standardError = empiricalStdDev / Math.sqrt(numPaths);

  const p5 = sortedQuantile(sortedTerminal, 0.05);
  const p1 = sortedQuantile(sortedTerminal, 0.01);
  const p25 = sortedQuantile(sortedTerminal, 0.25);
  const median = sortedQuantile(sortedTerminal, 0.5);
  const p75 = sortedQuantile(sortedTerminal, 0.75);
  const p95 = sortedQuantile(sortedTerminal, 0.95);

  // Value at Risk (loss relative to initial S_0)
  const var95 = Math.max(0, s0 - p5);
  const var99 = Math.max(0, s0 - p1);

  // Conditional Value at Risk (Expected Shortfall: average of worst 5% and worst 1%)
  const cutoff5 = Math.max(1, Math.floor(numPaths * 0.05));
  let tailSum5 = 0;
  for (let i = 0; i < cutoff5; i++) {
    tailSum5 += sortedTerminal[i];
  }
  const cvar95 = Math.max(0, s0 - tailSum5 / cutoff5);

  const cutoff1 = Math.max(1, Math.floor(numPaths * 0.01));
  let tailSum1 = 0;
  for (let i = 0; i < cutoff1; i++) {
    tailSum1 += sortedTerminal[i];
  }
  const cvar99 = Math.max(0, s0 - tailSum1 / cutoff1);

  const T = horizonDays / TRADING_DAYS_PER_YEAR;
  const theoretical = computeTheoreticalMoments({
    s0,
    mu,
    sigma,
    horizonDays,
    riskFreeRate,
    targetPrice,
  });

  // Note: real-world MC vs risk-neutral Black-Scholes is distinct unless mu === r_f.
  // For option pricing parity, we also compute discounted expectation under current drift,
  // or better yet: evaluate risk-neutral discounted payoff using standardized Z or note mu vs r_f.
  // To make MC Option Pricing match Black-Scholes accurately even when mu != r_f,
  // we compute a dedicated risk-neutral control check or discount factor when mu=rf.
  // Wait: let's run an ultra-fast risk-neutral terminal sample for MC Black-Scholes validation!
  const rnRng = mulberry32((config.seed ^ 0x9e3779b9) >>> 0);
  const rnDriftT = (riskFreeRate - 0.5 * sigma * sigma) * T;
  const rnVolSqrtT = sigma * Math.sqrt(T);
  let rnCallSum = 0;
  let rnPutSum = 0;
  const rnPairs = Math.floor(numPaths / 2);
  for (let i = 0; i < rnPairs; i++) {
    const [z] = boxMullerPair(rnRng);
    const st1 = s0 * Math.exp(rnDriftT + rnVolSqrtT * z);
    const st2 = s0 * Math.exp(rnDriftT - rnVolSqrtT * z);
    if (st1 > targetPrice) rnCallSum += st1 - targetPrice;
    else rnPutSum += targetPrice - st1;
    if (st2 > targetPrice) rnCallSum += st2 - targetPrice;
    else rnPutSum += targetPrice - st2;
  }
  const discount = Math.exp(-riskFreeRate * T);
  const mcCallPrice = discount * (rnCallSum / Math.max(1, rnPairs * 2));
  const mcPutPrice = discount * (rnPutSum / Math.max(1, rnPairs * 2));

  // Histogram bins (28 bins spanning from 1st to 99.5th percentile for clean readability)
  const numBins = 28;
  const histMin = Math.max(0.01, sortedQuantile(sortedTerminal, 0.005));
  const histMax = Math.max(histMin * 1.05, sortedQuantile(sortedTerminal, 0.995));
  const binWidth = (histMax - histMin) / numBins;
  const counts = new Array<number>(numBins).fill(0);

  for (let p = 0; p < numPaths; p++) {
    const val = terminalPrices[p];
    if (val >= histMin && val <= histMax) {
      const idx = Math.min(numBins - 1, Math.floor((val - histMin) / binWidth));
      counts[idx]++;
    }
  }

  const histogram: HistogramBin[] = new Array(numBins);
  for (let b = 0; b < numBins; b++) {
    const x0 = histMin + b * binWidth;
    const x1 = x0 + binWidth;
    const midpoint = 0.5 * (x0 + x1);
    histogram[b] = {
      x0,
      x1,
      midpoint,
      count: counts[b],
      empiricalDensity: counts[b] / (numPaths * binWidth),
      theoreticalDensity: logNormalPDF(midpoint, s0, mu, sigma, T),
    };
  }

  // Convergence curve across 30 sample checkpoints
  const convergence: ConvergencePoint[] = [];
  const checkpoints = Math.min(30, numPaths);
  const stepN = Math.max(1, Math.floor(numPaths / checkpoints));
  let runningSum = 0;
  let runningSqSum = 0;
  for (let p = 0; p < numPaths; p++) {
    const val = terminalPrices[p];
    runningSum += val;
    runningSqSum += val * val;
    const n = p + 1;
    if ((n >= 10 && n % stepN === 0) || n === numPaths) {
      const rMean = runningSum / n;
      const rVar = Math.max(0, runningSqSum / n - rMean * rMean);
      const rSe = Math.sqrt(rVar / n);
      convergence.push({
        n,
        runningMean: rMean,
        standardError: rSe,
        ciLower: rMean - 1.96 * rSe,
        ciUpper: rMean + 1.96 * rSe,
        theoreticalMean: theoretical.expectedPrice,
      });
    }
  }

  // Path-wise Maximum Drawdown analysis across simulated trajectories
  const pathMaxDrawdowns = new Float64Array(numPaths);
  let ddSum = 0;
  for (let p = 0; p < numPaths; p++) {
    let peak = s0;
    let maxDd = 0;
    for (let d = 1; d <= horizonDays; d++) {
      const price = matrix[d * numPaths + p];
      if (price > peak) peak = price;
      const dd = peak > 0 ? (peak - price) / peak : 0;
      if (dd > maxDd) maxDd = dd;
    }
    const ddPct = maxDd * 100;
    pathMaxDrawdowns[p] = ddPct;
    ddSum += ddPct;
  }
  pathMaxDrawdowns.sort();
  const meanMaxDrawdownPct = ddSum / numPaths;
  const p95MaxDrawdownPct = sortedQuantile(pathMaxDrawdowns, 0.95);

  const tEnd = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    config: {
      ...config,
      stepsPerDay,
    },
    percentileSeries,
    samplePaths,
    pathMatrix: matrix,
    terminalPrices,
    histogram,
    convergence,
    theoretical,
    empirical: {
      mean: empiricalMean,
      median,
      stdDev: empiricalStdDev,
      standardError,
      min: sortedTerminal[0],
      max: sortedTerminal[numPaths - 1],
      p5,
      p25,
      p75,
      p95,
      var95,
      var95Pct: (var95 / s0) * 100,
      var99,
      var99Pct: (var99 / s0) * 100,
      cvar95,
      cvar95Pct: (cvar95 / s0) * 100,
      cvar99,
      cvar99Pct: (cvar99 / s0) * 100,
      probabilityOfProfit: profitCount / numPaths,
      probabilityAboveTarget: targetCount / numPaths,
      mcCallPrice,
      mcPutPrice,
      meanRelativeErrorPct:
        ((empiricalMean - theoretical.expectedPrice) / theoretical.expectedPrice) * 100,
      meanMaxDrawdownPct,
      p95MaxDrawdownPct,
    },
    executionTimeMs: Math.max(0.1, tEnd - tStart),
  };
}

/**
 * Generates clean CSV report of simulation percentile trajectory and key summary parameters.
 */
export function exportSimulationCSV(result: SimulationResult, ticker: string): string {
  const lines: string[] = [
    `# StockSim AI — Geometric Brownian Motion Monte Carlo Report`,
    `# Ticker,${ticker}`,
    `# S0,${result.config.s0.toFixed(4)},Mu,${result.config.mu.toFixed(6)},Sigma,${result.config.sigma.toFixed(6)}`,
    `# Paths,${result.config.numPaths},HorizonDays,${result.config.horizonDays},Antithetic,${result.config.antithetic}`,
    `# Analytical E[S_T],${result.theoretical.expectedPrice.toFixed(4)},Empirical Mean,${result.empirical.mean.toFixed(4)}`,
    `# VaR 95%,${result.empirical.var95.toFixed(4)},CVaR 95%,${result.empirical.cvar95.toFixed(4)}`,
    ``,
    `Day,TimeYears,P5,P25,P50_Median,P75,P95,EmpiricalMean,TheoreticalExpectedMean`,
  ];

  for (const row of result.percentileSeries) {
    lines.push(
      [
        row.day,
        row.tYears.toFixed(6),
        row.p5.toFixed(4),
        row.p25.toFixed(4),
        row.p50.toFixed(4),
        row.p75.toFixed(4),
        row.p95.toFixed(4),
        row.mean.toFixed(4),
        row.theoreticalMean.toFixed(4),
      ].join(',')
    );
  }

  return lines.join('\n');
}

/**
 * Exports all raw Monte Carlo simulated price paths as a clean rectangular CSV
 * (Day,TimeYears,Path_1,...,Path_N) for external quantitative tools (Python, R, MATLAB, Excel).
 */
export function exportRawPathsCSV(result: SimulationResult): string {
  const { horizonDays, numPaths } = result.config;
  const { pathMatrix } = result;

  const headerCols = new Array<string>(numPaths + 2);
  headerCols[0] = 'Day';
  headerCols[1] = 'TimeYears';
  for (let p = 0; p < numPaths; p++) {
    headerCols[p + 2] = `Path_${p + 1}`;
  }

  const lines = new Array<string>(horizonDays + 2);
  lines[0] = headerCols.join(',');

  const rowCols = new Array<string>(numPaths + 2);
  for (let d = 0; d <= horizonDays; d++) {
    const rowOffset = d * numPaths;
    rowCols[0] = String(d);
    rowCols[1] = (d / TRADING_DAYS_PER_YEAR).toFixed(6);
    for (let p = 0; p < numPaths; p++) {
      rowCols[p + 2] = pathMatrix[rowOffset + p].toFixed(4);
    }
    lines[d + 1] = rowCols.join(',');
  }

  return lines.join('\n');
}
