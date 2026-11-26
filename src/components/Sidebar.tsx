import { Activity, BarChart3, BookOpen, FileSpreadsheet, TrendingUp, UserCheck, X } from 'lucide-react';
import { motion } from 'motion/react';
import type { MarketDataset } from '../data/marketCatalog';

export type DashboardSection = 'studio' | 'distribution' | 'derivations' | 'csvlab' | 'developer';

export interface WatchlistEntry {
  symbol: string;
  name: string;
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
  subtitle: string;
  icon: typeof Activity;
}> = [
  {
    id: 'studio',
    label: 'Simulation Studio',
    subtitle: 'GBM trajectories & metrics',
    icon: Activity,
  },
  {
    id: 'distribution',
    label: 'Distribution & Risk',
    subtitle: 'Log-normal PDF, VaR & BS',
    icon: BarChart3,
  },
  {
    id: 'derivations',
    label: 'Model & Derivations',
    subtitle: "Itô's Lemma & MLE diagnostics",
    icon: BookOpen,
  },
  {
    id: 'csvlab',
    label: 'CSV Data Lab',
    subtitle: 'Upload, clean & simulate CSV',
    icon: FileSpreadsheet,
  },
  {
    id: 'developer',
    label: 'Developer',
    subtitle: 'Bilal Iqbal · Reviews & links',
    icon: UserCheck,
  },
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
      <div>
        {/* Brand Header */}
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 text-white shadow-sm shadow-blue-500/25">
              <TrendingUp className="h-4 w-4" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
              StockSim AI
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary workspace navigation" className="px-3 py-4 space-y-1">
          <div className="px-2.5 pb-1.5 text-[11px] font-medium text-slate-400">
            Workspace
          </div>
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
                className={`relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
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
                <span className="relative z-10 min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{item.label}</span>
                  <span className="block truncate text-[11px] text-slate-400">
                    {item.subtitle}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>

        {/* Market Watchlist */}
        <div className="border-t border-white/[0.06] px-3 py-4">
          <div className="flex items-center justify-between px-2.5 pb-2">
            <span className="text-[11px] font-medium text-slate-400">Equities &amp; Index</span>
            <span className="font-mono text-[11px] text-slate-500">1Y MLE</span>
          </div>
          <div className="space-y-1 max-h-[340px] overflow-y-auto pr-1">
            {watchlist.map((asset) => {
              const isSelected = asset.symbol === selectedSymbol;
              const liveMatch =
                isSelected && activeMarket?.symbol === asset.symbol
                  ? activeMarket
                  : null;
              const price = liveMatch ? liveMatch.currentPrice : asset.currentPrice;
              const chg = liveMatch ? liveMatch.changePercent : asset.changePercent;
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
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? 'border border-white/15 bg-white/[0.07] text-white'
                      : 'border border-transparent text-slate-300 hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-white">
                      {asset.symbol}
                    </div>
                    <div className="truncate text-[11px] text-slate-400 max-w-[116px]">
                      {asset.name}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-xs font-medium text-slate-100">
                      ${price.toFixed(2)}
                    </div>
                    <div
                      className={`text-[11px] ${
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

      {/* Academic Project Note */}
      <div className="border-t border-white/[0.06] px-5 py-3.5 text-xs text-slate-400">
        <div className="font-medium text-slate-300">Stochastic Calculus Suite</div>
        <div className="mt-0.5 text-[11px] text-slate-500">
          Itô Exact Discretization · 252 Trading Days/Yr
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden w-[256px] shrink-0 lg:block">{sidebarBody}</aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[272px] max-w-[85vw]">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
