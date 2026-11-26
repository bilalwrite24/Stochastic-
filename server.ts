import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { buildCalibratedDataset, STOCK_CATALOG, type MarketDataset, type PricePoint } from './src/data/marketCatalog.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json());

interface CachedEntry {
  data: MarketDataset;
  expiresAt: number;
}

const marketCache = new Map<string, CachedEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000;

interface GroundingSource {
  title: string;
  uri: string;
}

interface MarketContextPayload {
  symbol: string;
  topic: string;
  summary: string;
  sources: GroundingSource[];
  searchQueries: string[];
  updatedAt: string;
}

const contextCache = new Map<string, { data: MarketContextPayload; expiresAt: number }>();
const CONTEXT_CACHE_TTL_MS = 15 * 60 * 1000;

interface DeveloperReview {
  id: number;
  rating: number;
  project: string;
  comment: string;
  author: string;
  submittedAt: string;
}

interface DeveloperProfilePayload {
  name: string;
  username: string;
  tagline: string;
  location: string;
  freelancerUrl: string;
  linkedinUrl: string;
  overallRating: number;
  reviewCount: number;
  completionRatePct: number;
  onBudgetPct: number;
  onTimePct: number;
  categoryRatings: {
    quality: number;
    communication: number;
    expertise: number;
    professionalism: number;
    hireAgain: number;
  };
  skills: string[];
  bio: string;
  reviews: DeveloperReview[];
  source: 'live' | 'snapshot';
}

const FALLBACK_DEVELOPER_PROFILE: DeveloperProfilePayload = {
  name: 'Bilal Iqbal',
  username: 'BilalSeoplogo',
  tagline: 'MSc Mathematics Researcher & Digital Marketing / SEO Specialist',
  location: 'Khanewal, Pakistan',
  freelancerUrl: 'https://www.freelancer.com/u/BilalSeoplogo',
  linkedinUrl: 'https://www.linkedin.com/in/bilal-iqbal-jutt/',
  overallRating: 4.62,
  reviewCount: 13,
  completionRatePct: 100,
  onBudgetPct: 100,
  onTimePct: 99.5,
  categoryRatings: {
    quality: 4.65,
    communication: 4.6,
    expertise: 4.67,
    professionalism: 4.65,
    hireAgain: 4.54,
  },
  skills: [
    'Stochastic Modeling',
    'Monte Carlo Simulation',
    'Technical SEO',
    'Search Engine Marketing',
    'Social Media Strategy',
    'WordPress',
    'Data Analytics',
    'Lead Generation',
  ],
  bio: "MSc Mathematics researcher behind StockSim AI's Geometric Brownian Motion & Monte Carlo engine, paired with 4+ years of freelance experience helping businesses grow through SEO, social media marketing, and data-driven analytics.",
  reviews: [
    {
      id: 21990350,
      rating: 5,
      project: 'Appointment Setter – Recurring Commissions Selling AI Services',
      comment:
        'Bilal was good to work with and communicate with and delivered his part of the project. Even though we didn’t agree on everything on how to do it we were still able to communicate and work together to make things work out.',
      author: 'Daniel',
      submittedAt: '2026-03-19',
    },
    {
      id: 21685351,
      rating: 5,
      project: 'YouTube SEO and Ad Specialist',
      comment:
        'Bilal is very professional and knowledgable. He is quite responsive and did the SEO before the projected time. I would really like to recommend him for his due diligence and would like to work again soon.',
      author: 'Preeti',
      submittedAt: '2025-07-19',
    },
    {
      id: 21638267,
      rating: 5,
      project: 'Social Media Marketing Manager',
      comment:
        "Bilal did a great job. I'm really happy. We want to work together in the future. He kept his word.",
      author: 'James Anderson',
      submittedAt: '2025-06-17',
    },
    {
      id: 21241559,
      rating: 5,
      project: 'YouTube Video Ranking Expert Needed',
      comment: 'good seller will be back',
      author: 'Peter-John',
      submittedAt: '2024-10-25',
    },
    {
      id: 21240231,
      rating: 5,
      project: 'Facebook Group Creation and Monetization',
      comment: 'Great job and great experience',
      author: 'Spencer',
      submittedAt: '2024-10-25',
    },
  ],
  source: 'snapshot',
};

