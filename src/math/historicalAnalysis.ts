import { TRADING_DAYS_PER_YEAR, sortedQuantile } from './gbmEngine.ts';
import type { PricePoint } from '../data/marketCatalog.ts';

export interface RollingVolPoint {
  date: string;
  vol20Ann: number | null;
  vol60Ann: number | null;
}

export interface MovingAveragePoint {
  date: string;
  close: number;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  ema12: number | null;
  ema26: number | null;
}

export interface DrawdownPoint {
  date: string;
  drawdownPct: number; // Negative or 0 percentage (e.g. -14.2)
  peak: number;
}

export interface ReturnBin {
  x0Pct: number;
  x1Pct: number;
  midpointPct: number;
  count: number;
  frequency: number;
}

export interface HistoricalAnalysisReport {
  sampleCount: number;
  startDate: string;
  endDate: string;
  startPrice: number;
  endPrice: number;
  dates: string[];
  dailyLogReturns: number[];
  dailyArithmeticReturns: number[];
  cumulativeReturnSeries: Array<{ date: string; cumulativePct: number }>;
  cumulativeReturn: number;
  annualizedReturnCagr: number;
  annualizedArithmeticMean: number;
  annualizedVolatility: number;
  sharpeRatio: number;
  sortinoRatio: number;
  downsideDeviationAnn: number;
  maxDrawdown: number;
  maxDrawdownPeakDate: string;
  maxDrawdownTroughDate: string;
  skewness: number;
  excessKurtosis: number;
  historicalVar95Pct: number; // Positive loss magnitude (%)
  historicalVar99Pct: number;
  historicalCvar95Pct: number;
  historicalCvar99Pct: number;
  rollingVol: RollingVolPoint[];
  movingAverages: MovingAveragePoint[];
  drawdownSeries: DrawdownPoint[];
  returnHistogram: ReturnBin[];
  beta: number | null;
  alphaAnnualized: number | null;
  benchmarkCorrelation: number | null;
  benchmarkOverlapCount: number;
}

export interface MultiStockComparison {
  symbols: string[];
  overlapDates: string[];
  normalizedSeries: Array<{ date: string; values: Record<string, number> }>; // Rebased to 100
  correlationMatrix: number[][];
  summary: Array<{
    symbol: string;
    cumulativeReturnPct: number;
    annualizedVolPct: number;
    sharpeRatio: number;
    maxDrawdownPct: number;
  }>;
}

export function computePearsonCorrelation(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 3) return 0;
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < n; i++) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= n;
  meanB /= n;

  let cov = 0;
  let varA = 0;
  let varB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
  }
  const denom = Math.sqrt(varA * varB);
  return denom > 1e-12 ? cov / denom : 0;
}

export function alignReturnPairsByDate(
  primary: PricePoint[],
  benchmark: PricePoint[]
): { dates: string[]; assetReturns: number[]; benchmarkReturns: number[] } {
  const bMap = new Map<string, number>();
  for (let i = 1; i < benchmark.length; i++) {
    const prev = benchmark[i - 1].close;
    const curr = benchmark[i].close;
    if (prev > 0 && curr > 0) {
      bMap.set(benchmark[i].date, (curr - prev) / prev);
    }
  }

  const dates: string[] = [];
  const assetReturns: number[] = [];
  const benchmarkReturns: number[] = [];

  for (let i = 1; i < primary.length; i++) {
    const prev = primary[i - 1].close;
    const curr = primary[i].close;
    const d = primary[i].date;
    const bRet = bMap.get(d);
    if (prev > 0 && curr > 0 && bRet !== undefined) {
      dates.push(d);
      assetReturns.push((curr - prev) / prev);
      benchmarkReturns.push(bRet);
    }
  }

  return { dates, assetReturns, benchmarkReturns };
}

