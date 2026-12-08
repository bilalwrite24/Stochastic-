import { mulberry32, boxMullerPair } from '../math/gbmEngine';

export interface PricePoint {
  date: string;
  open?: number;
  high?: number;
  low?: number;
  close: number;
  adjustedClose?: number;
  volume?: number;
  isAnomaly?: boolean;
}

export type MarketProviderId =
  | 'psxdata'
  | 'twelvedata'
  | 'alphavantage'
  | 'yahoo_keyless'
  | 'calibrated_reference';

export type DataFreshness = 'realtime' | 'delayed' | 'historical_eod' | 'reference_model';

export type MarketRegion = 'PSX' | 'US' | 'INTL';

export interface StockFundamentals {
  marketCap?: number | null;
  peRatio?: number | null;
  dividendYield?: number | null;
  freeFloat?: number | null;
  volumeAvg30d?: number | null;
  change1yPct?: number | null;
  week52High?: number | null;
  week52Low?: number | null;
  beta?: number | null;
  eps?: number | null;
  tradedToday?: boolean | null;
  badge?: string | null;
  exFlag?: string | null;
  description?: string | null;
}

export interface DatasetProvenance {
  provider: MarketProviderId;
  providerLabel: string;
  currency: string;
  exchange: string;
  interval: string;
  timestamp: string;
  dataFreshness: DataFreshness;
  adjustedStatus: 'adjusted' | 'unadjusted' | 'unknown';
  marketRegion: MarketRegion;
  note?: string;
}

export interface StockAssetMetadata {
  symbol: string;
  name: string;
  sector: string;
  exchange: string;
  currency: string;
  marketRegion: MarketRegion;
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
  marketRegion: MarketRegion;
  currentPrice: number;
  previousClose: number;
  changePercent: number;
  prices: PricePoint[];
  source: 'live' | 'calibrated';
  provider: MarketProviderId;
  providerLabel: string;
  interval: string;
  dataFreshness: DataFreshness;
  adjustedStatus: 'adjusted' | 'unadjusted' | 'unknown';
  updatedAt: string;
  historicalAvailable: boolean;
  notice?: string;
  fundamentals?: StockFundamentals;
}

export const STOCK_CATALOG: StockAssetMetadata[] = [
  // International / US Equities & Benchmarks
  {
    symbol: 'AAPL',
    name: 'Apple Inc.',
    sector: 'Technology Hardware',
    exchange: 'NASDAQ',
    currency: 'USD',
    marketRegion: 'US',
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
    marketRegion: 'US',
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
    marketRegion: 'US',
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
    marketRegion: 'US',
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
    marketRegion: 'US',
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
    marketRegion: 'US',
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
    marketRegion: 'US',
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
    marketRegion: 'US',
    basePrice: 572.1,
    annualDrift: 0.26,
    annualVol: 0.35,
    seed: 8088,
  },
  // Flagship PSX Equities (Primary live coverage via PSX Data API)
  {
    symbol: 'HBL',
    name: 'Habib Bank Limited',
    sector: 'Commercial Banks',
    exchange: 'PSX',
    currency: 'PKR',
    marketRegion: 'PSX',
    basePrice: 288.07,
    annualDrift: 0.18,
    annualVol: 0.28,
    seed: 9101,
  },
  {
    symbol: 'UBL',
    name: 'United Bank Limited',
    sector: 'Commercial Banks',
    exchange: 'PSX',
    currency: 'PKR',
    marketRegion: 'PSX',
    basePrice: 324.31,
    annualDrift: 0.22,
    annualVol: 0.29,
    seed: 9102,
  },
  {
    symbol: 'MEBL',
    name: 'Meezan Bank Limited',
    sector: 'Commercial Banks',
    exchange: 'PSX',
    currency: 'PKR',
    marketRegion: 'PSX',
    basePrice: 543.86,
    annualDrift: 0.24,
    annualVol: 0.27,
    seed: 9103,
  },
  {
    symbol: 'OGDC',
    name: 'Oil & Gas Development Company',
    sector: 'Oil & Gas Exploration',
    exchange: 'PSX',
    currency: 'PKR',
    marketRegion: 'PSX',
    basePrice: 293.7,
    annualDrift: 0.19,
    annualVol: 0.34,
    seed: 9104,
  },
  {
    symbol: 'PPL',
    name: 'Pakistan Petroleum Limited',
    sector: 'Oil & Gas Exploration',
    exchange: 'PSX',
    currency: 'PKR',
    marketRegion: 'PSX',
    basePrice: 208.41,
    annualDrift: 0.17,
    annualVol: 0.35,
    seed: 9105,
  },
  {
    symbol: 'PSO',
    name: 'Pakistan State Oil',
    sector: 'Oil & Gas Marketing',
    exchange: 'PSX',
    currency: 'PKR',
    marketRegion: 'PSX',
    basePrice: 351.31,
    annualDrift: 0.2,
    annualVol: 0.36,
    seed: 9106,
  },
  {
    symbol: 'HUBC',
    name: 'The Hub Power Company',
    sector: 'Power Generation & Distribution',
    exchange: 'PSX',
    currency: 'PKR',
    marketRegion: 'PSX',
    basePrice: 212.32,
    annualDrift: 0.16,
    annualVol: 0.31,
    seed: 9107,
  },
  {
    symbol: 'ENGROH',
    name: 'Engro Holdings Limited',
    sector: 'Fertilizer & Conglomerate',
    exchange: 'PSX',
    currency: 'PKR',
    marketRegion: 'PSX',
    basePrice: 300.83,
    annualDrift: 0.16,
    annualVol: 0.26,
    seed: 9108,
  },
  {
    symbol: 'LUCK',
    name: 'Lucky Cement Limited',
    sector: 'Cement',
    exchange: 'PSX',
    currency: 'PKR',
    marketRegion: 'PSX',
    basePrice: 419.27,
    annualDrift: 0.19,
    annualVol: 0.3,
    seed: 9109,
  },
  {
    symbol: 'SYS',
    name: 'Systems Limited',
    sector: 'Technology & Communication',
    exchange: 'PSX',
    currency: 'PKR',
    marketRegion: 'PSX',
    basePrice: 116.94,
    annualDrift: 0.21,
    annualVol: 0.32,
    seed: 9110,
  },
];

