import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import { InteractiveCard } from '../InteractiveCard';
import {
  analyzePortfolio,
  type PortfolioHoldingInput,
} from '../../math/portfolioEngine';
import {
  STOCK_CATALOG,
  formatCurrencyPrice,
  type MarketDataset,
} from '../../data/marketCatalog';

interface PortfolioManagerViewProps {
  extraDatasets: Record<string, MarketDataset>;
  benchmarkDataset: MarketDataset | null;
  riskFreeRate: number;
  onEnsureDatasetLoaded: (symbol: string) => void;
}

const DEFAULT_HOLDINGS: PortfolioHoldingInput[] = [
  { symbol: 'AAPL', quantity: 10, purchasePrice: 195, currency: 'USD' },
  { symbol: 'MSFT', quantity: 5, purchasePrice: 380, currency: 'USD' },
  { symbol: 'NVDA', quantity: 15, purchasePrice: 112, currency: 'USD' },
];

export function PortfolioManagerView({
  extraDatasets,
  benchmarkDataset,
  riskFreeRate,
  onEnsureDatasetLoaded,
}: PortfolioManagerViewProps) {
  const [holdings, setHoldings] = useState<PortfolioHoldingInput[]>(DEFAULT_HOLDINGS);
  const [newSymbol, setNewSymbol] = useState('HBL');
  const [newQty, setNewQty] = useState('100');
  const [newBuyPrice, setNewBuyPrice] = useState('240');

  useEffect(() => {
    for (const h of holdings) {
      onEnsureDatasetLoaded(h.symbol);
    }
  }, [holdings, onEnsureDatasetLoaded]);

  const seriesBySymbol = useMemo(() => {
    const out: Record<string, MarketDataset['prices']> = {};
    for (const h of holdings) {
      const ds = extraDatasets[h.symbol];
      if (ds && ds.prices.length > 0) {
        out[h.symbol] = ds.prices;
      }
    }
    return out;
  }, [holdings, extraDatasets]);

  const syncedHoldings = useMemo(
    () =>
      holdings.map((h) => ({
        ...h,
        currency: extraDatasets[h.symbol]?.currency ?? h.currency,
      })),
    [holdings, extraDatasets]
  );

  const report = useMemo(
    () =>
      analyzePortfolio(syncedHoldings, seriesBySymbol, {
        riskFreeRate,
        benchmarkPrices: benchmarkDataset?.prices ?? null,
      }),
    [syncedHoldings, seriesBySymbol, riskFreeRate, benchmarkDataset]
  );

  const handleAddHolding = (e: FormEvent) => {
    e.preventDefault();
    const sym = newSymbol.toUpperCase().trim();
    const qty = Number(newQty);
    const px = Number(newBuyPrice);
    if (!sym || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(px) || px <= 0) return;

    onEnsureDatasetLoaded(sym);
    const catalogMatch = STOCK_CATALOG.find((c) => c.symbol === sym);
    const ccy = extraDatasets[sym]?.currency ?? catalogMatch?.currency ?? 'USD';

    setHoldings((prev) => {
      const existing = prev.find((p) => p.symbol === sym);
      if (existing) {
        return prev.map((p) =>
          p.symbol === sym ? { ...p, quantity: qty, purchasePrice: px, currency: ccy } : p
        );
      }
      return [...prev, { symbol: sym, quantity: qty, purchasePrice: px, currency: ccy }];
    });
  };

  const primaryCcy = syncedHoldings[0]?.currency ?? 'USD';

  return (
    <div className="space-y-6">
      {/* Add Holding Form */}
      <InteractiveCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Portfolio Risk, Correlation &amp; Markowitz Optimization
            </h2>
            <p className="text-xs text-slate-400">
              Manage positions, inspect covariance &amp; tail risk, and compute the long-only Efficient Frontier
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                setHoldings([
                  { symbol: 'HBL', quantity: 100, purchasePrice: 250, currency: 'PKR' },
                  { symbol: 'MEBL', quantity: 60, purchasePrice: 480, currency: 'PKR' },
                  { symbol: 'OGDC', quantity: 120, purchasePrice: 260, currency: 'PKR' },
                ])
              }
              className="rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20"
            >
              Load PSX Preset (PKR)
            </button>
            <button
              type="button"
              onClick={() => setHoldings(DEFAULT_HOLDINGS)}
              className="rounded-lg border border-blue-500/35 bg-blue-500/12 px-3 py-1.5 text-xs font-medium text-blue-200 hover:bg-blue-500/20"
            >
              Load US Tech Preset (USD)
            </button>
          </div>
        </div>

        <form onSubmit={handleAddHolding} className="grid grid-cols-1 gap-3 sm:grid-cols-4 items-end">
          <div>
            <label htmlFor="port-sym" className="mb-1 block text-xs text-slate-400">
              Symbol (PSX or US)
            </label>
            <input
              id="port-sym"
              type="text"
              value={newSymbol}
              onChange={(e) => setNewSymbol(e.target.value.toUpperCase())}
              className="w-full rounded-lg border border-white/[0.1] bg-[#060A13] px-3 py-2 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label htmlFor="port-qty" className="mb-1 block text-xs text-slate-400">
              Shares / Quantity
            </label>
            <input
              id="port-qty"
              type="number"
              min={0.01}
              step="any"
              value={newQty}
              onChange={(e) => setNewQty(e.target.value)}
              className="w-full rounded-lg border border-white/[0.1] bg-[#060A13] px-3 py-2 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label htmlFor="port-px" className="mb-1 block text-xs text-slate-400">
              Purchase Price
            </label>
            <input
              id="port-px"
              type="number"
              min={0.01}
              step="any"
              value={newBuyPrice}
              onChange={(e) => setNewBuyPrice(e.target.value)}
              className="w-full rounded-lg border border-white/[0.1] bg-[#060A13] px-3 py-2 font-mono text-xs text-white"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add / Update Position</span>
          </button>
        </form>
      </InteractiveCard>

      {report.mixedCurrencyWarning && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <p>
            Mixed-currency holdings detected (e.g., PKR and USD). Aggregate notional sum combines nominal local values without FX conversion; use single-currency presets for exact notional totals, while return/correlation analytics remain currency-invariant.
          </p>
        </div>
      )}

      {/* Portfolio KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6 font-mono tabular-nums">
        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Market Value</div>
          <div className="mt-1 text-lg font-semibold text-white">
            {report.mixedCurrencyWarning
              ? report.totalMarketValue.toLocaleString(undefined, { maximumFractionDigits: 0 })
              : formatCurrencyPrice(report.totalMarketValue, primaryCcy)}
          </div>
          <div className="text-[11px] text-slate-400">
            {report.holdings.length} positions
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Unrealized P&amp;L</div>
          <div
            className={`mt-1 text-lg font-semibold ${
              report.totalUnrealizedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {report.totalUnrealizedPnl >= 0 ? '+' : ''}
            {report.totalUnrealizedPnlPct.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-400">
            {report.totalUnrealizedPnl.toFixed(2)} notional
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Ann. Return / Vol</div>
          <div className="mt-1 text-base font-semibold text-blue-300">
            {report.annualizedReturnPct.toFixed(1)}% / {report.annualizedVolatilityPct.toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-400">
            Overlap: {report.overlapObservations} bars
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Portfolio Sharpe</div>
          <div className="mt-1 text-lg font-semibold text-violet-300">
            {report.sharpeRatio.toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-400">
            Beta: {report.portfolioBeta !== null ? report.portfolioBeta.toFixed(2) : 'N/A'}
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Daily Hist VaR (95%)</div>
          <div className="mt-1 text-lg font-semibold text-red-400">
            -{report.historicalVar95Pct.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-400">
            Param VaR: -{report.parametricVar95Pct.toFixed(2)}%
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-4">
          <div className="font-sans text-xs text-slate-400">Daily Hist CVaR (95%)</div>
          <div className="mt-1 text-lg font-semibold text-amber-300">
            -{report.historicalCvar95Pct.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-400">Expected Shortfall</div>
        </InteractiveCard>
      </div>

      {/* Holdings Table + Correlation Matrix */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <InteractiveCard className="p-5 lg:col-span-7">
          <h3 className="mb-3 font-display text-base font-semibold text-white">
            Holdings &amp; Allocation Weights
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400">
                  <th className="py-2 font-medium">Asset</th>
                  <th className="py-2 text-right font-medium">Qty</th>
                  <th className="py-2 text-right font-medium">Spot</th>
                  <th className="py-2 text-right font-medium">Weight</th>
                  <th className="py-2 text-right font-medium">P&amp;L %</th>
                  <th className="py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                {report.holdings.map((h) => (
                  <tr key={h.symbol} className="h-10">
                    <td className="font-semibold text-white">
                      {h.symbol} <span className="text-[10px] text-slate-400">{h.currency}</span>
                    </td>
                    <td className="text-right text-slate-200">{h.quantity}</td>
                    <td className="text-right text-slate-200">
                      {formatCurrencyPrice(h.currentPrice, h.currency)}
                    </td>
                    <td className="text-right text-blue-300">{(h.weight * 100).toFixed(1)}%</td>
                    <td
                      className={`text-right ${
                        h.unrealizedPnlPct >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {h.unrealizedPnlPct >= 0 ? '+' : ''}
                      {h.unrealizedPnlPct.toFixed(2)}%
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setHoldings((prev) => prev.filter((item) => item.symbol !== h.symbol))
                        }
                        aria-label={`Remove ${h.symbol}`}
                        className="rounded p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </InteractiveCard>

        <InteractiveCard className="p-5 lg:col-span-5">
          <h3 className="mb-3 font-display text-base font-semibold text-white">
            Portfolio Correlation Matrix
          </h3>
          {report.correlationSymbols.length < 2 ? (
            <p className="text-xs text-slate-400">Add at least 2 holdings with history to compute correlation.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-white/[0.08] text-slate-400">
                    <th className="py-1.5 font-sans">Asset</th>
                    {report.correlationSymbols.map((s) => (
                      <th key={s} className="py-1.5 text-right">{s}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {report.correlationSymbols.map((sym, r) => (
                    <tr key={sym} className="h-8">
                      <td className="font-semibold text-white">{sym}</td>
                      {report.correlationMatrix[r].map((val, c) => (
                        <td
                          key={c}
                          className={`text-right ${
                            r === c ? 'text-slate-400' : val > 0.6 ? 'text-emerald-300' : 'text-slate-200'
                          }`}
                        >
                          {val.toFixed(2)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </InteractiveCard>
      </div>

      {/* Markowitz Efficient Frontier & Scenarios */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <InteractiveCard className="p-5 lg:col-span-6">
          <h3 className="mb-1 font-display text-base font-semibold text-white">
            Markowitz Efficient Frontier (Mean-Variance Optimization)
          </h3>
          <p className="mb-3 text-xs text-slate-400">
            Long-only simplex portfolios · Teal = Min Variance · Violet = Max Sharpe · Blue = Current
          </p>

          {report.efficientFrontier.length < 2 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Need 2+ assets with overlapping history to plot Efficient Frontier.
            </div>
          ) : (
            <svg viewBox="0 0 540 230" className="h-auto w-full">
              {(() => {
                const pts = report.efficientFrontier;
                const vols = [...pts.map((p) => p.volatilityPct), report.annualizedVolatilityPct];
                const rets = [...pts.map((p) => p.expectedReturnPct), report.annualizedReturnPct];
                const minV = Math.max(0, Math.min(...vols) * 0.85);
                const maxV = Math.max(...vols) * 1.12;
                const minR = Math.min(...rets) - 2;
                const maxR = Math.max(...rets) + 2;
                const padL = 50;
                const padR = 16;
                const padT = 14;
                const plotH = 180;
                const xOf = (v: number) => padL + ((v - minV) / Math.max(0.1, maxV - minV)) * (540 - padL - padR);
                const yOf = (r: number) => padT + plotH * (1 - (r - minR) / Math.max(0.1, maxR - minR));
                const frontierPath = pts
                  .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.volatilityPct).toFixed(1)} ${yOf(p.expectedReturnPct).toFixed(1)}`)
                  .join(' ');

                return (
                  <>
                    <path d={frontierPath} fill="none" stroke="#60A5FA" strokeWidth={2} />
                    {pts.map((p, i) => (
                      <circle key={i} cx={xOf(p.volatilityPct)} cy={yOf(p.expectedReturnPct)} r={3} fill="#93C5FD" />
                    ))}
                    {report.minVariancePortfolio && (
                      <circle
                        cx={xOf(report.minVariancePortfolio.volatilityPct)}
                        cy={yOf(report.minVariancePortfolio.expectedReturnPct)}
                        r={5.5}
                        fill="#10B981"
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                    )}
                    {report.maxSharpePortfolio && (
                      <circle
                        cx={xOf(report.maxSharpePortfolio.volatilityPct)}
                        cy={yOf(report.maxSharpePortfolio.expectedReturnPct)}
                        r={5.5}
                        fill="#A78BFA"
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                    )}
                    <circle
                      cx={xOf(report.annualizedVolatilityPct)}
                      cy={yOf(report.annualizedReturnPct)}
                      r={5.5}
                      fill="#3B82F6"
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                    />
                    <text x={padL - 6} y={padT + 8} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
                      {maxR.toFixed(0)}%
                    </text>
                    <text x={padL - 6} y={padT + plotH} textAnchor="end" className="fill-slate-400 font-mono text-[10px]">
                      {minR.toFixed(0)}%
                    </text>
                    <text x={280} y={218} textAnchor="middle" className="fill-slate-400 font-mono text-[10px]">
                      Annualized Portfolio Volatility σ (%)
                    </text>
                  </>
                );
              })()}
            </svg>
          )}
        </InteractiveCard>

        <InteractiveCard className="p-5 lg:col-span-6">
          <h3 className="mb-3 font-display text-base font-semibold text-white">
            Portfolio Allocation Scenario Comparisons
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400">
                  <th className="py-2 font-medium">Allocation</th>
                  <th className="py-2 text-right font-medium">Exp Ret</th>
                  <th className="py-2 text-right font-medium">Ann Vol</th>
                  <th className="py-2 text-right font-medium">Sharpe</th>
                  <th className="py-2 text-right font-medium">Weights</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                {report.scenarios.map((sc) => (
                  <tr key={sc.name} className="h-11">
                    <td className="font-sans font-medium text-white">{sc.name}</td>
                    <td className="text-right text-emerald-400">{sc.expectedReturnPct.toFixed(1)}%</td>
                    <td className="text-right text-slate-200">{sc.volatilityPct.toFixed(1)}%</td>
                    <td className="text-right text-violet-300">{sc.sharpeRatio.toFixed(2)}</td>
                    <td className="text-right text-[11px] text-slate-400">
                      {Object.entries(sc.weights)
                        .map(([k, v]) => `${k}:${v.toFixed(0)}%`)
                        .join(' · ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </InteractiveCard>
      </div>
    </div>
  );
}