export function computeHistoricalAnalysis(
  pricesInput: PricePoint[],
  options: {
    riskFreeRate?: number;
    tradingDaysPerYear?: number;
    benchmarkPrices?: PricePoint[] | null;
  } = {}
): HistoricalAnalysisReport {
  const riskFreeRate = options.riskFreeRate ?? 0.042;
  const tradingDays = options.tradingDaysPerYear ?? TRADING_DAYS_PER_YEAR;
  const prices = [...pricesInput]
    .filter((p) => Number.isFinite(p.close) && p.close > 0 && p.date)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (prices.length < 3) {
    return {
      sampleCount: 0,
      startDate: prices[0]?.date ?? '',
      endDate: prices[prices.length - 1]?.date ?? '',
      startPrice: prices[0]?.close ?? 0,
      endPrice: prices[prices.length - 1]?.close ?? 0,
      dates: [],
      dailyLogReturns: [],
      dailyArithmeticReturns: [],
      cumulativeReturnSeries: [],
      cumulativeReturn: 0,
      annualizedReturnCagr: 0,
      annualizedArithmeticMean: 0,
      annualizedVolatility: 0,
      sharpeRatio: 0,
      sortinoRatio: 0,
      downsideDeviationAnn: 0,
      maxDrawdown: 0,
      maxDrawdownPeakDate: '',
      maxDrawdownTroughDate: '',
      skewness: 0,
      excessKurtosis: 0,
      historicalVar95Pct: 0,
      historicalVar99Pct: 0,
      historicalCvar95Pct: 0,
      historicalCvar99Pct: 0,
      rollingVol: [],
      movingAverages: [],
      drawdownSeries: [],
      returnHistogram: [],
      beta: null,
      alphaAnnualized: null,
      benchmarkCorrelation: null,
      benchmarkOverlapCount: 0,
    };
  }

  const dates: string[] = [];
  const dailyLogReturns: number[] = [];
  const dailyArithmeticReturns: number[] = [];
  const cumulativeReturnSeries: Array<{ date: string; cumulativePct: number }> = [
    { date: prices[0].date, cumulativePct: 0 },
  ];

  const baseClose = prices[0].close;
  for (let i = 1; i < prices.length; i++) {
    const prev = prices[i - 1].close;
    const curr = prices[i].close;
    dates.push(prices[i].date);
    dailyLogReturns.push(Math.log(curr / prev));
    dailyArithmeticReturns.push((curr - prev) / prev);
    cumulativeReturnSeries.push({
      date: prices[i].date,
      cumulativePct: ((curr / baseClose) - 1) * 100,
    });
  }

  const n = dailyLogReturns.length;
  const meanArith = dailyArithmeticReturns.reduce((a, b) => a + b, 0) / n;
  const meanLog = dailyLogReturns.reduce((a, b) => a + b, 0) / n;

  let sumSqLog = 0;
  let sumSqArith = 0;
  let sumCubeLog = 0;
  let sumQuadLog = 0;
  const dailyRf = riskFreeRate / tradingDays;
  let downsideSqSum = 0;

  for (let i = 0; i < n; i++) {
    const dLog = dailyLogReturns[i] - meanLog;
    const dLog2 = dLog * dLog;
    sumSqLog += dLog2;
    sumCubeLog += dLog2 * dLog;
    sumQuadLog += dLog2 * dLog2;

    const dArith = dailyArithmeticReturns[i] - meanArith;
    sumSqArith += dArith * dArith;

    // Semi-deviation below daily MAR (risk-free rate) across all observations (Sortino standard)
    const shortfall = Math.min(0, dailyArithmeticReturns[i] - dailyRf);
    downsideSqSum += shortfall * shortfall;
  }

  const dailyVol = Math.sqrt(sumSqArith / Math.max(1, n - 1));
  const dailyLogVol = Math.sqrt(sumSqLog / Math.max(1, n - 1));
  const popLogStd = Math.sqrt(sumSqLog / Math.max(1, n));

  const annualizedVolatility = dailyLogVol * Math.sqrt(tradingDays);
  const annualizedArithmeticMean = meanArith * tradingDays;
  const endPrice = prices[prices.length - 1].close;
  const cumulativeReturn = endPrice / baseClose - 1;
  const years = Math.max(1 / tradingDays, n / tradingDays);
  const annualizedReturnCagr = Math.pow(Math.max(1e-6, endPrice / baseClose), 1 / years) - 1;

  const downsideDeviationAnn = Math.sqrt(downsideSqSum / Math.max(1, n)) * Math.sqrt(tradingDays);

  const sharpeRatio =
    annualizedVolatility > 1e-9
      ? (annualizedReturnCagr - riskFreeRate) / annualizedVolatility
      : 0;

  const sortinoRatio =
    downsideDeviationAnn > 1e-9
      ? (annualizedReturnCagr - riskFreeRate) / downsideDeviationAnn
      : 0;

  const skewness = popLogStd > 1e-12 ? sumCubeLog / n / Math.pow(popLogStd, 3) : 0;
  const excessKurtosis = popLogStd > 1e-12 ? sumQuadLog / n / Math.pow(popLogStd, 4) - 3 : 0;

  // Drawdown series
  let peak = prices[0].close;
  let peakDate = prices[0].date;
  let maxDrawdown = 0;
  let maxDrawdownPeakDate = prices[0].date;
  let maxDrawdownTroughDate = prices[0].date;
  const drawdownSeries: DrawdownPoint[] = [{ date: prices[0].date, drawdownPct: 0, peak }];

  for (let i = 1; i < prices.length; i++) {
    const p = prices[i].close;
    if (p > peak) {
      peak = p;
      peakDate = prices[i].date;
    }
    const dd = (peak - p) / peak;
    if (dd > maxDrawdown) {
      maxDrawdown = dd;
      maxDrawdownPeakDate = peakDate;
      maxDrawdownTroughDate = prices[i].date;
    }
    drawdownSeries.push({
      date: prices[i].date,
      drawdownPct: -dd * 100,
      peak,
    });
  }

  // Historical VaR & CVaR on daily arithmetic returns
  const sortedRets = [...dailyArithmeticReturns].sort((a, b) => a - b);
  const q5 = sortedQuantile(sortedRets, 0.05);
  const q1 = sortedQuantile(sortedRets, 0.01);
  const historicalVar95Pct = Math.max(0, -q5 * 100);
  const historicalVar99Pct = Math.max(0, -q1 * 100);

  const cut5 = Math.max(1, Math.floor(n * 0.05));
  const cut1 = Math.max(1, Math.floor(n * 0.01));
  const cvar5Avg = sortedRets.slice(0, cut5).reduce((a, b) => a + b, 0) / cut5;
  const cvar1Avg = sortedRets.slice(0, cut1).reduce((a, b) => a + b, 0) / cut1;
  const historicalCvar95Pct = Math.max(0, -cvar5Avg * 100);
  const historicalCvar99Pct = Math.max(0, -cvar1Avg * 100);

  // Rolling Volatility (20d & 60d annualized)
  const rollingVol: RollingVolPoint[] = [];
  for (let i = 0; i < n; i++) {
    const calcWin = (win: number): number | null => {
      if (i + 1 < win) return null;
      let sum = 0;
      for (let j = i - win + 1; j <= i; j++) sum += dailyLogReturns[j];
      const m = sum / win;
      let sq = 0;
      for (let j = i - win + 1; j <= i; j++) {
        const diff = dailyLogReturns[j] - m;
        sq += diff * diff;
      }
      return Math.sqrt(sq / Math.max(1, win - 1)) * Math.sqrt(tradingDays) * 100;
    };
    rollingVol.push({
      date: dates[i],
      vol20Ann: calcWin(20),
      vol60Ann: calcWin(60),
    });
  }

  // Moving Averages & EMAs on closes
  const closes = prices.map((p) => p.close);
  const ema12Arr: Array<number | null> = new Array(closes.length).fill(null);
  const ema26Arr: Array<number | null> = new Array(closes.length).fill(null);
  const k12 = 2 / (12 + 1);
  const k26 = 2 / (26 + 1);

  if (closes.length >= 12) {
    let ema = closes.slice(0, 12).reduce((a, b) => a + b, 0) / 12;
    ema12Arr[11] = ema;
    for (let i = 12; i < closes.length; i++) {
      ema = closes[i] * k12 + ema * (1 - k12);
      ema12Arr[i] = ema;
    }
  }
  if (closes.length >= 26) {
    let ema = closes.slice(0, 26).reduce((a, b) => a + b, 0) / 26;
    ema26Arr[25] = ema;
    for (let i = 26; i < closes.length; i++) {
      ema = closes[i] * k26 + ema * (1 - k26);
      ema26Arr[i] = ema;
    }
  }

  const movingAverages: MovingAveragePoint[] = prices.map((pt, idx) => {
    const sma = (win: number) => {
      if (idx + 1 < win) return null;
      let sum = 0;
      for (let j = idx - win + 1; j <= idx; j++) sum += closes[j];
      return sum / win;
    };
    return {
      date: pt.date,
      close: pt.close,
      sma20: sma(20),
      sma50: sma(50),
      sma200: sma(200),
      ema12: ema12Arr[idx],
      ema26: ema26Arr[idx],
    };
  });

  // Return distribution histogram (20 bins)
  const numBins = 20;
  const pctRets = dailyArithmeticReturns.map((r) => r * 100);
  const minR = Math.min(...pctRets);
  const maxR = Math.max(minR + 0.1, ...pctRets);
  const bw = (maxR - minR) / numBins;
  const counts = new Array<number>(numBins).fill(0);
  for (const r of pctRets) {
    const idx = Math.min(numBins - 1, Math.floor((r - minR) / bw));
    counts[idx]++;
  }
  const returnHistogram: ReturnBin[] = counts.map((c, i) => {
    const x0Pct = minR + i * bw;
    const x1Pct = x0Pct + bw;
    return {
      x0Pct,
      x1Pct,
      midpointPct: 0.5 * (x0Pct + x1Pct),
      count: c,
      frequency: c / n,
    };
  });

  // Benchmark Beta, Alpha & Correlation (strict date intersection)
  let beta: number | null = null;
  let alphaAnnualized: number | null = null;
  let benchmarkCorrelation: number | null = null;
  let benchmarkOverlapCount = 0;

  if (options.benchmarkPrices && options.benchmarkPrices.length >= 10) {
    const aligned = alignReturnPairsByDate(prices, options.benchmarkPrices);
    benchmarkOverlapCount = aligned.dates.length;
    if (aligned.dates.length >= 15) {
      const m = aligned.dates.length;
      const meanA = aligned.assetReturns.reduce((a, b) => a + b, 0) / m;
      const meanB = aligned.benchmarkReturns.reduce((a, b) => a + b, 0) / m;
      let cov = 0;
      let varB = 0;
      for (let i = 0; i < m; i++) {
        const da = aligned.assetReturns[i] - meanA;
        const db = aligned.benchmarkReturns[i] - meanB;
        cov += da * db;
        varB += db * db;
      }
      if (varB > 1e-12) {
        beta = cov / varB;
        const corr = computePearsonCorrelation(aligned.assetReturns, aligned.benchmarkReturns);
        benchmarkCorrelation = corr;
        alphaAnnualized = (meanA - dailyRf - beta * (meanB - dailyRf)) * tradingDays;
      }
    }
  }

  void dailyVol;

  return {
    sampleCount: n,
    startDate: prices[0].date,
    endDate: prices[prices.length - 1].date,
    startPrice: baseClose,
    endPrice,
    dates,
    dailyLogReturns,
    dailyArithmeticReturns,
    cumulativeReturnSeries,
    cumulativeReturn,
    annualizedReturnCagr,
    annualizedArithmeticMean,
    annualizedVolatility,
    sharpeRatio,
    sortinoRatio,
    downsideDeviationAnn,
    maxDrawdown,
    maxDrawdownPeakDate,
    maxDrawdownTroughDate,
    skewness,
    excessKurtosis,
    historicalVar95Pct,
    historicalVar99Pct,
    historicalCvar95Pct,
    historicalCvar99Pct,
    rollingVol,
    movingAverages,
    drawdownSeries,
    returnHistogram,
    beta,
    alphaAnnualized,
    benchmarkCorrelation,
    benchmarkOverlapCount,
  };
}

