import { Suspense, lazy, useState } from 'react';
import { Box, Download, Layers } from 'lucide-react';
import { InteractiveCard } from '../InteractiveCard';
import { AnimatedNumber } from '../AnimatedNumber';
import { GbmFanChart } from '../GbmFanChart';
import {
  SimulationControls,
  type SimulationParamsState,
} from '../SimulationControls';
import { DistributionRiskView } from '../DistributionRiskView';
import { MarketContextCard } from '../MarketContextCard';
import {
  formatCurrencyPrice,
  type MarketDataset,
} from '../../data/marketCatalog';
import type {
  HistoricalDiagnostics,
  SimulationResult,
} from '../../math/gbmEngine';
import { downloadRawPathsCsv, downloadSummaryCsv } from '../../utils/csvDownload';

const MonteCarlo3DView = lazy(() =>
  import('../three/MonteCarlo3DView').then((m) => ({ default: m.MonteCarlo3DView }))
);

interface MonteCarloLabViewProps {
  market: MarketDataset;
  diagnostics: HistoricalDiagnostics;
  simulation: SimulationResult;
  params: SimulationParamsState;
  targetPrice: number;
  prefer2D: boolean;
  onChangeParams: (next: SimulationParamsState) => void;
  onResetToHistorical: () => void;
  onChangeTargetPrice: (next: number) => void;
}

