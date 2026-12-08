import { TRADING_DAYS_PER_YEAR, sortedQuantile } from './gbmEngine.ts';
import { computePearsonCorrelation } from './historicalAnalysis.ts';
import type { PricePoint } from '../data/marketCatalog.ts';

export interface PortfolioHoldingInput {
  symbol: string;
  quantity: number;
  purchasePrice: number;
  currency: string;
}

export interface HoldingValuation {
  symbol: string;
  currency: string;
  quantity: number;
  purchasePrice: number;
  currentPrice: number;
  costBasis: number;
  marketValue: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  weight: number;
  annualizedReturn: number;
  annualizedVol: number;
}

export interface FrontierPoint {
  expectedReturnPct: number;
  volatilityPct: number;
  sharpeRatio: number;
  weights: Record<string, number>;
}

export interface PortfolioScenarioComparison {
  name: string;
  expectedReturnPct: number;
  volatilityPct: number;
  sharpeRatio: number;
  var95Pct: number;
  weights: Record<string, number>;
}

export interface PortfolioAnalysisReport {
  holdings: HoldingValuation[];
  totalMarketValue: number;
  totalCostBasis: number;
  totalUnrealizedPnl: number;
  totalUnrealizedPnlPct: number;
  mixedCurrencyWarning: boolean;
  overlapObservations: number;
  annualizedReturnPct: number;
  annualizedVolatilityPct: number;
  sharpeRatio: number;
  portfolioBeta: number | null;
  historicalVar95Pct: number;
  historicalCvar95Pct: number;
  parametricVar95Pct: number;
  correlationSymbols: string[];
  correlationMatrix: number[][];
  efficientFrontier: FrontierPoint[];
  minVariancePortfolio: FrontierPoint | null;
  maxSharpePortfolio: FrontierPoint | null;
  scenarios: PortfolioScenarioComparison[];
  portfolioEquityCurve: Array<{ date: string; value: number }>;
}

/**
 * Projects an arbitrary weight vector onto the probability simplex {w >= 0, sum(w) = 1}.
 */
function projectSimplex(v: number[]): number[] {
  const n = v.length;
  const u = [...v].sort((a, b) => b - a);
  let cssv = 0;
  let rho = -1;
  for (let i = 0; i < n; i++) {
    cssv += u[i];
    const t = (cssv - 1) / (i + 1);
    if (u[i] - t > 0) rho = i;
  }
  let sumRho = 0;
  for (let i = 0; i <= rho; i++) sumRho += u[i];
  const theta = (sumRho - 1) / Math.max(1, rho + 1);
  return v.map((val) => Math.max(0, val - theta));
}

function portfolioStats(
  weights: number[],
  meanAnn: number[],
  covAnn: number[][],
  rf: number
): { ret: number; vol: number; sharpe: number } {
  let ret = 0;
  let variance = 0;
  const n = weights.length;
  for (let i = 0; i < n; i++) {
    ret += weights[i] * meanAnn[i];
    for (let j = 0; j < n; j++) {
      variance += weights[i] * weights[j] * covAnn[i][j];
    }
  }
  const vol = Math.sqrt(Math.max(1e-10, variance));
  const sharpe = vol > 1e-9 ? (ret - rf) / vol : 0;
  return { ret, vol, sharpe };
}

/**
 * Minimizes 0.5 * w^T Cov w - gamma * mu^T w over the probability simplex using projected gradient descent.
 */
function solveLongOnlyMeanVariance(
  meanAnn: number[],
  covAnn: number[][],
  gamma: number
): number[] {
  const n = meanAnn.length;
  let w = new Array(n).fill(1 / n);
  // Estimate Lipschitz step size from trace of covariance
  let trace = 0;
  for (let i = 0; i < n; i++) trace += covAnn[i][i];
  const stepSize = 1 / Math.max(0.05, trace * 2.5);

  for (let iter = 0; iter < 350; iter++) {
    const grad = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      let cw = 0;
      for (let j = 0; j < n; j++) cw += covAnn[i][j] * w[j];
      grad[i] = cw - gamma * meanAnn[i];
    }
    const next = w.map((wi, i) => wi - stepSize * grad[i]);
    w = projectSimplex(next);
  }
  return w;
}

