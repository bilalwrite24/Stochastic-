import {
  KNOWN_PSX_SYMBOLS,
  STOCK_CATALOG,
  buildCalibratedDataset,
  type DataFreshness,
  type MarketDataset,
  type MarketProviderId,
  type PricePoint,
  type StockFundamentals,
} from '../data/marketCatalog.ts';

export interface ProviderHealthRecord {
  id: 'psxdata' | 'twelvedata' | 'alphavantage' | 'gemini';
  name: string;
  role: string;
  requiresKey: boolean;
  keyConfigured: boolean;
  status: 'untested' | 'connected' | 'not_configured' | 'rate_limited' | 'error';
  lastSuccessAt: string | null;
  lastTestedAt: string | null;
  lastError: string | null;
  latencyMs: number | null;
  requestCount: number;
  rateLimitNote: string;
  coverageNote: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface ProviderThrottleState {
  lastRequestMs: number;
  minSpacingMs: number;
  windowStartMs: number;
  windowCount: number;
  maxPerMinute: number;
}

const DEFAULT_PSX_BASE = 'https://psxdata-api.fastapicloud.dev';

function sanitizeSymbol(raw: string): string {
  return raw
    .toUpperCase()
    .trim()
    .replace(/[^A-Z0-9.\-^:]/g, '')
    .slice(0, 20);
}

function getPsxBaseUrl(): string {
  const configured = process.env.PSX_API_BASE_URL?.trim();
  if (!configured) return DEFAULT_PSX_BASE;
  try {
    const u = new URL(configured);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.origin + u.pathname.replace(/\/$/, '');
    }
  } catch {
    // Fallback to default verified HTTPS endpoint
  }
  return DEFAULT_PSX_BASE;
}

