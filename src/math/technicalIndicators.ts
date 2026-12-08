import type { PricePoint } from '../data/marketCatalog.ts';

export interface TechnicalIndicatorPoint {
  date: string;
  close: number;
  volume: number | null;
  sma20: number | null;
  sma50: number | null;
  ema12: number | null;
  ema26: number | null;
  rsi14: number | null;
  macdLine: number | null;
  macdSignal: number | null;
  macdHist: number | null;
  bbUpper: number | null;
  bbMiddle: number | null;
  bbLower: number | null;
  bbPercentB: number | null;
  atr14: number | null;
  stochK: number | null;
  stochD: number | null;
  obv: number | null;
  volumeSma20: number | null;
  relativeVolume: number | null;
}

export interface TechnicalAnalysisReport {
  points: TechnicalIndicatorPoint[];
  hasOhlc: boolean;
  hasVolume: boolean;
  latest: TechnicalIndicatorPoint | null;
  volumeDiagnostics: {
    avgVolume20d: number | null;
    latestVolume: number | null;
    relativeVolume: number | null;
    upVolumeSharePct: number | null;
  };
}

function computeEmaArray(values: Array<number | null>, period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  const k = 2 / (period + 1);
  let validRun: Array<{ idx: number; val: number }> = [];
  let ema: number | null = null;

  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null || !Number.isFinite(v)) continue;
    if (ema === null) {
      validRun.push({ idx: i, val: v });
      if (validRun.length === period) {
        ema = validRun.reduce((acc, x) => acc + x.val, 0) / period;
        out[i] = ema;
      }
    } else {
      ema = v * k + ema * (1 - k);
      out[i] = ema;
    }
  }
  return out;
}