export function compareMultipleStocks(
  seriesBySymbol: Record<string, PricePoint[]>,
  riskFreeRate = 0.042
): MultiStockComparison | null {
  const symbols = Object.keys(seriesBySymbol).filter((s) => seriesBySymbol[s].length >= 5);
  if (symbols.length < 2) return null;

  // Build date -> close maps
  const maps = symbols.map((s) => {
    const m = new Map<string, number>();
    for (const pt of seriesBySymbol[s]) {
      if (Number.isFinite(pt.close) && pt.close > 0) m.set(pt.date, pt.close);
    }
    return m;
  });

  // Find intersecting dates sorted ascending
  const firstDates = Array.from(maps[0].keys()).sort();
  const overlapDates = firstDates.filter((d) => maps.every((m) => m.has(d)));
  if (overlapDates.length < 5) return null;

  const basePrices = symbols.map((_, i) => maps[i].get(overlapDates[0])!);
  const normalizedSeries = overlapDates.map((d) => {
    const values: Record<string, number> = {};
    symbols.forEach((sym, i) => {
      values[sym] = Number((((maps[i].get(d)! / basePrices[i]) - 1) * 100).toFixed(2));
    });
    return { date: d, values };
  });

  const logRetsByAsset = symbols.map((_, i) => {
    const rets: number[] = [];
    for (let k = 1; k < overlapDates.length; k++) {
      const p0 = maps[i].get(overlapDates[k - 1])!;
      const p1 = maps[i].get(overlapDates[k])!;
      rets.push(Math.log(p1 / p0));
    }
    return rets;
  });

  const correlationMatrix: number[][] = symbols.map((_, i) =>
    symbols.map((__, j) =>
      i === j ? 1 : Number(computePearsonCorrelation(logRetsByAsset[i], logRetsByAsset[j]).toFixed(4))
    )
  );

  const summary = symbols.map((sym, i) => {
    const pts: PricePoint[] = overlapDates.map((d) => ({ date: d, close: maps[i].get(d)! }));
    const report = computeHistoricalAnalysis(pts, { riskFreeRate });
    return {
      symbol: sym,
      cumulativeReturnPct: report.cumulativeReturn * 100,
      annualizedVolPct: report.annualizedVolatility * 100,
      sharpeRatio: report.sharpeRatio,
      maxDrawdownPct: report.maxDrawdown * 100,
    };
  });

  return {
    symbols,
    overlapDates,
    normalizedSeries,
    correlationMatrix,
    summary,
  };
}
