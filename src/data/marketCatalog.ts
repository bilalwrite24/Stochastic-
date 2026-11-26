import { mulberry32, boxMullerPair } from '../math/gbmEngine';

export interface PricePoint {
  date: string;
  close: number;
}

export interface StockAssetMetadata {
  symbol: string;
  name: string;
  sector: string;
  exchange: string;
  currency: string;
  basePrice: number;
  annualDrift: number;
  annualVol: number;
  seed: number;
}

export interface MarketDataset {
  symbol: string;
  name: string;
  sector: string;
  exchange: string;
  currency: string;
  currentPrice: number;
  previousClose: number;
  changePercent: number;
  prices: PricePoint[];
  source: 'live' | 'calibrated';
  updatedAt: string;
}

export const STOCK_CATALOG: StockAssetMetadata[] = [
  {
    symbol: 'AAPL',
    name: 'Apple Inc.',
    sector: 'Technology Hardware',
    exchange: 'NASDAQ',
    currency: 'USD',
    basePrice: 229.45,
    annualDrift: 0.19,
    annualVol: 0.24,
    seed: 1011,
  },
  {
    symbol: 'NVDA',
    name: 'NVIDIA Corporation',
    sector: 'Semiconductors',
    exchange: 'NASDAQ',
    currency: 'USD',
    basePrice: 141.8,
    annualDrift: 0.34,
    annualVol: 0.46,
    seed: 2022,
  },
  {
    symbol: 'MSFT',
    name: 'Microsoft Corporation',
    sector: 'Enterprise Software',
    exchange: 'NASDAQ',
    currency: 'USD',
    basePrice: 424.6,
    annualDrift: 0.18,
    annualVol: 0.22,
    seed: 3033,
  },
  {
    symbol: 'TSLA',
    name: 'Tesla, Inc.',
    sector: 'Automotive & Energy',
    exchange: 'NASDAQ',
    currency: 'USD',
    basePrice: 332.15,
    annualDrift: 0.21,
    annualVol: 0.56,
    seed: 4044,
  },
  {
    symbol: 'SPY',
    name: 'SPDR S&P 500 ETF Trust',
    sector: 'Broad Equity Index',
    exchange: 'NYSE Arca',
    currency: 'USD',
    basePrice: 598.4,
    annualDrift: 0.13,
    annualVol: 0.15,
    seed: 5055,
  },
  {
    symbol: 'AMZN',
    name: 'Amazon.com, Inc.',
    sector: 'Cloud & E-Commerce',
    exchange: 'NASDAQ',
    currency: 'USD',
    basePrice: 207.9,
    annualDrift: 0.22,
    annualVol: 0.29,
    seed: 6066,
  },
  {
    symbol: 'GOOGL',
    name: 'Alphabet Inc.',
    sector: 'Digital Platforms',
    exchange: 'NASDAQ',
    currency: 'USD',
    basePrice: 178.35,
    annualDrift: 0.17,
    annualVol: 0.26,
    seed: 7077,
  },
  {
    symbol: 'META',
    name: 'Meta Platforms, Inc.',
    sector: 'Social & AI Infrastructure',
    exchange: 'NASDAQ',
    currency: 'USD',
    basePrice: 572.1,
    annualDrift: 0.26,
    annualVol: 0.35,
    seed: 8088,
  },
];

function generateTradingDates(count: number, endDate = new Date('2026-11-25T16:00:00Z')): string[] {
  const dates: string[] = [];
  const cursor = new Date(endDate);
  while (dates.length < count) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) {
      dates.push(cursor.toISOString().slice(0, 10));
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return dates.reverse();
}

/**
 * Produces a realistic calibrated 252-day historical series anchored at the asset's
 * current price with authentic stochastic log-returns so offline/sandboxed runs
 * maintain exact mathematical fidelity.
 */
export function buildCalibratedDataset(symbolInput: string): MarketDataset {
  const sym = symbolInput.toUpperCase().trim();
  const meta =
    STOCK_CATALOG.find((item) => item.symbol === sym) ?? {
      symbol: sym || 'CUSTOM',
      name: `${sym || 'Custom'} Equity`,
      sector: 'Public Equity',
      exchange: 'NASDAQ',
      currency: 'USD',
      basePrice: 125.0,
      annualDrift: 0.14,
      annualVol: 0.26,
      seed: sym.split('').reduce((acc, c) => acc + c.charCodeAt(0) * 31, 9001),
    };

  const count = 252;
  const dates = generateTradingDates(count);
  const rng = mulberry32(meta.seed);
  const dt = 1 / 252;
  const drift = (meta.annualDrift - 0.5 * meta.annualVol * meta.annualVol) * dt;
  const vol = meta.annualVol * Math.sqrt(dt);

  const rawPrices: number[] = [100];
  for (let i = 1; i < count; i++) {
    const [z] = boxMullerPair(rng);
    rawPrices.push(rawPrices[i - 1] * Math.exp(drift + vol * z));
  }

  // Scale series so final close matches meta.basePrice
  const scaleFactor = meta.basePrice / rawPrices[rawPrices.length - 1];
  const prices: PricePoint[] = rawPrices.map((p, idx) => ({
    date: dates[idx],
    close: Number((p * scaleFactor).toFixed(2)),
  }));

  const currentPrice = prices[prices.length - 1].close;
  const previousClose = prices[prices.length - 2].close;
  const changePercent = ((currentPrice - previousClose) / previousClose) * 100;

  return {
    symbol: meta.symbol,
    name: meta.name,
    sector: meta.sector,
    exchange: meta.exchange,
    currency: meta.currency,
    currentPrice,
    previousClose,
    changePercent,
    prices,
    source: 'calibrated',
    updatedAt: new Date().toISOString(),
  };
}
