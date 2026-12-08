import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { InteractiveCard } from '../InteractiveCard';
import type { MarketDataset } from '../../data/marketCatalog';

interface ProviderHealthRecord {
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

interface ApiStatusViewProps {
  activeMarket: MarketDataset;
}

export function ApiStatusView({ activeMarket }: ApiStatusViewProps) {
  const [providers, setProviders] = useState<ProviderHealthRecord[]>([]);
  const [isTesting, setIsTesting] = useState(false);
  const [lastTimestamp, setLastTimestamp] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/providers/status');
      if (!res.ok) return;
      const json = (await res.json()) as { providers?: ProviderHealthRecord[]; checkedAt?: string };
      if (Array.isArray(json.providers)) {
        setProviders(json.providers);
        setLastTimestamp(json.checkedAt ?? null);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  const handleTestConnections = async () => {
    setIsTesting(true);
    try {
      const res = await fetch('/api/providers/test', { method: 'POST' });
      if (!res.ok) return;
      const json = (await res.json()) as { providers?: ProviderHealthRecord[]; testedAt?: string };
      if (Array.isArray(json.providers)) {
        setProviders(json.providers);
        setLastTimestamp(json.testedAt ?? null);
      }
    } finally {
      setIsTesting(false);
    }
  };

  const statusText = (s: ProviderHealthRecord['status']) => {
    switch (s) {
      case 'connected':
        return { label: 'Connected (Verified)', cls: 'text-emerald-400' };
      case 'not_configured':
        return { label: 'Not Configured', cls: 'text-amber-300' };
      case 'rate_limited':
        return { label: 'Rate Limited / Quota', cls: 'text-amber-400' };
      case 'error':
        return { label: 'Upstream Error', cls: 'text-red-400' };
      default:
        return { label: 'Untested', cls: 'text-slate-400' };
    }
  };

  return (
    <div className="space-y-6">
      <InteractiveCard className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-semibold text-white">
            Market Data &amp; AI Provider Status Center
          </h2>
          <p className="text-xs text-slate-400">
            Real server-side connectivity, key configuration, rate-limit posture, and active dataset provenance
            {lastTimestamp ? ` · Last checked ${lastTimestamp.slice(11, 19)} UTC` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleTestConnections()}
          disabled={isTesting}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white hover:from-blue-500 hover:to-violet-500 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isTesting ? 'animate-spin' : ''}`} />
          <span>{isTesting ? 'Testing Live Endpoints…' : 'Test Connections'}</span>
        </button>
      </InteractiveCard>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {providers.map((p) => {
          const st = statusText(p.status);
          return (
            <InteractiveCard key={p.id} className="p-5 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2 border-b border-white/[0.06] pb-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">{p.name}</h3>
                  <p className="text-[11px] text-slate-400">{p.role}</p>
                </div>
                <span className={`font-mono font-semibold ${st.cls}`}>{st.label}</span>
              </div>

              <dl className="space-y-1.5">
                <div className="flex justify-between">
                  <dt className="text-slate-400">Authentication</dt>
                  <dd className="font-mono text-slate-200">
                    {!p.requiresKey
                      ? 'Keyless Public API'
                      : p.keyConfigured
                      ? 'Server Env Key Present'
                      : 'Env Key Missing'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Measured Latency</dt>
                  <dd className="font-mono text-slate-200">
                    {p.latencyMs !== null ? `${p.latencyMs} ms` : 'Not measured'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Last Success</dt>
                  <dd className="font-mono text-slate-200">
                    {p.lastSuccessAt ? p.lastSuccessAt.slice(0, 19).replace('T', ' ') : '—'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Coverage</dt>
                  <dd className="text-right text-slate-300 max-w-[260px]">{p.coverageNote}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Rate Limit Guard</dt>
                  <dd className="text-right text-slate-400 max-w-[260px]">{p.rateLimitNote}</dd>
                </div>
              </dl>

              {p.lastError && (
                <div className="rounded-lg bg-[#060A13]/85 px-3 py-2 font-mono text-[11px] text-amber-300">
                  {p.lastError}
                </div>
              )}
            </InteractiveCard>
          );
        })}
      </div>

      {/* Active Dataset Provenance */}
      <InteractiveCard className="p-5 space-y-2 text-xs">
        <h3 className="font-display text-sm font-semibold text-white">
          Currently Loaded Dataset Provenance
        </h3>
        <div className="grid grid-cols-2 gap-4 pt-2 sm:grid-cols-5 font-mono tabular-nums">
          <div>
            <div className="font-sans text-slate-400">Symbol / Exchange</div>
            <div className="mt-0.5 text-white">
              {activeMarket.symbol} · {activeMarket.exchange}
            </div>
          </div>
          <div>
            <div className="font-sans text-slate-400">Served By</div>
            <div className="mt-0.5 text-blue-300">{activeMarket.providerLabel}</div>
          </div>
          <div>
            <div className="font-sans text-slate-400">Currency / Adjusted</div>
            <div className="mt-0.5 text-slate-200">
              {activeMarket.currency} · {activeMarket.adjustedStatus}
            </div>
          </div>
          <div>
            <div className="font-sans text-slate-400">Freshness</div>
            <div className="mt-0.5 text-slate-200">{activeMarket.dataFreshness}</div>
          </div>
          <div>
            <div className="font-sans text-slate-400">Observations</div>
            <div className="mt-0.5 text-emerald-400">{activeMarket.prices.length} bars</div>
          </div>
        </div>
      </InteractiveCard>
    </div>
  );
}