export function aggregateOhlcvInterval(
  daily: PricePoint[],
  interval: '1day' | '1week' | '1month'
): PricePoint[] {
  if (interval === '1day' || daily.length === 0) return daily;

  const buckets = new Map<string, PricePoint[]>();
  for (const pt of daily) {
    const d = new Date(`${pt.date}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) continue;
    let key: string;
    if (interval === '1month') {
      key = pt.date.slice(0, 7);
    } else {
      // ISO week bucket anchored to Monday
      const dayOfWeek = d.getUTCDay() || 7;
      const monday = new Date(d);
      monday.setUTCDate(d.getUTCDate() - dayOfWeek + 1);
      key = monday.toISOString().slice(0, 10);
    }
    const arr = buckets.get(key) ?? [];
    arr.push(pt);
    buckets.set(key, arr);
  }

  const out: PricePoint[] = [];
  for (const [, group] of buckets) {
    group.sort((a, b) => a.date.localeCompare(b.date));
    const first = group[0];
    const last = group[group.length - 1];
    let high = -Infinity;
    let low = Infinity;
    let vol = 0;
    let hasVol = false;
    for (const row of group) {
      const h = row.high ?? row.close;
      const l = row.low ?? row.close;
      if (h > high) high = h;
      if (l < low) low = l;
      if (typeof row.volume === 'number' && Number.isFinite(row.volume)) {
        vol += row.volume;
        hasVol = true;
      }
    }
    out.push({
      date: last.date,
      open: first.open ?? first.close,
      high: Number.isFinite(high) ? high : last.close,
      low: Number.isFinite(low) ? low : last.close,
      close: last.close,
      adjustedClose: last.adjustedClose ?? last.close,
      volume: hasVol ? vol : undefined,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function rangeToStartDate(range: string): string {
  const now = new Date();
  const d = new Date(now);
  switch (range) {
    case '1m':
      d.setUTCMonth(d.getUTCMonth() - 1);
      break;
    case '3m':
      d.setUTCMonth(d.getUTCMonth() - 3);
      break;
    case '6m':
      d.setUTCMonth(d.getUTCMonth() - 6);
      break;
    case '2y':
      d.setUTCFullYear(d.getUTCFullYear() - 2);
      break;
    case '5y':
      d.setUTCFullYear(d.getUTCFullYear() - 5);
      break;
    case '1y':
    default:
      d.setUTCFullYear(d.getUTCFullYear() - 1);
      break;
  }
  return d.toISOString().slice(0, 10);
}

export class MarketDataProviderManager {
  private cache = new Map<string, CacheEntry<unknown>>();
  private psxScreenerCache: { items: Array<{ symbol: string; sectorName: string; price: number | null; changePct: number | null }>; expiresAt: number } | null = null;

  private throttle: Record<'psxdata' | 'twelvedata' | 'alphavantage' | 'yahoo_keyless', ProviderThrottleState> = {
    psxdata: { lastRequestMs: 0, minSpacingMs: 120, windowStartMs: Date.now(), windowCount: 0, maxPerMinute: 60 },
    twelvedata: { lastRequestMs: 0, minSpacingMs: 350, windowStartMs: Date.now(), windowCount: 0, maxPerMinute: 8 },
    alphavantage: { lastRequestMs: 0, minSpacingMs: 1100, windowStartMs: Date.now(), windowCount: 0, maxPerMinute: 5 },
    yahoo_keyless: { lastRequestMs: 0, minSpacingMs: 150, windowStartMs: Date.now(), windowCount: 0, maxPerMinute: 30 },
  };

  private health: Record<'psxdata' | 'twelvedata' | 'alphavantage' | 'gemini', ProviderHealthRecord> = {
    psxdata: {
      id: 'psxdata',
      name: 'PSX Data API',
      role: 'Primary — Pakistan Stock Exchange (KSE-100 / All-Share)',
      requiresKey: false,
      keyConfigured: true,
      status: 'untested',
      lastSuccessAt: null,
      lastTestedAt: null,
      lastError: null,
      latencyMs: null,
      requestCount: 0,
      rateLimitNote: 'No API key required; gentle client throttling applied',
      coverageNote: 'PSX daily OHLCV, quotes, screener, sector/index lists',
    },
    twelvedata: {
      id: 'twelvedata',
      name: 'Twelve Data API',
      role: 'Primary — International Equities, ETFs & Technicals',
      requiresKey: true,
      keyConfigured: Boolean(process.env.TWELVE_DATA_API_KEY?.trim()),
      status: process.env.TWELVE_DATA_API_KEY?.trim() ? 'untested' : 'not_configured',
      lastSuccessAt: null,
      lastTestedAt: null,
      lastError: process.env.TWELVE_DATA_API_KEY?.trim() ? null : 'TWELVE_DATA_API_KEY not set in environment',
      latencyMs: null,
      requestCount: 0,
      rateLimitNote: 'Free Basic tier: 8 credits/min, 800 credits/day',
      coverageNote: 'US/global time series, quotes, profile, indicators',
    },
    alphavantage: {
      id: 'alphavantage',
      name: 'Alpha Vantage API',
      role: 'Fallback — International Adjusted Series & Company Overview',
      requiresKey: true,
      keyConfigured: Boolean(process.env.ALPHA_VANTAGE_API_KEY?.trim()),
      status: process.env.ALPHA_VANTAGE_API_KEY?.trim() ? 'untested' : 'not_configured',
      lastSuccessAt: null,
      lastTestedAt: null,
      lastError: process.env.ALPHA_VANTAGE_API_KEY?.trim() ? null : 'ALPHA_VANTAGE_API_KEY not set in environment',
      latencyMs: null,
      requestCount: 0,
      rateLimitNote: 'Free tier: 25 requests/day, up to 5 requests/min',
      coverageNote: 'Daily/weekly/monthly series, overview fundamentals, indicators',
    },
    gemini: {
      id: 'gemini',
      name: 'Gemini AI Research & Grounding',
      role: 'AI Financial Research Assistant & Web Catalyst Search',
      requiresKey: true,
      keyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      status: process.env.GEMINI_API_KEY?.trim() ? 'untested' : 'not_configured',
      lastSuccessAt: null,
      lastTestedAt: null,
      lastError: process.env.GEMINI_API_KEY?.trim() ? null : 'GEMINI_API_KEY not set (rule-based quantitative mode active)',
      latencyMs: null,
      requestCount: 0,
      rateLimitNote: 'Subject to Google AI Studio project RPM/RPD quota',
      coverageNote: 'Narrative synthesis grounded in loaded data + rule-based fallback',
    },
  };

  private refreshKeyFlags(): void {
    const tdKey = Boolean(process.env.TWELVE_DATA_API_KEY?.trim());
    const avKey = Boolean(process.env.ALPHA_VANTAGE_API_KEY?.trim());
    const gmKey = Boolean(process.env.GEMINI_API_KEY?.trim());

    this.health.twelvedata.keyConfigured = tdKey;
    if (!tdKey && this.health.twelvedata.status !== 'not_configured') {
      this.health.twelvedata.status = 'not_configured';
      this.health.twelvedata.lastError = 'TWELVE_DATA_API_KEY not set in environment';
    }
    this.health.alphavantage.keyConfigured = avKey;
    if (!avKey && this.health.alphavantage.status !== 'not_configured') {
      this.health.alphavantage.status = 'not_configured';
      this.health.alphavantage.lastError = 'ALPHA_VANTAGE_API_KEY not set in environment';
    }
    this.health.gemini.keyConfigured = gmKey;
    if (!gmKey && this.health.gemini.status !== 'not_configured') {
      this.health.gemini.status = 'not_configured';
      this.health.gemini.lastError = 'GEMINI_API_KEY not set (rule-based quantitative mode active)';
    }
  }

  private getCached<T>(key: string): T | null {
    const entry = this.cache.get(key) as CacheEntry<T> | undefined;
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.cache.delete(key);
      return null;
    }
    return entry.value;
  }

  private setCached<T>(key: string, value: T, ttlMs: number): void {
    this.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  private async acquireThrottleSlot(provider: keyof typeof this.throttle): Promise<boolean> {
    const st = this.throttle[provider];
    const now = Date.now();
    if (now - st.windowStartMs > 60_000) {
      st.windowStartMs = now;
      st.windowCount = 0;
    }
    if (st.windowCount >= st.maxPerMinute) {
      return false;
    }
    const waitMs = st.minSpacingMs - (now - st.lastRequestMs);
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, Math.min(waitMs, 1500)));
    }
    st.lastRequestMs = Date.now();
    st.windowCount += 1;
    return true;
  }

  private async fetchWithRetry(
    url: string,
    provider: keyof typeof this.throttle,
    timeoutMs = 7000,
    retries = 1
  ): Promise<Response> {
    const allowed = await this.acquireThrottleSlot(provider);
    if (!allowed) {
      throw new Error(`${provider} client-side rate limit guard triggered (${this.throttle[provider].maxPerMinute}/min)`);
    }

    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
            'User-Agent': 'StockSimAI-QuantPlatform/2.0',
          },
        });
        clearTimeout(timer);
        if ((res.status === 429 || res.status >= 500) && attempt < retries) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        return res;
      } catch (err) {
        clearTimeout(timer);
        lastErr = err;
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('Upstream network timeout');
  }

  private recordProviderSuccess(
    id: 'psxdata' | 'twelvedata' | 'alphavantage' | 'gemini',
    latencyMs: number
  ): void {
    const rec = this.health[id];
    rec.status = 'connected';
    rec.lastSuccessAt = new Date().toISOString();
    rec.lastTestedAt = rec.lastSuccessAt;
    rec.lastError = null;
    rec.latencyMs = Math.round(latencyMs);
    rec.requestCount += 1;
  }

  private recordProviderFailure(
    id: 'psxdata' | 'twelvedata' | 'alphavantage' | 'gemini',
    message: string,
    isRateLimit = false,
    latencyMs?: number
  ): void {
    const rec = this.health[id];
    rec.status = isRateLimit ? 'rate_limited' : 'error';
    rec.lastTestedAt = new Date().toISOString();
    rec.lastError = message;
    if (latencyMs !== undefined) rec.latencyMs = Math.round(latencyMs);
    rec.requestCount += 1;
  }

  public getProviderStatusList(): ProviderHealthRecord[] {
    this.refreshKeyFlags();
    return [
      { ...this.health.psxdata },
      { ...this.health.twelvedata },
      { ...this.health.alphavantage },
      { ...this.health.gemini },
    ];
  }

  public markGeminiHealth(ok: boolean, latencyMs: number, errorMessage?: string, isQuota = false): void {
    if (ok) this.recordProviderSuccess('gemini', latencyMs);
    else this.recordProviderFailure('gemini', errorMessage ?? 'Gemini request failed', isQuota, latencyMs);
  }

  public async isPsxSymbol(symbolInput: string, marketHint?: string): Promise<boolean> {
    if (marketHint?.toUpperCase() === 'PSX') return true;
    if (marketHint?.toUpperCase() === 'US' || marketHint?.toUpperCase() === 'INTL') return false;
    const raw = symbolInput.toUpperCase().trim();
    if (raw.endsWith('.PSX') || raw.endsWith('.KAR')) return true;
    const clean = raw.replace(/\.(PSX|KAR)$/i, '');
    if (KNOWN_PSX_SYMBOLS.has(clean)) return true;

    const screener = await this.getPsxScreenerSymbols();
    return screener.some((item) => item.symbol === clean);
  }

  public async getPsxScreenerSymbols(): Promise<
    Array<{ symbol: string; sectorName: string; price: number | null; changePct: number | null }>
  > {
    if (this.psxScreenerCache && this.psxScreenerCache.expiresAt > Date.now()) {
      return this.psxScreenerCache.items;
    }
    const base = getPsxBaseUrl();
    const t0 = performance.now();
    try {
      const res = await this.fetchWithRetry(`${base}/screener`, 'psxdata', 6500, 1);
      if (!res.ok) return this.psxScreenerCache?.items ?? [];
      const json = (await res.json()) as {
        data?: Array<{
          symbol?: string;
          sector_name?: string | null;
          price?: number | null;
          change_pct?: number | null;
        }>;
      };
      const items = (json.data ?? [])
        .filter((r) => typeof r.symbol === 'string' && r.symbol.trim().length > 0)
        .map((r) => ({
          symbol: r.symbol!.toUpperCase(),
          sectorName: r.sector_name ?? 'PSX Listed Equity',
          price: typeof r.price === 'number' ? r.price : null,
          changePct: typeof r.change_pct === 'number' ? r.change_pct : null,
        }));
      this.recordProviderSuccess('psxdata', performance.now() - t0);
      this.psxScreenerCache = {
        items,
        expiresAt: Date.now() + 15 * 60 * 1000,
      };
      return items;
    } catch {
      return this.psxScreenerCache?.items ?? [];
    }
  }

  public async fetchFromPsx(
    symbolInput: string,
    range = '1y',
    interval: '1day' | '1week' | '1month' = '1day'
  ): Promise<MarketDataset | null> {
    const clean = sanitizeSymbol(symbolInput).replace(/\.(PSX|KAR)$/i, '');
    if (!clean) return null;

    const base = getPsxBaseUrl();
    const startDate = rangeToStartDate(range);
    const endDate = new Date().toISOString().slice(0, 10);
    const t0 = performance.now();

    try {
      const [quoteRes, histRes] = await Promise.all([
        this.fetchWithRetry(`${base}/stocks/${encodeURIComponent(clean)}/quote`, 'psxdata', 7000, 1),
        this.fetchWithRetry(
          `${base}/stocks/${encodeURIComponent(clean)}/historical?start=${encodeURIComponent(startDate)}&end=${encodeURIComponent(endDate)}`,
          'psxdata',
          7500,
          1
        ),
      ]);

      const elapsed = performance.now() - t0;
      if (!quoteRes.ok && !histRes.ok) {
        const errText = `PSX API HTTP ${quoteRes.status} for ${clean}`;
        this.recordProviderFailure('psxdata', errText, quoteRes.status === 429, elapsed);
        return null;
      }

      const quoteJson = quoteRes.ok
        ? ((await quoteRes.json()) as {
            data?: {
              symbol?: string;
              price?: number;
              market_cap?: number | null;
              pe_ratio?: number | null;
              dividend_yield?: number | null;
              free_float?: number | null;
              volume_avg_30d?: number | null;
              change_1y_pct?: number | null;
              ldcp?: number | null;
              change?: number | null;
              change_pct?: number | null;
              traded_today?: boolean | null;
              sector_name?: string | null;
              badge?: string | null;
              ex_flag?: string | null;
            };
            meta?: { timestamp?: string };
          })
        : null;

      const histJson = histRes.ok
        ? ((await histRes.json()) as {
            data?: Array<{
              date: string;
              open: number;
              high: number;
              low: number;
              close: number;
              volume: number;
              is_anomaly?: boolean;
            }>;
            meta?: { timestamp?: string };
          })
        : null;

      const rawHist = (histJson?.data ?? [])
        .filter((r) => typeof r.close === 'number' && Number.isFinite(r.close) && r.close > 0 && r.date)
        .map<PricePoint>((r) => ({
          date: r.date.slice(0, 10),
          open: r.open,
          high: r.high,
          low: r.low,
          close: Number(r.close.toFixed(2)),
          volume: r.volume,
          isAnomaly: Boolean(r.is_anomaly),
        }))
        .sort((a, b) => a.date.localeCompare(b.date));

      const prices = aggregateOhlcvInterval(rawHist, interval);
      const q = quoteJson?.data;
      if (!q && prices.length === 0) {
        this.recordProviderFailure('psxdata', `Symbol ${clean} not found on PSX Data API`, false, elapsed);
        return null;
      }

      this.recordProviderSuccess('psxdata', elapsed);

      const catalogMatch = STOCK_CATALOG.find((item) => item.symbol === clean);
      const currentPrice =
        typeof q?.price === 'number' && q.price > 0
          ? Number(q.price.toFixed(2))
          : prices[prices.length - 1]?.close ?? 0;

      const previousClose =
        typeof q?.ldcp === 'number' && q.ldcp > 0
          ? Number(q.ldcp.toFixed(2))
          : prices.length >= 2
          ? prices[prices.length - 2].close
          : currentPrice;

      const changePercent =
        typeof q?.change_pct === 'number'
          ? q.change_pct
          : previousClose > 0
          ? ((currentPrice - previousClose) / previousClose) * 100
          : 0;

      const fundamentals: StockFundamentals = {
        marketCap: q?.market_cap ?? null,
        peRatio: q?.pe_ratio ?? null,
        dividendYield: q?.dividend_yield ?? null,
        freeFloat: q?.free_float ?? null,
        volumeAvg30d: q?.volume_avg_30d ?? null,
        change1yPct: q?.change_1y_pct ?? null,
        tradedToday: q?.traded_today ?? null,
        badge: q?.badge ?? null,
        exFlag: q?.ex_flag ?? null,
      };

      const historicalAvailable = prices.length >= 5;
      let notice: string | undefined;
      if (!historicalAvailable) {
        notice =
          clean === 'ENGRO'
            ? 'PSX Data API returned live quote for ENGRO, but 0 historical OHLCV rows (corporate restructuring into ENGROH). Try ENGROH for full 1Y OHLCV history.'
            : `PSX Data API returned quote for ${clean}, but insufficient historical OHLCV bars (${prices.length} rows) for this range.`;
      }

      const freshness: DataFreshness = q?.traded_today ? 'delayed' : 'historical_eod';

      return {
        symbol: q?.symbol ?? clean,
        name: catalogMatch?.name ?? `${clean} (PSX)`,
        sector: q?.sector_name ?? catalogMatch?.sector ?? 'Pakistan Stock Exchange',
        exchange: 'PSX',
        currency: 'PKR',
        marketRegion: 'PSX',
        currentPrice,
        previousClose,
        changePercent,
        prices,
        source: 'live',
        provider: 'psxdata',
        providerLabel: 'PSX Data API',
        interval,
        dataFreshness: freshness,
        adjustedStatus: 'unadjusted',
        updatedAt: quoteJson?.meta?.timestamp ?? histJson?.meta?.timestamp ?? new Date().toISOString(),
        historicalAvailable,
        notice,
        fundamentals,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PSX Data API request failed';
      this.recordProviderFailure('psxdata', msg, false, performance.now() - t0);
      return null;
    }
  }

  public async fetchFromTwelveData(
    symbolInput: string,
    range = '1y',
    interval: '1day' | '1week' | '1month' = '1day'
  ): Promise<MarketDataset | null> {
    const apiKey = process.env.TWELVE_DATA_API_KEY?.trim();
    if (!apiKey) {
      this.health.twelvedata.status = 'not_configured';
      return null;
    }

    const clean = sanitizeSymbol(symbolInput);
    const outputsize = range === '5y' ? 1260 : range === '2y' ? 504 : range === '6m' ? 130 : range === '3m' ? 66 : range === '1m' ? 24 : 260;
    const t0 = performance.now();

    try {
      const tsUrl = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(clean)}&interval=${encodeURIComponent(interval)}&outputsize=${outputsize}&apikey=${encodeURIComponent(apiKey)}`;
      const res = await this.fetchWithRetry(tsUrl, 'twelvedata', 7500, 1);
      const elapsed = performance.now() - t0;

      const json = (await res.json()) as {
        status?: string;
        code?: number;
        message?: string;
        meta?: {
          symbol?: string;
          interval?: string;
          currency?: string;
          exchange?: string;
          type?: string;
        };
        values?: Array<{
          datetime: string;
          open: string;
          high: string;
          low: string;
          close: string;
          volume?: string;
        }>;
      };

      if (!res.ok || json.status === 'error' || !Array.isArray(json.values) || json.values.length === 0) {
        const msg = json.message || `Twelve Data HTTP ${res.status}`;
        const isRl = res.status === 429 || json.code === 429 || msg.toLowerCase().includes('credit');
        this.recordProviderFailure('twelvedata', msg, isRl, elapsed);
        return null;
      }

      const prices: PricePoint[] = json.values
        .map((v) => ({
          date: v.datetime.slice(0, 10),
          open: Number(v.open),
          high: Number(v.high),
          low: Number(v.low),
          close: Number(Number(v.close).toFixed(2)),
          volume: v.volume ? Number(v.volume) : undefined,
        }))
        .filter((p) => Number.isFinite(p.close) && p.close > 0)
        .sort((a, b) => a.date.localeCompare(b.date));

      if (prices.length === 0) {
        this.recordProviderFailure('twelvedata', `Empty series for ${clean}`, false, elapsed);
        return null;
      }

      this.recordProviderSuccess('twelvedata', elapsed);
      const catalogMatch = STOCK_CATALOG.find((item) => item.symbol === clean);
      const currentPrice = prices[prices.length - 1].close;
      const previousClose = prices[prices.length - 2]?.close ?? currentPrice;
      const changePercent = previousClose > 0 ? ((currentPrice - previousClose) / previousClose) * 100 : 0;

      return {
        symbol: json.meta?.symbol ?? clean,
        name: catalogMatch?.name ?? `${clean} Equity`,
        sector: catalogMatch?.sector ?? json.meta?.type ?? 'Public Equity',
        exchange: json.meta?.exchange ?? catalogMatch?.exchange ?? 'US Market',
        currency: json.meta?.currency ?? catalogMatch?.currency ?? 'USD',
        marketRegion: 'US',
        currentPrice,
        previousClose,
        changePercent,
        prices,
        source: 'live',
        provider: 'twelvedata',
        providerLabel: 'Twelve Data API',
        interval,
        dataFreshness: 'delayed',
        adjustedStatus: 'adjusted',
        updatedAt: new Date().toISOString(),
        historicalAvailable: prices.length >= 5,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Twelve Data request failed';
      this.recordProviderFailure('twelvedata', msg, false, performance.now() - t0);
      return null;
    }
  }

  public async fetchFromAlphaVantage(
    symbolInput: string,
    range = '1y',
    interval: '1day' | '1week' | '1month' = '1day'
  ): Promise<MarketDataset | null> {
    const apiKey = process.env.ALPHA_VANTAGE_API_KEY?.trim();
    if (!apiKey) {
      this.health.alphavantage.status = 'not_configured';
      return null;
    }

    const clean = sanitizeSymbol(symbolInput);
    const fn =
      interval === '1month'
        ? 'TIME_SERIES_MONTHLY'
        : interval === '1week'
        ? 'TIME_SERIES_WEEKLY'
        : 'TIME_SERIES_DAILY';
    const outputsize = range === '1y' || range === '2y' || range === '5y' ? 'full' : 'compact';
    const t0 = performance.now();

    try {
      const url = `https://www.alphavantage.co/query?function=${fn}&symbol=${encodeURIComponent(clean)}&outputsize=${outputsize}&apikey=${encodeURIComponent(apiKey)}`;
      const res = await this.fetchWithRetry(url, 'alphavantage', 8000, 1);
      const elapsed = performance.now() - t0;
      const json = (await res.json()) as Record<string, unknown>;

      const avNote = (json['Note'] || json['Information'] || json['Error Message']) as string | undefined;
      if (avNote) {
        const isRl =
          avNote.toLowerCase().includes('rate limit') ||
          avNote.toLowerCase().includes('25 requests') ||
          avNote.toLowerCase().includes('frequency');
        this.recordProviderFailure('alphavantage', avNote, isRl, elapsed);
        return null;
      }

      const seriesKey = Object.keys(json).find((k) => k.toLowerCase().includes('time series'));
      const rawSeries = seriesKey ? (json[seriesKey] as Record<string, Record<string, string>>) : null;
      if (!rawSeries) {
        this.recordProviderFailure('alphavantage', `No Alpha Vantage series returned for ${clean}`, false, elapsed);
        return null;
      }

      const startDate = rangeToStartDate(range);
      const prices: PricePoint[] = Object.entries(rawSeries)
        .filter(([date]) => date >= startDate)
        .map(([date, bar]) => ({
          date: date.slice(0, 10),
          open: Number(bar['1. open']),
          high: Number(bar['2. high']),
          low: Number(bar['3. low']),
          close: Number(Number(bar['4. close']).toFixed(2)),
          adjustedClose: bar['5. adjusted close'] ? Number(bar['5. adjusted close']) : Number(bar['4. close']),
          volume: Number(bar['6. volume'] || bar['5. volume'] || 0),
        }))
        .filter((p) => Number.isFinite(p.close) && p.close > 0)
        .sort((a, b) => a.date.localeCompare(b.date));

      if (prices.length === 0) {
        this.recordProviderFailure('alphavantage', `Alpha Vantage returned 0 points in range for ${clean}`, false, elapsed);
        return null;
      }

      this.recordProviderSuccess('alphavantage', elapsed);
      const catalogMatch = STOCK_CATALOG.find((item) => item.symbol === clean);
      const currentPrice = prices[prices.length - 1].close;
      const previousClose = prices[prices.length - 2]?.close ?? currentPrice;
      const changePercent = previousClose > 0 ? ((currentPrice - previousClose) / previousClose) * 100 : 0;

      return {
        symbol: clean,
        name: catalogMatch?.name ?? `${clean} Equity`,
        sector: catalogMatch?.sector ?? 'Public Equity',
        exchange: catalogMatch?.exchange ?? 'US Market',
        currency: catalogMatch?.currency ?? 'USD',
        marketRegion: 'US',
        currentPrice,
        previousClose,
        changePercent,
        prices,
        source: 'live',
        provider: 'alphavantage',
        providerLabel: 'Alpha Vantage API',
        interval,
        dataFreshness: 'historical_eod',
        adjustedStatus: fn === 'TIME_SERIES_DAILY' ? 'unadjusted' : 'adjusted',
        updatedAt: new Date().toISOString(),
        historicalAvailable: prices.length >= 5,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Alpha Vantage request failed';
      this.recordProviderFailure('alphavantage', msg, false, performance.now() - t0);
      return null;
    }
  }

  public async fetchFromYahooKeyless(
    symbolInput: string,
    range = '1y',
    interval: '1day' | '1week' | '1month' = '1day'
  ): Promise<MarketDataset | null> {
    const clean = sanitizeSymbol(symbolInput);
    if (!clean) return null;
    const yfInterval = interval === '1month' ? '1mo' : interval === '1week' ? '1wk' : '1d';
    const yfRange = range === '1m' ? '1mo' : range === '3m' ? '3mo' : range === '6m' ? '6mo' : range === '2y' ? '2y' : range === '5y' ? '5y' : '1y';

    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(clean)}?range=${yfRange}&interval=${yfInterval}`;
      const res = await this.fetchWithRetry(url, 'yahoo_keyless', 4500, 0);
      if (!res.ok) return null;

      const payload = (await res.json()) as {
        chart?: {
          result?: Array<{
            meta?: {
              symbol?: string;
              longName?: string;
              shortName?: string;
              exchangeName?: string;
              currency?: string;
              regularMarketPrice?: number;
            };
            timestamp?: number[];
            indicators?: {
              quote?: Array<{
                open?: Array<number | null>;
                high?: Array<number | null>;
                low?: Array<number | null>;
                close?: Array<number | null>;
                volume?: Array<number | null>;
              }>;
              adjclose?: Array<{ adjclose?: Array<number | null> }>;
            };
          }>;
        };
      };

      const result = payload.chart?.result?.[0];
      const q = result?.indicators?.quote?.[0];
      if (!result?.timestamp || !q?.close) return null;

      const adj = result.indicators?.adjclose?.[0]?.adjclose;
      const prices: PricePoint[] = [];
      for (let i = 0; i < result.timestamp.length; i++) {
        const c = q.close[i];
        if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
          prices.push({
            date: new Date(result.timestamp[i] * 1000).toISOString().slice(0, 10),
            open: typeof q.open?.[i] === 'number' ? Number(q.open[i]!.toFixed(2)) : undefined,
            high: typeof q.high?.[i] === 'number' ? Number(q.high[i]!.toFixed(2)) : undefined,
            low: typeof q.low?.[i] === 'number' ? Number(q.low[i]!.toFixed(2)) : undefined,
            close: Number(c.toFixed(2)),
            adjustedClose: typeof adj?.[i] === 'number' ? Number(adj[i]!.toFixed(2)) : undefined,
            volume: typeof q.volume?.[i] === 'number' ? q.volume[i]! : undefined,
          });
        }
      }

      if (prices.length < 10) return null;
      const meta = result.meta;
      const catalogMatch = STOCK_CATALOG.find((item) => item.symbol === clean);
      const currentPrice =
        typeof meta?.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
          ? Number(meta.regularMarketPrice.toFixed(2))
          : prices[prices.length - 1].close;
      const previousClose = prices[prices.length - 2]?.close ?? currentPrice;
      const changePercent = previousClose > 0 ? ((currentPrice - previousClose) / previousClose) * 100 : 0;

      return {
        symbol: meta?.symbol ?? clean,
        name: meta?.longName ?? meta?.shortName ?? catalogMatch?.name ?? `${clean} Equity`,
        sector: catalogMatch?.sector ?? 'Public Equity',
        exchange: meta?.exchangeName ?? catalogMatch?.exchange ?? 'US Market',
        currency: meta?.currency ?? catalogMatch?.currency ?? 'USD',
        marketRegion: 'US',
        currentPrice,
        previousClose,
        changePercent,
        prices,
        source: 'live',
        provider: 'yahoo_keyless',
        providerLabel: 'Yahoo Finance (Keyless Fallback)',
        interval,
        dataFreshness: 'delayed',
        adjustedStatus: adj ? 'adjusted' : 'unadjusted',
        updatedAt: new Date().toISOString(),
        historicalAvailable: prices.length >= 5,
        notice: 'Served via keyless Yahoo Finance fallback because Twelve Data / Alpha Vantage keys are not active.',
      };
    } catch {
      return null;
    }
  }

  public async getMarketDataset(options: {
    symbol: string;
    market?: string;
    range?: string;
    interval?: '1day' | '1week' | '1month';
    preferredProvider?: 'auto' | 'psxdata' | 'twelvedata' | 'alphavantage';
  }): Promise<MarketDataset> {
    const clean = sanitizeSymbol(options.symbol || 'AAPL');
    const range = options.range || '1y';
    const interval = options.interval || '1day';
    const pref = options.preferredProvider || 'auto';
    const cacheKey = `mkt:${clean}:${options.market ?? 'auto'}:${range}:${interval}:${pref}`;

    const cached = this.getCached<MarketDataset>(cacheKey);
    if (cached) return cached;

    let dataset: MarketDataset | null = null;
    const isPsx = await this.isPsxSymbol(clean, options.market);

    if (pref === 'psxdata' || (pref === 'auto' && isPsx)) {
      dataset = await this.fetchFromPsx(clean, range, interval);
    } else if (pref === 'twelvedata') {
      dataset = await this.fetchFromTwelveData(clean, range, interval);
      if (!dataset) dataset = await this.fetchFromAlphaVantage(clean, range, interval);
    } else if (pref === 'alphavantage') {
      dataset = await this.fetchFromAlphaVantage(clean, range, interval);
      if (!dataset) dataset = await this.fetchFromTwelveData(clean, range, interval);
    } else {
      // International auto routing: Twelve Data first -> Alpha Vantage fallback -> Keyless Yahoo fallback
      dataset = await this.fetchFromTwelveData(clean, range, interval);
      if (!dataset) {
        dataset = await this.fetchFromAlphaVantage(clean, range, interval);
      }
      if (!dataset) {
        dataset = await this.fetchFromYahooKeyless(clean, range, interval);
      }
    }

    if (!dataset) {
      dataset = buildCalibratedDataset(clean);
      const missingKeys: string[] = [];
      if (!process.env.TWELVE_DATA_API_KEY?.trim()) missingKeys.push('TWELVE_DATA_API_KEY');
      if (!process.env.ALPHA_VANTAGE_API_KEY?.trim()) missingKeys.push('ALPHA_VANTAGE_API_KEY');
      dataset.notice = isPsx
        ? `PSX Data API did not return data for ${clean}; showing clearly labeled offline reference series.`
        : missingKeys.length > 0
        ? `Live international feed unavailable (${missingKeys.join(' & ')} not configured); showing clearly labeled offline reference series.`
        : `Live international providers returned no data for ${clean}; showing offline reference series.`;
    }

    this.setCached(cacheKey, dataset, 4 * 60 * 1000);
    return dataset;
  }

  public async searchSymbols(queryInput: string): Promise<
    Array<{
      symbol: string;
      name: string;
      exchange: string;
      currency: string;
      sector: string;
      marketRegion: 'PSX' | 'US' | 'INTL';
      providerHint: MarketProviderId;
    }>
  > {
    const q = queryInput.trim().toUpperCase();
    const catalogResults = STOCK_CATALOG.filter(
      (item) =>
        !q ||
        item.symbol.includes(q) ||
        item.name.toUpperCase().includes(q) ||
        item.sector.toUpperCase().includes(q) ||
        item.exchange.toUpperCase().includes(q)
    ).map((item) => ({
      symbol: item.symbol,
      name: item.name,
      exchange: item.exchange,
      currency: item.currency,
      sector: item.sector,
      marketRegion: item.marketRegion,
      providerHint: (item.marketRegion === 'PSX' ? 'psxdata' : 'twelvedata') as MarketProviderId,
    }));

    // Merge PSX screener matches when searching
    const psxAll = await this.getPsxScreenerSymbols();
    const seen = new Set(catalogResults.map((r) => `${r.exchange}:${r.symbol}`));

    for (const row of psxAll) {
      if (!q || row.symbol.includes(q) || row.sectorName.toUpperCase().includes(q)) {
        const k = `PSX:${row.symbol}`;
        if (!seen.has(k)) {
          seen.add(k);
          catalogResults.push({
            symbol: row.symbol,
            name: `${row.symbol} (PSX Listed)`,
            exchange: 'PSX',
            currency: 'PKR',
            sector: row.sectorName,
            marketRegion: 'PSX',
            providerHint: 'psxdata',
          });
        }
      }
      if (catalogResults.length >= 24) break;
    }

    // Optional live Twelve Data / Alpha Vantage search if key configured and query length >= 2
    const tdKey = process.env.TWELVE_DATA_API_KEY?.trim();
    if (tdKey && q.length >= 2 && catalogResults.length < 18) {
      try {
        const res = await this.fetchWithRetry(
          `https://api.twelvedata.com/symbol_search?symbol=${encodeURIComponent(q)}&outputsize=8&apikey=${encodeURIComponent(tdKey)}`,
          'twelvedata',
          4000,
          0
        );
        if (res.ok) {
          const json = (await res.json()) as {
            data?: Array<{
              symbol?: string;
              instrument_name?: string;
              exchange?: string;
              currency?: string;
              instrument_type?: string;
            }>;
          };
          for (const item of json.data ?? []) {
            if (!item.symbol) continue;
            const k = `${item.exchange ?? 'US'}:${item.symbol}`;
            if (!seen.has(k)) {
              seen.add(k);
              catalogResults.push({
                symbol: item.symbol,
                name: item.instrument_name ?? item.symbol,
                exchange: item.exchange ?? 'US',
                currency: item.currency ?? 'USD',
                sector: item.instrument_type ?? 'Equity',
                marketRegion: 'INTL',
                providerHint: 'twelvedata',
              });
            }
          }
        }
      } catch {
        // Ignore search enrichment failure
      }
    }

    if (catalogResults.length === 0 && /^[A-Z0-9.\-]{1,12}$/.test(q)) {
      catalogResults.push({
        symbol: q,
        name: `${q} Equity Lookup`,
        exchange: 'US / Global',
        currency: 'USD',
        sector: 'Custom Ticker',
        marketRegion: 'INTL',
        providerHint: 'twelvedata',
      });
    }

    return catalogResults.slice(0, 20);
  }

  public async testAllConnections(): Promise<ProviderHealthRecord[]> {
    this.refreshKeyFlags();

    // 1. Test PSX Data API (/health + /stocks/HBL/quote)
    const psxBase = getPsxBaseUrl();
    const tPsx = performance.now();
    try {
      const [hRes, qRes] = await Promise.all([
        this.fetchWithRetry(`${psxBase}/health`, 'psxdata', 6000, 0),
        this.fetchWithRetry(`${psxBase}/stocks/HBL/quote`, 'psxdata', 6000, 0),
      ]);
      const elapsed = performance.now() - tPsx;
      if (hRes.ok && qRes.ok) {
        const qJson = (await qRes.json()) as { data?: { price?: number } };
        if (typeof qJson.data?.price === 'number') {
          this.recordProviderSuccess('psxdata', elapsed);
        } else {
          this.recordProviderFailure('psxdata', 'Unexpected PSX quote payload schema', false, elapsed);
        }
      } else {
        this.recordProviderFailure('psxdata', `PSX API responded HTTP ${hRes.status}/${qRes.status}`, false, elapsed);
      }
    } catch (err) {
      this.recordProviderFailure(
        'psxdata',
        err instanceof Error ? err.message : 'PSX API connection error',
        false,
        performance.now() - tPsx
      );
    }

    // 2. Test Twelve Data API (only if key configured)
    const tdKey = process.env.TWELVE_DATA_API_KEY?.trim();
    if (!tdKey) {
      this.health.twelvedata.status = 'not_configured';
      this.health.twelvedata.lastTestedAt = new Date().toISOString();
      this.health.twelvedata.lastError = 'TWELVE_DATA_API_KEY is not configured in server environment';
    } else {
      const tTd = performance.now();
      try {
        const res = await this.fetchWithRetry(
          `https://api.twelvedata.com/time_series?symbol=AAPL&interval=1day&outputsize=2&apikey=${encodeURIComponent(tdKey)}`,
          'twelvedata',
          6000,
          0
        );
        const json = (await res.json()) as { status?: string; code?: number; message?: string; values?: unknown[] };
        const elapsed = performance.now() - tTd;
        if (res.ok && json.status !== 'error' && Array.isArray(json.values)) {
          this.recordProviderSuccess('twelvedata', elapsed);
        } else {
          const isRl = res.status === 429 || json.code === 429;
          this.recordProviderFailure('twelvedata', json.message || `HTTP ${res.status}`, isRl, elapsed);
        }
      } catch (err) {
        this.recordProviderFailure(
          'twelvedata',
          err instanceof Error ? err.message : 'Twelve Data connection error',
          false,
          performance.now() - tTd
        );
      }
    }

    // 3. Test Alpha Vantage API (only if key configured)
    const avKey = process.env.ALPHA_VANTAGE_API_KEY?.trim();
    if (!avKey) {
      this.health.alphavantage.status = 'not_configured';
      this.health.alphavantage.lastTestedAt = new Date().toISOString();
      this.health.alphavantage.lastError = 'ALPHA_VANTAGE_API_KEY is not configured in server environment';
    } else {
      const tAv = performance.now();
      try {
        const res = await this.fetchWithRetry(
          `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=IBM&apikey=${encodeURIComponent(avKey)}`,
          'alphavantage',
          6500,
          0
        );
        const json = (await res.json()) as Record<string, unknown>;
        const elapsed = performance.now() - tAv;
        const avMsg = (json['Note'] || json['Information'] || json['Error Message']) as string | undefined;
        if (avMsg) {
          this.recordProviderFailure('alphavantage', avMsg, avMsg.toLowerCase().includes('rate') || avMsg.toLowerCase().includes('25'), elapsed);
        } else if (res.ok && json['Global Quote']) {
          this.recordProviderSuccess('alphavantage', elapsed);
        } else {
          this.recordProviderFailure('alphavantage', `Unexpected Alpha Vantage response (HTTP ${res.status})`, false, elapsed);
        }
      } catch (err) {
        this.recordProviderFailure(
          'alphavantage',
          err instanceof Error ? err.message : 'Alpha Vantage connection error',
          false,
          performance.now() - tAv
        );
      }
    }

    // 4. Report Gemini key presence honestly (avoid wasting generative quota on ping unless configured)
    const gmKey = process.env.GEMINI_API_KEY?.trim();
    if (!gmKey) {
      this.health.gemini.status = 'not_configured';
      this.health.gemini.lastTestedAt = new Date().toISOString();
      this.health.gemini.lastError = 'GEMINI_API_KEY is not configured (rule-based quantitative mode active)';
    } else {
      this.health.gemini.lastTestedAt = new Date().toISOString();
    }

    return this.getProviderStatusList();
  }
}

export const marketProviderManager = new MarketDataProviderManager();