let developerCache: { data: DeveloperProfilePayload; expiresAt: number } | null = null;

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

async function fetchLiveYahooMarketData(symbol: string): Promise<MarketDataset | null> {
  const cleanSymbol = symbol.toUpperCase().replace(/[^A-Z0-9.\-^]/g, '');
  if (!cleanSymbol) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      cleanSymbol
    )}?range=1y&interval=1d`;

    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; StockSimAI/1.0)',
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as {
      chart?: {
        result?: Array<{
          meta?: {
            symbol?: string;
            longName?: string;
            shortName?: string;
            exchangeName?: string;
            currency?: string;
            regularMarketPrice?: number;
            chartPreviousClose?: number;
          };
          timestamp?: number[];
          indicators?: {
            quote?: Array<{
              close?: Array<number | null>;
            }>;
          };
        }>;
      };
    };

    const result = payload.chart?.result?.[0];
    if (!result || !result.timestamp || !result.indicators?.quote?.[0]?.close) {
      return null;
    }

    const timestamps = result.timestamp;
    const closes = result.indicators.quote[0].close;
    const prices: PricePoint[] = [];

    for (let i = 0; i < timestamps.length; i++) {
      const c = closes[i];
      if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
        const d = new Date(timestamps[i] * 1000).toISOString().slice(0, 10);
        prices.push({ date: d, close: Number(c.toFixed(2)) });
      }
    }

    if (prices.length < 30) {
      return null;
    }

    const meta = result.meta;
    const catalogMatch = STOCK_CATALOG.find((item) => item.symbol === cleanSymbol);
    const currentPrice =
      typeof meta?.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
        ? Number(meta.regularMarketPrice.toFixed(2))
        : prices[prices.length - 1].close;
    const previousClose = prices[prices.length - 2]?.close ?? currentPrice;
    const changePercent =
      previousClose > 0 ? ((currentPrice - previousClose) / previousClose) * 100 : 0;

    return {
      symbol: meta?.symbol ?? cleanSymbol,
      name: meta?.longName ?? meta?.shortName ?? catalogMatch?.name ?? `${cleanSymbol} Equity`,
      sector: catalogMatch?.sector ?? 'Public Equity',
      exchange: meta?.exchangeName ?? catalogMatch?.exchange ?? 'NASDAQ',
      currency: meta?.currency ?? 'USD',
      currentPrice,
      previousClose,
      changePercent,
      prices,
      source: 'live',
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.get('/api/catalog', (_req, res) => {
  const summary = STOCK_CATALOG.map((item) => {
    const dataset = buildCalibratedDataset(item.symbol);
    return {
      symbol: dataset.symbol,
      name: dataset.name,
      sector: dataset.sector,
      exchange: dataset.exchange,
      currentPrice: dataset.currentPrice,
      changePercent: dataset.changePercent,
    };
  });
  res.json({ assets: summary });
});

app.get('/api/search', (req, res) => {
  const query = String(req.query.q ?? '').trim().toUpperCase();
  if (!query) {
    return res.json({ results: STOCK_CATALOG.slice(0, 8) });
  }

  const matches = STOCK_CATALOG.filter(
    (item) =>
      item.symbol.includes(query) ||
      item.name.toUpperCase().includes(query) ||
      item.sector.toUpperCase().includes(query)
  );

  if (matches.length === 0 && /^[A-Z0-9.\-]{1,10}$/.test(query)) {
    return res.json({
      results: [
        {
          symbol: query,
          name: `${query} Equity`,
          sector: 'Custom Ticker Lookup',
          exchange: 'US Market',
          currency: 'USD',
        },
      ],
    });
  }

  return res.json({ results: matches });
});

app.get('/api/market/:symbol', async (req, res) => {
  const symbol = String(req.params.symbol || 'AAPL').toUpperCase().trim();
  const cached = marketCache.get(symbol);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json(cached.data);
  }

  const live = await fetchLiveYahooMarketData(symbol);
  const data = live ?? buildCalibratedDataset(symbol);

  marketCache.set(symbol, {
    data,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return res.json(data);
});

app.get('/api/market-context/:symbol', async (req, res) => {
  const symbol = String(req.params.symbol || 'AAPL')
    .toUpperCase()
    .replace(/[^A-Z0-9.\-^]/g, '')
    .trim();
  const topic = String(req.query.topic || 'catalysts').trim().slice(0, 80);
  const forceRefresh = req.query.refresh === '1';

  if (!symbol) {
    return res.status(400).json({ error: 'A valid stock ticker symbol is required.' });
  }

  const cacheKey = `${symbol}:${topic.toLowerCase()}`;
  if (!forceRefresh) {
    const cached = contextCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json(cached.data);
    }
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error:
        'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable live Google Search market grounding.',
    });
  }

  const catalogMatch = STOCK_CATALOG.find((item) => item.symbol === symbol);
  const companyLabel = catalogMatch ? `${catalogMatch.name} (${symbol})` : symbol;

  const focusInstruction =
    topic === 'volatility'
      ? 'implied and realized volatility drivers, options activity, and downside risk factors'
      : topic === 'earnings'
      ? 'latest earnings results, guidance revisions, and upcoming reporting dates'
      : 'latest market catalysts, price drivers, analyst consensus shifts, and macro factors';

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Provide a concise, factual quantitative briefing on ${companyLabel} covering ${focusInstruction}. Include 3-4 succinct bullet points with exact recent figures or dates relevant to calibrating drift and volatility assumptions in a Geometric Brownian Motion simulation.`,
      config: {
        systemInstruction:
          'You are a quantitative equity research desk analyst. Write concise, neutral, factual market briefs grounded strictly in verified search results. Do not give investment advice. Output clean bullet points starting with "- ".',
        tools: [{ googleSearch: {} }],
      },
    });

    const summary = (response.text ?? '').trim();
    if (!summary) {
      return res.status(502).json({
        error: 'Search grounding returned an empty response. Please retry.',
      });
    }

    const groundingMeta = response.candidates?.[0]?.groundingMetadata;
    const rawChunks = groundingMeta?.groundingChunks ?? [];
    const seenUris = new Set<string>();
    const sources: GroundingSource[] = [];

    for (const chunk of rawChunks) {
      const uri = chunk.web?.uri?.trim();
      const title = chunk.web?.title?.trim() || uri;
      if (uri && !seenUris.has(uri)) {
        seenUris.add(uri);
        sources.push({ title: title ?? uri, uri });
      }
    }

    const payload: MarketContextPayload = {
      symbol,
      topic,
      summary,
      sources: sources.slice(0, 6),
      searchQueries: groundingMeta?.webSearchQueries ?? [],
      updatedAt: new Date().toISOString(),
    };

    contextCache.set(cacheKey, {
      data: payload,
      expiresAt: Date.now() + CONTEXT_CACHE_TTL_MS,
    });

    return res.json(payload);
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Failed to fetch grounded market context.';
    let cleanMessage = rawMsg;
    try {
      const parsed = JSON.parse(rawMsg) as { error?: { message?: string; status?: string; code?: number } };
      if (parsed?.error?.message) {
        cleanMessage = parsed.error.message;
      }
    } catch {
      // rawMsg is plain text
    }

    const isQuota =
      rawMsg.includes('429') ||
      rawMsg.includes('RESOURCE_EXHAUSTED') ||
      cleanMessage.toLowerCase().includes('quota');
    const isAuth =
      rawMsg.includes('403') ||
      rawMsg.includes('PERMISSION_DENIED') ||
      rawMsg.includes('API_KEY_INVALID');

    const status = isAuth ? 403 : isQuota ? 429 : 502;
    const userMessage = isQuota
      ? 'Gemini Search Grounding quota exceeded (429). Please check your plan limits or select a billing-enabled API key in Settings > Secrets, then retry.'
      : isAuth
      ? 'Gemini API authentication failed. Please verify your API key in Settings > Secrets.'
      : cleanMessage;

    return res.status(status).json({ error: userMessage });
  }
});