export function computeTechnicalIndicators(pricesInput: PricePoint[]): TechnicalAnalysisReport {
  const prices = [...pricesInput]
    .filter((p) => Number.isFinite(p.close) && p.close > 0 && p.date)
    .sort((a, b) => a.date.localeCompare(b.date));

  const n = prices.length;
  if (n === 0) {
    return {
      points: [],
      hasOhlc: false,
      hasVolume: false,
      latest: null,
      volumeDiagnostics: {
        avgVolume20d: null,
        latestVolume: null,
        relativeVolume: null,
        upVolumeSharePct: null,
      },
    };
  }

  const closes = prices.map((p) => p.close);
  const highs = prices.map((p) => (typeof p.high === 'number' && p.high > 0 ? p.high : p.close));
  const lows = prices.map((p) => (typeof p.low === 'number' && p.low > 0 ? p.low : p.close));
  const hasOhlc = prices.some((p) => typeof p.high === 'number' && typeof p.low === 'number');
  const hasVolume = prices.some((p) => typeof p.volume === 'number' && p.volume > 0);

  const ema12 = computeEmaArray(closes, 12);
  const ema26 = computeEmaArray(closes, 26);

  // MACD line & 9-period signal EMA
  const macdLineArr: Array<number | null> = closes.map((_, i) =>
    ema12[i] !== null && ema26[i] !== null ? ema12[i]! - ema26[i]! : null
  );
  const macdSignalArr = computeEmaArray(macdLineArr, 9);

  // Wilder's RSI(14)
  const rsiArr: Array<number | null> = new Array(n).fill(null);
  if (n > 14) {
    let avgGain = 0;
    let avgLoss = 0;
    for (let i = 1; i <= 14; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff >= 0) avgGain += diff;
      else avgLoss += -diff;
    }
    avgGain /= 14;
    avgLoss /= 14;
    rsiArr[14] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

    for (let i = 15; i < n; i++) {
      const diff = closes[i] - closes[i - 1];
      const gain = diff > 0 ? diff : 0;
      const loss = diff < 0 ? -diff : 0;
      avgGain = (avgGain * 13 + gain) / 14;
      avgLoss = (avgLoss * 13 + loss) / 14;
      rsiArr[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    }
  }

  // Wilder's ATR(14)
  const atrArr: Array<number | null> = new Array(n).fill(null);
  if (n > 14) {
    const tr: number[] = new Array(n).fill(0);
    tr[0] = highs[0] - lows[0];
    for (let i = 1; i < n; i++) {
      tr[i] = Math.max(
        highs[i] - lows[i],
        Math.abs(highs[i] - closes[i - 1]),
        Math.abs(lows[i] - closes[i - 1])
      );
    }
    let atr = tr.slice(1, 15).reduce((a, b) => a + b, 0) / 14;
    atrArr[14] = atr;
    for (let i = 15; i < n; i++) {
      atr = (atr * 13 + tr[i]) / 14;
      atrArr[i] = atr;
    }
  }

  // Stochastic Oscillator %K(14), %D(3)
  const stochKArr: Array<number | null> = new Array(n).fill(null);
  for (let i = 13; i < n; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - 13; j <= i; j++) {
      if (highs[j] > hh) hh = highs[j];
      if (lows[j] < ll) ll = lows[j];
    }
    const span = hh - ll;
    stochKArr[i] = span > 1e-9 ? ((closes[i] - ll) / span) * 100 : 50;
  }
  const stochDArr: Array<number | null> = new Array(n).fill(null);
  for (let i = 15; i < n; i++) {
    const a = stochKArr[i - 2];
    const b = stochKArr[i - 1];
    const c = stochKArr[i];
    if (a !== null && b !== null && c !== null) {
      stochDArr[i] = (a + b + c) / 3;
    }
  }

  // OBV
  const obvArr: Array<number | null> = new Array(n).fill(null);
  if (hasVolume) {
    let obv = 0;
    obvArr[0] = 0;
    for (let i = 1; i < n; i++) {
      const vol = prices[i].volume ?? 0;
      if (closes[i] > closes[i - 1]) obv += vol;
      else if (closes[i] < closes[i - 1]) obv -= vol;
      obvArr[i] = obv;
    }
  }

  const points: TechnicalIndicatorPoint[] = prices.map((pt, i) => {
    const sma = (win: number) => {
      if (i + 1 < win) return null;
      let sum = 0;
      for (let j = i - win + 1; j <= i; j++) sum += closes[j];
      return sum / win;
    };

    const sma20 = sma(20);
    const sma50 = sma(50);

    let bbUpper: number | null = null;
    let bbLower: number | null = null;
    let bbPercentB: number | null = null;
    if (sma20 !== null) {
      let sq = 0;
      for (let j = i - 19; j <= i; j++) {
        const d = closes[j] - sma20;
        sq += d * d;
      }
      const sd = Math.sqrt(sq / 20);
      bbUpper = sma20 + 2 * sd;
      bbLower = sma20 - 2 * sd;
      const bw = bbUpper - bbLower;
      bbPercentB = bw > 1e-9 ? (closes[i] - bbLower) / bw : 0.5;
    }

    let volumeSma20: number | null = null;
    let relativeVolume: number | null = null;
    const vol = typeof pt.volume === 'number' && Number.isFinite(pt.volume) ? pt.volume : null;
    if (hasVolume && i >= 19) {
      let vSum = 0;
      for (let j = i - 19; j <= i; j++) vSum += prices[j].volume ?? 0;
      volumeSma20 = vSum / 20;
      if (vol !== null && volumeSma20 > 0) {
        relativeVolume = vol / volumeSma20;
      }
    }

    const macdLine = macdLineArr[i];
    const macdSignal = macdSignalArr[i];
    const macdHist =
      macdLine !== null && macdSignal !== null ? macdLine - macdSignal : null;

    return {
      date: pt.date,
      close: pt.close,
      volume: vol,
      sma20,
      sma50,
      ema12: ema12[i],
      ema26: ema26[i],
      rsi14: rsiArr[i],
      macdLine,
      macdSignal,
      macdHist,
      bbUpper,
      bbMiddle: sma20,
      bbLower,
      bbPercentB,
      atr14: atrArr[i],
      stochK: stochKArr[i],
      stochD: stochDArr[i],
      obv: obvArr[i],
      volumeSma20,
      relativeVolume,
    };
  });

  // Up vs Down volume share over last 20 sessions
  let upVolumeSharePct: number | null = null;
  if (hasVolume && n >= 2) {
    const startIdx = Math.max(1, n - 20);
    let upVol = 0;
    let totalVol = 0;
    for (let i = startIdx; i < n; i++) {
      const v = prices[i].volume ?? 0;
      totalVol += v;
      if (closes[i] >= closes[i - 1]) upVol += v;
    }
    if (totalVol > 0) upVolumeSharePct = (upVol / totalVol) * 100;
  }

  const latest = points[points.length - 1] ?? null;

  return {
    points,
    hasOhlc,
    hasVolume,
    latest,
    volumeDiagnostics: {
      avgVolume20d: latest?.volumeSma20 ?? null,
      latestVolume: latest?.volume ?? null,
      relativeVolume: latest?.relativeVolume ?? null,
      upVolumeSharePct,
    },
  };
}
