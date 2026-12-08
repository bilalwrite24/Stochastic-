import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDownRight, ArrowUpRight, RefreshCw } from 'lucide-react';
import {
  buildCalibratedDataset,
  formatCurrencyPrice,
  STOCK_CATALOG,
  type MarketDataset,
} from './data/marketCatalog';
import {
  estimateHistoricalParameters,
  runMonteCarloGBM,
} from './math/gbmEngine';
import {
  compareMultipleStocks,
  computeHistoricalAnalysis,
} from './math/historicalAnalysis';
import { computeTechnicalIndicators } from './math/technicalIndicators';
import {
  generateStockForecast,
  type ForecastModelId,
} from './math/forecastingEngine';
import { CursorSpotlight } from './components/CursorSpotlight';
import { MathFormula } from './components/MathFormula';
import {
  Sidebar,
  type DashboardSection,
  type WatchlistEntry,
} from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { type SimulationParamsState } from './components/SimulationControls';
import { OverviewView } from './components/views/OverviewView';
import { MarketExplorerView } from './components/views/MarketExplorerView';
import { HistoricalAnalysisView } from './components/views/HistoricalAnalysisView';
import { ForecastingStudioView } from './components/views/ForecastingStudioView';
import { MonteCarloLabView } from './components/views/MonteCarloLabView';
import { BacktestingLabView } from './components/views/BacktestingLabView';
import { TechnicalAnalysisView } from './components/views/TechnicalAnalysisView';
import { PortfolioManagerView } from './components/views/PortfolioManagerView';
import { ResearchAssistantView } from './components/views/ResearchAssistantView';
import { ApiStatusView } from './components/views/ApiStatusView';
import { SettingsView } from './components/views/SettingsView';
import { MathDerivationsView } from './components/MathDerivationsView';
import { CsvLabView } from './components/CsvLabView';
import { DashboardSkeleton } from './components/LoadingSkeleton';

const SYMBOL_HEADER_SECTIONS = new Set<DashboardSection>([
  'explorer',
  'historical',
  'forecasting',
  'montecarlo',
  'backtesting',
  'technical',
  'mathlab',
  'assistant',
]);