export function MonteCarloLabView({
  market,
  diagnostics,
  simulation,
  params,
  targetPrice,
  prefer2D,
  onChangeParams,
  onResetToHistorical,
  onChangeTargetPrice,
}: MonteCarloLabViewProps) {
  const [subTab, setSubTab] = useState<'trajectories' | 'distribution'>('trajectories');
  const [viewDim, setViewDim] = useState<'2d' | '3d'>(prefer2D ? '2d' : '2d');

  const spotUsed = simulation.config.s0;
  const expectedReturnPct =
    ((simulation.theoretical.expectedPrice - spotUsed) / Math.max(1e-6, spotUsed)) * 100;

  return (
    <div className="space-y-6">
      {/* Top Action & Sub-Tab Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Monte Carlo Lab views"
          className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0B1222]/90 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'trajectories'}
            onClick={() => setSubTab('trajectories')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              subTab === 'trajectories'
                ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Simulation Paths (2D / 3D)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'distribution'}
            onClick={() => setSubTab('distribution')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              subTab === 'distribution'
                ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <span>PDF, VaR &amp; Black-Scholes</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subTab === 'trajectories' && (
            <div className="flex items-center rounded-lg border border-white/[0.08] bg-[#060A13]/80 p-0.5">
              <button
                type="button"
                onClick={() => setViewDim('2d')}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  viewDim === '2d' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                2D Canvas
              </button>
              <button
                type="button"
                onClick={() => setViewDim('3d')}
                className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium ${
                  viewDim === '3d' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Box className="h-3 w-3" />
                <span>3D Space</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => downloadRawPathsCsv(simulation, market.symbol)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/35 bg-blue-500/12 px-3 py-1.5 text-xs font-medium text-blue-200 hover:bg-blue-500/20"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Raw Paths CSV</span>
          </button>
          <button
            type="button"
            onClick={() => downloadSummaryCsv(simulation, market.symbol)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-400/40"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Summary CSV</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <InteractiveCard hoverLift className="p-4">
          <div className="text-xs text-slate-400">Expected Price E[S_T]</div>
          <div className="mt-1 font-mono text-lg font-semibold text-white">
            {formatCurrencyPrice(simulation.theoretical.expectedPrice, market.currency)}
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
          <div className="mt-1 font-mono text-lg font-semibold text-white">
            {formatCurrencyPrice(simulation.empirical.median, market.currency)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-400">
            Mean: {formatCurrencyPrice(simulation.empirical.mean, market.currency)}
          </div>
        </InteractiveCard>

        <InteractiveCard hoverLift className="p-4">
          <div className="text-xs text-slate-400">Drift μ / Vol σ</div>
          <div className="mt-1 font-mono text-lg font-semibold text-violet-300">
            {(params.mu * 100).toFixed(1)}% / {(params.sigma * 100).toFixed(1)}%
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-400">
            Steps: {params.horizonDays * (params.stepsPerDay ?? 1)} ({params.stepsPerDay ?? 1}x/d)
          </div>
        </InteractiveCard>

        <InteractiveCard hoverLift className="p-4">
          <div className="text-xs text-slate-400">Probability of Profit</div>
          <div className="mt-1 font-mono text-lg font-semibold text-emerald-400">
            <AnimatedNumber value={simulation.empirical.probabilityOfProfit * 100} suffix="%" />
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-400">
            Theory: {(simulation.theoretical.probabilityOfProfit * 100).toFixed(1)}%
          </div>
        </InteractiveCard>

        <InteractiveCard hoverLift className="p-4">
          <div className="text-xs text-slate-400">95% VaR / CVaR</div>
          <div className="mt-1 font-mono text-lg font-semibold text-red-400">
            -{simulation.empirical.var95Pct.toFixed(1)}%
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-400">
            CVaR95: -{simulation.empirical.cvar95Pct.toFixed(1)}%
          </div>
        </InteractiveCard>

        <InteractiveCard hoverLift className="p-4">
          <div className="text-xs text-slate-400">Path Max Drawdown</div>
          <div className="mt-1 font-mono text-lg font-semibold text-amber-300">
            -{simulation.empirical.meanMaxDrawdownPct.toFixed(1)}%
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-400">
            P95 worst DD: -{simulation.empirical.p95MaxDrawdownPct.toFixed(1)}%
          </div>
        </InteractiveCard>
      </div>

      {subTab === 'trajectories' ? (
        <>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
            <InteractiveCard className="xl:col-span-8">
              {viewDim === '3d' ? (
                <Suspense
                  fallback={
                    <div className="flex h-[420px] items-center justify-center text-xs text-slate-400">
                      Loading 3D Trajectory Viewport…
                    </div>
                  }
                >
                  <MonteCarlo3DView
                    ticker={market.symbol}
                    currency={market.currency}
                    simulation={simulation}
                    onSwitchTo2D={() => setViewDim('2d')}
                  />
                </Suspense>
              ) : (
                <GbmFanChart
                  ticker={market.symbol}
                  currency={market.currency}
                  historicalPrices={market.prices}
                  simulation={simulation}
                />
              )}
            </InteractiveCard>

            <InteractiveCard className="xl:col-span-4">
              <SimulationControls
                params={params}
                spotPrice={market.currentPrice}
                currency={market.currency}
                historicalMu={diagnostics.annualizedDrift}
                historicalSigma={diagnostics.annualizedVolatility}
                onChange={onChangeParams}
                onResetToHistorical={onResetToHistorical}
              />
            </InteractiveCard>
          </div>

          <InteractiveCard className="p-5">
            <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
              <div>
                <div className="text-xs text-slate-400">90% Confidence Band (P5 – P95)</div>
                <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
                  {formatCurrencyPrice(simulation.empirical.p5, market.currency)} –{' '}
                  {formatCurrencyPrice(simulation.empirical.p95, market.currency)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Interquartile Range (P25 – P75)</div>
                <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
                  {formatCurrencyPrice(simulation.empirical.p25, market.currency)} –{' '}
                  {formatCurrencyPrice(simulation.empirical.p75, market.currency)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Estimator Standard Error</div>
                <div className="mt-1 font-mono text-sm font-semibold text-blue-300 tabular-nums">
                  ±{formatCurrencyPrice(simulation.empirical.standardError, market.currency)} (
                  {simulation.empirical.meanRelativeErrorPct >= 0 ? '+' : ''}
                  {simulation.empirical.meanRelativeErrorPct.toFixed(2)}% vs theory)
                </div>
              </div>
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setSubTab('distribution')}
                  className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-blue-400/40 hover:bg-blue-500/10"
                >
                  Open PDF, VaR &amp; Black-Scholes
                </button>
              </div>
            </div>
          </InteractiveCard>

          <MarketContextCard symbol={market.symbol} companyName={market.name} />
        </>
      ) : (
        <DistributionRiskView
          ticker={market.symbol}
          currency={market.currency}
          targetPrice={targetPrice}
          onChangeTargetPrice={onChangeTargetPrice}
          simulation={simulation}
        />
      )}
    </div>
  );
}
