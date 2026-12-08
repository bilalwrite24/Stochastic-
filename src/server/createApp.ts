import express from 'express';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import {
  buildCalibratedDataset,
  STOCK_CATALOG,
} from '../data/marketCatalog.ts';
import { marketProviderManager } from './marketProviderManager.ts';
import {
  generateRuleBasedResearchAnswer,
  type ResearchAssistantPayload,
} from '../math/researchAssistant.ts';

dotenv.config();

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

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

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
        currency: dataset.currency,
        marketRegion: dataset.marketRegion,
        currentPrice: dataset.currentPrice,
        changePercent: dataset.changePercent,
      };
    });
    res.json({ assets: summary });
  });

  app.get('/api/search', async (req, res) => {
    try {
      const query = String(req.query.q ?? '');
      const results = await marketProviderManager.searchSymbols(query);
      return res.json({ results });
    } catch {
      return res.json({ results: STOCK_CATALOG.slice(0, 10) });
    }
  });

  app.get('/api/market/:symbol', async (req, res) => {
    const symbol = String(req.params.symbol || 'AAPL').toUpperCase().trim();
    const market = typeof req.query.market === 'string' ? req.query.market : undefined;
    const range = typeof req.query.range === 'string' ? req.query.range : '1y';
    const rawInterval = typeof req.query.interval === 'string' ? req.query.interval : '1day';
    const interval: '1day' | '1week' | '1month' =
      rawInterval === '1week' || rawInterval === '1month' ? rawInterval : '1day';
    const rawProvider = typeof req.query.provider === 'string' ? req.query.provider : 'auto';
    const preferredProvider =
      rawProvider === 'psxdata' || rawProvider === 'twelvedata' || rawProvider === 'alphavantage'
        ? rawProvider
        : 'auto';

    try {
      const dataset = await marketProviderManager.getMarketDataset({
        symbol,
        market,
        range,
        interval,
        preferredProvider,
      });
      return res.json(dataset);
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load market series.',
      });
    }
  });

  app.get('/api/providers/status', (_req, res) => {
    res.json({
      providers: marketProviderManager.getProviderStatusList(),
      checkedAt: new Date().toISOString(),
    });
  });

  app.post('/api/providers/test', async (_req, res) => {
    const providers = await marketProviderManager.testAllConnections();
    res.json({
      providers,
      testedAt: new Date().toISOString(),
    });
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
          'GEMINI_API_KEY is not configured. Add it in your environment to enable live Google Search market grounding.',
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

    const t0 = performance.now();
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
        marketProviderManager.markGeminiHealth(false, performance.now() - t0, 'Empty Gemini response');
        return res.status(502).json({
          error: 'Search grounding returned an empty response. Please retry.',
        });
      }

      marketProviderManager.markGeminiHealth(true, performance.now() - t0);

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
        const parsed = JSON.parse(rawMsg) as { error?: { message?: string } };
        if (parsed?.error?.message) {
          cleanMessage = parsed.error.message;
        }
      } catch {
        // plain text
      }

      const isQuota =
        rawMsg.includes('429') ||
        rawMsg.includes('RESOURCE_EXHAUSTED') ||
        cleanMessage.toLowerCase().includes('quota');
      const isAuth =
        rawMsg.includes('403') ||
        rawMsg.includes('PERMISSION_DENIED') ||
        rawMsg.includes('API_KEY_INVALID');

      marketProviderManager.markGeminiHealth(false, performance.now() - t0, cleanMessage, isQuota);

      const status = isAuth ? 403 : isQuota ? 429 : 502;
      const userMessage = isQuota
        ? 'Gemini Search Grounding quota exceeded (429). Check project billing/quota or retry later.'
        : isAuth
        ? 'Gemini API authentication failed. Verify GEMINI_API_KEY in server environment.'
        : cleanMessage;

      return res.status(status).json({ error: userMessage });
    }
  });

  app.post('/api/assistant/analyze', async (req, res) => {
    const body = (req.body ?? {}) as Partial<ResearchAssistantPayload>;
    const question = typeof body.question === 'string' ? body.question.trim().slice(0, 800) : '';

    if (!question || !body.market || !body.historical || !body.technicals) {
      return res.status(400).json({
        error: 'A research question and loaded quantitative analytics payload are required.',
      });
    }

    const payload: ResearchAssistantPayload = {
      question,
      market: body.market,
      historical: body.historical,
      technicals: body.technicals,
      forecast: body.forecast ?? null,
      comparison: body.comparison ?? null,
    };

    const fallbackAnswer = generateRuleBasedResearchAnswer(payload);
    const ai = getGeminiClient();
    if (!ai) {
      return res.json(fallbackAnswer);
    }

    const t0 = performance.now();
    try {
      const compactContext = {
        symbol: payload.market.symbol,
        name: payload.market.name,
        exchange: payload.market.exchange,
        currency: payload.market.currency,
        provider: payload.market.providerLabel,
        dataFreshness: payload.market.dataFreshness,
        adjustedStatus: payload.market.adjustedStatus,
        currentPrice: payload.market.currentPrice,
        changePercent: payload.market.changePercent,
        fundamentals: payload.market.fundamentals ?? null,
        historical: {
          sampleCount: payload.historical.sampleCount,
          startDate: payload.historical.startDate,
          endDate: payload.historical.endDate,
          cumulativeReturnPct: Number((payload.historical.cumulativeReturn * 100).toFixed(2)),
          cagrPct: Number((payload.historical.annualizedReturnCagr * 100).toFixed(2)),
          annualizedVolatilityPct: Number((payload.historical.annualizedVolatility * 100).toFixed(2)),
          sharpeRatio: Number(payload.historical.sharpeRatio.toFixed(3)),
          sortinoRatio: Number(payload.historical.sortinoRatio.toFixed(3)),
          maxDrawdownPct: Number((payload.historical.maxDrawdown * 100).toFixed(2)),
          skewness: Number(payload.historical.skewness.toFixed(3)),
          excessKurtosis: Number(payload.historical.excessKurtosis.toFixed(3)),
          historicalVar95Pct: Number(payload.historical.historicalVar95Pct.toFixed(2)),
          historicalCvar95Pct: Number(payload.historical.historicalCvar95Pct.toFixed(2)),
          beta: payload.historical.beta,
        },
        latestTechnicals: payload.technicals.latest,
        forecast: payload.forecast
          ? {
              modelName: payload.forecast.modelName,
              horizonDays: payload.forecast.horizonDays,
              medianP50: payload.forecast.medianPrice,
              expectedPrice: payload.forecast.expectedPrice,
              p10: payload.forecast.pessimisticPrice,
              p90: payload.forecast.optimisticPrice,
              p5: payload.forecast.p5,
              p95: payload.forecast.p95,
              probPositiveReturn: payload.forecast.probPositiveReturn,
            }
          : null,
        comparison: payload.comparison ?? null,
      };

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `User question: ${question}\n\nVerified Quantitative Analytics Context (JSON):\n${JSON.stringify(compactContext)}`,
        config: {
          systemInstruction:
            'You are StockSim AI Quantitative Research Assistant. Base every number and factual claim STRICTLY on the JSON metrics provided in the prompt. Never invent price data or unobserved fundamentals. Explicitly distinguish historical empirical metrics, technical indicator readings, and probabilistic forecast models. Never give buy/sell investment advice; include an explicit uncertainty note. Keep your answer concise, clear, and well-structured.',
        },
      });

      const answer = (response.text ?? '').trim();
      if (!answer) {
        marketProviderManager.markGeminiHealth(false, performance.now() - t0, 'Empty Gemini response');
        return res.json(fallbackAnswer);
      }

      marketProviderManager.markGeminiHealth(true, performance.now() - t0);
      return res.json({
        mode: 'gemini' as const,
        modeLabel: 'Gemini Quantitative Research Assistant (Grounded)',
        answer,
        keyMetricsUsed: fallbackAnswer.keyMetricsUsed,
        disclosure: fallbackAnswer.disclosure,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini call failed';
      const isQuota = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
      marketProviderManager.markGeminiHealth(false, performance.now() - t0, msg, isQuota);
      return res.json(
        generateRuleBasedResearchAnswer(
          payload,
          `Gemini fallback active (${isQuota ? 'quota limit' : 'upstream error'}): showing deterministic grounded analysis.`
        )
      );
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

  return app;
}
