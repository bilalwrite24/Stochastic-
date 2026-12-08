import { Suspense, lazy } from 'react';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Bot,
  Briefcase,
  Compass,
  FileSpreadsheet,
  GitCompare,
  LineChart,
  Server,
  Sliders,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { InteractiveCard } from '../InteractiveCard';
import {
  STOCK_CATALOG,
  formatCurrencyPrice,
  type MarketDataset,
} from '../../data/marketCatalog';
import type { DashboardSection } from '../Sidebar';

const FinancialGlobe3D = lazy(() =>
  import('../three/FinancialGlobe3D').then((m) => ({ default: m.FinancialGlobe3D }))
);

interface OverviewViewProps {
  activeMarket: MarketDataset;
  prefer2D: boolean;
  onNavigate: (section: DashboardSection) => void;
  onSelectSymbol: (symbol: string) => void;
}

const FEATURED_PSX = ['HBL', 'MEBL', 'OGDC', 'LUCK', 'SYS'];
const FEATURED_INTL = ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'SPY'];

const WORKBENCH_CARDS: Array<{
  id: DashboardSection;
  title: string;
  desc: string;
  icon: typeof Activity;
  accent: string;
}> = [
  {
    id: 'explorer',
    title: 'Market Explorer',
    desc: 'Live PSX (PKR) & international OHLCV series, intervals, and fundamentals.',
    icon: Compass,
    accent: 'text-blue-400',
  },
  {
    id: 'historical',
    title: 'Historical Analysis',
    desc: 'CAGR, Sharpe, Sortino, Beta, rolling volatility, drawdowns & correlation matrix.',
    icon: BarChart3,
    accent: 'text-emerald-400',
  },
  {
    id: 'forecasting',
    title: 'Forecasting Studio',
    desc: '5 probabilistic models across 7–252d horizons with P5–P95 uncertainty bands.',
    icon: Sparkles,
    accent: 'text-violet-400',
  },
  {
    id: 'montecarlo',
    title: 'Monte Carlo Lab',
    desc: 'Interactive 2D & 3D GBM simulation, Black-Scholes parity, VaR/CVaR & raw CSV.',
    icon: Activity,
    accent: 'text-sky-400',
  },
  {
    id: 'backtesting',
    title: 'Backtesting Lab',
    desc: 'Zero-leakage walk-forward validation with MAE, RMSE, MAPE & interval coverage.',
    icon: GitCompare,
    accent: 'text-amber-400',
  },
  {
    id: 'technical',
    title: 'Technical Analysis',
    desc: 'RSI(14), MACD, Bollinger Bands, ATR, Stochastic, and OBV research indicators.',
    icon: LineChart,
    accent: 'text-cyan-400',
  },
  {
    id: 'portfolio',
    title: 'Portfolio Manager',
    desc: 'Holdings P&L, correlation matrix, portfolio VaR, and Markowitz Efficient Frontier.',
    icon: Briefcase,
    accent: 'text-indigo-400',
  },
  {
    id: 'csvlab',
    title: 'CSV Data Lab',
    desc: 'Upload any dataset, clean non-destructively, analyze stats, forecast & simulate.',
    icon: FileSpreadsheet,
    accent: 'text-teal-400',
  },
  {
    id: 'mathlab',
    title: 'Mathematics Lab',
    desc: '12 interactive KaTeX lessons from Wiener processes to Markowitz & CVaR.',
    icon: BookOpen,
    accent: 'text-violet-300',
  },
  {
    id: 'assistant',
    title: 'AI Research Assistant',
    desc: 'Data-grounded equity & risk explanations powered by Gemini or rule-based analysis.',
    icon: Bot,
    accent: 'text-blue-300',
  },
  {
    id: 'apistatus',
    title: 'API Status Center',
    desc: 'Verify live PSX Data API, Twelve Data, Alpha Vantage & Gemini health + latency.',
    icon: Server,
    accent: 'text-emerald-300',
  },
  {
    id: 'settings',
    title: 'Settings & Developer',
    desc: 'Configure risk-free rate, trading days, 2D/3D mode, and Bilal Iqbal profile.',
    icon: Sliders,
    accent: 'text-slate-300',
  },
];

