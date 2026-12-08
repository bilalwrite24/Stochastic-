import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Briefcase,
  Compass,
  FileSpreadsheet,
  GitCompare,
  LayoutGrid,
  LineChart,
  Server,
  Sliders,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { formatCurrencyPrice, type MarketDataset } from '../data/marketCatalog';

export type DashboardSection =
  | 'overview'
  | 'explorer'
  | 'historical'
  | 'forecasting'
  | 'montecarlo'
  | 'backtesting'
  | 'technical'
  | 'portfolio'
  | 'csvlab'
  | 'mathlab'
  | 'assistant'
  | 'apistatus'
  | 'settings';

export interface WatchlistEntry {
  symbol: string;
  name: string;
  currency: string;
  exchange: string;
  currentPrice: number;
  changePercent: number;
}

interface SidebarProps {
  activeSection: DashboardSection;
  onSelectSection: (section: DashboardSection) => void;
  selectedSymbol: string;
  watchlist: WatchlistEntry[];
  onSelectSymbol: (symbol: string) => void;
  activeMarket: MarketDataset | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: DashboardSection;
  label: string;
  icon: typeof Activity;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'explorer', label: 'Market Explorer', icon: Compass },
  { id: 'historical', label: 'Historical Analysis', icon: BarChart3 },
  { id: 'forecasting', label: 'Forecasting Studio', icon: Sparkles },
  { id: 'montecarlo', label: 'Monte Carlo Lab', icon: Activity },
  { id: 'backtesting', label: 'Backtesting Lab', icon: GitCompare },
  { id: 'technical', label: 'Technical Analysis', icon: LineChart },
  { id: 'portfolio', label: 'Portfolio Manager', icon: Briefcase },
  { id: 'csvlab', label: 'CSV Data Lab', icon: FileSpreadsheet },
  { id: 'mathlab', label: 'Mathematics Lab', icon: BookOpen },
  { id: 'assistant', label: 'AI Research Assistant', icon: Bot },
  { id: 'apistatus', label: 'API Status', icon: Server },
  { id: 'settings', label: 'Settings', icon: Sliders },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  selectedSymbol,
  watchlist,
  onSelectSymbol,
  activeMarket,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const sidebarBody = (
    <div className="flex h-full flex-col justify-between border-r border-white/[0.08] bg-[#070B16]">
      <div className="flex min-h-0 flex-1 flex-col">
        {/* Brand Header */}
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4 shrink-0">
          <button
            type="button"
            onClick={() => {
              onSelectSection('overview');
              onCloseMobile();
            }}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 text-white shadow-sm shadow-blue-500/25">
              <TrendingUp className="h-4 w-4" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
              StockSim AI
            </span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Links (13 Modules) */}
        <nav
          aria-label="Primary workspace navigation"
          className="px-3 py-3 space-y-0.5 overflow-y-auto"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition-colors ${
                  isActive
                    ? 'text-white'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="activeNavRail"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-lg border border-blue-500/30 bg-blue-500/12"
                  />
                )}
                <Icon
                  className={`relative z-10 h-4 w-4 shrink-0 ${
                    isActive ? 'text-blue-400' : 'text-slate-400'
                  }`}
                />
                <span className="relative z-10 truncate text-[13px] font-medium">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Compact Multi-Market Watchlist */}
        <div className="border-t border-white/[0.06] px-3 py-3 shrink-0">
          <div className="flex items-center justify-between px-2.5 pb-1.5">
            <span className="text-[11px] font-medium text-slate-400">PSX &amp; Global Watch</span>
            <span className="font-mono text-[10px] text-slate-500">PKR · USD</span>
          </div>
          <div className="space-y-1 max-h-[210px] overflow-y-auto pr-1">
            {watchlist.map((asset) => {
              const isSelected = asset.symbol === selectedSymbol;
              const liveMatch =
                isSelected && activeMarket?.symbol === asset.symbol
                  ? activeMarket
                  : null;
              const price = liveMatch ? liveMatch.currentPrice : asset.currentPrice;
              const chg = liveMatch ? liveMatch.changePercent : asset.changePercent;
              const ccy = liveMatch ? liveMatch.currency : asset.currency;
              const isPos = chg >= 0;

              return (
                <button
                  key={asset.symbol}
                  type="button"
                  onClick={() => {
                    onSelectSymbol(asset.symbol);
                    onCloseMobile();
                  }}
                  aria-pressed={isSelected}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                    isSelected
                      ? 'border border-white/15 bg-white/[0.07] text-white'
                      : 'border border-transparent text-slate-300 hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-white">
                      {asset.symbol}{' '}
                      <span className="text-[9px] font-normal text-slate-500">
                        {asset.exchange}
                      </span>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-[11px] font-medium text-slate-100">
                      {formatCurrencyPrice(price, ccy)}
                    </div>
                    <div
                      className={`text-[10px] ${
                        isPos ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {isPos ? '+' : ''}
                      {chg.toFixed(2)}%
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer Note */}
      <div className="border-t border-white/[0.06] px-4 py-3 text-[11px] text-slate-500 shrink-0">
        Quant Platform · Bilal Iqbal
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-[248px] shrink-0 lg:block sticky top-0 h-screen">
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[268px] max-w-[85vw]">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