export const KNOWN_PSX_SYMBOLS = new Set([
  'HBL', 'UBL', 'MEBL', 'OGDC', 'PPL', 'PSO', 'HUBC', 'ENGRO', 'ENGROH', 'LUCK', 'SYS',
  'MARI', 'FFC', 'EFERT', 'MCB', 'NBP', 'BAFL', 'BAHL', 'FABL', 'AKBL', 'BOP',
  'KEL', 'TRG', 'MLCF', 'DGKC', 'CHCC', 'FCCL', 'KOHC', 'PIOC', 'INDU', 'HCAR',
  'MTL', 'ATRL', 'NRL', 'PRL', 'SNGP', 'SSGC', 'POL', 'KAPCO', 'NCPL', 'NPL',
  'FATIMA', 'FFBL', 'COLG', 'NESTLE', 'NATF', 'ILP', 'NML', 'NCL', 'SEARL', 'GLAXO',
  'FEROZ', 'HINOON', 'AGP', 'UNITY', 'AIRLINK', 'PAEL', 'TGL', 'GHGL', 'ISL', 'MUGHAL',
]);

export function formatCurrencyPrice(value: number, currency = 'USD', decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  const code = currency.toUpperCase();
  const formatted = value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (code === 'PKR') return `PKR ${formatted}`;
  if (code === 'EUR') return `€${formatted}`;
  if (code === 'GBP') return `£${formatted}`;
  if (code === 'JPY') return `¥${Math.round(value).toLocaleString()}`;
  if (code === 'USD') return `$${formatted}`;
  return `${code} ${formatted}`;
}

function generateTradingDates(count: number, endDate = new Date()): string[] {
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
 * Produces an explicitly labeled offline calibrated reference dataset ONLY when
 * no external API provider or fallback succeeded. Never labeled as live market data.
 */
export function buildCalibratedDataset(symbolInput: string): MarketDataset {
  const rawSym = symbolInput.toUpperCase().trim().replace(/\.PSX$/i, '');
  const isPsx = symbolInput.toUpperCase().endsWith('.PSX') || KNOWN_PSX_SYMBOLS.has(rawSym);
  const sym = rawSym || 'AAPL';

  const meta =
    STOCK_CATALOG.find((item) => item.symbol === sym) ?? {
      symbol: sym,
      name: `${sym} Equity`,
      sector: isPsx ? 'Pakistan Stock Exchange' : 'Public Equity',
      exchange: isPsx ? 'PSX' : 'NASDAQ',
      currency: isPsx ? 'PKR' : 'USD',
      marketRegion: isPsx ? ('PSX' as const) : ('US' as const),
      basePrice: isPsx ? 250.0 : 125.0,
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

  const scaleFactor = meta.basePrice / rawPrices[rawPrices.length - 1];
  const prices: PricePoint[] = rawPrices.map((p, idx) => {
    const close = Number((p * scaleFactor).toFixed(2));
    const spread = close * 0.012;
    return {
      date: dates[idx],
      open: Number((close * (1 + ((idx % 3) - 1) * 0.003)).toFixed(2)),
      high: Number((close + spread).toFixed(2)),
      low: Number(Math.max(0.01, close - spread).toFixed(2)),
      close,
      adjustedClose: close,
      volume: Math.round(500000 + (idx % 17) * 85000),
    };
  });

  const currentPrice = prices[prices.length - 1].close;
  const previousClose = prices[prices.length - 2].close;
  const changePercent = ((currentPrice - previousClose) / previousClose) * 100;

  return {
    symbol: meta.symbol,
    name: meta.name,
    sector: meta.sector,
    exchange: meta.exchange,
    currency: meta.currency,
    marketRegion: meta.marketRegion,
    currentPrice,
    previousClose,
    changePercent,
    prices,
    source: 'calibrated',
    provider: 'calibrated_reference',
    providerLabel: 'Calibrated Reference Model (Offline)',
    interval: '1day',
    dataFreshness: 'reference_model',
    adjustedStatus: 'unknown',
    updatedAt: new Date().toISOString(),
    historicalAvailable: true,
    notice: 'Offline reference series (live API providers unavailable or unconfigured for this symbol).',
  };
}