export function OverviewView({
  activeMarket,
  prefer2D,
  onNavigate,
  onSelectSymbol,
}: OverviewViewProps) {
  return (
    <div className="space-y-6">
      {/* Hero with 3D Financial Globe */}
      <InteractiveCard className="p-5 sm:p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-center">
          <div className="space-y-4 lg:col-span-6">
            <div className="text-xs font-mono text-blue-300">
              Quantitative Finance · Stochastic Calculus · Multi-Market Research
            </div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Simulate the Future. Understand the Risk.
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              An advanced quantitative finance platform for historical analysis, probabilistic forecasting, and Monte Carlo simulations.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('montecarlo')}
                className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-blue-600/25 hover:from-blue-500 hover:to-violet-500"
              >
                <Activity className="h-3.5 w-3.5" />
                <span>Open Monte Carlo Lab</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('explorer')}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-slate-200 hover:border-blue-400/40 hover:bg-blue-500/10"
              >
                <Compass className="h-3.5 w-3.5 text-blue-400" />
                <span>Explore PSX &amp; Global Markets</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-white/[0.06] pt-4 text-xs font-mono tabular-nums">
              <div>
                <div className="font-sans text-slate-400">Active Symbol</div>
                <div className="mt-0.5 text-sm font-semibold text-white">
                  {activeMarket.symbol} ({activeMarket.exchange})
                </div>
              </div>
              <div>
                <div className="font-sans text-slate-400">Latest Spot</div>
                <div className="mt-0.5 text-sm font-semibold text-blue-300">
                  {formatCurrencyPrice(activeMarket.currentPrice, activeMarket.currency)}
                </div>
              </div>
              <div>
                <div className="font-sans text-slate-400">Data Source</div>
                <div className="mt-0.5 text-xs font-semibold leading-snug text-emerald-400">
                  {activeMarket.providerLabel}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <Suspense
              fallback={
                <div className="flex h-[320px] items-center justify-center rounded-xl border border-white/[0.08] bg-[#070C1A] text-xs text-slate-400">
                  Initializing interactive globe…
                </div>
              }
            >
              <FinancialGlobe3D
                activeSymbol={activeMarket.symbol}
                activeExchange={activeMarket.exchange}
                prefer2D={prefer2D}
                onSelectHubSymbol={(sym) => {
                  onSelectSymbol(sym);
                  onNavigate('explorer');
                }}
              />
            </Suspense>
          </div>
        </div>
      </InteractiveCard>

      {/* Quick Market Launch Strip (PSX + US/Global) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <InteractiveCard className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-semibold text-white">
                Pakistan Stock Exchange (PSX · PKR)
              </h2>
              <p className="text-[11px] text-slate-400">
                Keyless live historical OHLCV &amp; quote data via PSX Data API
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onSelectSymbol('HBL');
                onNavigate('explorer');
              }}
              className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:underline"
            >
              <span>Inspect PSX</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {FEATURED_PSX.map((sym) => {
              const info = STOCK_CATALOG.find((c) => c.symbol === sym);
              return (
                <button
                  key={sym}
                  type="button"
                  onClick={() => onSelectSymbol(sym)}
                  className={`rounded-lg border px-3 py-1.5 text-left text-xs transition-colors ${
                    activeMarket.symbol === sym
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-white'
                      : 'border-white/[0.08] bg-white/[0.02] text-slate-300 hover:border-white/20'
                  }`}
                >
                  <div className="font-mono font-semibold">{sym}</div>
                  <div className="text-[10px] text-slate-400 truncate max-w-[110px]">
                    {info?.sector ?? 'PSX'}
                  </div>
                </button>
              );
            })}
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-semibold text-white">
                International Benchmarks &amp; Equities (USD)
              </h2>
              <p className="text-[11px] text-slate-400">
                Twelve Data primary · Alpha Vantage fallback · transparent keyless fallback
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('apistatus')}
              className="inline-flex items-center gap-1 text-xs text-blue-300 hover:underline"
            >
              <span>API Status</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {FEATURED_INTL.map((sym) => {
              const info = STOCK_CATALOG.find((c) => c.symbol === sym);
              return (
                <button
                  key={sym}
                  type="button"
                  onClick={() => onSelectSymbol(sym)}
                  className={`rounded-lg border px-3 py-1.5 text-left text-xs transition-colors ${
                    activeMarket.symbol === sym
                      ? 'border-blue-500/60 bg-blue-500/15 text-white'
                      : 'border-white/[0.08] bg-white/[0.02] text-slate-300 hover:border-white/20'
                  }`}
                >
                  <div className="font-mono font-semibold">{sym}</div>
                  <div className="text-[10px] text-slate-400 truncate max-w-[110px]">
                    {info?.sector ?? 'US Equity'}
                  </div>
                </button>
              );
            })}
          </div>
        </InteractiveCard>
      </div>

      {/* 12 Platform Modules Grid */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-white">
            Quantitative Platform Modules
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-blue-300"
          >
            <UserCheck className="h-3.5 w-3.5" />
            <span>Project Author: Bilal Iqbal</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {WORKBENCH_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <InteractiveCard key={card.id} hoverLift className="p-4">
                <button
                  type="button"
                  onClick={() => onNavigate(card.id)}
                  className="flex h-full w-full flex-col justify-between text-left"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <Icon className={`h-4 w-4 ${card.accent}`} />
                      <ArrowUpRight className="h-3.5 w-3.5 text-slate-500" />
                    </div>
                    <h3 className="mt-3 font-display text-sm font-semibold text-white">
                      {card.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">{card.desc}</p>
                  </div>
                </button>
              </InteractiveCard>
            );
          })}
        </div>
      </div>
    </div>
  );
}
