import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDownRight, ArrowUpRight, RefreshCw } from 'lucide-react';
import {
  buildCalibratedDataset,
  STOCK_CATALOG,
  type MarketDataset,
} from './data/marketCatalog';
import {
  estimateHistoricalParameters,
  runMonteCarloGBM,
} from './math/gbmEngine';
import { CursorSpotlight } from './components/CursorSpotlight';
import { InteractiveCard } from './components/InteractiveCard';
import { AnimatedNumber } from './components/AnimatedNumber';
import { MathFormula } from './components/MathFormula';
import { Sidebar, type DashboardSection, type WatchlistEntry } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { GbmFanChart } from './components/GbmFanChart';
import {
  SimulationControls,
  type SimulationParamsState,
} from './components/SimulationControls';
import { DistributionRiskView } from './components/DistributionRiskView';
import { MathDerivationsView } from './components/MathDerivationsView';
import { MarketContextCard } from './components/MarketContextCard';
import { CsvLabView } from './components/CsvLabView';
import { DeveloperView } from './components/DeveloperView';
import { DashboardSkeleton } from './components/LoadingSkeleton';

export default function App() {
  const initialMarket = useMemo(() => buildCalibratedDataset('AAPL'), []);
  const initialDiag = useMemo(
    () => estimateHistoricalParameters(initialMarket.prices.map((p) => p.close)),
    [initialMarket]
  );

  const [activeSection, setActiveSection] = useState<DashboardSection>('studio');
  const [selectedSymbol, setSelectedSymbol] = useState<string>('AAPL');
  const [market, setMarket] = useState<MarketDataset>(initialMarket);
  const [isLoadingMarket, setIsLoadingMarket] = useState<boolean>(false);
  const [fetchNotice, setFetchNotice] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [params, setParams] = useState<SimulationParamsState>({
    mode: 'historical',
    mu: initialDiag.annualizedDrift,
    sigma: initialDiag.annualizedVolatility,
    horizonDays: 252,
    numPaths: 1000,
    riskFreeRate: 0.042,
    antithetic: true,
    seed: 2026,
  });

  const [targetPrice, setTargetPrice] = useState<number>(() =>
    Math.round(initialMarket.currentPrice * 1.1)
  );
  const [runNonce, setRunNonce] = useState<number>(0);

  const watchlist: WatchlistEntry[] = useMemo(
    () =>
      STOCK_CATALOG.map((item) => {
        const ds = buildCalibratedDataset(item.symbol);
        return {
          symbol: ds.symbol,
          name: ds.name,
          currentPrice: ds.currentPrice,
          changePercent: ds.changePercent,
        };
      }),
    []
  );

  const loadSymbol = useCallback(async (symbolInput: string, showSkeleton = true) => {
    const sym = symbolInput.toUpperCase().trim();
    if (!sym) return;

    setSelectedSymbol(sym);
    if (showSkeleton) {
      setIsLoadingMarket(true);
    }
    setFetchNotice(null);

    try {
      const res = await fetch(`/api/market/${encodeURIComponent(sym)}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as MarketDataset;
      const diag = estimateHistoricalParameters(data.prices.map((p) => p.close));

      setMarket(data);
      setTargetPrice(Math.round(data.currentPrice * 1.1));
      setParams((prev) => ({
        ...prev,
        mode: 'historical',
        mu: diag.annualizedDrift,
        sigma: diag.annualizedVolatility,
      }));
    } catch {
      const fallback = buildCalibratedDataset(sym);
      const diag = estimateHistoricalParameters(fallback.prices.map((p) => p.close));
      setMarket(fallback);
      setTargetPrice(Math.round(fallback.currentPrice * 1.1));
      setParams((prev) => ({
        ...prev,
        mode: 'historical',
        mu: diag.annualizedDrift,
        sigma: diag.annualizedVolatility,
      }));
      setFetchNotice('Using calibrated historical dataset.');
    } finally {
      setIsLoadingMarket(false);
    }
  }, []);

  // Fetch initial live market quote for AAPL on mount without blocking first paint
  useEffect(() => {
    void loadSymbol('AAPL', false);
  }, [loadSymbol]);

  const diagnostics = useMemo(
    () =>
      estimateHistoricalParameters(
        market.prices.map((p) => p.close),
        252,
        params.riskFreeRate
      ),
    [market.prices, params.riskFreeRate]
  );

  const simulation = useMemo(() => {
    return runMonteCarloGBM({
      s0: market.currentPrice,
      mu: params.mu,
      sigma: params.sigma,
      horizonDays: params.horizonDays,
      numPaths: params.numPaths,
      riskFreeRate: params.riskFreeRate,
      targetPrice,
      antithetic: params.antithetic,
      seed: params.seed + runNonce,
      maxSamplePathsToStore: 160,
    });
  }, [market.currentPrice, params, targetPrice, runNonce]);

  const handleRunSimulation = () => {
    setRunNonce((n) => n + 1);
    if (activeSection === 'developer' || activeSection === 'csvlab') {
      setActiveSection('studio');
    }
  };

  const handleResetToHistorical = () => {
    setParams((prev) => ({
      ...prev,
      mode: 'historical',
      mu: diagnostics.annualizedDrift,
      sigma: diagnostics.annualizedVolatility,
    }));
  };

  const isPositiveChange = market.changePercent >= 0;
  const expectedReturnPct =
    ((simulation.theoretical.expectedPrice - market.currentPrice) /
      market.currentPrice) *
    100;

  return (
    <div className="relative min-h-screen bg-[#060A13] bg-quant-grid text-slate-100 flex">
      <CursorSpotlight />

      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        selectedSymbol={selectedSymbol}
        watchlist={watchlist}
        onSelectSymbol={loadSymbol}
        activeMarket={market}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <TopHeader
          activeSection={activeSection}
          market={market}
          isLoading={isLoadingMarket}
          onSelectSymbol={loadSymbol}
          onRunSimulation={handleRunSimulation}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 space-y-6">
          {/* Welcome & Selected Stock Header (hidden on CSV Lab & Developer pages) */}
          {activeSection !== 'developer' && activeSection !== 'csvlab' && (
            <section className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.06] pb-5">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>Stochastic Scenario Engine</span>
                <span aria-hidden="true">·</span>
                <span>{market.exchange}</span>
                <span aria-hidden="true">·</span>
                <span>{market.sector}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-blue-300">
                  Source: {market.source === 'live' ? 'Yahoo Finance' : 'Calibrated Historical'}
                </span>
                {fetchNotice && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-300">{fetchNotice}</span>
                  </>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
                <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {market.name}{' '}
                  <span className="font-mono text-lg font-medium text-blue-400">
                    ({market.symbol})
                  </span>
                </h1>
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  <span className="text-xl font-semibold text-white">
                    $<AnimatedNumber value={market.currentPrice} />
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 text-xs font-medium ${
                      isPositiveChange ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {isPositiveChange ? (
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowDownRight className="h-3.5 w-3.5" />
                    )}
                    {isPositiveChange ? 'Up ' : 'Down '}
                    {Math.abs(market.changePercent).toFixed(2)}%
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="hidden md:block text-right text-xs text-slate-400">
                <MathFormula tex="dS_t = \mu S_t\,dt + \sigma S_t\,dW_t" />
                <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                  {params.antithetic ? 'Antithetic Variates Active' : 'Standard MC Sampling'} ·{' '}
                  {simulation.executionTimeMs.toFixed(1)} ms
                </div>
              </div>
              <button
                type="button"
                onClick={() => loadSymbol(selectedSymbol)}
                disabled={isLoadingMarket}
                aria-label="Refresh stock data"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-blue-400/40 hover:bg-blue-500/10 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoadingMarket ? 'animate-spin' : ''}`}
                />
                <span>Refresh Quote</span>
              </button>
            </div>
            </section>
          )}

          {isLoadingMarket && activeSection !== 'developer' && activeSection !== 'csvlab' ? (
            <DashboardSkeleton />
          ) : (
            <AnimatePresence mode="wait">
              {activeSection === 'studio' && (
                <motion.div
                  key="studio"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-6"
                >
                  {/* Primary Quantitative KPI Strip */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                    <InteractiveCard hoverLift className="p-4">
                      <div className="text-xs text-slate-400">Expected Price E[S_T]</div>
                      <div className="mt-1.5 font-mono text-xl font-semibold text-white">
                        $<AnimatedNumber value={simulation.theoretical.expectedPrice} />
                      </div>
                      <div
                        className={`mt-1 font-mono text-xs ${
                          expectedReturnPct >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {expectedReturnPct >= 0 ? '+' : ''}
                        {expectedReturnPct.toFixed(2)}% expected
                      </div>
                    </InteractiveCard>

                    <InteractiveCard hoverLift className="p-4">
                      <div className="text-xs text-slate-400">Median Forecast (P50)</div>
                      <div className="mt-1.5 font-mono text-xl font-semibold text-white">
                        $<AnimatedNumber value={simulation.empirical.median} />
                      </div>
                      <div className="mt-1 font-mono text-xs text-slate-400">
                        MC Mean: ${simulation.empirical.mean.toFixed(2)}
                      </div>
                    </InteractiveCard>

                    <InteractiveCard hoverLift className="p-4">
                      <div className="text-xs text-slate-400">Annualized Volatility (σ)</div>
                      <div className="mt-1.5 font-mono text-xl font-semibold text-violet-300">
                        <AnimatedNumber value={params.sigma * 100} suffix="%" />
                      </div>
                      <div className="mt-1 font-mono text-xs text-slate-400">
                        Hist. MLE: {(diagnostics.annualizedVolatility * 100).toFixed(2)}%
                      </div>
                    </InteractiveCard>

                    <InteractiveCard hoverLift className="p-4">
                      <div className="text-xs text-slate-400">Estimated Drift (μ)</div>
                      <div className="mt-1.5 font-mono text-xl font-semibold text-blue-300">
                        <AnimatedNumber value={params.mu * 100} suffix="%" />
                      </div>
                      <div className="mt-1 font-mono text-xs text-slate-400">
                        Hist. MLE: {(diagnostics.annualizedDrift * 100).toFixed(2)}%
                      </div>
                    </InteractiveCard>

                    <InteractiveCard hoverLift className="p-4">
                      <div className="text-xs text-slate-400">Probability of Profit</div>
                      <div className="mt-1.5 font-mono text-xl font-semibold text-emerald-400">
                        <AnimatedNumber
                          value={simulation.empirical.probabilityOfProfit * 100}
                          suffix="%"
                        />
                      </div>
                      <div className="mt-1 font-mono text-xs text-slate-400">
                        Analytical: {(simulation.theoretical.probabilityOfProfit * 100).toFixed(1)}%
                      </div>
                    </InteractiveCard>

                    <InteractiveCard hoverLift className="p-4">
                      <div className="text-xs text-slate-400">95% Value at Risk</div>
                      <div className="mt-1.5 font-mono text-xl font-semibold text-red-400">
                        -$<AnimatedNumber value={simulation.empirical.var95} />
                      </div>
                      <div className="mt-1 font-mono text-xs text-slate-400">
                        CVaR 95%: -${simulation.empirical.cvar95.toFixed(2)}
                      </div>
                    </InteractiveCard>
                  </div>

                  {/* Main Two-Column Simulation Workspace */}
                  <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
                    <InteractiveCard className="xl:col-span-8">
                      <GbmFanChart
                        ticker={market.symbol}
                        currency={market.currency}
                        historicalPrices={market.prices}
                        simulation={simulation}
                      />
                    </InteractiveCard>

                    <InteractiveCard className="xl:col-span-4">
                      <SimulationControls
                        params={params}
                        historicalMu={diagnostics.annualizedDrift}
                        historicalSigma={diagnostics.annualizedVolatility}
                        onChange={setParams}
                        onResetToHistorical={handleResetToHistorical}
                      />
                    </InteractiveCard>
                  </div>

                  {/* Terminal Confidence Strip */}
                  <InteractiveCard className="p-5">
                    <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
                      <div>
                        <div className="text-xs text-slate-400">
                          90% Confidence Band (P5 – P95)
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
                          ${simulation.empirical.p5.toFixed(2)} – ${simulation.empirical.p95.toFixed(2)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-400">
                          Interquartile Range (P25 – P75)
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
                          ${simulation.empirical.p25.toFixed(2)} – ${simulation.empirical.p75.toFixed(2)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-400">
                          Estimator Standard Error
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold text-blue-300 tabular-nums">
                          ±${simulation.empirical.standardError.toFixed(2)} (
                          {simulation.empirical.meanRelativeErrorPct >= 0 ? '+' : ''}
                          {simulation.empirical.meanRelativeErrorPct.toFixed(2)}% vs theory)
                        </div>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => setActiveSection('distribution')}
                          className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-blue-400/40 hover:bg-blue-500/10 whitespace-nowrap"
                        >
                          Inspect PDF &amp; VaR Analysis
                        </button>
                      </div>
                    </div>
                  </InteractiveCard>

                  {/* Live Google Search Grounding Market Context */}
                  <MarketContextCard symbol={market.symbol} companyName={market.name} />
                </motion.div>
              )}

              {activeSection === 'distribution' && (
                <motion.div
                  key="distribution"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  <DistributionRiskView
                    ticker={market.symbol}
                    targetPrice={targetPrice}
                    onChangeTargetPrice={setTargetPrice}
                    simulation={simulation}
                  />
                </motion.div>
              )}

              {activeSection === 'derivations' && (
                <motion.div
                  key="derivations"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  <MathDerivationsView
                    ticker={market.symbol}
                    diagnostics={diagnostics}
                    simulation={simulation}
                  />
                </motion.div>
              )}

              {activeSection === 'csvlab' && (
                <motion.div
                  key="csvlab"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  <CsvLabView />
                </motion.div>
              )}

              {activeSection === 'developer' && (
                <motion.div
                  key="developer"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  <DeveloperView />
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </main>
      </div>
    </div>
  );
}