export default function App() {
  const initialMarket = useMemo(() => buildCalibratedDataset('AAPL'), []);
  const initialDiag = useMemo(
    () => estimateHistoricalParameters(initialMarket.prices.map((p) => p.close)),
    [initialMarket]
  );

  const [activeSection, setActiveSection] = useState<DashboardSection>('overview');
  const [selectedSymbol, setSelectedSymbol] = useState<string>('AAPL');
  const [marketRange, setMarketRange] = useState<string>('1y');
  const [marketInterval, setMarketInterval] = useState<'1day' | '1week' | '1month'>('1day');
  const [market, setMarket] = useState<MarketDataset>(initialMarket);
  const [isLoadingMarket, setIsLoadingMarket] = useState<boolean>(false);
  const [fetchNotice, setFetchNotice] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [extraDatasets, setExtraDatasets] = useState<Record<string, MarketDataset>>(() => {
    const map: Record<string, MarketDataset> = {};
    for (const item of STOCK_CATALOG) {
      map[item.symbol] = buildCalibratedDataset(item.symbol);
    }
    return map;
  });
  const inflightRef = useRef<Set<string>>(new Set());

  const [benchmarkSymbol, setBenchmarkSymbol] = useState<string>('SPY');
  const [tradingDaysPerYear, setTradingDaysPerYear] = useState<number>(252);
  const [prefer2D, setPrefer2D] = useState<boolean>(false);

  const [forecastModelId, setForecastModelId] = useState<ForecastModelId>('gbm_mc');
  const [forecastHorizonDays, setForecastHorizonDays] = useState<number>(30);

  const [params, setParams] = useState<SimulationParamsState>({
    mode: 'historical',
    s0Override: null,
    mu: initialDiag.annualizedDrift,
    sigma: initialDiag.annualizedVolatility,
    horizonDays: 252,
    stepsPerDay: 1,
    numPaths: 1000,
    riskFreeRate: 0.042,
    antithetic: true,
    seed: 2026,
  });

  const [targetPrice, setTargetPrice] = useState<number>(() =>
    Number((initialMarket.currentPrice * 1.1).toFixed(2))
  );
  const [runNonce, setRunNonce] = useState<number>(0);

  const ensureDatasetLoaded = useCallback(async (symbolInput: string) => {
    const sym = symbolInput.toUpperCase().trim();
    if (!sym || inflightRef.current.has(sym)) return;
    inflightRef.current.add(sym);
    try {
      const res = await fetch(`/api/market/${encodeURIComponent(sym)}?range=1y&interval=1day`);
      if (!res.ok) return;
      const data = (await res.json()) as MarketDataset;
      setExtraDatasets((prev) => ({ ...prev, [data.symbol]: data }));
    } catch {
      // Keep existing calibrated dataset on transient failure
    } finally {
      inflightRef.current.delete(sym);
    }
  }, []);

  const loadSymbol = useCallback(
    async (
      symbolInput: string,
      opts?: {
        showSkeleton?: boolean;
        range?: string;
        interval?: '1day' | '1week' | '1month';
        market?: string;
      }
    ) => {
      const sym = symbolInput.toUpperCase().trim();
      if (!sym) return;

      const targetRange = opts?.range ?? marketRange;
      const targetInterval = opts?.interval ?? marketInterval;
      const showSkeleton = opts?.showSkeleton ?? true;

      setSelectedSymbol(sym);
      if (opts?.range) setMarketRange(opts.range);
      if (opts?.interval) setMarketInterval(opts.interval);
      if (showSkeleton) setIsLoadingMarket(true);
      setFetchNotice(null);

      try {
        const query = new URLSearchParams({
          range: targetRange,
          interval: targetInterval,
        });
        if (opts?.market) {
          query.set('market', opts.market);
        }
        const res = await fetch(`/api/market/${encodeURIComponent(sym)}?${query.toString()}`);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as MarketDataset;
        const diag = estimateHistoricalParameters(
          data.prices.map((p) => p.close),
          tradingDaysPerYear,
          params.riskFreeRate
        );

        setMarket(data);
        setExtraDatasets((prev) => ({ ...prev, [data.symbol]: data }));
        setTargetPrice(Number((data.currentPrice * 1.1).toFixed(2)));
        setParams((prev) => ({
          ...prev,
          mode: 'historical',
          s0Override: null,
          mu: diag.annualizedDrift,
          sigma: diag.annualizedVolatility,
        }));
        if (data.notice) {
          setFetchNotice(data.notice);
        }
      } catch {
        const fallback = buildCalibratedDataset(sym);
        const diag = estimateHistoricalParameters(
          fallback.prices.map((p) => p.close),
          tradingDaysPerYear,
          params.riskFreeRate
        );
        setMarket(fallback);
        setTargetPrice(Number((fallback.currentPrice * 1.1).toFixed(2)));
        setParams((prev) => ({
          ...prev,
          mode: 'historical',
          s0Override: null,
          mu: diag.annualizedDrift,
          sigma: diag.annualizedVolatility,
        }));
        setFetchNotice('Using offline calibrated reference dataset (network fetch failed).');
      } finally {
        setIsLoadingMarket(false);
      }
    },
    [marketRange, marketInterval, tradingDaysPerYear, params.riskFreeRate]
  );

  // Initial background load of AAPL + SPY benchmark + featured PSX quote HBL
  useEffect(() => {
    void loadSymbol('AAPL', { showSkeleton: false });
    void ensureDatasetLoaded('SPY');
    void ensureDatasetLoaded('HBL');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void ensureDatasetLoaded(benchmarkSymbol);
  }, [benchmarkSymbol, ensureDatasetLoaded]);

  const watchlist: WatchlistEntry[] = useMemo(
    () =>
      STOCK_CATALOG.map((item) => {
        const ds = extraDatasets[item.symbol] ?? buildCalibratedDataset(item.symbol);
        return {
          symbol: ds.symbol,
          name: ds.name,
          currency: ds.currency,
          exchange: ds.exchange,
          currentPrice: ds.currentPrice,
          changePercent: ds.changePercent,
        };
      }),
    [extraDatasets]
  );

  const diagnostics = useMemo(
    () =>
      estimateHistoricalParameters(
        market.prices.map((p) => p.close),
        tradingDaysPerYear,
        params.riskFreeRate
      ),
    [market.prices, tradingDaysPerYear, params.riskFreeRate]
  );

  const simulation = useMemo(() => {
    const s0 = params.s0Override ?? market.currentPrice;
    return runMonteCarloGBM({
      s0,
      mu: params.mu,
      sigma: params.sigma,
      horizonDays: params.horizonDays,
      stepsPerDay: params.stepsPerDay,
      numPaths: params.numPaths,
      riskFreeRate: params.riskFreeRate,
      targetPrice,
      antithetic: params.antithetic,
      seed: params.seed + runNonce,
      maxSamplePathsToStore: 160,
    });
  }, [market.currentPrice, params, targetPrice, runNonce]);

  const benchmarkDataset = extraDatasets[benchmarkSymbol] ?? null;

  const historicalReport = useMemo(
    () =>
      computeHistoricalAnalysis(market.prices, {
        benchmarkPrices: benchmarkDataset?.prices ?? null,
        riskFreeRate: params.riskFreeRate,
      }),
    [market.prices, benchmarkDataset, params.riskFreeRate]
  );

  const technicalReport = useMemo(
    () => computeTechnicalIndicators(market.prices),
    [market.prices]
  );

  const activeForecast = useMemo(() => {
    if (market.prices.length < 5) return null;
    return generateStockForecast(market.prices, {
      modelId: forecastModelId,
      horizonDays: forecastHorizonDays,
      numPaths: 1000,
      targetPrice,
      seed: 2026,
    });
  }, [market.prices, forecastModelId, forecastHorizonDays, targetPrice]);

  const comparisonSummary = useMemo(() => {
    if (!benchmarkDataset || benchmarkDataset.symbol === market.symbol) return null;
    if (market.prices.length < 10 || benchmarkDataset.prices.length < 10) return null;
    const comp = compareMultipleStocks(
      {
        [market.symbol]: market.prices,
        [benchmarkDataset.symbol]: benchmarkDataset.prices,
      },
      params.riskFreeRate
    );
    if (!comp) return null;
    const benchRow = comp.summary.find((s) => s.symbol === benchmarkDataset.symbol);
    if (!benchRow || comp.correlationMatrix.length < 2) return null;
    return {
      symbol: benchmarkDataset.symbol,
      name: benchmarkDataset.name,
      currency: benchmarkDataset.currency,
      cumulativeReturnPct: benchRow.cumulativeReturnPct,
      annualizedVolPct: benchRow.annualizedVolPct,
      sharpeRatio: benchRow.sharpeRatio,
      maxDrawdownPct: benchRow.maxDrawdownPct,
      correlation: comp.correlationMatrix[0][1] ?? 0,
    };
  }, [market, benchmarkDataset, params.riskFreeRate]);

  const handleRunSimulation = () => {
    setRunNonce((n) => n + 1);
    setActiveSection('montecarlo');
  };

  const handleResetToHistorical = () => {
    setParams((prev) => ({
      ...prev,
      mode: 'historical',
      s0Override: null,
      mu: diagnostics.annualizedDrift,
      sigma: diagnostics.annualizedVolatility,
    }));
  };

  const handleChangeRiskFreeRate = (nextRf: number) => {
    setParams((prev) => ({ ...prev, riskFreeRate: nextRf }));
  };

  const isPositiveChange = market.changePercent >= 0;
  const showSymbolHeader = SYMBOL_HEADER_SECTIONS.has(activeSection);

  return (
    <div className="relative min-h-screen bg-[#060A13] bg-quant-grid text-slate-100 flex">
      <CursorSpotlight />

      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        selectedSymbol={selectedSymbol}
        watchlist={watchlist}
        onSelectSymbol={(sym) => void loadSymbol(sym)}
        activeMarket={market}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <TopHeader
          activeSection={activeSection}
          market={market}
          isLoading={isLoadingMarket}
          onSelectSymbol={(sym) => void loadSymbol(sym)}
          onRunSimulation={handleRunSimulation}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 sm:px-6 space-y-6">
          {/* Active Equity Strip on Asset-Bound Modules */}
          {showSymbolHeader && (
            <section className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.06] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span>{market.exchange}</span>
                  <span aria-hidden="true">·</span>
                  <span>{market.sector}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-mono ${
                      market.source === 'live' ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {market.providerLabel}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-400">
                    {market.prices.length} bars ({market.interval})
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
                      {formatCurrencyPrice(market.currentPrice, market.currency)}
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
                      {isPositiveChange ? '+' : '-'}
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
                  onClick={() => void loadSymbol(selectedSymbol)}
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

          {isLoadingMarket && showSymbolHeader ? (
            <DashboardSkeleton />
          ) : (
            <AnimatePresence mode="wait">
              {activeSection === 'overview' && (
                <motion.div
                  key="overview"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <OverviewView
                    activeMarket={market}
                    prefer2D={prefer2D}
                    onNavigate={setActiveSection}
                    onSelectSymbol={(sym) => void loadSymbol(sym)}
                  />
                </motion.div>
              )}

              {activeSection === 'explorer' && (
                <motion.div
                  key="explorer"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <MarketExplorerView
                    market={market}
                    range={marketRange}
                    interval={marketInterval}
                    isLoading={isLoadingMarket}
                    onChangeParams={(opts) => {
                      const nextSym = opts.symbol ?? selectedSymbol;
                      void loadSymbol(nextSym, {
                        range: opts.range ?? marketRange,
                        interval: opts.interval ?? marketInterval,
                        market: opts.market,
                      });
                    }}
                  />
                </motion.div>
              )}

              {activeSection === 'historical' && (
                <motion.div
                  key="historical"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <HistoricalAnalysisView
                    market={market}
                    benchmarkDataset={benchmarkDataset}
                    benchmarkSymbol={benchmarkSymbol}
                    onChangeBenchmark={setBenchmarkSymbol}
                    extraDatasets={extraDatasets}
                    onEnsureDatasetLoaded={(sym) => void ensureDatasetLoaded(sym)}
                    riskFreeRate={params.riskFreeRate}
                  />
                </motion.div>
              )}

              {activeSection === 'forecasting' && (
                <motion.div
                  key="forecasting"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <ForecastingStudioView
                    market={market}
                    modelId={forecastModelId}
                    horizonDays={forecastHorizonDays}
                    onChangeModel={setForecastModelId}
                    onChangeHorizon={setForecastHorizonDays}
                  />
                </motion.div>
              )}

              {activeSection === 'montecarlo' && (
                <motion.div
                  key="montecarlo"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <MonteCarloLabView
                    market={market}
                    diagnostics={diagnostics}
                    simulation={simulation}
                    params={params}
                    targetPrice={targetPrice}
                    prefer2D={prefer2D}
                    onChangeParams={setParams}
                    onResetToHistorical={handleResetToHistorical}
                    onChangeTargetPrice={setTargetPrice}
                  />
                </motion.div>
              )}

              {activeSection === 'backtesting' && (
                <motion.div
                  key="backtesting"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <BacktestingLabView market={market} />
                </motion.div>
              )}

              {activeSection === 'technical' && (
                <motion.div
                  key="technical"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <TechnicalAnalysisView market={market} />
                </motion.div>
              )}

              {activeSection === 'portfolio' && (
                <motion.div
                  key="portfolio"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <PortfolioManagerView
                    extraDatasets={extraDatasets}
                    benchmarkDataset={benchmarkDataset}
                    riskFreeRate={params.riskFreeRate}
                    onEnsureDatasetLoaded={(sym) => void ensureDatasetLoaded(sym)}
                  />
                </motion.div>
              )}

              {activeSection === 'csvlab' && (
                <motion.div
                  key="csvlab"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <CsvLabView />
                </motion.div>
              )}

              {activeSection === 'mathlab' && (
                <motion.div
                  key="mathlab"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <MathDerivationsView
                    ticker={market.symbol}
                    currency={market.currency}
                    diagnostics={diagnostics}
                    simulation={simulation}
                  />
                </motion.div>
              )}

              {activeSection === 'assistant' && (
                <motion.div
                  key="assistant"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <ResearchAssistantView
                    market={market}
                    historical={historicalReport}
                    technicals={technicalReport}
                    forecast={activeForecast}
                    comparison={comparisonSummary}
                  />
                </motion.div>
              )}

              {activeSection === 'apistatus' && (
                <motion.div
                  key="apistatus"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <ApiStatusView activeMarket={market} />
                </motion.div>
              )}

              {activeSection === 'settings' && (
                <motion.div
                  key="settings"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <SettingsView
                    riskFreeRate={params.riskFreeRate}
                    tradingDaysPerYear={tradingDaysPerYear}
                    prefer2D={prefer2D}
                    onChangeRiskFreeRate={handleChangeRiskFreeRate}
                    onChangeTradingDays={setTradingDaysPerYear}
                    onChangePrefer2D={setPrefer2D}
                    onSelectSymbol={(sym) => {
                      void loadSymbol(sym);
                      setActiveSection('explorer');
                    }}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </main>
      </div>
    </div>
  );
}
