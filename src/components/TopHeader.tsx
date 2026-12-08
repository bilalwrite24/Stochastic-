import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Menu, Play, Search } from 'lucide-react';
import { STOCK_CATALOG, type MarketDataset } from '../data/marketCatalog';
import type { DashboardSection } from './Sidebar';

interface TopHeaderProps {
  activeSection: DashboardSection;
  market: MarketDataset | null;
  isLoading: boolean;
  onSelectSymbol: (symbol: string) => void;
  onRunSimulation: () => void;
  onOpenMobileMenu: () => void;
}

const SECTION_LABELS: Record<DashboardSection, string> = {
  overview: 'Platform Overview',
  explorer: 'Market Explorer (PSX & Global)',
  historical: 'Historical Analysis',
  forecasting: 'AI Forecasting Studio',
  montecarlo: 'Monte Carlo Simulation Lab',
  backtesting: 'Walk-Forward Backtesting Lab',
  technical: 'Technical Analysis',
  portfolio: 'Portfolio & Optimization',
  csvlab: 'CSV Data Intelligence Lab',
  mathlab: 'Mathematics Lab',
  assistant: 'AI Research Assistant',
  apistatus: 'API Status Center',
  settings: 'Settings & Developer Profile',
};

export function TopHeader({
  activeSection,
  market,
  isLoading,
  onSelectSymbol,
  onRunSimulation,
  onOpenMobileMenu,
}: TopHeaderProps) {
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const normalized = query.trim().toUpperCase();
  const matches = STOCK_CATALOG.filter(
    (item) =>
      !normalized ||
      item.symbol.includes(normalized) ||
      item.name.toUpperCase().includes(normalized) ||
      item.exchange.toUpperCase().includes(normalized)
  ).slice(0, 7);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const target = normalized || matches[0]?.symbol;
    if (target) {
      onSelectSymbol(target);
      setQuery('');
      setDropdownOpen(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#060A13]/95">
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        {/* Zone 1: Breadcrumb */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="whitespace-nowrap shrink-0">StockSim AI</span>
              <span aria-hidden="true" className="shrink-0">/</span>
              <span className="truncate text-slate-200 font-medium">
                {SECTION_LABELS[activeSection]}
              </span>
            </div>
          </div>
        </div>

        {/* Zone 2: Ticker Search & Data Provenance */}
        <div className="flex items-center gap-4 flex-1 justify-end max-w-xl">
          <div ref={searchWrapRef} className="relative flex-1 max-w-xs">
            <form onSubmit={handleSubmit}>
              <label htmlFor="ticker-search-input" className="sr-only">
                Search stock ticker symbol
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  id="ticker-search-input"
                  type="text"
                  value={query}
                  onFocus={() => setDropdownOpen(true)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setDropdownOpen(true);
                  }}
                  placeholder="Ticker (HBL, MEBL, AAPL, MSFT)..."
                  className="w-full rounded-lg border border-white/[0.1] bg-[#0B1222] py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                />
              </div>
            </form>

            {dropdownOpen && (
              <div
                role="listbox"
                aria-label="Ticker suggestions"
                className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-lg border border-white/15 bg-[#0B1222] shadow-2xl"
              >
                {matches.map((item) => (
                  <button
                    key={item.symbol}
                    type="button"
                    onClick={() => {
                      onSelectSymbol(item.symbol);
                      setQuery('');
                      setDropdownOpen(false);
                    }}
                    className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs transition-colors hover:bg-blue-500/15"
                  >
                    <span className="font-mono font-semibold text-white">
                      {item.symbol}{' '}
                      <span className="text-[10px] font-normal text-slate-500">
                        {item.exchange}
                      </span>
                    </span>
                    <span className="truncate pl-3 text-slate-400">{item.name}</span>
                  </button>
                ))}
                {normalized && !matches.some((m) => m.symbol === normalized) && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSymbol(normalized);
                      setQuery('');
                      setDropdownOpen(false);
                    }}
                    className="flex w-full items-center justify-between border-t border-white/[0.06] px-3.5 py-2 text-left text-xs text-blue-300 hover:bg-blue-500/15"
                  >
                    <span>Load ticker &ldquo;{normalized}&rdquo;</span>
                    <span className="font-mono text-[11px]">Enter</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs whitespace-nowrap shrink-0">
            {activeSection === 'csvlab' ? (
              <span className="text-blue-300">Source: CSV Intelligence Lab</span>
            ) : isLoading ? (
              <span className="text-blue-300">Loading market data…</span>
            ) : market ? (
              <span
                className={
                  market.source === 'live' ? 'text-emerald-400' : 'text-amber-300'
                }
              >
                {market.providerLabel} · {market.currency}
              </span>
            ) : null}
          </div>
        </div>

        {/* Zone 3: Primary Simulation Action */}
        <button
          type="button"
          onClick={onRunSimulation}
          className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-blue-600/25 transition-all duration-150 hover:from-blue-500 hover:to-violet-500 active:scale-[0.98] whitespace-nowrap shrink-0"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          <span>Run Simulation</span>
        </button>
      </div>
    </header>
  );
}
