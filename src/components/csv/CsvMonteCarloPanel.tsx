import { useMemo, useState } from 'react';
import { Download, Play } from 'lucide-react';
import { InteractiveCard } from '../InteractiveCard';
import { GbmFanChart } from '../GbmFanChart';
import { DistributionChart } from '../DistributionChart';
import {
  runCsvMonteCarloSimulation,
  type FinancialSeriesMetrics,
} from '../../math/csvIntelligence';
import {
  generateStockForecast,
  type ForecastModelId,
} from '../../math/forecastingEngine';
import type { PricePoint } from '../../data/marketCatalog';

interface CsvMonteCarloPanelProps {
  fileName: string;
  columnLabel: string;
  metrics: FinancialSeriesMetrics;
  riskFreeRate: number;
}

const HORIZONS = [30, 90, 180, 365] as const;
const PATH_COUNTS = [1000, 5000, 10000, 25000] as const;
const FORECAST_MODELS: Array<{ id: ForecastModelId; label: string }> = [
  { id: 'gbm_mc', label: 'GBM Monte Carlo' },
  { id: 'hist_vol', label: 'Hist. Volatility' },
  { id: 'rolling_ewma', label: 'Rolling EWMA' },
  { id: 'holt_damped', label: 'Holt Damped' },
  { id: 'ar_ridge', label: 'AR(5)-Ridge' },
];

