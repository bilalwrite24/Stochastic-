import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Info, Search } from 'lucide-react';
import { InteractiveCard } from '../InteractiveCard';
import {
  STOCK_CATALOG,
  formatCurrencyPrice,
  type MarketDataset,
} from '../../data/marketCatalog';

interface SearchResultItem {
  symbol: string;
  name: string;
  exchange: string;
  currency: string;
  sector: string;
  marketRegion: 'PSX' | 'US' | 'INTL';
}

interface MarketExplorerViewProps {
  market: MarketDataset;
  range: string;
  interval: '1day' | '1week' | '1month';
  isLoading: boolean;
  onChangeParams: (opts: { symbol?: string; market?: string; range?: string; interval?: '1day' | '1week' | '1month' }) => void;
}

const RANGES = ['1m', '3m', '6m', '1y', '2y'] as const;
const INTERVALS: Array<{ id: '1day' | '1week' | '1month'; label: string }> = [
  { id: '1day', label: 'Daily (1D)' },
  { id: '1week', label: 'Weekly (1W)' },
  { id: '1month', label: 'Monthly (1M)' },
];

export function MarketExplorerView({
  market,
  range,
  interval,
  isLoading,
  onChangeParams,
}: MarketExplorerViewProps) {
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
        if (!res.ok) return;
        const json = (await res.json()) as { results?: SearchResultItem[] };
        if (active && Array.isArray(json.results)) {
          setSearchResults(json.results);
        }
      } catch {
        // Fallback silently to catalog filter
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const displayResults = useMemo(() => {
    if (searchResults.length > 0) return searchResults;
    const q = query.trim().toUpperCase();
    return STOCK_CATALOG.filter(
      (c) => !q || c.symbol.includes(q) || c.name.toUpperCase().includes(q)
    ).map((c) => ({
      symbol: c.symbol,
      name: c.name,
      exchange: c.exchange,
      currency: c.currency,
      sector: c.sector,
      marketRegion: c.marketRegion,
    }));
  }, [searchResults, query]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim().toUpperCase();
    if (!q) return;
    const first = displayResults[0];
    onChangeParams({
      symbol: first && first.symbol === q ? first.symbol : q,
      market: first && first.symbol === q ? first.marketRegion : undefined,
    });
  };

  // Price + Volume chart geometry
  const chart = useMemo(() => {
    const pts = market.prices;
    if (pts.length === 0) return null;
    const width = 800;
    const height = 310;
    const padL = 62;
    const padR = 16;
    const padT = 18;
    const priceH = 195;
    const volTop = padT + priceH + 18;
    const volH = 54;

    let minP = Infinity;
    let maxP = -Infinity;
    let maxVol = 1;
    for (const p of pts) {
      const lo = p.low ?? p.close;
      const hi = p.high ?? p.close;
      if (lo < minP) minP = lo;
      if (hi > maxP) maxP = hi;
      if ((p.volume ?? 0) > maxVol) maxVol = p.volume!;
    }
    const span = Math.max(1e-4, maxP - minP);
    minP -= span * 0.06;
    maxP += span * 0.06;

    const plotW = width - padL - padR;
    const xOf = (i: number) =>
      pts.length === 1 ? padL + plotW * 0.5 : padL + (i / (pts.length - 1)) * plotW;
    const yOf = (val: number) =>
      padT + priceH * (1 - (val - minP) / Math.max(1e-6, maxP - minP));

    const pathD = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.close).toFixed(1)}`)
      .join(' ');
    const areaD = `${pathD} L ${xOf(pts.length - 1).toFixed(1)} ${(padT + priceH).toFixed(1)} L ${xOf(0).toFixed(1)} ${(padT + priceH).toFixed(1)} Z`;

    return {
      pts,
      width,
      height,
      padL,
      padR,
      padT,
      priceH,
      volTop,
      volH,
      minP,
      maxP,
      maxVol,
      plotW,
      xOf,
      yOf,
      pathD,
      areaD,
    };
  }, [market.prices]);

  const hoveredPoint = hoverIdx !== null && market.prices[hoverIdx] ? market.prices[hoverIdx] : null;
  const isPos = market.changePercent >= 0;

  return (
    <div className="space-y-6">
      {/* Search + Interval / Range Controls */}
      <InteractiveCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search PSX or global symbol (e.g. HBL, OGDC, AAPL, MSFT)..."
              aria-label="Search PSX and global stocks"
              className="w-full rounded-lg border border-white/[0.1] bg-[#060A13] py-2 pl-9 pr-20 text-xs text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-500"
            >
              Load
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-3">
            {/* Range buttons */}
            <div className="flex items-center rounded-lg border border-white/[0.08] bg-[#060A13]/80 p-0.5">
              {RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onChangeParams({ range: r })}
                  className={`rounded-md px-2.5 py-1 font-mono text-xs transition-colors ${
                    range === r
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {r.toUpperCase()}
                </button>
              ))}
            </div>

            {/* Interval buttons */}
            <div className="flex items-center rounded-lg border border-white/[0.08] bg-[#060A13]/80 p-0.5">
              {INTERVALS.map((iv) => (
                <button
                  key={iv.id}
                  type="button"
                  onClick={() => onChangeParams({ interval: iv.id })}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    interval === iv.id
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {iv.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Search Quick Picks */}
        <div className="flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-3">
          {displayResults.slice(0, 12).map((item) => (
            <button
              key={`${item.exchange}-${item.symbol}`}
              type="button"
              onClick={() =>
                onChangeParams({ symbol: item.symbol, market: item.marketRegion })
              }
              className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                market.symbol === item.symbol
                  ? 'border-blue-500/60 bg-blue-500/20 text-white'
                  : 'border-white/[0.08] bg-white/[0.02] text-slate-300 hover:border-white/20'
              }`}
            >
              <span className="font-mono font-semibold">{item.symbol}</span>{' '}
              <span className="text-[10px] text-slate-400">· {item.exchange}</span>
            </button>
          ))}
        </div>
      </InteractiveCard>

      {/* Notice / Coverage Alert */}
      {market.notice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>{market.notice}</div>
        </div>
      )}

      {/* Main Price + Volume Chart & Quote Card */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <InteractiveCard className="p-5 xl:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                {market.name} ({market.symbol}) — OHLCV &amp; Volume
              </h2>
              <p className="text-xs text-slate-400">
                Provider: <span className="text-blue-300">{market.providerLabel}</span> · Currency:{' '}
                {market.currency} · Freshness: {market.dataFreshness.replace('_', ' ')} ·{' '}
                {market.adjustedStatus} · {market.prices.length} bars
              </p>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-lg font-semibold text-white">
                {formatCurrencyPrice(market.currentPrice, market.currency)}
              </div>
              <div
                className={`inline-flex items-center gap-0.5 text-xs ${
                  isPos ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {isPos ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
                {isPos ? '+' : ''}
                {market.changePercent.toFixed(2)}%
              </div>
            </div>
          </div>

          {isLoading ? (
            <div className="flex h-[310px] items-center justify-center text-xs text-slate-400">
              Loading market time series…
            </div>
          ) : !chart || market.prices.length < 2 ? (
            <div className="flex h-[310px] flex-col items-center justify-center gap-2 rounded-lg border border-white/[0.06] bg-[#060A13]/60 p-6 text-center">
              <Info className="h-5 w-5 text-amber-400" />
              <div className="text-sm font-medium text-white">
                Historical OHLCV series unavailable for {market.symbol} in this range
              </div>
              <p className="max-w-md text-xs text-slate-400">
                Quote price is {formatCurrencyPrice(market.currentPrice, market.currency)}. Select another symbol (such as ENGROH for Engro Holdings or HBL) to view full historical OHLCV curves.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <svg
                viewBox={`0 0 ${chart.width} ${chart.height}`}
                className="h-auto w-full select-none"
                onMouseLeave={() => setHoverIdx(null)}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const relX = ((e.clientX - rect.left) / rect.width) * chart.width;
                  const frac = Math.max(0, Math.min(1, (relX - chart.padL) / chart.plotW));
                  setHoverIdx(Math.round(frac * (chart.pts.length - 1)));
                }}
              >
                {/* Y ticks */}
                {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                  const val = chart.minP + f * (chart.maxP - chart.minP);
                  const y = chart.yOf(val);
                  return (
                    <g key={f}>
                      <line
                        x1={chart.padL}
                        x2={chart.padL + chart.plotW}
                        y1={y}
                        y2={y}
                        stroke="rgba(148,163,184,0.08)"
                      />
                      <text
                        x={chart.padL - 8}
                        y={y + 3}
                        textAnchor="end"
                        className="fill-slate-400 font-mono text-[10px]"
                      >
                        {val.toFixed(val >= 500 ? 0 : 2)}
                      </text>
                    </g>
                  );
                })}

                <defs>
                  <linearGradient id="explorerArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                <path d={chart.areaD} fill="url(#explorerArea)" />
                <path d={chart.pathD} fill="none" stroke="#60A5FA" strokeWidth={2} />

                {/* Volume bars */}
                {chart.pts.map((p, idx) => {
                  if (!p.volume || p.volume <= 0) return null;
                  const barH = (p.volume / chart.maxVol) * chart.volH;
                  const x = chart.xOf(idx);
                  const prev = idx > 0 ? chart.pts[idx - 1].close : p.close;
                  return (
                    <rect
                      key={`${p.date}-${idx}`}
                      x={x - 1}
                      y={chart.volTop + chart.volH - barH}
                      width={Math.max(1.5, chart.plotW / chart.pts.length - 0.8)}
                      height={barH}
                      fill={p.close >= prev ? 'rgba(16,185,129,0.55)' : 'rgba(239,68,68,0.55)'}
                    />
                  );
                })}

                {/* Crosshair */}
                {hoverIdx !== null && hoveredPoint && (
                  <g>
                    <line
                      x1={chart.xOf(hoverIdx)}
                      x2={chart.xOf(hoverIdx)}
                      y1={chart.padT}
                      y2={chart.volTop + chart.volH}
                      stroke="rgba(226,232,240,0.35)"
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={chart.xOf(hoverIdx)}
                      cy={chart.yOf(hoveredPoint.close)}
                      r={4}
                      fill="#3B82F6"
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                    />
                  </g>
                )}

                {/* X labels */}
                {[0, 0.5, 1].map((f) => {
                  const idx = Math.min(chart.pts.length - 1, Math.round(f * (chart.pts.length - 1)));
                  return (
                    <text
                      key={f}
                      x={chart.xOf(idx)}
                      y={chart.height - 6}
                      textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}
                      className="fill-slate-400 font-mono text-[10px]"
                    >
                      {chart.pts[idx].date}
                    </text>
                  );
                })}
              </svg>

              {hoveredPoint && (
                <div className="flex flex-wrap items-center gap-4 rounded-lg border border-white/[0.08] bg-[#060A13]/85 px-3.5 py-2 font-mono text-xs text-slate-200 tabular-nums">
                  <span className="text-blue-300">{hoveredPoint.date}</span>
                  <span>Close: {formatCurrencyPrice(hoveredPoint.close, market.currency)}</span>
                  {hoveredPoint.open !== undefined && (
                    <span>O: {hoveredPoint.open.toFixed(2)}</span>
                  )}
                  {hoveredPoint.high !== undefined && (
                    <span>H: {hoveredPoint.high.toFixed(2)}</span>
                  )}
                  {hoveredPoint.low !== undefined && (
                    <span>L: {hoveredPoint.low.toFixed(2)}</span>
                  )}
                  {hoveredPoint.volume !== undefined && (
                    <span>Vol: {hoveredPoint.volume.toLocaleString()}</span>
                  )}
                </div>
              )}
            </div>
          )}
        </InteractiveCard>

        {/* Provenance & Fundamentals Sidebar Card */}
        <div className="space-y-4 xl:col-span-4">
          <InteractiveCard className="p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-white">
              Quote &amp; Fundamentals Snapshot
            </h3>
            <dl className="divide-y divide-white/[0.06] text-xs">
              <div className="flex justify-between py-2">
                <dt className="text-slate-400">Exchange / Region</dt>
                <dd className="font-mono text-white">
                  {market.exchange} ({market.marketRegion})
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-400">Previous Close (LDCP)</dt>
                <dd className="font-mono text-slate-200">
                  {formatCurrencyPrice(market.previousClose, market.currency)}
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-400">Sector</dt>
                <dd className="text-right text-slate-200">{market.sector}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-400">Market Cap</dt>
                <dd className="font-mono text-slate-200">
                  {market.fundamentals?.marketCap
                    ? `${(market.fundamentals.marketCap / 1e9).toFixed(2)}B`
                    : 'Not reported'}
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-400">P/E Ratio</dt>
                <dd className="font-mono text-slate-200">
                  {market.fundamentals?.peRatio != null
                    ? market.fundamentals.peRatio.toFixed(2)
                    : 'Not reported'}
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-400">Dividend Yield</dt>
                <dd className="font-mono text-slate-200">
                  {market.fundamentals?.dividendYield != null
                    ? `${market.fundamentals.dividendYield.toFixed(2)}%`
                    : 'Not reported'}
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-400">30d Avg Volume</dt>
                <dd className="font-mono text-slate-200">
                  {market.fundamentals?.volumeAvg30d != null
                    ? Math.round(market.fundamentals.volumeAvg30d).toLocaleString()
                    : 'Not reported'}
                </dd>
              </div>
            </dl>
          </InteractiveCard>

          <InteractiveCard className="p-5 space-y-2 text-xs">
            <h3 className="font-display text-sm font-semibold text-white">
              Data Provenance &amp; Freshness
            </h3>
            <div className="flex justify-between text-slate-300">
              <span className="text-slate-400">Active Provider</span>
              <span className="font-mono text-blue-300">{market.providerLabel}</span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span className="text-slate-400">Source Type</span>
              <span className="font-mono">
                {market.source === 'live' ? 'Live Upstream API' : 'Offline Reference Series'}
              </span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span className="text-slate-400">Adjusted Status</span>
              <span className="font-mono capitalize">{market.adjustedStatus}</span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span className="text-slate-400">Updated</span>
              <span className="font-mono text-[11px]">{market.updatedAt.slice(0, 19).replace('T', ' ')} UTC</span>
            </div>
          </InteractiveCard>
        </div>
      </div>
    </div>
  );
}