app.get('/api/developer-profile', async (_req, res) => {
  if (developerCache && developerCache.expiresAt > Date.now()) {
    return res.json(developerCache.data);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const [userRes, revRes] = await Promise.all([
      fetch(
        'https://www.freelancer.com/api/users/0.1/users?usernames%5B%5D=BilalSeoplogo&reputation=true&location_details=true&jobs=true&display_info=true',
        { signal: controller.signal }
      ),
      fetch(
        'https://www.freelancer.com/api/projects/0.1/reviews/?to_users%5B%5D=69507523&limit=8&user_details=true',
        { signal: controller.signal }
      ),
    ]);

    if (!userRes.ok || !revRes.ok) {
      throw new Error('Freelancer API unavailable');
    }

    const userJson = (await userRes.json()) as {
      result?: {
        users?: Record<
          string,
          {
            username?: string;
            location?: { city?: string; country?: { name?: string } };
            reputation?: {
              entire_history?: {
                overall?: number;
                reviews?: number;
                completion_rate?: number;
                on_budget?: number;
                on_time?: number;
                category_ratings?: {
                  quality?: number;
                  communication?: number;
                  expertise?: number;
                  professionalism?: number;
                  hire_again?: number;
                };
              };
            };
          }
        >;
      };
    };

    const revJson = (await revRes.json()) as {
      result?: {
        reviews?: Array<{
          id?: number;
          rating?: number;
          description?: string;
          submitdate?: number;
          from_user_id?: number;
          review_context?: { context_name?: string };
        }>;
        users?: Record<string, { public_name?: string; username?: string }>;
      };
    };

    const user = Object.values(userJson.result?.users ?? {})[0];
    const rep = user?.reputation?.entire_history;
    if (!user || !rep) {
      throw new Error('Missing user reputation');
    }

    const liveReviews: DeveloperReview[] = (revJson.result?.reviews ?? [])
      .filter((r) => r.description && r.description.trim().length > 0 && (r.rating ?? 0) >= 4)
      .slice(0, 5)
      .map((r) => {
        const authorObj = r.from_user_id ? revJson.result?.users?.[String(r.from_user_id)] : undefined;
        return {
          id: r.id ?? Math.random(),
          rating: Number((r.rating ?? 5).toFixed(1)),
          project: r.review_context?.context_name ?? 'Verified Freelancer Project',
          comment: (r.description ?? '').trim(),
          author: authorObj?.public_name || authorObj?.username || 'Verified Client',
          submittedAt: r.submitdate
            ? new Date(r.submitdate * 1000).toISOString().slice(0, 10)
            : '2025-01-01',
        };
      });

    const payload: DeveloperProfilePayload = {
      ...FALLBACK_DEVELOPER_PROFILE,
      username: user.username ?? FALLBACK_DEVELOPER_PROFILE.username,
      location:
        user.location?.city && user.location?.country?.name
          ? `${user.location.city}, ${user.location.country.name}`
          : FALLBACK_DEVELOPER_PROFILE.location,
      overallRating: Number((rep.overall ?? 4.62).toFixed(2)),
      reviewCount: rep.reviews ?? 13,
      completionRatePct: Math.round((rep.completion_rate ?? 1) * 100),
      onBudgetPct: Math.round((rep.on_budget ?? 1) * 100),
      onTimePct: Number(((rep.on_time ?? 0.995) * 100).toFixed(1)),
      categoryRatings: {
        quality: Number((rep.category_ratings?.quality ?? 4.65).toFixed(2)),
        communication: Number((rep.category_ratings?.communication ?? 4.6).toFixed(2)),
        expertise: Number((rep.category_ratings?.expertise ?? 4.67).toFixed(2)),
        professionalism: Number((rep.category_ratings?.professionalism ?? 4.65).toFixed(2)),
        hireAgain: Number((rep.category_ratings?.hire_again ?? 4.54).toFixed(2)),
      },
      reviews: liveReviews.length > 0 ? liveReviews : FALLBACK_DEVELOPER_PROFILE.reviews,
      source: 'live',
    };

    developerCache = {
      data: payload,
      expiresAt: Date.now() + 30 * 60 * 1000,
    };

    return res.json(payload);
  } catch {
    return res.json(FALLBACK_DEVELOPER_PROFILE);
  } finally {
    clearTimeout(timeout);
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StockSim AI server listening on http://localhost:${PORT}`);
  });
}

startServer();