export function CsvMonteCarloPanel({
  fileName,
  columnLabel,
  metrics,
  riskFreeRate,
}: CsvMonteCarloPanelProps) {
  const [horizonDays, setHorizonDays] = useState<number>(180);
  const [numPaths, setNumPaths] = useState<number>(5000);
  const [antithetic, setAntithetic] = useState<boolean>(true);
  const [seedNonce, setSeedNonce] = useState<number>(0);
  const [forecastModel, setForecastModel] = useState<ForecastModelId>('rolling_ewma');
  const [customS0, setCustomS0] = useState<number>(() =>
    metrics.sourceType === 'returns' ? 100 : Number(metrics.endPrice.toFixed(2))
  );

  const effectiveS0 =
    metrics.sourceType === 'returns'
      ? Math.max(0.01, customS0)
      : metrics.endPrice;

  const simulation = useMemo(
    () =>
      runCsvMonteCarloSimulation(metrics, {
        horizonDays,
        numPaths,
        initialPriceOverride: effectiveS0,
        riskFreeRate,
        antithetic,
        seed: 2026 + seedNonce,
      }),
    [metrics, horizonDays, numPaths, effectiveS0, riskFreeRate, antithetic, seedNonce]
  );

  const fullCurvePoints: PricePoint[] = useMemo(() => {
    const curve = metrics.equityCurve;
    const scale =
      metrics.sourceType === 'returns'
        ? effectiveS0 / Math.max(1e-6, curve[curve.length - 1]?.value ?? 100)
        : 1;
    return curve.map((pt, idx) => ({
      date: pt.label || `2025-01-${String((idx % 28) + 1).padStart(2, '0')}`,
      close: Number((pt.value * scale).toFixed(2)),
    }));
  }, [metrics, effectiveS0]);

  const historicalPricePoints: PricePoint[] = useMemo(
    () => fullCurvePoints.slice(-60),
    [fullCurvePoints]
  );

  const csvForecast = useMemo(
    () =>
      generateStockForecast(fullCurvePoints, {
        modelId: forecastModel,
        horizonDays: Math.min(180, horizonDays),
        numPaths: 1000,
        seed: 2026 + seedNonce,
      }),
    [fullCurvePoints, forecastModel, horizonDays, seedNonce]
  );

  const handleExportCsvForecast = () => {
    const lines = [
      `# StockSim AI CSV Forecast Export`,
      `# File,${fileName},Column,${columnLabel},Model,${csvForecast.modelName}`,
      `Day,P5,P10,P25,P50_Median,P75,P90,P95,ExpectedMean`,
      ...csvForecast.series.map((s) =>
        [
          s.day,
          s.p5.toFixed(4),
          s.p10.toFixed(4),
          s.p25.toFixed(4),
          s.p50.toFixed(4),
          s.p75.toFixed(4),
          s.p90.toFixed(4),
          s.p95.toFixed(4),
          s.expected.toFixed(4),
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName.replace(/\.csv$/i, '')}_forecast_${forecastModel}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const probBelowInitialPct = (1 - simulation.empirical.probabilityOfProfit) * 100;

  return (
    <div className="space-y-6">
      {/* Calibration Header & Parameter Strip */}
      <InteractiveCard className="p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.06] pb-4">
          <div>
            <div className="text-xs font-mono text-blue-300">
              Data Source: Uploaded CSV ({fileName}) · Calibrated from {columnLabel} ({metrics.sourceType})
            </div>
            <h3 className="mt-1 font-display text-base font-semibold text-white">
              CSV-Calibrated GBM Monte Carlo &amp; Multi-Model Forecasting
            </h3>
            <p className="text-xs text-slate-400">
              Parameters estimated from uploaded historical log returns: μ̂ ={' '}
              {(metrics.annualizedDrift * 100).toFixed(2)}%, σ̂ ={' '}
              {(metrics.annualizedVolatility * 100).toFixed(2)}%
            </p>
          </div>

          <button
            type="button"
            onClick={() => setSeedNonce((n) => n + 1)}
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-blue-600/25 hover:from-blue-500 hover:to-violet-500 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Re-Simulate Paths</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <div className="mb-1.5 text-xs font-medium text-slate-300">
              Simulation Horizon
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {HORIZONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setHorizonDays(d)}
                  className={`rounded-lg border py-1.5 font-mono text-xs font-medium transition-colors ${
                    horizonDays === d
                      ? 'border-blue-500/60 bg-blue-600/25 text-white'
                      : 'border-white/[0.08] bg-white/[0.03] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-xs font-medium text-slate-300">
              Monte Carlo Simulations
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {PATH_COUNTS.map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setNumPaths(count)}
                  className={`rounded-lg border py-1.5 font-mono text-xs font-medium transition-colors ${
                    numPaths === count
                      ? 'border-violet-500/60 bg-violet-600/25 text-white'
                      : 'border-white/[0.08] bg-white/[0.03] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {count / 1000}k
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            {metrics.sourceType === 'returns' && (
              <div>
                <label htmlFor="csv-s0-base" className="block mb-1.5 text-xs font-medium text-slate-300">
                  Initial Index Price (S₀)
                </label>
                <input
                  id="csv-s0-base"
                  type="number"
                  min={1}
                  step={1}
                  value={customS0}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v > 0) setCustomS0(v);
                  }}
                  className="w-28 rounded-lg border border-white/[0.1] bg-[#060A13] px-3 py-1.5 font-mono text-xs text-white"
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer py-1.5">
              <input
                type="checkbox"
                checked={antithetic}
                onChange={(e) => setAntithetic(e.target.checked)}
                className="h-4 w-4 accent-blue-500"
              />
              <span>Antithetic Variates (Z, -Z)</span>
            </label>
          </div>
        </div>

        {/* Simulation Summary Metrics */}
        <div className="grid grid-cols-2 gap-4 border-t border-white/[0.06] pt-4 sm:grid-cols-5 font-mono tabular-nums text-xs">
          <div>
            <div className="font-sans text-slate-400">Initial Spot (S₀)</div>
            <div className="mt-0.5 text-base font-semibold text-white">
              ${effectiveS0.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="font-sans text-slate-400">Median Scenario (P50)</div>
            <div className="mt-0.5 text-base font-semibold text-blue-300">
              ${simulation.empirical.median.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="font-sans text-slate-400">5th Percentile (P5)</div>
            <div className="mt-0.5 text-base font-semibold text-red-400">
              ${simulation.empirical.p5.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="font-sans text-slate-400">95th Percentile (P95)</div>
            <div className="mt-0.5 text-base font-semibold text-emerald-400">
              ${simulation.empirical.p95.toFixed(2)}
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <div className="font-sans text-slate-400">Prob. Below S₀</div>
            <div className="mt-0.5 text-base font-semibold text-amber-300">
              {probBelowInitialPct.toFixed(2)}%
            </div>
          </div>
        </div>
      </InteractiveCard>

      {/* Multi-Model CSV Forecasting Strip */}
      <InteractiveCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-white">
              CSV Multi-Model Forecasting ({csvForecast.horizonDays}-Day Horizon)
            </h3>
            <p className="text-xs text-slate-400">{csvForecast.methodology}</p>
          </div>
          <button
            type="button"
            onClick={handleExportCsvForecast}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/35 bg-blue-500/12 px-3 py-1.5 text-xs font-medium text-blue-200 hover:bg-blue-500/20"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Forecast Results CSV</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FORECAST_MODELS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setForecastModel(m.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                forecastModel === m.id
                  ? 'border-blue-500/60 bg-blue-600/25 text-white'
                  : 'border-white/[0.08] bg-white/[0.02] text-slate-300'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-4 border-t border-white/[0.06] pt-3 sm:grid-cols-4 font-mono text-xs tabular-nums">
          <div>
            <div className="font-sans text-slate-400">P10 Pessimistic</div>
            <div className="mt-0.5 text-sm font-semibold text-red-400">
              ${csvForecast.pessimisticPrice.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="font-sans text-slate-400">P50 Median</div>
            <div className="mt-0.5 text-sm font-semibold text-white">
              ${csvForecast.medianPrice.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="font-sans text-slate-400">P90 Optimistic</div>
            <div className="mt-0.5 text-sm font-semibold text-emerald-400">
              ${csvForecast.optimisticPrice.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="font-sans text-slate-400">P(Positive Return)</div>
            <div className="mt-0.5 text-sm font-semibold text-blue-300">
              {(csvForecast.probPositiveReturn * 100).toFixed(1)}%
            </div>
          </div>
        </div>
      </InteractiveCard>

      {/* Simulated Paths Fan & Final Distribution */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <InteractiveCard className="xl:col-span-7">
          <GbmFanChart
            ticker={fileName.replace(/\.csv$/i, '').slice(0, 12).toUpperCase()}
            currency="USD"
            historicalPrices={historicalPricePoints}
            simulation={simulation}
          />
        </InteractiveCard>

        <InteractiveCard className="p-5 xl:col-span-5">
          <DistributionChart simulation={simulation} />
        </InteractiveCard>
      </div>
    </div>
  );
}