export function analyzePortfolio(
  holdingsInput: PortfolioHoldingInput[],
  seriesBySymbol: Record<string, PricePoint[]>,
  options: {
    riskFreeRate?: number;
    benchmarkPrices?: PricePoint[] | null;
  } = {}
): PortfolioAnalysisReport {
  const rf = options.riskFreeRate ?? 0.042;
  const validHoldings = holdingsInput.filter((h) => h.quantity > 0 && h.purchasePrice > 0);
  const currencies = new Set(validHoldings.map((h) => h.currency.toUpperCase()));
  const mixedCurrencyWarning = currencies.size > 1;

  // Build maps and valuations
  const rawValuations = validHoldings.map((h) => {
    const pts = [...(seriesBySymbol[h.symbol] ?? [])].sort((a, b) => a.date.localeCompare(b.date));
    const currentPrice = pts[pts.length - 1]?.close ?? h.purchasePrice;
    const marketValue = h.quantity * currentPrice;
    const costBasis = h.quantity * h.purchasePrice;
    return {
      ...h,
      pts,
      currentPrice,
      marketValue,
      costBasis,
      unrealizedPnl: marketValue - costBasis,
      unrealizedPnlPct: costBasis > 0 ? ((marketValue - costBasis) / costBasis) * 100 : 0,
    };
  });

  const totalMarketValue = rawValuations.reduce((a, b) => a + b.marketValue, 0);
  const totalCostBasis = rawValuations.reduce((a, b) => a + b.costBasis, 0);
  const totalUnrealizedPnl = totalMarketValue - totalCostBasis;
  const totalUnrealizedPnlPct = totalCostBasis > 0 ? (totalUnrealizedPnl / totalCostBasis) * 100 : 0;

  // Align overlapping dates across holdings with >= 10 bars
  const activeForHistory = rawValuations.filter((h) => h.pts.length >= 10);
  const correlationSymbols = activeForHistory.map((h) => h.symbol);

  let overlapDates: string[] = [];
  if (activeForHistory.length >= 1) {
    const maps = activeForHistory.map((h) => {
      const m = new Map<string, number>();
      for (const p of h.pts) m.set(p.date, p.close);
      return m;
    });
    overlapDates = Array.from(maps[0].keys())
      .sort()
      .filter((d) => maps.every((m) => m.has(d)));
  }

  const assetDailyRets: number[][] = activeForHistory.map((h) => {
    const m = new Map(h.pts.map((p) => [p.date, p.close]));
    const rets: number[] = [];
    for (let i = 1; i < overlapDates.length; i++) {
      const p0 = m.get(overlapDates[i - 1])!;
      const p1 = m.get(overlapDates[i])!;
      rets.push((p1 - p0) / p0);
    }
    return rets;
  });

  const m = assetDailyRets[0]?.length ?? 0;
  const k = activeForHistory.length;

  const meanAnn: number[] = new Array(k).fill(0);
  const volAnn: number[] = new Array(k).fill(0);
  const covAnn: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  const correlationMatrix: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));

  if (m >= 5 && k >= 1) {
    const dailyMeans = assetDailyRets.map((r) => r.reduce((a, b) => a + b, 0) / m);
    for (let i = 0; i < k; i++) {
      meanAnn[i] = dailyMeans[i] * TRADING_DAYS_PER_YEAR;
      for (let j = 0; j < k; j++) {
        let cov = 0;
        for (let t = 0; t < m; t++) {
          cov += (assetDailyRets[i][t] - dailyMeans[i]) * (assetDailyRets[j][t] - dailyMeans[j]);
        }
        covAnn[i][j] = (cov / Math.max(1, m - 1)) * TRADING_DAYS_PER_YEAR;
        correlationMatrix[i][j] =
          i === j ? 1 : Number(computePearsonCorrelation(assetDailyRets[i], assetDailyRets[j]).toFixed(4));
      }
      volAnn[i] = Math.sqrt(Math.max(1e-10, covAnn[i][i]));
    }
  }

  const holdings: HoldingValuation[] = rawValuations.map((h) => {
    const idx = correlationSymbols.indexOf(h.symbol);
    return {
      symbol: h.symbol,
      currency: h.currency,
      quantity: h.quantity,
      purchasePrice: h.purchasePrice,
      currentPrice: h.currentPrice,
      costBasis: h.costBasis,
      marketValue: h.marketValue,
      unrealizedPnl: h.unrealizedPnl,
      unrealizedPnlPct: h.unrealizedPnlPct,
      weight: totalMarketValue > 0 ? h.marketValue / totalMarketValue : 0,
      annualizedReturn: idx !== -1 ? meanAnn[idx] : 0,
      annualizedVol: idx !== -1 ? volAnn[idx] : 0,
    };
  });

  // Current portfolio weights aligned to activeForHistory
  const activeWeightSum = activeForHistory.reduce((acc, h) => acc + h.marketValue, 0);
  const currentWeights = activeForHistory.map((h) =>
    activeWeightSum > 0 ? h.marketValue / activeWeightSum : 1 / Math.max(1, k)
  );

  // Portfolio historical daily returns & equity curve
  const portfolioDailyRets: number[] = [];
  const portfolioEquityCurve: Array<{ date: string; value: number }> = [];
  if (m >= 2 && k >= 1) {
    let eq = 100;
    portfolioEquityCurve.push({ date: overlapDates[0], value: eq });
    for (let t = 0; t < m; t++) {
      let r = 0;
      for (let i = 0; i < k; i++) r += currentWeights[i] * assetDailyRets[i][t];
      portfolioDailyRets.push(r);
      eq *= 1 + r;
      portfolioEquityCurve.push({ date: overlapDates[t + 1], value: Number(eq.toFixed(2)) });
    }
  }

  const curStats = k > 0 && m >= 5 ? portfolioStats(currentWeights, meanAnn, covAnn, rf) : { ret: 0, vol: 0, sharpe: 0 };

  // Historical VaR & CVaR (daily 95%)
  const sortedPort = [...portfolioDailyRets].sort((a, b) => a - b);
  const q5 = sortedPort.length > 0 ? sortedQuantile(sortedPort, 0.05) : 0;
  const cut5 = Math.max(1, Math.floor(sortedPort.length * 0.05));
  const cvar5 =
    sortedPort.length > 0
      ? sortedPort.slice(0, cut5).reduce((a, b) => a + b, 0) / cut5
      : 0;
  const historicalVar95Pct = Math.max(0, -q5 * 100);
  const historicalCvar95Pct = Math.max(0, -cvar5 * 100);
  const dailyVol = curStats.vol / Math.sqrt(TRADING_DAYS_PER_YEAR);
  const parametricVar95Pct = Math.max(0, (1.6448536 * dailyVol - curStats.ret / TRADING_DAYS_PER_YEAR) * 100);

  // Benchmark Beta if benchmark series overlaps
  let portfolioBeta: number | null = null;
  if (options.benchmarkPrices && options.benchmarkPrices.length >= 10 && portfolioDailyRets.length >= 10) {
    const bMap = new Map<string, number>();
    const bPts = [...options.benchmarkPrices].sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 1; i < bPts.length; i++) {
      if (bPts[i - 1].close > 0) bMap.set(bPts[i].date, (bPts[i].close - bPts[i - 1].close) / bPts[i - 1].close);
    }
    const pPair: number[] = [];
    const bPair: number[] = [];
    for (let t = 0; t < portfolioDailyRets.length; t++) {
      const br = bMap.get(overlapDates[t + 1]);
      if (br !== undefined) {
        pPair.push(portfolioDailyRets[t]);
        bPair.push(br);
      }
    }
    if (pPair.length >= 10) {
      const mp = pPair.reduce((a, b) => a + b, 0) / pPair.length;
      const mb = bPair.reduce((a, b) => a + b, 0) / bPair.length;
      let cov = 0;
      let varB = 0;
      for (let i = 0; i < pPair.length; i++) {
        cov += (pPair[i] - mp) * (bPair[i] - mb);
        varB += (bPair[i] - mb) * (bPair[i] - mb);
      }
      if (varB > 1e-12) portfolioBeta = cov / varB;
    }
  }

  // Markowitz Efficient Frontier & Scenarios
  const efficientFrontier: FrontierPoint[] = [];
  let minVariancePortfolio: FrontierPoint | null = null;
  let maxSharpePortfolio: FrontierPoint | null = null;

  const toRecord = (w: number[]) => {
    const rec: Record<string, number> = {};
    correlationSymbols.forEach((sym, i) => {
      rec[sym] = Number((w[i] * 100).toFixed(2));
    });
    return rec;
  };

  if (k >= 2 && m >= 10) {
    const gammas = [0, 0.02, 0.05, 0.1, 0.16, 0.24, 0.35, 0.5, 0.75, 1.0, 1.5, 2.5, 4.0, 7.0];
    for (const gamma of gammas) {
      const w = solveLongOnlyMeanVariance(meanAnn, covAnn, gamma);
      const st = portfolioStats(w, meanAnn, covAnn, rf);
      const pt: FrontierPoint = {
        expectedReturnPct: st.ret * 100,
        volatilityPct: st.vol * 100,
        sharpeRatio: st.sharpe,
        weights: toRecord(w),
      };
      efficientFrontier.push(pt);
      if (!minVariancePortfolio || pt.volatilityPct < minVariancePortfolio.volatilityPct) {
        minVariancePortfolio = pt;
      }
      if (!maxSharpePortfolio || pt.sharpeRatio > maxSharpePortfolio.sharpeRatio) {
        maxSharpePortfolio = pt;
      }
    }
  }

  const scenarios: PortfolioScenarioComparison[] = [];
  if (k >= 1 && m >= 5) {
    scenarios.push({
      name: 'Current Holdings',
      expectedReturnPct: curStats.ret * 100,
      volatilityPct: curStats.vol * 100,
      sharpeRatio: curStats.sharpe,
      var95Pct: parametricVar95Pct,
      weights: toRecord(currentWeights),
    });

    if (k >= 2) {
      const eqW = new Array(k).fill(1 / k);
      const eqSt = portfolioStats(eqW, meanAnn, covAnn, rf);
      scenarios.push({
        name: 'Equal-Weight (1/N)',
        expectedReturnPct: eqSt.ret * 100,
        volatilityPct: eqSt.vol * 100,
        sharpeRatio: eqSt.sharpe,
        var95Pct: Math.max(0, (1.6448536 * (eqSt.vol / Math.sqrt(TRADING_DAYS_PER_YEAR)) - eqSt.ret / TRADING_DAYS_PER_YEAR) * 100),
        weights: toRecord(eqW),
      });

      if (minVariancePortfolio) {
        const mvDailyVol = minVariancePortfolio.volatilityPct / 100 / Math.sqrt(TRADING_DAYS_PER_YEAR);
        scenarios.push({
          name: 'Minimum Variance',
          expectedReturnPct: minVariancePortfolio.expectedReturnPct,
          volatilityPct: minVariancePortfolio.volatilityPct,
          sharpeRatio: minVariancePortfolio.sharpeRatio,
          var95Pct: Math.max(0, (1.6448536 * mvDailyVol - minVariancePortfolio.expectedReturnPct / 100 / TRADING_DAYS_PER_YEAR) * 100),
          weights: minVariancePortfolio.weights,
        });
      }
      if (maxSharpePortfolio) {
        const msDailyVol = maxSharpePortfolio.volatilityPct / 100 / Math.sqrt(TRADING_DAYS_PER_YEAR);
        scenarios.push({
          name: 'Max Sharpe (Tangency)',
          expectedReturnPct: maxSharpePortfolio.expectedReturnPct,
          volatilityPct: maxSharpePortfolio.volatilityPct,
          sharpeRatio: maxSharpePortfolio.sharpeRatio,
          var95Pct: Math.max(0, (1.6448536 * msDailyVol - maxSharpePortfolio.expectedReturnPct / 100 / TRADING_DAYS_PER_YEAR) * 100),
          weights: maxSharpePortfolio.weights,
        });
      }
    }
  }

  return {
    holdings,
    totalMarketValue,
    totalCostBasis,
    totalUnrealizedPnl,
    totalUnrealizedPnlPct,
    mixedCurrencyWarning,
    overlapObservations: m,
    annualizedReturnPct: curStats.ret * 100,
    annualizedVolatilityPct: curStats.vol * 100,
    sharpeRatio: curStats.sharpe,
    portfolioBeta,
    historicalVar95Pct,
    historicalCvar95Pct,
    parametricVar95Pct,
    correlationSymbols,
    correlationMatrix,
    efficientFrontier,
    minVariancePortfolio,
    maxSharpePortfolio,
    scenarios,
    portfolioEquityCurve,
  };
}
