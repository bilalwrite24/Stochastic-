import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Globe, RefreshCw, Search } from 'lucide-react';
import { InteractiveCard } from './InteractiveCard';

interface GroundingSource {
  title: string;
  uri: string;
}

interface MarketContextResponse {
  symbol: string;
  topic: string;
  summary: string;
  sources: GroundingSource[];
  searchQueries: string[];
  updatedAt: string;
}

type ContextTopic = 'catalysts' | 'volatility' | 'earnings';

const TOPICS: Array<{ id: ContextTopic; label: string }> = [
  { id: 'catalysts', label: 'Recent Catalysts' },
  { id: 'volatility', label: 'Volatility Drivers' },
  { id: 'earnings', label: 'Earnings & Guidance' },
];

interface MarketContextCardProps {
  symbol: string;
  companyName: string;
}

function getDomainLabel(uri: string): string {
  try {
    return new URL(uri).hostname.replace(/^www\./, '');
  } catch {
    return 'source';
  }
}

function parseBulletLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => line.replace(/^[-*•]\s*/, '').replace(/\*\*/g, ''));
}

export function MarketContextCard({ symbol, companyName }: MarketContextCardProps) {
  const [topic, setTopic] = useState<ContextTopic>('catalysts');
  const [data, setData] = useState<MarketContextResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchContext = useCallback(
    async (targetSymbol: string, targetTopic: ContextTopic, refresh = false) => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ topic: targetTopic });
        if (refresh) params.set('refresh', '1');
        const res = await fetch(
          `/api/market-context/${encodeURIComponent(targetSymbol)}?${params.toString()}`
        );
        const json = (await res.json()) as MarketContextResponse & { error?: string };
        if (!res.ok) {
          throw new Error(json.error || `HTTP ${res.status}`);
        }
        setData(json);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to retrieve Google Search market context.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    setData(null);
    setError(null);
  }, [symbol]);

  const handleSelectTopic = (nextTopic: ContextTopic) => {
    setTopic(nextTopic);
    void fetchContext(symbol, nextTopic, false);
  };

  const lines = data ? parseBulletLines(data.summary) : [];

  return (
    <InteractiveCard className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
        <div className="flex items-start gap-2.5">
          <Globe className="mt-0.5 h-4 w-4 text-blue-400 shrink-0" />
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Live Market Context &amp; Search Grounding
            </h2>
            <p className="text-xs text-slate-400">
              Real-time web intelligence for {companyName} ({symbol}) to inform drift &amp; volatility calibration
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Market context focus"
            className="flex items-center rounded-lg border border-white/[0.08] bg-[#060A13]/80 p-0.5"
          >
            {TOPICS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTopic(item.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  topic === item.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void fetchContext(symbol, topic, Boolean(data))}
            disabled={isLoading}
            aria-label={`Search web catalysts for ${symbol}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/35 bg-blue-500/12 px-3 py-1.5 text-xs font-medium text-blue-200 transition-colors hover:border-blue-400/60 hover:bg-blue-500/20 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {data ? (
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
            <span>{data ? 'Refresh Context' : 'Search Web Catalysts'}</span>
          </button>
        </div>
      </div>

      <div className="mt-4">
        {isLoading && !data ? (
          <div className="space-y-2.5 animate-pulse" aria-label="Loading grounded market context">
            <div className="h-3.5 w-11/12 rounded bg-white/[0.06]" />
            <div className="h-3.5 w-9/12 rounded bg-white/[0.06]" />
            <div className="h-3.5 w-10/12 rounded bg-white/[0.06]" />
          </div>
        ) : error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#060A13]/85 px-4 py-3 text-xs">
            <p className="max-w-3xl leading-relaxed text-amber-300">{error}</p>
            <button
              type="button"
              onClick={() => void fetchContext(symbol, topic, true)}
              className="rounded-md border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 font-medium text-slate-200 hover:border-blue-400/40 hover:bg-blue-500/10 whitespace-nowrap shrink-0"
            >
              Retry Search
            </button>
          </div>
        ) : !data ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-[#060A13]/80 px-4 py-3.5 text-xs text-slate-400">
            <p className="max-w-2xl leading-relaxed">
              Query live Google Search results for {symbol} earnings releases, options-implied volatility drivers, and macro catalysts before applying Custom Drift or Volatility overrides.
            </p>
            <button
              type="button"
              onClick={() => void fetchContext(symbol, topic, false)}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-white/[0.05] px-3.5 py-1.5 font-medium text-slate-200 transition-colors hover:border-blue-400/40 hover:bg-blue-500/10 whitespace-nowrap shrink-0"
            >
              <Search className="h-3.5 w-3.5 text-blue-400" />
              <span>Load {symbol} Context</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <ul className="space-y-2 text-xs leading-relaxed text-slate-300">
              {lines.map((line, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-1.5 h-1.5 w-1.5 rounded-full bg-blue-400 shrink-0"
                  />
                  <span>{line}</span>
                </li>
              ))}
            </ul>

            {data.sources.length > 0 && (
              <div className="border-t border-white/[0.06] pt-3">
                <div className="mb-2 text-[11px] font-medium text-slate-400">
                  Grounded Sources
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {data.sources.map((src) => (
                    <a
                      key={src.uri}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-blue-300 transition-colors hover:text-blue-200 hover:underline"
                    >
                      <span className="max-w-[220px] truncate">{src.title}</span>
                      <span className="font-mono text-[10px] text-slate-500">
                        ({getDomainLabel(src.uri)})
                      </span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </InteractiveCard>
  );
}
